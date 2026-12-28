// Belts and hand cranks: what they turn and carry, how they are put up and taken down, in the world and on machines (node tools/tests/belts.test.mjs)
import { arena, check } from './kit.mjs';
import {
  beltState,
  beltBetween,
  beltBoxes,
  beltTop,
  beltWay,
  lineDir,
  turnBelt,
  partOf,
  PART,
  RADIUS
} from '../../shared/world/belts.js';
import { mesh, crankOn, turnRotor, AXLE } from '../../shared/world/rotors.js';
import { resolvePlacement } from '../../shared/world/placement.js';
import { key, kx, ky, kz } from '../../vanilla/physics/cells.js';
const { ok, end } = check('belt');
const all = [];
for (let a = 0; a < 3; a++)
  for (let l = 0; l < (a ? 4 : 2); l++)
    for (let p = 0; p < 4; p++) all.push(beltState(a, l, p));
// ---- the rules
{
  const no = () => false,
    B = (a, b, x) => beltBetween(a, b, x, no, 20),
    f = l => Array.isArray(l) ? l.map(q => q.at.join()).join(' ') : l;
  ok(f(B([0, 0, 0], [3, 0, 0], 2)) === '0,0,0 1,0,0 2,0,0 3,0,0' && f(B([0, 0, 0], [-2, 2, 0], 2)) ===
    '-2,2,0 -1,1,0 0,0,0' && f(B([0, 0, 0], [0, 3, 0], 2)).startsWith('0,0,0 0,1,0') && f(B([0, 0, 0], [0, 0, 2],
      0)) === '0,0,0 0,0,1 0,0,2', 'level, sloping, upright and lying on its side');
  ok([B([0, 0, 0], [3, 1, 0], 2), B([0, 0, 0], [0, 0, 3], 2), B([0, 0, 0], [20, 0, 0], 2), B([0, 0, 0], [2, 0, 2],
    0), B([0, 0, 0], [0, 0, 0], 2)].every(q => typeof q === 'string') && Array.isArray(B([0, 0, 0], [19, 0, 0],
    2)), 'nothing else, and at most 20 blocks');
  ok(all.every(s => {
    const d = lineDir(s),
      back = d.map(v => -v || 0),
      l = beltState(s % 3, (s / 3 | 0) % 4, PART.MIDDLE);
    return mesh('belt', l, 'belt', l, d)?.s === 1 && mesh('belt', l, 'belt', l, back)?.s === 1 && !mesh(
      'belt', beltState(s % 3, (s / 3 | 0) % 4, PART.END), 'belt', l, d);
  }), 'its cells turn together, but not past its end');
  ok(all.every(s => {
    const w = beltWay(s),
      a = AXLE[s].a,
      d = lineDir(s);
    return Math.abs(Math.hypot(w.x, w.y, w.z) - 1) < 1e-9 && Math.abs(w.x * a[0] + w.y * a[1] + w.z * a[2]) <
      1e-9 && Math.abs(Math.abs(w.x * d[0] + w.y * d[1] + w.z * d[2]) - Math.hypot(...d)) < 1e-9;
  }), 'the band runs along the belt');
  const quarter = d => [d[2], d[1], -d[0] || 0];
  ok(all.every(s => {
    let q = s;
    for (let i = 0; i < 4; i++) q = turnBelt(q, quarter);
    return q === s && partOf(turnBelt(s, quarter)) % 4 >= 0;
  }) && [0, 1, 2, 3, 4, 5].every(s => {
    let q = s;
    for (let i = 0; i < 4; i++) q = turnRotor('crank', q, quarter);
    return q === s;
  }), 'four quarter turns bring belts and cranks back');
  let gap = 0;
  for (const a of [1, 2])
    for (const l of [2, 3]) {
      const s = beltState(a, l, PART.MIDDLE),
        d = lineDir(s),
        h = d[0] ? 0 : 2,
        up = d[1] * d[h],
        at = t => beltTop(s, a === 1 ? .5 : t, a === 1 ? t : .5);
      gap = Math.max(gap, Math.abs(at(up > 0 ? .9999 : .0001) - 1 - at(up > 0 ? .0001 : .9999)));
    }
  ok(gap < .01, 'a slope goes on without a step from cell to cell');
  ok(all.every(s => beltBoxes(s).length && beltBoxes(s).every(b => b[0] >= 0 && b[1] >= 0 && b[2] >= 0 && b[3] <=
    1 && b[5] <= 1 && b[4] < 1.5 && b[3] > b[0] && b[4] > b[1])), 'all have boxes');
}

// ---- on the server
const {
  server,
  k,
  get,
  cl: client,
  c: components,
  world,
  reg: registry,
  items,
  id,
  ticks,
  s,
  p,
  a,
  X,
  Y,
  Z,
  st: structure,
  ph: physicsWorld,
  ents: entities,
  floor
} = await arena();
const rot = get('system:rotation'),
  R = get('rules').rotation,
  L = get('cellStates').layer('charge'),
  W = get('liquids').WATER;
const b = (x, y, z, n, q = 0) => world.set(X + x, Y + y, Z + z, n ? id(n) : 0, q),
  sp = (x, y, z) => rot.speed(X + x, Y + y, Z + z),
  at = (x, y, z) => world.id(X + x, Y + y, Z + z),
  near = (a, q, e = .02) => Math.abs(a - q) <= e * Math.max(1, Math.abs(q));
const clear = () => floor({ h: 12 });
const hit = (x, y, z) => ({
    x: X + x,
    y: Y + y,
    z: Z + z,
    face: 2,
    px: X + x + .5,
    py: Y + y + 1,
    pz: Z + z + .5,
    prev: [X + x, Y + y + 1, Z + z],
    sub: 0
  }),
  use = (item, x, y, z) => {
    client.send('action', {
      item: items.get(item).id,
      hit: hit(x, y, z),
      power: 1
    });
    ticks(1);
  },
  said = [];
{
  const say = s.say.bind(s);
  s.say = t => {
    said.push(t);
    say(t);
  };
}
const strap = (a, b2) => {
    use('belt', ...a);
    use('belt', ...b2);
    ticks(2);
  },
  n = (l, name) => l.filter(q => at(...q) === id(name)).length,
  line = (x0, x1, y, z) => Array.from({ length: x1 - x0 + 1 }, (_, i) => [x0 + i, y, z]);
/** hold a hand crank at (x, y, z) */
const crank = (x, y, z, back = false) => {
    Object.assign(p, { x: X + x + .5, y: Y + y - 1, z: Z + z + 2 });
    client.send('use_block', { on: true, back, e: 0, x: X + x, y: Y + y, z: Z + z });
  },
  away = () => {
    Object.assign(p, { x: X - 12, y: Y, z: Z - 12 });
  };
s.creative = true;
{
  clear();
  b(0, 1, 0, 'shaft', 2);
  b(0, 1, 1, 'hand_crank', crankOn([0, 0, -1]));
  ticks(20);
  ok(sp(0, 1, 0) === 0, 'a hand crank stands still by itself');
  crank(0, 1, 1);
  ticks(60);
  const w = sp(0, 1, 0);
  ok(w < -2.8 && w > -4, `held it turns the shaft, clockwise as one sees it (${w.toFixed(2)})`);
  crank(0, 1, 1, true);
  ticks(60);
  ok(near(sp(0, 1, 0), -w), 'crouching: the other way round');
  away();
  ticks(140);
  ok(sp(0, 1, 0) === 0, 'who walks away lets go, and it runs down');
  b(0, 1, -1, 'generator');
  crank(0, 1, 1);
  ticks(80);
  const g = sp(0, 1, -1);
  ok(Math.abs(g) > 1.5 && Math.abs(g) < Math.abs(w), `it drives a generator, with more effort (${g.toFixed(2)})`);
  client.send('use_block', { on: false, back: false, e: 0, x: 0, y: 0, z: 0 });
  ticks(40);
  ok(sp(0, 1, 0) === 0, 'let go of, it stops');
}
/** a belt from (-6, y0) to (x1, y1) at z = 0 with a crank on its first shaft */
const drive = (x1, y0, y1) => {
  clear();
  b(-6, y0, 0, 'shaft', 2);
  b(x1, y1, 0, 'shaft', 2);
  for (const [x, y] of [
      [-6, y0],
      [x1, y1]
    ])
    for (let i = 0; i <= y; i++) b(x, i, -1, 'stone');
  b(-6, y0, 1, 'hand_crank', crankOn([0, 0, -1]));
  strap([-6, y0, 0], [x1, y1, 0]);
};
{
  drive(6, 1, 1);
  const L = line(-6, 6, 1, 0);
  ok(n(L, 'belt') === 13, `a belt between two shafts (${n(L, 'belt')} blocks)`);
  crank(-6, 1, 1);
  ticks(60);
  const w = sp(-6, 1, 0);
  ok(Math.abs(w) > 2.5 && near(sp(6, 1, 0), w) && near(sp(0, 1, 0), w),
    `both ends turn the same way at the same speed (${w.toFixed(2)}, ${sp(6, 1, 0).toFixed(2)})`);
  b(6, 1, 1, 'shaft', 2);
  b(0, 1, 1, 'shaft', 2);
  ticks(30);
  ok(near(sp(6, 1, 1), w) && sp(0, 1, 1) === 0, 'a shaft at its end is turned, one beside its middle is not');
  const access = {
      cell: (x, y, z) => world.cell(x, y, z),
      id: (x, y, z) => world.id(x, y, z)
    },
    r = resolvePlacement(registry, access, hit(0, 1, 0), id('shaft'), { x: 0, z: 1 });
  if (r) world.set(r.x, r.y, r.z, r.id, r.state);
  ticks(30);
  ok(r?.id === id('belt') && at(0, 1, 0) === id('belt') && near(sp(0, 1, 1), w),
    'a shaft put into its middle becomes an axle: now it is');
  structure.enabled = true;
  for (const [x, y, z] of L) world.set(X + x, Y + y - 1, Z + z, 0);
  ticks(80);
  ok(n(L, 'belt') === 13, 'it hangs between its shafts, 13 blocks long');
  structure.enabled = false;
  b(3, 1, 0, 0);
  ticks(3);
  ok(n(L, 'belt') === 0 && at(-6, 1, 0) === id('shaft') && at(0, 1, 0) === id('shaft') && at(6, 1, 0) === id(
    'shaft') && at(-3, 1, 0) === 0, 'broken anywhere it is gone, the shafts stay');
}

{
  clear();
  b(0, 1, 0, 'shaft', 2);
  b(4, 1, 0, 'shaft', 1);
  strap([0, 1, 0], [4, 1, 0]);
  ok(at(1, 1, 0) === 0 && /same way/.test(said.at(-1)), 'not between shafts that lie differently');
  b(4, 1, 0, 'shaft', 2);
  b(2, 1, 0, 'stone');
  use('belt', 4, 1, 0);
  ok(at(1, 1, 0) === 0 && /in the way/.test(said.at(-1)), 'nor through a block');
  b(2, 1, 0, 'shaft', 2);
  use('belt', 4, 1, 0);
  ok(at(1, 1, 0) === id('belt') && partOf(world.state(X + 2, Y + 1, Z)) === PART.PULLEY,
    'over a shaft in between, which it takes in');
}

{
  clear();
  b(0, 1, 0, 'shaft', 2);
  b(4, 5, 0, 'shaft', 2);
  b(4, 9, 0, 'shaft', 2);
  b(0, 1, 1, 'hand_crank', crankOn([0, 0, -1]));
  strap([0, 1, 0], [4, 5, 0]);
  b(4, 5, 1, 'shaft', 2);
  b(4, 9, 1, 'shaft', 2);
  strap([4, 5, 1], [4, 9, 1]);
  crank(0, 1, 1);
  ticks(60);
  const w = sp(0, 1, 0);
  ok(Math.abs(w) > 2 && near(sp(4, 5, 0), w) && near(sp(4, 9, 0), w), 'up a slope and straight up');
  clear();
  b(0, 1, 0, 'shaft', 0);
  b(5, 1, 0, 'shaft', 0);
  b(0, 2, 0, 'hand_crank', crankOn([0, -1, 0]));
  strap([0, 1, 0], [5, 1, 0]);
  crank(0, 2, 0);
  ticks(60);
  ok(Math.abs(sp(0, 1, 0)) > 2 && near(sp(5, 1, 0), sp(0, 1, 0)), 'and lying on its side');
}

// a crossed drive: a belt wants both the same way, two cogs the opposite
{
  clear();
  b(0, 1, 0, 'shaft', 2);
  b(1, 1, 0, 'shaft', 2);
  b(0, 1, 1, 'cog', 2);
  b(1, 1, 1, 'cog', 2);
  b(0, 1, 2, 'hand_crank', crankOn([0, 0, -1]));
  strap([0, 1, 0], [1, 1, 0]);
  ok(at(0, 1, 0) === id('belt'), 'a belt of two blocks');
  crank(0, 1, 2);
  ticks(12);
  ok(at(0, 1, 1) && at(1, 1, 1) && [at(0, 1, 0), at(1, 1, 0)].filter(v => v === id('belt')).length === 0,
    'against a pair of cogs it breaks, the cogs stay');
}
// ---- what lies on it
const speed = () => Math.abs(sp(-6, 1, 0)) * get('rules').belts.radius,
  turn = way => {
    crank(-6, 1, 1, way < 0);
    ticks(40);
    return sp(-6, 1, 0) * beltWay(world.state(X, Y + 1, Z)).x;
  };
{
  drive(6, 1, 1);
  let v = turn(1);
  if (v < 0) v = turn(-1);
  ok(v > 0, 'it runs towards +x');
  const apple = entities.spawn('apple', { x: X - 3, y: Y + 2.4, z: Z + .5 }),
    x0 = X - 3;
  ticks(60);
  const a = components.pos.get(apple),
    vx = (a.x - x0) / 3;
  ok(a && a.y > Y + 1.7 && vx > speed() * .75 && vx < speed() * 1.15,
    `an apple rides on it (${vx.toFixed(2)} of ${speed().toFixed(2)} blocks/s)`);
  ticks(160);
  ok(components.pos.get(apple).x > X + 6 && components.pos.get(apple).y < Y + 1, 'and falls off at its end');
  const crit = get('system:critters'),
    e = crit.add('sheep', X - 4, Y + 1.9, Z + .5),
    m = crit.all.get(e);
  m.sp = 0;
  const hold = () => {
    m.t = 99;
    components.critter.get(e).state = 0;
    m.sp = 0;
  };
  hold();
  ticks(20);
  const s0 = components.pos.get(e).x;
  for (let i = 0; i < 40; i++) {
    hold();
    ticks(1);
  }
  ok(near((components.pos.get(e).x - s0) / 2, speed(), .3), `a sheep too (${((components.pos.get(e).x - s0) / 2).toFixed(2)})`);
  entities.remove(e);
  const M = get('movement'),
    q = { x: X - 4.5, y: Y + 1 + .5 + RADIUS, z: Z + .5 },
    body = { vx: 0, vy: 0, vz: 0, ground: true };
  for (let i = 0; i < 180; i++) M.step(q, body, { mx: 0, mz: 0, jump: false }, 0, 1 / 60);
  ok(near((q.x - X + 4.5) / 3, speed(), .1) && near(q.y, Y + 1.5 + RADIUS, .01),
    `a player too (${((q.x - X + 4.5) / 3).toFixed(2)})`);
}

// a crate: a machine of two planks
{
  drive(8, 1, 1);
  let v = turn(1);
  if (v < 0) v = turn(-1);
  for (const x of [-4, -3]) b(x, 6, 0, 'oak_planks');
  const e = physicsWorld.gridFromWorld([
    [X - 4, Y + 6, Z],
    [X - 3, Y + 6, Z]
  ]);
  ticks(50);
  const t0 = physicsWorld.bodies.get(e).body.translation().x;
  ticks(60);
  const d = (physicsWorld.bodies.get(e).body.translation().x - t0) / 3;
  ok(near(d, speed(), .2) && physicsWorld.bodies.get(e).body.translation().y > Y + 1.7,
    `a machine of two blocks rides on it (${d.toFixed(2)})`);
  away();
  ticks(160);
  const t1 = physicsWorld.bodies.get(e)?.body.translation().x;
  ticks(60);
  ok(Math.abs(physicsWorld.bodies.get(e).body.translation().x - t1) < .05, 'when the belt stands, it stands (' + (physicsWorld.bodies.get(e).body.translation().x - t1).toFixed(3) + ')');
}
for (const [name, y0, y1] of [
    ['up', 1, 9],
    ['down', 9, 1]
  ]) {
  clear();
  b(-4, y0, 0, 'shaft', 2);
  b(4, y1, 0, 'shaft', 2);
  b(-4, y0, 1, 'hand_crank', crankOn([0, 0, -1]));
  strap([-4, y0, 0], [4, y1, 0]);
  crank(-4, y0, 1);
  ticks(40);
  let w = sp(-4, y0, 0),
    way = beltWay(world.state(X, Y + 5, Z));
  if (w * way.x < 0) {
    crank(-4, y0, 1, true);
    ticks(60);
    w = sp(-4, y0, 0);
  }
  const v = w * way.x * get('rules').belts.radius;
  const top = x => {
      const o = { x: 0, y: 0, z: 0, top: 0 };
      for (let y = Y + 11; y > Y; y -= .2)
        if (get('carry').under(X + x, y, Z + .5, o)) return o.top;
      return Y;
    },
    M = get('movement'),
    q = { x: X - 2.5, y: top(-2.5) + .3, z: Z + .5 },
    body = { vx: 0, vy: 0, vz: 0, ground: true };
  let low = 9;
  for (let i = 0; i < 180; i++) {
    M.step(q, body, { mx: 0, mz: 0, jump: false }, 0, 1 / 60);
    low = Math.min(low, q.y - top(q.x - X));
  }
  ok(near((q.x - X + 2.5) / 3, v, .15) && low > -.2,
    `${name} a slope: a player (${((q.x - X + 2.5) / 3).toFixed(2)} of ${v.toFixed(2)} along the ground, now ${(q.y - Y).toFixed(1)} high)`
    );
  const apple = entities.spawn('apple', { x: X - 2.5, y: top(-2.5) + .6, z: Z + .5 });
  ticks(80);
  const a = components.pos.get(apple);
  ok(a.x - X + 2.5 > v * 4 * .6 && a.y > top(a.x - X) - .2,
    `${name}: an apple (${((a.x - X + 2.5) / 4).toFixed(2)})`);
  const crit = get('system:critters'),
    e = crit.add('sheep', X - 2.5, top(-2.5) + .5, Z + .5),
    m = crit.all.get(e);
  for (let i = 0; i < 60; i++) {
    m.t = 99;
    m.sp = 0;
    components.critter.get(e).state = 0;
    ticks(1);
  }
  const g = components.pos.get(e);
  ok(g.x - X + 2.5 > v * 3 * .6 && g.y > top(g.x - X) - .3,
    `${name}: a sheep (${((g.x - X + 2.5) / 3).toFixed(2)})`);
  entities.remove(e);
  if (name === 'up') {
    b(-2, 9, 0, 'oak_planks');
    const h = physicsWorld.gridFromWorld([
      [X - 2, Y + 9, Z]
    ]);
    if (h) {
      ticks(40);
      const t0 = {
        ...physicsWorld.bodies.get(h).body.translation()
      };
      ticks(40);
      const t = physicsWorld.bodies.get(h)?.body.translation();
      ok(t && t.y > t0.y + .3, `a crate is carried up (${(t.y - t0.y).toFixed(2)} in 2 s)`);
    }
  }
}
// ---- on a machine
{
  clear();
  for (let x = 0; x < 5; x++) b(x, 1, 0, 'oak_planks');
  b(0, 2, 0, 'oak_planks');
  b(4, 2, 0, 'oak_planks');
  b(0, 2, 1, 'shaft', 2);
  b(4, 2, 1, 'shaft', 2);
  b(0, 2, 2, 'hand_crank', crankOn([0, 0, -1]));
  const before = new Set([...physicsWorld.bodies.keys()]);
  Object.assign(p, { x: X + .5, y: Y, z: Z + 4.5 });
  get('actions').get('assemble')(s, {
    hit: { x: X, y: Y + 1, z: Z, face: 5 }
  });
  ticks(2);
  const e = [...physicsWorld.bodies.keys()].find(q => !before.has(q));
  ok(physicsWorld.bodies.get(e)?.cells.size === 10,
    `a machine with two shafts and a crank (${physicsWorld.bodies.get(e)?.cells.size} blocks)`);
  const find = name => [...physicsWorld.bodies.get(e).cells].filter(([, q]) => q.id === id(name)).map(([k]) => k),
    [k0, k1] = find('shaft'),
    tapG = (item, k) => {
      client.send('grid_use', {
        e,
        item: items.get(item).id,
        x: kx(k),
        y: ky(k),
        z: kz(k),
        face: 4,
        sub: 0,
        at: [0, 0, .5]
      });
      ticks(2);
    };
  ticks(30);
  tapG('belt', k0);
  tapG('belt', k1);
  ok(find('belt').length === 5, 'a belt over its shafts');
  const [q] = find('hand_crank');
  client.send('use_block', { on: true, back: false, e, x: kx(q), y: ky(q), z: kz(q) });
  ticks(60);
  const l = find('belt').sort((a, b) => kx(a) - kx(b));
  ok(Math.abs(rot.speedOn(e, l[4])) > 2 && near(rot.speedOn(e, l[4]), rot.speedOn(e, l[0])),
    `turned by hand on the machine (${rot.speedOn(e, l[4]).toFixed(2)})`);
  client.send('grid_break', { e, x: kx(l[2]), y: ky(l[2]), z: kz(l[2]), sub: 0 });
  ticks(4);
  ok(find('belt').length === 0 && find('shaft').length === 2, 'broken there it leaves its shafts too');
}

{
  clear();
  b(0, 1, 0, 'shaft', 2);
  b(4, 1, 0, 'shaft', 2);
  strap([0, 1, 0], [4, 1, 0]);
  const e = physicsWorld.gridFromWorld(line(0, 4, 1, 0).map(([x, y, z]) => [X + x, Y + y, Z + z]));
  ticks(3);
  const B = physicsWorld.bodies.get(e);
  ok(B?.cells.size === 5 && [...B.cells.values()].every(q => q.id === id('belt')),
    'a belt stays whole when it becomes part of a machine');
  const cells = physicsWorld.moved(B, 1, { x: X, y: Y + 4, z: Z + 6 });
  physicsWorld.intoWorld(B, cells);
  ticks(5);
  ok(cells.every(([x, y, z]) => world.id(x, y, z) === id('belt')) && cells.every(q => lineDir(q[4])[2]),
    'and when that goes back, turned a quarter');
}
end();
