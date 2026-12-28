// Trolls: the command, blows and how to avoid them, being climbed on, friends, stone by day (node tools/tests/trolls.test.mjs).
import { arena, check } from './kit.mjs';
import { ACT, KINDS, MOOD, TEMPER, SPOTS, WRIGGLE } from '../../vanilla/trolls/shared.js';
const { ok, end } = check('troll');
const {
  server,
  k,
  get,
  cl: client,
  c: components,
  world,
  reg: registry,
  id,
  ticks,
  s: session,
  p: playerPosition,
  a,
  X,
  Y,
  Z,
  status,
} = await arena({ bare: true });
const crit = get('system:critters'),
  harm = get('system:harm'),
  survival = get('system:survival'),
  trolls = get('system:trolls');
get('system:structure').enabled = false;
get('system:weather').set('clear', true);
for (let i = -26; i <= 26; i++)
  for (let j = -26; j <= 26; j++) {
    world.set(X + i, Y - 1, Z + j, id('stone'));
    for (let y = 0; y < 7; y++) world.set(X + i, Y + y, Z + j, 0);
  }
const stand = (dx = 0, dz = 0, dy = 0, ground = true) => {
    Object.assign(playerPosition, { x: X + .5 + dx, y: Y + dy, z: Z + .5 + dz });
    a.ground = ground;
    Object.assign(session.v, { out: 0, hp: 10, exp: 0, calm: 0, burn: 0 });
    status.clear(session.e, 'safe');
  },
  clear = () => {
    for (const [e] of [...components.critter]) get('entities').remove(e);
  };
const cmd = line => get('commands').run(session, line),
  one = () => [...trolls.all.values()][0],
  at = u => {
    const h = (u * 24 + 12) % 24;
    cmd(`/time ${Math.floor(h)}:${Math.floor(h % 1 * 60)}`);
  };
const make = (dz, o) => {
  clear();
  const e = crit.add('troll', X + .5, Y + .02, Z + .5 + dz);
  trolls.adopt(e, {
    temper: 0,
    ...o
  });
  const t = trolls.all.get(e);
  components.critter.get(e).yaw = t.m.yaw = dz > 0 ? Math.PI : 0;
  return t;
};
survival.on = true;
at(.0);
a.yaw = 0;
stand();
clear();
cmd('/troll frost');
ticks(2);
ok(trolls.all.size === 1 && KINDS[components.troll.get(one().e).look % 3] === 'frost' && Math.hypot(components.pos.get(one().e).x - playerPosition.x, components.pos.get(one().e).z - playerPosition.z) > 3.5, '/troll frost puts a frost troll in front of the player');
let err = '';
try {
  cmd('/troll nonsense');
} catch (e) {
  err = String(e.message || e);
}
ticks(1);
ok(trolls.all.size === 1, 'a wrong word makes none');
clear();
crit.add('troll', X + 4, Y + .1, Z + 4);
ticks(2);
ok(trolls.all.size === 1, '/critter troll gets a mind too');


// it walks about, does small things, leaves people alone
{
  const t = make(8, {});
  const seen = new Set();
  let far = 0;
  for (let i = 0; i < 20 * 320; i++) {
    stand(-22, -22);
    server.tick();
    if (!components.troll.has(t.e)) break;
    seen.add(components.troll.get(t.e).act);
    far = Math.max(far, Math.hypot(components.pos.get(t.e).x - t.home.x, components.pos.get(t.e).z - t.home.z));
  }
  ok(seen.size > 4 && far > 3, `left alone it strolls and does ${seen.size - 1} different things`);
  ok(components.pos.get(t.e).y > Y - .1 && trolls.all.has(t.e), 'and does not fall off the edge');
}

// steps: a big body walks up a block
{
  const t = make(0, {});
  for (let i = -4; i <= 4; i++)
    for (let j = 4; j < 9; j++) world.set(X + i, Y, Z + j, id('stone'));
  t.friend = session;
  components.troll.get(t.e).mood = MOOD.friend;
  let top = 0;
  for (let i = 0; i < 20 * 12; i++) {
    stand(0, 20);
    server.tick();
    top = Math.max(top, components.pos.get(t.e).y - Y);
  }
  ok(top > .9 && components.pos.get(t.e).z > Z + 9, 'a friend follows, over a step in the way');
  for (let i = -4; i <= 4; i++)
    for (let j = 4; j < 9; j++) world.set(X + i, Y, Z + j, 0);
}

// angry after a blow; each attack hurts, and can be avoided
{
  const t = make(3, {});
  stand();
  harm.hurt(t.e, 5, { from: playerPosition, by: session, kind: 'sword', kb: 5 });
  ok(t.angry > 0 && components.troll.get(t.e).act === ACT.roar, 'a blow makes it roar');
  const did = new Set();
  let hurt = 0;
  for (let i = 0; i < 20 * 40; i++) {
    const o = components.pos.get(t.e);
    Object.assign(playerPosition, { x: o.x, y: Y, z: o.z - 3 });
    a.ground = true;
    session.v.hp = 10;
    session.v.out = 0;
    status.clear(session.e, 'safe');
    server.tick();
    did.add(components.troll.get(t.e).act);
    if (session.v.hp < 10) hurt++;
  }
  ok(hurt > 2 && [ACT.stomp, ACT.smash, ACT.sweep, ACT.grab].filter(x => did.has(x)).length >= 2,
    `it fights with ${[...did].filter(x => x >= ACT.stomp).length} attacks (hit ${hurt} times in 40 s)`);
  const blow = (act, ground, dx, dz) => {
    const t = make(0, {});
    components.critter.get(t.e).yaw = t.m.yaw = 0;
    trolls.act(t, act);
    stand(dx, dz, ground ? 0 : 1, ground);
    for (let i = 0; i < 26; i++) {
      stand(dx, dz, ground ? 0 : 1, ground);
      server.tick();
      if (t.hit) break;
    }
    return 10 - session.v.hp;
  };
  ok(blow(ACT.stomp, true, 0, 3.4) > 0 && blow(ACT.stomp, false, 0, 3.4) === 0,
    'a stomp hurts whoever stands, not who jumps');
  ok(blow(ACT.smash, true, 0, 3) > 0 && blow(ACT.smash, true, 0, -3) === 0, 'the club hits in front, not behind');
}

// climbing on: it takes a while, then it shakes and slaps
{
  const t = make(3, {}),
    on = () => {
      const o = components.pos.get(t.e);
      Object.assign(playerPosition, { x: o.x, y: o.y + 3.4, z: o.z - .5 });
      a.ground = true;
      session.v.hp = 10;
      session.v.out = 0;
      status.clear(session.e, 'safe');
    };
  on();
  client.send('troll_ride', { id: t.e, on: true });
  ticks(1);
  on();
  ok(t.riders.size === 1, 'it knows who sits on it');
  const seen = [];
  let first = 0;
  for (let i = 0; i < 20 * 45; i++) {
    on();
    server.tick();
    const x = components.troll.get(t.e).act;
    if (x && seen[seen.length - 1] !== x) {
      seen.push(x);
      if ((x === ACT.shake || x === ACT.swat) && !first) first = i / 20;
    }
  }
  ok(seen.includes(ACT.puzzled) && first > 3,
    `it notices slowly (tries to get rid of you after ${first.toFixed(1)} s)`);
  ok(seen.includes(ACT.shake) && seen.includes(ACT.swat), 'then it shakes, and slaps');
  ok(client.of('troll_off').length > 0, 'the slap throws off who stays in one place');
  const n = client.of('troll_off').length;
  t.act = 0;
  trolls.act(t, 0);
  t.mark = { s: session, x: 0, y: 0, z: 0 };
  trolls.act(t, ACT.swat);
  t.mark = { s: session, x: 3, y: 3.4, z: 0 };
  for (let i = 0; i < 30; i++) {
    on();
    server.tick();
  }
  ok(client.of('troll_off').length === n, 'not who has moved on');
  client.send('troll_ride', { id: t.e, on: false });
  ticks(2);
  ok(!t.riders.size, 'and it knows when you are gone');
}

// an apple
{
  const t = make(2.6, { temper: TEMPER.playful });
  stand();
  ticks(1);
  get('system:players').give(session, 'apple', 2);
  a.held = 'throw';
  client.send('interact', { id: t.e });
  ticks(2);
  ok(t.friend === session && components.troll.get(t.e).mood === MOOD.friend, 'an apple makes a playful one a friend');
  a.held = '';
  const o = components.pos.get(t.e);
  Object.assign(playerPosition, { x: o.x, y: o.y + 3.4, z: o.z });
  client.send('troll_ride', { id: t.e, on: true });
  let shook = false;
  for (let i = 0; i < 20 * 30; i++) {
    Object.assign(playerPosition, { x: o.x, y: o.y + 3.4, z: o.z });
    server.tick();
    if ([ACT.shake, ACT.swat].includes(components.troll.get(t.e).act)) shook = true;
  }
  ok(!shook, 'which carries you without complaint');
}

// the sun
{
  at(.05);
  const t = make(6, { wild: true });
  stand();
  ticks(20 * 6);
  ok(components.troll.get(t.e).act === ACT.stone, 'daylight turns a wild one to stone');
  const hp = t.m.hp;
  harm.hurt(t.e, 50, { from: playerPosition, by: session, kind: 'sword' });
  ok(t.m.hp === hp, 'stone cannot be hurt');
  at(.5);
  stand();
  ticks(20 * 9);
  ok(components.troll.get(t.e).act !== ACT.stone && !status.has(t.e, 'safe'), 'at night it wakes up');
  at(.05);
  const u = make(6, {});
  ticks(20 * 6);
  ok(components.troll.get(u.e).act !== ACT.stone, 'the one from the command stays awake');
}

{
  const t = make(4, {});
  stand();
  harm.hurt(t.e, 999, { from: playerPosition, by: session, kind: 'sword' });
  ticks(40);
  ok(components.critter.has(t.e) && components.critter.get(t.e).state === 8, 'struck down it falls slowly');
  ticks(60);
  ok(!components.critter.has(t.e) && !trolls.all.size, 'and is gone');
}

// moods
{
  const apple = t => {
      get('system:players').give(session, 'apple', 1);
      a.held = 'apple';
      client.send('interact', { id: t.e });
      ticks(1);
      a.held = '';
    },
    tp = t => components.troll.get(t.e).temper,
    run = (t, secs, f) => {
      for (let i = 0; i < secs * 20; i++) {
        f && f(i);
        server.tick();
        if (!trolls.all.has(t.e)) return;
      }
    };
  let t = make(2.6, {});
  stand();
  ticks(1);
  apple(t);
  ok(!t.friend && components.troll.get(t.e).mood !== MOOD.friend, 'a neutral one takes the apple but is nobody\'s friend');
  const on = up => {
    const o = components.pos.get(t.e);
    Object.assign(playerPosition, { x: o.x, y: o.y + 3.4, z: o.z - .4 });
    client.send('troll_ride', { id: t.e, on: up });
    ticks(1);
  };
  t = make(3, {});
  stand();
  on(true);
  run(t, 2);
  ok(t.angry <= 0, 'climbing on a neutral one once: it only wonders');
  client.send('troll_ride', { id: t.e, on: false });
  ticks(4);
  on(true);
  run(t, 1);
  ok(t.angry <= 0, 'slipping and catching hold at once is not a second time');
  client.send('troll_ride', { id: t.e, on: false });
  stand(-20);
  run(t, 3);
  on(true);
  run(t, 1.5);
  ok(t.angry > 0, 'the second time makes it angry');
  t = make(3, { temper: TEMPER.playful });
  stand();
  const acts = new Set();
  run(t, 120, () => {
    stand();
    acts.add(components.troll.get(t.e).act);
  });
  ok(acts.has(ACT.dance) && acts.has(ACT.wave) && !acts.has(ACT.stomp), 'a playful one waves and dances');
  let bad2 = false;
  for (let i = 0; i < 3; i++) {
    on(true);
    run(t, 4, () => {
      if ([ACT.shake, ACT.swat].includes(t.act)) bad2 = true;
    });
    client.send('troll_ride', { id: t.e, on: false });
    run(t, 2);
  }
  ok(!bad2 && t.angry <= 0, 'and may be climbed as often as one likes');
  // hungry: sees you, comes, grabs, eats
  const n = client.of('faint').length;
  t = make(16, { temper: TEMPER.hungry });
  stand();
  let held = 0;
  const t0 = t.t;
  run(t, 40, () => {
    if (!t.held && session.v.out <= 0) stand();
    if (t.held) held++;
    if (client.of('faint').length > n) t.done = true;
    return;
  });
  ok(held > 40 && client.of('faint').length > n && client.of('faint').at(-1).kind === 8,
    'a hungry one comes, grabs and eats you');
  ok(tp(t) === TEMPER.neutral, 'and is not hungry afterwards');
  void t0;
  t = make(3, { temper: TEMPER.hungry });
  stand();
  session.v.out = 0;
  trolls.take(t, session);
  ok(components.troll.get(t.e).held === session.e && t.act === ACT.eat, 'in its hand');
  const m = client.of('troll_off').length;
  for (let i = 0; i < 24 && t.held; i++) {
    client.send('troll_wriggle', { n: 1 });
    ticks(2);
  }
  ok(!t.held && client.of('troll_off').length === m + 1 && session.v.hp > 0, 'wriggling gets you out');
  t = make(3, { temper: TEMPER.hungry });
  for (let i = 0; i < 3; i++) {
    stand();
    t.act = 0;
    trolls.act(t, 0);
    apple(t);
    run(t, 3.4, () => stand(-24, -24, 0));
  }
  ok(tp(t) === TEMPER.neutral, 'three apples fill it');
  t = make(3, { temper: TEMPER.hungry });
  stand(-25, -25);
  status.apply(session.e, 'safe', { secs: 99 });
  components.abilities.get(session.e).fly = true;
  components.critter.get(t.e).yaw = t.m.yaw = 0;
  const g = crit.add('sheep', X + .5, Y + .1, Z + 9.5);
  run(t, 25, () => {
    status.apply(session.e, 'safe', { secs: 99 });
  });
  ok(!components.critter.has(g) && tp(t) === TEMPER.neutral, 'with nobody else about it eats a sheep');
  components.abilities.get(session.e).fly = false;
}

// fighting something big
{
  let t = make(3, {});
  stand();
  const h0 = t.m.hp;
  harm.hurt(t.e, 10, { from: playerPosition, by: session, kind: 'sword' });
  ok(h0 - t.m.hp < 5, 'its hide takes little from the ground');
  for (let i = 0; i < 9 && t.act !== ACT.topple; i++) harm.hurt(t.e, 10, { from: playerPosition, by: session, kind: 'sword' });
  ok(t.act === ACT.topple, 'but blows on the legs bring it down');
  t = make(3, {});
  const o = components.pos.get(t.e);
  stand();
  Object.assign(playerPosition, { x: o.x, y: o.y + 3, z: o.z });
  a.held = 'sword';
  const stab = (k, spot) => {
    const h = t.m.hp;
    t.stabT = 0;
    client.send('troll_stab', { id: t.e, k, spot });
    ticks(1);
    return h - t.m.hp;
  };
  ok(stab(1, 1) === 0, 'no stabbing without being on it');
  client.send('troll_ride', { id: t.e, on: true });
  ticks(1);
  const sp = components.troll.get(t.e).spot,
    plain = stab(1, 0),
    weak = stab(1, sp);
  ok(plain > 14 && weak > plain * 2,
    `a full stab does ${plain.toFixed(0)}, in the glowing place ${weak.toFixed(0)}`);
  ok(components.troll.get(t.e).spot !== sp && components.troll.get(t.e).spot >= 1 && components.troll.get(t.e).spot <= SPOTS && t.act === ACT.shake, 'which then moves, and it shakes itself');
  a.held = '';
  client.send('troll_ride', { id: t.e, on: false });
  // out of reach on a pillar: boulders
  t = make(10, {});
  for (let y = 0; y < 6; y++) world.set(X, Y + y, Z, id('stone'));
  stand(0, 0, 6);
  trolls.anger(t, session);
  let hit = 0;
  for (let i = 0; i < 20 * 25; i++) {
    stand(0, 0, 6);
    t.angry = 20;
    server.tick();
    if (session.v.hp < 10) hit++;
  }
  ok(client.of('troll_rock').length > 1 && hit > 0,
    `out of reach it throws boulders (${client.of('troll_rock').length}, ${hit} hits)`);
  for (let y = 0; y < 6; y++) world.set(X, Y + y, Z, 0);
}

// finding a way with a body three blocks wide
{
  const go = (build, secs = 30) => {
    const cells = build();
    for (const [x, y, z, n] of cells) world.set(X + x, Y + y, Z + z, id(n));
    const t = make(-9, { temper: TEMPER.playful });
    t.friend = session;
    components.troll.get(t.e).mood = MOOD.friend;
    let sec = 0,
      stuck = 0;
    for (let i = 0; i < secs * 20; i++) {
      stand(0, 12);
      server.tick();
      const o = components.pos.get(t.e);
      if (Math.hypot(o.x - playerPosition.x, o.z - playerPosition.z) < 5.5) {
        sec = i / 20;
        break;
      }
    }
    const left = cells.filter(([x, y, z, n]) => world.id(X + x, Y + y, Z + z) === id(n)).length;
    for (const [x, y, z] of cells) world.set(X + x, Y + y, Z + z, 0);
    return { sec, left, n: cells.length, stuck };
  };
  const wall = (gaps, n = 'stone', H = 5) => () => {
    const l = [];
    for (let x = -20; x <= 20; x++)
      if (!gaps.some(([a, b]) => x >= a && x <= b))
        for (let y = 0; y < H; y++) l.push([x, y, 1, n]);
    return l;
  };
  let r = go(wall([
    [-1, 0],
    [9, 12]
  ]));
  ok(r.sec > 0, `past a gap of two blocks, which is too narrow, to a wide one (${r.sec} s)`);
  r = go(() => {
    const l = wall([
      [14, 17]
    ])();
    for (let z = -6; z < 1; z++)
      for (let y = 0; y < 5; y++) {
        l.push([6, y, z, 'stone']);
      }
    return l;
  }, 40);
  ok(r.sec > 0, `out of a dead end and round a corner (${r.sec} s)`);
  r = go(wall([], 'leaves'));
  ok(r.sec > 0 && r.sec < 16 && r.left < r.n - 8, `straight through leaves, which are gone after it (${r.sec} s)`);
  r = go(() => {
    const l = [];
    for (let x = -20; x <= 20; x += 5)
      for (let z = -5; z <= 7; z += 4)
        for (let y = 0; y < 5; y++) l.push([x + (z & 7 ? 2 : 0), y, z, 'wood']);
    return l;
  }, 40);
  ok(r.sec > 0, `through a wood of trunks (${r.sec} s)`);
  r = go(() => {
    const l = [];
    for (let x = -20; x <= 20; x++)
      for (let i = 0; i < 4; i++)
        for (let y = 0; y <= i; y++) {
          l.push([x, y, -4 + i * 2, 'stone'], [x, y, -3 + i * 2, 'stone']);
        }
    return l;
  }, 40);
  ok(r.sec > 0, `up steps and down on the other side (${r.sec} s)`);
  const tm = performance.now();
  for (let i = 0; i < 20; i++) trolls.walker.find({ x: X + .5, y: Y, z: Z + .5 }, { x: X + 300, y: Y, z: Z }, 2);
  console.log('     a hopeless search takes', ((performance.now() - tm) / 20).toFixed(1), 'ms');
}
end();
