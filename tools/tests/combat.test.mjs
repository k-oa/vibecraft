// The sword, animals that get hurt, fire on them, sky whales, new worlds (node tools/tests/combat.test.mjs).
import { arena, check, shared } from './kit.mjs';
import { MOVES, M, touches } from '../../vanilla/combat/shared.js';
import { newSeed } from '../../server/ServerApp.js';
const { ok, end } = check('combat');
const {
  server,
  get,
  cl: client,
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
  survival = get('system:survival');
get('system:structure').enabled = false;
get('system:weather').set('clear', true);
for (let i = -14; i <= 14; i++)
  for (let j = -14; j <= 14; j++) {
    world.set(X + i, Y - 1, Z + j, id('stone'));
    for (let y = 0; y < 5; y++) world.set(X + i, Y + y, Z + j, 0);
  }
const stand = () => Object.assign(playerPosition, { x: X + .5, y: Y, z: Z + .5 });
stand();
avatar.held = 'sword';
avatar.ground = true;
survival.on = false;
ticks(10);
for (const [e] of [...components.critter]) get('entities').remove(e);
const put = (n, dx, dz) => {
    const e = crit.add(n, X + .5 + dx, Y + .02, Z + .5 + dz, 0);
    crit.all.get(e).t = 99;
    return e;
  },
  hp = e => crit.all.get(e)?.hp,
  swing = (mv, ids, yaw = 0) => {
    client.send('swing', { move: mv, yaw });
    client.send('blow', { move: mv, n: 0, yaw, ids: Int32Array.from(ids) });
    ticks(1);
  };
ok(touches(MOVES[0], { x: 0, y: 0, z: 0 }, 0, { x: 0, y: 0, z: 2.4 }, .3, 1) && !touches(MOVES[0], { x: 0, y: 0, z: 0 }, 0, { x: 0, y: 0, z: -2 }, .3, 1) && !touches(MOVES[0], { x: 0, y: 0, z: 0 }, 0, { x: 0, y: 0, z: 5 }, .3, 1), 'a slash reaches ahead, not behind, not far');
{
  const e = put('sheep', 0, 2),
    h = hp(e),
    z0 = components.pos.get(e).z;
  swing(M.slash, [e]);
  ok(hp(e) < h - 2.4 && hp(e) > h - 3.6, `a slash hurts (${h} -> ${hp(e).toFixed(1)})`);
  ticks(8);
  ok(components.pos.get(e).z > z0 + .3, 'and pushes back');
  ok(components.fighter.get(session.e).energy > 0, 'and fills the blade');
  const e2 = put('sheep', 0, 9),
    h2 = hp(e2);
  swing(M.slash, [e2]);
  ok(hp(e2) === h2, 'the server refuses a hit from too far away');
  avatar.held = '';
  swing(M.slash, [e]);
  avatar.held = 'sword';
  const h3 = hp(e);
  client.send('blow', { move: M.finish, n: 0, yaw: 0, ids: Int32Array.from([e]) });
  ticks(1);
  ok(hp(e) === h3, 'and a blow without a swing');
  for (let i = 0; i < 6 && hp(e) > 0; i++) {
    Object.assign(components.pos.get(e), { x: X + .5, y: Y, z: Z + 2.5 });
    swing(M.finish, [e]);
    ticks(2);
  }
  ticks(20);
  ok(!components.critter.has(e) && client.fx('puff').some(m => m.id === e), 'at the end it is gone in a puff');
}

{
  const e = put('goblin', 0, 3),
    m = crit.all.get(e);
  components.fighter.get(session.e).energy = 40;
  swing(M.whirlwind, [e]);
  ok(m.hp === m.k.hp, 'no whirlwind without a full blade');
  components.fighter.get(session.e).energy = 100;
  swing(M.whirlwind, [e]);
  ok(m.hp < m.k.hp && components.fighter.get(session.e).energy === 0, 'a full one is spent on it');
  get('entities').remove(e);
}

{
  const e = put('goblin', 0, 2),
    m = crit.all.get(e),
    b = put('goblin', 0, -3),
    n = crit.all.get(b);
  m.hp = n.hp = 100;
  swing(M.chop, [e]);
  const top = 100 - m.hp;
  ok(top > 7 && top < 9, `a blow from above lands on the head (${top.toFixed(1)}, a slash does 3)`);
  const far = put('trike', 3.6, 0),
    z0 = {
      ...components.pos.get(b)
    },
    x0 = components.pos.get(far).x;
  client.send('swing', { move: M.slam, yaw: 0 });
  client.send('blow', {
    move: M.slam,
    n: 0,
    yaw: 0,
    ids: Int32Array.from([e, b, far])
  });
  ticks(12);
  ok(components.pos.get(b).z < z0.z - 1.5 && components.pos.get(far).x > x0 + .8,
    'the ground slam throws back what is behind, and heavy ones too');
  m.hp = 400;
  const q = components.pos.get(e);
  Object.assign(q, { x: X + .5, z: Z + 4 });
  components.fighter.get(session.e).energy = 100;
  client.send('swing', { move: M.whirlwind, yaw: 0 });
  let t = 0;
  const mv = MOVES[M.whirlwind],
    near = [];
  for (let i = 0; i < mv.hits.length; i++) {
    while (t < mv.hits[i]) {
      server.tick();
      t += .05;
    }
    client.send('blow', { move: M.whirlwind, n: i, yaw: 0, ids: Int32Array.from([e]) });
    server.tick();
    t += .05;
    near.push(Math.hypot(q.x - playerPosition.x, q.z - playerPosition.z));
  }
  ticks(8);
  ok(mv.hits.at(-1) > 3 && mv.dur < 4 && 400 - m.hp > 50,
    `the whirlwind turns for three seconds (${(400 - m.hp).toFixed(0)} damage to one)`);
  ok(Math.min(...near) < 3 && Math.hypot(q.x - playerPosition.x, q.z - playerPosition.z) > 3.2,
    `it drags them in and throws them out at the end (${Math.min(...near).toFixed(1)}, then ${Math.hypot(q.x - playerPosition.x, q.z - playerPosition.z).toFixed(1)})`
    );
  for (const o of [e, b, far]) get('entities').remove(o);
  components.fighter.get(session.e).energy = 0;
  let blows = 0;
  while (components.fighter.get(session.e).energy < 100 && blows < 99) {
    const d = put('goblin', 0, 2);
    swing(M.slash, [d]);
    get('entities').remove(d);
    blows++;
    ticks(3);
  }
  ok(blows >= 22 && blows <= 24, `${blows} hits fill the blade (it was 12)`);
}

{
  world.set(X, Y, Z + 2, id('tall_grass'));
  const e = [];
  swing(M.slash, e);
  ok(!world.id(X, Y, Z + 2), 'grass is mown');
}

{
  const e = put('deer', 4, 0),
    h = hp(e),
    g = components.pos.get(e);
  get('system:bow').shoot([playerPosition.x, Y + 1.2, playerPosition.z], [g.x, g.y + .8, g.z], 1);
  ticks(12);
  ok(hp(e) === undefined || hp(e) < h - 6, `an arrow hurts (${h} -> ${hp(e)?.toFixed(1)})`);
  ok(![...components.prefab.values()].some(q => q.name === 'arrow'), 'and stays in it');
}

{
  const e = put('chicken', 5, 5),
    q = components.pos.get(e),
    w = [Math.floor(q.x) + 1, Y, Math.floor(q.z)],
    h = hp(e);
  world.set(...w, id('wood'));
  get('system:fire').ignite(...w, 1);
  const m = crit.all.get(e);
  for (let i = 0; i < 40; i++) {
    server.tick();
    if (crit.all.has(e) && !components.burning.has(e)) Object.assign(q, { x: w[0] - .4, z: w[2] + .5 });
  }
  ok(!(m.hp >= h), `fire burns it (${h} -> ${m.hp})`);
  world.set(...w, 0);
  const f = put('salamander', -5, 5),
    hf = hp(f);
  ok(get('system:harm').hurt(f, 5, { kind: 'fire' }) === 0 && hp(f) === hf, 'a salamander does not mind');
}

{
  const e = put('rabbit', -4, -4);
  get('events').emit('explosion', X - 4, Y, Z - 5, 4.6);
  ticks(14);
  ok(!components.critter.has(e), 'an explosion kills what stands next to it');
}
survival.on = true;
status.clear(session.e, 'safe');
session.v.hp = 10;
{
  stand();
  avatar.held = 'sword';
  const e = put('goblin', 0, 1.6);
  crit.all.get(e).bite = 0;
  server.tick();
  {
    const goblins = get('system:goblins'),
      g = goblins.all.get(e);
    if (g) {
      goblins.hold(g, 0);
      goblins.rouse(g, session);
    }
  }
  let wound = false;
  for (let i = 0; i < 20 * 6 && session.v.hp >= 10; i++) {
    stand();
    server.tick();
    if (components.critter.get(e)?.state === 7) wound = true;
  }
  ok(wound && session.v.hp < 10, `a goblin winds up, then hits (${session.v.hp} half hearts left)`);
  session.v.hp = 10;
  let perfect = 0;
  for (let i = 0; i < 20 * 8 && !perfect; i++) {
    stand();
    const m = crit.all.get(e);
    if (components.critter.get(e).state === 7 && m.wind < .12) client.send('dodge', { side: 0 });
    server.tick();
    perfect = client.of('perfect').length;
  }
  ok(perfect === 1 && status.left(e, 'stunned') > 1,
  'dodged in the last moment: it is stunned, the flurry is open');
  const h = hp(e);
  for (let i = 0; i < 5; i++) {
    const q = components.pos.get(e) || playerPosition;
    swing(M.flurry, [e], Math.atan2(q.x - playerPosition.x, q.z - playerPosition.z));
    ticks(2);
  }
  ok(hp(e) < h - 10 || !hp(e), `five quick cuts (${h.toFixed(0)} -> ${(hp(e) || 0).toFixed(0)})`);
  for (let i = 0; i < 3; i++) get('system:harm').hurt(session.e, 4);
  ticks(2);
  ok(client.of('faint').some(m => m.kind === 5), 'without hearts you are knocked out');
  ticks(80);
  ok(session.v.hp === 10, 'and wake up whole');
}
ok(new Set(Array.from({ length: 50 }, newSeed)).size === 50, 'every start gets its own seed');
const S = await shared(),
  T = S.terrain;
{
  let roof = 0,
    hi = 0,
    cliff = 0;
  for (let x = -4000; x < 4000; x += 40)
    for (let z = -4000; z < 4000; z += 40) {
      const h = T.height(x, z);
      hi = Math.max(hi, h);
      if (T.roofAt(x, z)) roof++;
      if (Math.abs(h - T.height(x + 6, z)) > 14) cliff++;
    }
  ok(hi > 195 && cliff > 40 && roof === 0,
    `the land is tall (${hi}) and steep (${cliff} cliffs), and nothing floats (worldgen.json relief.sky is off: ${roof} of 40000)`
    );
}
ok(S.registry.tileFlags[S.registry.faceTile[S.registry.id('crystal_violet') * 6]] & 8 && !(S.registry.tileFlags[S.registry.faceTile[S.registry.id('dirt') * 6]] & 8), 'crystals shine, dirt does not');
ok(!S.registry.flows[S.registry.id('sand')] && S.registry.isOpaqueCube(S.registry.id('sand')),
  'sand is an ordinary cube for now');
end();
