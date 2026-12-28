// Multiplayer tests (node tools/tests/multiplayer.test.mjs): one real server, several clients built from the real
// client classes (Replica, CellStateMirror, ClientWorld) over the real codec. Every module's replicated state must
// reach the right clients, owner-only data must stay private, late joiners must see the current state, and hostile
// or broken input must never break the server.
import { check, testServer } from './kit.mjs';
import { loopbackPair, Endpoint } from '../../shared/net/Transport.js';
import { Writer } from '../../shared/net/codec.js';
import { Ecs, EventBus } from '../../shared/ecs/index.js';
import { Replica } from '../../client/world/Replica.js';
import { CellStateMirror } from '../../client/world/CellStateMirror.js';
import { ClientWorld } from '../../client/world/ClientWorld.js';
import { count } from '../../vanilla/player/inventory.js';

const { ok, end } = check('multiplayer');
const serverErrors = [];
const { server } = await testServer({
  onError: (where, err) => serverErrors.push(where + ': ' + err.message)
});
const k = server.container,
  world = k.get('world'),
  registry = k.get('registry'),
  items = k.get('items'),
  sessions = k.get('sessions'),
  sEcs = k.get('ecs');
k.get('system:structure').enabled =
false; // the fire rig below is built in the air; switched on again for the falling-block test
const ticks = n => {
  for (let i = 0; i < n; i++) server.tick();
};

/** a headless client: the client's own mirrors of the world, entities and cell states */
function bot(name) {
  const [a, b] = loopbackPair(), ecs = new Ecs(1), events = new EventBus();
  const ep = new Endpoint(a, server.schema, 's2c', {
    onError: e => {
      throw e;
    }
  });
  const inbox = [];
  ep.unhandled = m => inbox.push(m);
  const me = {
    name,
    ep,
    ecs,
    events,
    inbox,
    replica: new Replica({ net: ep, ecs, schema: server.schema, events }),
    cells: new CellStateMirror({ net: ep, schema: server.schema }),
    world: new ClientWorld({ terrain: k.get('terrain'), net: ep })
  };
  ep.on('welcome', w => {
    me.welcome = w;
    me.player = ecs.spawn();
    ecs.c.inventory.set(me.player, { items: [], bucket: 0 });
    me.replica.bind(w.entity, me.player);
  });
  ep.on('command_result', r => inbox.push(r));
  me.conn = server.addClient(b);
  ep.send('hello', { fingerprint: server.schema.fingerprint, name, syncRadius: 160 });
  me.send = (t, f = {}) => ep.send(t, f);
  me.of = t => inbox.filter(m => m.$type === t);
  me.cmd = line => {
    me.send('command', { line });
    ticks(1);
    return inbox.filter(m => m.$type === 'command_result').pop();
  };
  /** the local entity standing for another player's server entity */
  me.see = other => me.replica.local(other.welcome.entity);
  me.close = () => a.close();
  return me;
}

// ---- joining
const A = bot('alice');
ticks(40);
const B = bot('bob');
ticks(40);
ok(A.welcome && B.welcome && A.welcome.entity !== B.welcome.entity, 'two players joined with their own entities');
const ea = A.see(B),
  eb = B.see(A);
ok(ea !== undefined && A.ecs.has(ea, 'player') && A.ecs.c.player.get(ea).name === 'bob',
  'alice sees bob as a player entity');
ok(eb !== undefined && B.ecs.c.player.get(eb).name === 'alice', 'bob sees alice');
ok(A.ecs.has(ea, 'pos') && A.ecs.has(ea, 'avatar'), "alice receives bob's position and avatar");
ok(!A.ecs.has(ea, 'inventory') && !A.ecs.has(ea, 'abilities'),
  "alice does NOT receive bob's inventory or abilities (owner only)");
ok(A.ecs.has(A.player, 'inventory') && !A.ecs.has(A.player, 'pos') && !A.ecs.has(A.player, 'avatar'),
  'alice receives her own inventory but not the position she predicts herself');
ok([...A.ecs.query('player')].length === 2 && [...A.ecs.query('net')].filter(([e]) => A.ecs.has(e, 'player'))
  .length === 2, 'no duplicate entity for her own player');

// ---- movement reaches the other player
const sp = A.welcome.spawn;
A.send('player_state', {
  x: sp.x + 3,
  y: sp.y,
  z: sp.z + 1,
  yaw: 1,
  vx: 1,
  vy: 0,
  vz: 0,
  ground: true,
  anim: -1,
  held: 'torch_orange'
});
ticks(2);
const bp = B.ecs.c.pos.get(eb),
  ba = B.ecs.c.avatar.get(eb);
ok(Math.abs(bp.x - (sp.x + 3)) < 1e-6 && ba.held === 'torch_orange' && Math.abs(ba.yaw - 1) < 1e-6,
  "bob sees alice move and hold a torch");

// ---- emotes
A.send('emote', { id: 0 });
ticks(1);
const em = B.of('emote_play').pop();
ok(em && B.replica.local(em.entity) === eb, "bob gets alice's emote for her entity");
ok(!A.of('emote_play').length, 'alice does not get her own emote back');

// ---- fire: a burning log is replicated to everyone in range, and to a late joiner
const id = n => registry.id(n),
  gx = Math.round(sp.x) + 4,
  gy = Math.round(sp.y) + 30,
  gz = Math.round(sp.z) + 4;
world.set(gx, gy - 1, gz, id('stone'));
for (let y = gy; y < gy + 3; y++) world.set(gx, y, gz, id('wood'));
A.send('action', {
  item: items.id('fire'),
  hit: {
    x: gx,
    y: gy + 1,
    z: gz,
    face: 0,
    py: gy + 1.5,
    prev: [gx + 1, gy + 1, gz]
  }
});
ticks(2);
ok(A.cells.layer('fire').get(gx, gy + 1, gz) === 1 && B.cells.layer('fire').get(gx, gy + 1, gz) === 1,
  'both clients see the face alice lit');
ticks(20);
const C = bot('carol');
ticks(12);
const srvFire = k.get('cellStates').layer('fire');
let same = srvFire.size > 0;
for (const [key, v] of srvFire) {
  const cc = [0, 0, 0];
  cc[1] = key % 256;
  same &&= C.cells.layer('fire').cells.get(key) === v;
}
ok(same && C.cells.layer('fire').size === srvFire.size,
  `late joiner carol sees the fire as it is now (${C.cells.layer('fire').size} burning cells)`);
ok(C.world.id(gx, gy - 1, gz) === id('stone'), 'late joiner gets the edited blocks (column_edits)');

// ---- items: an apple picked by alice disappears for bob, the count is only in alice's inventory
const apples = [...sEcs.query('prefab', 'pos')].filter(([e, p]) => p.name === 'apple');
ok(apples.length > 10, 'apples were generated on the server: ' + apples.length);
const [ae, , ap] = apples.sort((a, b) => Math.hypot(a[2].x - sp.x, a[2].z - sp.z) - Math.hypot(b[2].x - sp.x, b[2].z - sp.z))[0];
const bApple = B.replica.local(ae);
ok(bApple !== undefined && B.ecs.c.prefab.get(bApple).name === 'apple', 'bob sees that apple');
A.send('player_state', {
  x: ap.x,
  y: ap.y - 1.6,
  z: ap.z + 1,
  yaw: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  ground: true,
  anim: -1,
  held: ''
});
ticks(1);
A.send('interact', { id: ae });
ticks(2);
ok(count(A.ecs.c.inventory.get(A.player), 'apple') === 1, "alice's replicated inventory: 1 apple");
ok(!B.ecs.alive.has(bApple), 'the apple disappeared for bob');
ok(count(B.ecs.c.inventory.get(B.player), 'apple') === 0, 'bob has no apple');

// ---- throw it: a new entity everyone sees, with physics on the server
const before = [...B.ecs.query('prefab')].length;
A.send('action', {
  item: items.id('throw'),
  dir: [0, .5, 1],
  power: .5
});
ticks(2);
ok([...B.ecs.query('prefab')].length === before + 1 && count(A.ecs.c.inventory.get(A.player), 'apple') === 0,
  'alice threw her apple: bob sees a new apple, her inventory is empty');
A.send('action', {
  item: items.id('throw'),
  dir: [0, .5, 1],
  power: .5
});
ticks(1);
ok(/no Apple/i.test(A.of('say').pop()?.text || ''), 'throwing without an apple is refused by the server');

// ---- arrows: shot by bob, stuck state replicated
B.send('action', {
  item: items.id('bow'),
  target: [gx + .5, gy + 1.5, gz + .5],
  power: 1
});
ticks(1);
const arrow = [...A.ecs.query('prefab')].find(([e, p]) => p.name === 'arrow');
ok(!!arrow, "alice sees bob's arrow");
ticks(40);
ok(arrow && A.ecs.has(arrow[0], 'stuck'), 'and sees it stuck in the log');

// ---- appearance (vanilla/avatar): set by its owner, validated by the server, seen by everyone
{
  const opts = k.get('resources').appearance;
  ok(A.ecs.c.appearance.get(ea) && A.ecs.c.appearance.get(ea).outfit === opts.defaults.outfit,
    "alice sees bob's default appearance");
  B.send('set_appearance', {
    ...opts.defaults,
    gender: 1,
    size: 0,
    outfit: 1,
    hair: 5,
    ears: 1,
    tail: 2,
    bust: 60,
    eyeColor: 0xff00ff
  });
  ticks(2);
  const seen = A.ecs.c.appearance.get(ea);
  ok(seen.gender === 1 && seen.size === 0 && seen.outfit === 1 && seen.tail === 2 && seen.bust === 60 && seen.eyeColor === 0xff00ff, 'bob changed his look: alice sees it (size, outfit, tail, chest, colors)');
  ok(C.ecs.c.appearance.get(C.see(B)).hair === 5, 'carol sees it too');
  B.send('set_appearance', {
    ...opts.defaults,
    gender: 9,
    size: 200,
    outfit: 99,
    eyeY: 7,
    bust: 255,
    skin: 0
  });
  ticks(2);
  const bad = A.ecs.c.appearance.get(ea);
  ok(bad.gender === opts.defaults.gender && bad.size === opts.defaults.size && bad.outfit === opts.defaults.outfit && bad.eyeY === opts.defaults.eyeY && bad.bust === 100,
    'out-of-range choices fall back to the defaults, sliders are clamped (validated on the server)');
  A.send('player_state', {
    x: sp.x,
    y: sp.y,
    z: sp.z,
    yaw: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    ground: true,
    anim: -1,
    held: '',
    face: 3
  });
  ticks(2);
  ok(B.ecs.c.avatar.get(eb).face === 3, "bob sees alice's facial expression");
}

// ---- paraglider: everyone sees alice glide; the server counts her stamina and stops a glide that outlasts it
{
  // (sp: the spawn point from the welcome message, above)
  const st = (glide, y = 140) => A.send('player_state', {
    x: sp.x,
    y,
    z: sp.z,
    yaw: 0,
    vx: 0,
    vy: -2,
    vz: 0,
    ground: false,
    anim: -1,
    held: '',
    face: 0,
    glide
  });
  st(true);
  ticks(2);
  ok(B.ecs.c.avatar.get(eb).glide === true && C.ecs.c.avatar.get(C.see(A)).glide === true,
    'bob and carol see alice gliding');
  const n0 = A.of('correct').length,
    G = k.get('rules').glider;
  for (let i = 0; i < 20 * (G.staminaSeconds * 1.1 + 2); i++) {
    if (i % 2 === 0) st(true);
    server.tick();
  }
  ticks(1);
  ok(B.ecs.c.avatar.get(eb).glide === false && A.of('correct').length > n0,
    `after ${Math.round(G.staminaSeconds * 1.1)} s of gliding her stamina is gone on the server: the glide is not shown and she is pulled down`
    );
  A.send('player_state', {
    x: sp.x,
    y: sp.y,
    z: sp.z,
    yaw: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    ground: true,
    anim: -1,
    held: '',
    face: 0,
    glide: false
  });
  for (let i = 0; i < 20 * (k.get('rules').player.emptySeconds + 1); i++) server.tick();
  st(true);
  ticks(2);
  ok(B.ecs.c.avatar.get(eb).glide === true, 'after resting on the ground she can glide again');
  A.send('player_state', {
    x: sp.x,
    y: sp.y,
    z: sp.z,
    yaw: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    ground: true,
    anim: -1,
    held: '',
    face: 0,
    glide: false
  });
  ticks(2);
}

// ---- physics: a structure knocked loose is one rigid body everyone sees moving, blocks and all
{
  const st = k.get('system:structure');
  st.enabled = true;
  const fx = gx - 4,
    fz = gz + 3,
    top = gy + 8;
  for (let i = 0; i < 4; i++) world.set(fx + i, top, fz, id('wood')); // a plank in the air: it falls as one body
  ticks(3);
  const ge = [...sEcs.c.grid.keys()].find(e => {
    const g = sEcs.c.grid.get(e);
    return g.cells.length === 8;
  });
  ok(!!ge, 'a 4-block plank left hanging becomes one rigid body on the server');
  ticks(2);
  const bl = ge && B.replica.local(ge),
    cl2 = ge && C.replica.local(ge);
  ok(bl !== undefined && B.ecs.c.grid.get(bl)?.cells.length === 8 && C.ecs.c.grid.get(cl2)?.cells.length === 8,
    'bob and carol get its blocks');
  const y0 = B.ecs.c.pos.get(bl).y;
  ticks(10);
  ok(B.ecs.c.pos.get(bl).y < y0 - 1 && B.ecs.c.rot.has(bl),
    `and see it fall (${(y0 - B.ecs.c.pos.get(bl).y).toFixed(1)} blocks in half a second), with its rotation`);
  ticks(60);
  // bob mines a block of it: the server splits it, everyone gets the new blocks
  const sp = sEcs.c.pos.get(ge);
  B.send('player_state', {
    x: sp.x + 1,
    y: sp.y,
    z: sp.z + 1.5,
    yaw: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    ground: true,
    anim: -1,
    held: '',
    face: 0,
    glide: false
  });
  ticks(2);
  const cells = sEcs.c.grid.get(ge).cells;
  B.send('grid_break', { e: ge, x: cells[0] & 255, y: (cells[0] >> 8) & 255, z: (cells[0] >> 16) & 255 });
  ticks(3);
  ok(sEcs.c.grid.get(ge)?.cells.length === 6 && C.ecs.c.grid.get(cl2)?.cells.length === 6,
    'bob mines one of its blocks: carol sees the body with 3 blocks');
}

// ---- structure: a block left hanging falls; everyone sees the falling block, then the block where it landed
{
  const st = k.get('system:structure');
  st.enabled = true;
  const fx = gx + 3,
    fz = gz,
    top = gy + 6;
  world.set(fx, top, fz, id('stone'));
  ticks(1);
  const fb = [...sEcs.query('fallingBlock', 'pos')][0];
  ok(fb && world.id(fx, top, fz) === 0 && fb[1].id === id('stone'),
    'a stone block placed in the air starts falling (server entity)');
  ticks(2);
  const bf = fb && B.replica.local(fb[0]);
  ok(bf !== undefined && B.ecs.c.fallingBlock.get(bf)?.id === id('stone') && C.ecs.c.fallingBlock.get(C.replica.local(fb[0]))?.id === id('stone'), 'bob and carol see the falling block');
  let y0 = -1;
  for (let i = 0; i < 20 * 10 && sEcs.c.fallingBlock.has(fb[0]); i++) server.tick();
  for (let y = top; y > 0; y--)
    if (world.id(fx, y, fz) === id('stone')) {
      y0 = y;
      break;
    }
  ticks(2);
  ok(y0 > 0 && !sEcs.c.fallingBlock.has(fb[0]) && B.world.id(fx, y0, fz) === id('stone') && C.world.id(fx, y0,
    fz) === id('stone') && !B.ecs.c.fallingBlock.has(bf),
    `it landed on the ground (y ${y0}); the block is there for everyone, the falling entity is gone`);
}

// ---- commands: permissions on the server
ok(B.cmd('/fly').ok === false, 'bob (not an operator) may not use /fly');
ok(A.cmd('/fly').ok && A.ecs.c.abilities.get(A.player).fly === true,
  'alice (operator) gets flight; her client receives the ability');
ticks(1);
ok(!B.ecs.has(eb, 'abilities'), "bob never sees alice's abilities");
const tp = A.cmd(`/tp ${sp.x} ${sp.y + 10} ${sp.z}`),
  cor = A.of('correct').pop();
ok(tp.ok && cor && cor.set && Math.abs(cor.y - (sp.y + 10)) < 1e-6, '/tp moves alice through a correction message');
ok(A.cmd('/cycle 600').ok && B.of('time').pop()?.cycle === 600, '/cycle changes the time of day for everyone');

// ---- leaving
A.close();
ticks(2);
ok(!B.ecs.alive.has(eb) && !C.ecs.alive.has(C.see(A) ?? -1),
  'when alice leaves, her entity disappears for bob and carol');
ok(sessions.size === 2, 'the server has 2 sessions left');

// ---- a client built from other modules is refused with a clear message
{
  const [a, b] = loopbackPair(), inbox = [], ep = new Endpoint(a, server.schema, 's2c');
  ep.unhandled = m => inbox.push(m);
  server.addClient(b);
  ep.send('hello', { fingerprint: 'deadbeef', name: 'old', syncRadius: 160 });
  ok(inbox[0] && inbox[0].$type === 'kick' && /differ/.test(inbox[0].reason),
    'a client with another protocol is kicked: ' + (inbox[0] && inbox[0].reason.slice(0, 50)));
}

// ---- hostile input: garbage, truncated and out-of-range messages never break the server
{
  const [a, b] = loopbackPair(), ep = new Endpoint(a, server.schema, 's2c', {
    onError() {}
  });
  ep.unhandled = () => {};
  server.addClient(b);
  ep.send('hello', { fingerprint: server.schema.fingerprint, name: 'x'.repeat(500), syncRadius: 65535 });
  let seed = 7;
  const rnd = () => (seed = Math.imul(seed, 1103515245) + 12345 >>> 0) / 4294967296;
  const ids = [...server.schema.messages.values()].filter(m => m.dir === 'c2s').map(m => m.id);
  for (let i = 0; i < 3000; i++) {
    const w = new Writer();
    w.u16v(rnd() < .9 ? ids[rnd() * ids.length | 0] : rnd() * 65535 | 0);
    const n = rnd() * 80 | 0;
    for (let j = 0; j < n; j++) w.u8v(rnd() * 256 | 0);
    a.send(w.finish());
    if (i % 100 === 0) ticks(1);
  }
  // valid encodings with hostile values
  const hostile = [
    ['place', {
      item: 65535,
      hit: { x: 1e9, y: -5, z: 3, face: 200, py: 0, prev: [] },
      look: { x: 0, z: 0 }
    }],
    ['place', {
      item: 0,
      hit: {
        x: 0,
        y: 0,
        z: 0,
        face: 0,
        py: 0,
        prev: [1, 2]
      },
      look: { x: 0, z: 0 }
    }],
    ['action', {
      item: items.id('bucket'),
      hit: { x: 0, y: 0, z: 0, face: 0, py: 0, prev: [] },
      liquidHit: null
    }],
    ['action', { item: items.id('bow'), target: [1], power: 1e30 }],
    ['action', { item: items.id('throw'), dir: [], power: -1 }],
    ['use_block', { on: true, back: false, e: 0, x: 2147483647, y: -5, z: -2147483648 }],
    ['use_block', { on: true, back: true, e: 4294967295, x: -1, y: 300, z: 0 }],
    ['use_block', { on: false, back: false, e: 0, x: 0, y: 0, z: 0 }],
    ['interact', { id: 0 }],
    ['interact', { id: 4294967295 }],
    ['break', { x: 2147483647, y: 2147483647, z: -2147483648 }],
    ['player_state', {
      x: 1e308,
      y: -1e308,
      z: 0,
      yaw: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      ground: true,
      anim: 0,
      held: ''
    }],
    ['command', { line: '/tp nan nan nan' }],
    ['command', { line: '' }],
    ['emote', { id: 255 }],
  ];
  for (const [t, f] of hostile) ep.send(t, f);
  ticks(40);
  ok(sessions.size === 3,
  'the server survived 3000 garbage messages and hostile values (sessions still connected)');
  ep.send('player_state', {
    x: sp.x,
    y: sp.y,
    z: sp.z,
    yaw: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    ground: true,
    anim: -1,
    held: ''
  });
  ticks(4);
}
ok(!serverErrors.some(e => !/^message/.test(e)), 'no system threw during the whole test' + (serverErrors.length ?
  ` (${serverErrors.length} bad messages dropped)` : ''));
if (serverErrors.some(e => !/^message/.test(e))) console.log(serverErrors.filter(e => !/^message/.test(e)).slice(0,
  5));
end();
