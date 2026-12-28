// Mermaids: shy at first, friends by and by; the three tricks (and that everything stolen comes back), treasure for things of the land, the song, breath for who drowns (node tools/tests/mermaids.test.mjs).
import { extinguished } from '../../vanilla/chemistry/moisture.js';
import { arena, check } from './kit.mjs';
import { makeLiq, LIQ_FULL } from '../../shared/world/coords.js';
import { A } from '../../vanilla/mermaids/shared.js';
import { TREASURE, WANTS, bring } from '../../vanilla/mermaids/treasure.js';
const { ok, end } = check('mermaids');
const {
  get,
  c: components,
  world,
  id,
  ticks,
  s: session,
  p: playerPosition,
  a: avatar,
  X,
  Y,
  Z,
  status,
} = await arena({ bare: true });
const crit = get('system:critters'),
  harm = get('system:harm'),
  survival = get('system:survival'),
  mermaids = get('system:mermaids'),
  W = get('liquids').WATER,
  ev = get('events'),
  ents = get('entities'),
  matter = get('system:matter'),
  players = get('system:players'),
  items = get('items');
get('system:structure').enabled = false;
get('system:fluids').enabled = false;
get('system:weather').set('clear', true);
const cell = (x, y, z, b, l = 0) => world.setCell(X + x, Y + y, Z + z, b ? id(b) : 0, 0, l ? makeLiq(W, l) : 0),
  R = 24,
  says = [],
  say0 = session.say;
session.say = t => {
  says.push(t);
  return say0.call(session, t);
};
// a lake, 8 deep (y -8..-1), the beach is x < -14; a flat rock in the middle, one block over the water
for (let x = -R; x <= R; x++)
  for (let z = -R; z <= R; z++)
    for (let y = -10; y <= 8; y++) {
      const land = x < -14 || Math.abs(x) === R || Math.abs(z) === R,
        rock = Math.abs(x) <= 2 && Math.abs(z) <= 1;
      cell(x, y, z, y < -8 || land && y < 0 || rock && y <= 0 ? 'stone' : '', !(y < -8 || land || rock) && y < 0 ?
        LIQ_FULL : 0);
    }
let spot = [-16, 0, 0];
const stand = () => {
    Object.assign(playerPosition, { x: X + .5 + spot[0], y: Y + spot[1], z: Z + .5 + spot[2] });
    avatar.ground = spot[1] >= 0 && spot[0] < -14;
  },
  T = n => {
    for (let i = 0; i < n; i++) {
      stand();
      ticks(1);
    }
  },
  until = (f, n) => {
    let i = 0;
    for (; i < n && !f(); i++) T(1);
    return i < n ? i / 20 : null;
  },
  at = e => components.pos.get(e),
  near = (q, r) => Math.hypot(q.x - r.x, q.z - r.z);
const relations = get('system:relations'),
  ROCK = H => 'rock:' + H.key,
  clear = () => {
    for (const [e] of [...components.critter]) ents.remove(e);
    for (const [e] of [...components.treasure]) ents.remove(e);
    for (const H of [...mermaids.homes.values()])
      if (H !== home) mermaids.homes.delete(H.key);
  };
let home = null;
avatar.held = '';
survival.on = true;
status.clear(session.e, 'safe');
clear();
T(3);
clear();
home = mermaids.home('test', X + .5, Y - 1, Z + .5);
ok(home.seats.length >= 10 && home.seats.every(q => q.y === Y + 1), `${home.seats.length} edges to sit on`);
const three = () => {
    for (const u of [...mermaids.all.values()]) ents.remove(u.e);
    home.who.clear();
    home.seats.forEach(q => {
      q.by = null;
    });
    relations.forget(ROCK(home), session.e);
    return mermaids.people(home, 3);
  },
  tame = n => {
    relations.forget(ROCK(home), session.e);
    relations.like(ROCK(home), session.e, n);
  };

// on the rock; whoever comes running sees them jump
{
  const l = three();
  T(4);
  ok(l.length === 3 && l.every(u => u.seat) && new Set(l.map(u => u.seat)).size === 3,
    'three on their rock, each with a place of her own');
  spot = [-4, 0, 0];
  T(6);
  ok(until(() => l.every(u => !u.seat && !u.hop), 60) !== null && l.every(u => at(u.e).y < Y - 1),
    'too close: they are in the water, all of them');
  spot = [-16, 0, 0];
  const back = until(() => l.some(u => u.seat), 2400);
  ok(back !== null, `when he keeps away they come back up (${back} s)`);
  let dry = 0;
  for (const u of l) {
    const q = at(u.e);
    if (!u.seat && !u.hop && mermaids.surf(q.x, q.y + .5, q.z) === null) dry++;
  }
  ok(!dry, 'nobody swims on dry land');
}

// calm company
{
  const l = three();
  avatar.held = '';
  spot = [-15, 0, 0];
  for (const u of l) u.trickT = 1e9;
  const t = until(() => mermaids.trust(home, session) >= 3, 1800);
  ok(t > 15 && t < 80, `after ${t} s of quiet company they are no longer shy`);
  ok(says.some(x => /not afraid/.test(x)), 'and he is told');
  avatar.held = 'sword';
  const T0 = mermaids.trust(home, session);
  T(60);
  ok(mermaids.trust(home, session) === T0, 'a sword in the hand makes no friends');
  avatar.held = '';
  harm.hurt(l[0].e, 4, { from: playerPosition, by: session, kind: 'sword' });
  T(2);
  ok(mermaids.trust(home, session) < 0 && l.every(u => !u.seat), 'a blow, and it is over: they all flee');
}
const swimmer = () => {
  spot = [-9, -1.1, 0];
  avatar.ground = false;
  T(2);
};

// splash
{
  const [u] = three();
  tame(7);
  avatar.held = 'torch_orange';
  spot = [-15.4, 0, 0];
  matter.setWet(session.e, 0);
  mermaids.job(u, 'splash', { s: session, step: 0 });
  if (u.seat) {
    u.seat.by = null;
    u.seat = null;
    at(u.e).x = X - 9;
    at(u.e).y = Y - 2;
  }
  const t = until(() => extinguished(items.byName.get('torch_orange'), components.wet.get(session.e)?.v ?? 0), 260);
  ok(t !== null && matter.wet(session.e) > 80, `a fin full of water: soaked, the torch is out (${t} s)`);
  const d = until(() => !extinguished(items.byName.get('torch_orange'), components.wet.get(session.e)?.v ?? 0), 900);
  ok(d !== null, `dry again, it burns again (${d} s)`);
}

// steal, and it comes back: caught, or by itself, or when she is struck, or when she is gone
{
  for (const [how, f] of [
      ['she is caught', u => {
        const q = at(u.e);
        spot = [q.x - X - .5, q.y - Y, q.z - Z - .5];
      }],
      ['he waits', () => {}],
      ['she is struck', u => harm.hurt(u.e, 2, { from: playerPosition, by: session, kind: 'arrow' })],
      ['she vanishes', u => ents.remove(u.e)]
    ]) {
    const [u, ...o] = three();
    for (const x of o) {
      x.trickT = 1e9;
    }
    tame(7);
    players.give(session, 'apple', 3 - (components.inventory.get(session.e).items.find(i => i.name === 'apple')?.count || 0));
    avatar.held = 'apple';
    swimmer();
    u.seat && (u.seat.by = null, u.seat = null, Object.assign(at(u.e), { x: X - 6, y: Y - 2.5, z: Z + 3 }));
    mermaids.job(u, 'steal', { s: session, step: 0 });
    const n = () => components.inventory.get(session.e).items.find(i => i.name === 'apple')?.count || 0;
    const t = until(() => components.robbed.has(session.e), 260);
    const gone = n();
    T(20);
    f(u);
    const b = until(() => !components.robbed.has(session.e), 900);
    ok(t !== null && gone === 2 && b !== null && n() === 3,
      `she snatches the apple (${t} s); ${how}: it is back (${b} s)`);
    spot = [-16, 0, 0];
    T(5);
  }
  avatar.held = '';
}

// the tug: down a little, up again, never when the breath is short
{
  const [u, ...o] = three();
  for (const x of o) x.trickT = 1e9;
  tame(7);
  swimmer();
  session.v.air = 100;
  let down = 0,
    up = 0;
  const real = session.send;
  session.send = (n, m) => {
    if (n === 'correct' && m.vy < -1) down++;
    if (n === 'correct' && m.vy > 3) up++;
    return real.call(session, n, m);
  };
  u.seat && (u.seat.by = null, u.seat = null, Object.assign(at(u.e), { x: X - 6, y: Y - 4, z: Z }));
  mermaids.job(u, 'tug', { s: session, step: 0 });
  const t = until(() => up > 0, 260);
  ok(t !== null && down >= 2 && down <= 6, `pulled down ${down} times, then let go`);
  session.send = real;
  u.trickT = 1e9;
  mermaids.job(u, 'tug', { s: session, step: 0 });
  for (let i = 0; i < 20; i++) {
    session.v.air = 50;
    T(1);
  }
  ok(u.job.k !== 'tug', 'not when he is short of breath');
  session.v.air = 100;
}

// a treasure for something from the land
{
  ok(TREASURE.every(t => items.byName.has(t[0])) && Object.keys(WANTS).every(n => items.byName.has(n)),
    'every wish and every treasure exists: ' + [...TREASURE.map(t => t[0]), ...Object.keys(WANTS)].filter(n => !
      items.byName.has(n)));
  let rare = 0;
  for (let i = 0; i < 400; i++)
    if (bring(1).item === 'gold_block') rare++;
  ok(!rare, 'the best ones only for the best gifts');
  const [u, ...o] = three();
  for (const x of o) x.trickT = 1e9;
  u.trickT = 1e9;
  spot = [-15.2, 0, 0];
  avatar.held = 'rose';
  stand();
  ev.emit('critterPet', u.e, session);
  const had = new Map(components.inventory.get(session.e).items.map(i => [i.name, i.count]));
  const t = until(() => components.treasure.size > 0, 900);
  ok(t !== null, `she dives and brings something up (${t} s)`);
  const g = until(() => components.treasure.size === 0, 200);
  const got = components.inventory.get(session.e).items.find(i => i.count > (had.get(i.name) || 0));
  ok(g !== null && !!got, `and he has it: ${got?.count} ${got?.name}`);
  ok(mermaids.trust(home, session) >= 3, 'she is not shy any more');
  avatar.held = '';
}

// the song
{
  const l = three();
  spot = [-20, 0, 10];
  T(2);
  const e = crit.add('raptor', X - 15, Y, Z + 3) ?? null,
    m = e !== null && crit.all.get(e);
  if (m) {
    components.critter.get(e).state = 6;
    m.chase = 9;
  }
  const g = crit.add('goblin', X - 17, Y, Z);
  T(2);
  const G = get('system:goblins').all.get(g);
  G.mode = 'fight';
  G.target = session;
  home.songT = 0;
  for (const u of l) u.act && mermaids.act(u, 0);
  const t = until(() => l.some(u => u.act === A.sing), 200);
  T(30);
  ok(t !== null && G.mode === 'idle', `they sing, and the goblin forgets its anger`);
  if (m) ok(components.critter.get(e).state !== 6, 'the raptor too');
  get('commands').run(session, 'troll forest angry');
  get('commands').run(session, 'mime angry');
  T(2);
  const tr = [...get('system:trolls').all.values()][0],
    mi = [...get('system:mimes').all.values()][0];
  for (const [q, x] of [
      [tr, -18],
      [mi, -17]
    ]) Object.assign(at(q.e), { x: X + x, y: Y, z: Z + 8 });
  tr.angry = 26;
  tr.target = session;
  mi.mode = 'cross';
  mi.target = session;
  T(30);
  ok(tr.angry <= 0, 'an angry troll calms down');
  ok(mi.mode !== 'cross', 'and a mime makes peace');
  const u = get('system:succubi').spawn(X - 16, Y, Z - 4, 0, 1);
  u.called = true;
  T(50);
  ok(u.mode === 'sit', 'even a succubus sits down and listens');
  clear();
}

// breath: not before there is none left
{
  three();
  tame(1);
  spot = [-8, -6, 6];
  T(2);
  session.v.hp = 10;
  session.v.out = 0;
  status.clear(session.e, 'safe');
  session.v.air = 30;
  const busy = () => [...mermaids.all.values()].some(x => x.job.k === 'save');
  T(100);
  ok(!busy() && session.v.air > 1 && session.v.air < 20, `with ${session.v.air.toFixed(0)} breath left nobody comes`);
  const z = until(() => session.v.air <= 0, 200);
  T(2);
  ok(z !== null && session.v.out <= 0 && mermaids.all.has(session.saver?.e), 'with none left somebody is on the way, and he holds on');
  const t = until(() => [...mermaids.all.values()].some(x => x.act === A.kiss), 300);
  ok(t !== null && session.v.out <= 0, `a mermaid is there in ${t} s`);
  const b = until(() => session.v.air >= 99, 80);
  ok(b !== null && session.v.hp === 10, `a kiss, and his lungs are full (${b} s); it heals nothing`);
  T(400);
  session.v.out = 0;
  status.clear(session.e, 'safe');
  session.v.air = .5;
  until(() => session.v.air <= 0, 60);
  ok(until(() => session.v.air >= 99 || session.v.out > 0, 300) !== null && session.v.out <= 0, 'and the next time again');
  T(400);
  {
    session.v.out = 0;
    status.clear(session.e, 'safe');
    session.v.air = .5;
    until(() => session.saver, 60);
    const u = session.saver;
    let k = 0;
    for (; u && k < 300 && session.v.out <= 0; k++) {
      Object.assign(at(u.e), { x: at(session.e).x + 20, z: at(session.e).z });
      T(1);
    }
    ok(u && session.v.out > 0 && Math.abs(k / 20 - 9) < .5,
      `held off by somebody she does not make it, and he drowns after ${(k / 20).toFixed(1)} s`);
    session.v.out = 0;
    components.plight.get(session.e).d = 0;
    session.v.air = 100;
  }
  T(100);
  mermaids.homes.forEach(H => relations.turn(ROCK(H), session.e, 'fears'));
  session.v.air = .5;
  status.clear(session.e, 'safe');
  ok(until(() => session.v.out > 0, 60) !== null, 'whoever has struck them drowns');
  session.v.out = 0;
  components.plight.get(session.e).d = 0;
  mermaids.homes.forEach(H => relations.forget(ROCK(H), session.e));
  for (const x of [...mermaids.all.values()]) ents.remove(x.e);
  home.who.clear();
  let lone = 0,
    dead = 0;
  for (let n = 0; n < 12 && !(lone && dead); n++) {
    session.v.out = 0;
    status.clear(session.e, 'safe');
    session.v.air = .5;
    components.plight.get(session.e).d = 0;
    until(() => session.v.out > 0 || mermaids.all.size, 40);
    if (mermaids.all.size) {
      lone++;
      for (const x of [...mermaids.all.values()]) ents.remove(x.e);
    } else dead++;
    T(10);
  }
  ok(lone > 0 && dead > 0, 'far from any rock one may come up out of the deep, now and then');
  session.v.out = 0;
  session.v.air = 100;
}

{
  const { S } = { S: get('terrain') };
  void S;
  ok(!says.some(t => /undefined|NaN/.test(t)), 'nothing silly was said');
}
end();
