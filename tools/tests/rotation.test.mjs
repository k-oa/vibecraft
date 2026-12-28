// Rivers, water wheels, shafts and generators (node tools/tests/rotation.test.mjs)
import { arena, check, testServer } from './kit.mjs';
import { cellLiquid, liqAmount, makeLiq, LIQ_FULL } from '../../shared/world/coords.js';
import { AXLE, RING } from '../../vanilla/rotation/shared.js';
const { ok, end } = check('rotation');
const {
  server,
  k,
  get,
  c: components,
  world,
  id,
  ticks,
  s,
  a,
  X,
  Y,
  Z,
  st,
  ph: physicsWorld,
  ents: entities,
  floor,
} = await arena();
const shock = get('system:shock'),
  L = get('cellStates').layer('charge'),
  IC = id('iron_chunk');
const bit = (x, y, z) => 1 << ((x & 1) | (y & 1) << 1 | (z & 1) << 2),
  F = Math.floor,
  put = (x, y, z) => {
    const q = [X + F(x / 2), Y + F(y / 2), Z + F(z / 2)];
    world.set(...q, IC, (world.id(...q) === IC ? world.state(...q) : 0) | bit(x, y, z));
  };
const live = (x, y, z) => {
    const v = L.get(X + F(x / 2), Y + F(y / 2), Z + F(z / 2));
    return !!v && (!(v >> 8) || !!(v >> 8 & bit(x, y, z)));
  },
  wire = (n, z = 0, y = 0, from = 0) => {
    for (let x = from; x < from + n; x++) put(x, y, z);
  },
  start = (x, y, z) => shock.shock(X + F(x / 2), Y + F(y / 2), Z + F(z / 2), null, (x & 1) | (y & 1) << 1 | (z &
    1) << 2);
const rot = get('system:rotation'),
  W = get('liquids').WATER,
  cur = get('current'),
  R = get('rules').rotation,
  b = (x, y, z, n, st = 0) => world.set(X + x, Y + y, Z + z, typeof n === 'string' ? id(n) : n, st),
  at = (x, y, z) => world.id(X + x, Y + y, Z + z),
  sp = (x, y, z) => rot.speed(X + x, Y + y, Z + z);
const lq = (x, y, z, n = LIQ_FULL) => world.setLiquid(X + x, Y + y, Z + z, n ? makeLiq(W, n) : 0),
  live2 = (x, y, z) => L.has(X + x, Y + y, Z + z);
const clear = () => {
  floor();
  for (let i = -14; i <= 14; i++)
    for (let j = -14; j <= 14; j++)
      for (let y = 8; y < 14; y++) world.setCell(X + i, Y + y, Z + j, 0, 0, 0);
  ticks(70);
};
let flow = 0;
cur.addSource((x, y, z, o) => {
  if (y >= Y && y < Y + 3) o.x += flow;
});
/** a walled channel of still water along x, 5 wide, one deep; the current is ours */
const channel = (deep = 1) => {
  clear();
  for (let i = -10; i <= 10; i++)
    for (let y = 0; y < deep; y++)
      for (let j = -3; j <= 3; j++)
        if (Math.abs(j) === 3 || Math.abs(i) === 10) b(i, y, j, 'stone');
  for (let i = -9; i <= 9; i++)
    for (let j = -2; j <= 2; j++)
      for (let y = 0; y < deep; y++) lq(i, y, j);
  ticks(6);
};

ok(AXLE.every(({ a, u, w }) => a.every((v, i) => v === u[(i + 1) % 3] * w[(i + 2) % 3] - u[(i + 2) % 3] * w[(i + 1) % 3])) && RING.length === 8, 'the axles are right-handed');
// ---- the river turns a wheel
{
  channel();
  b(0, 1, 0, 'water_wheel', 2);
  flow = 0;
  ticks(60);
  ok(sp(0, 1, 0) === 0, 'still water does not turn a wheel');
  flow = 1.6;
  ticks(120);
  const a = sp(0, 1, 0);
  ok(a > .8 && a < 1.5, `a river does (${a.toFixed(2)} rad/s)`);
  flow = -1.6;
  ticks(160);
  ok(sp(0, 1, 0) < -.8, 'and the other way round when it runs the other way');
  flow = 1.6;
  ticks(160);
  b(1, 2, 0, 'stone');
  ticks(10);
  ok(sp(0, 1, 0) === 0, 'a block between its paddles stops it');
  b(1, 2, 0, 0);
  ticks(120);
  ok(sp(0, 1, 0) > .8, 'and it goes on without');
  b(0, 1, 0, 'water_wheel', 1);
  ticks(80);
  ok(Math.abs(sp(0, 1, 0)) < .05, 'a wheel with its axle along the river does not turn');
}

{
  channel(3);
  b(0, 1, 0, 'water_wheel', 2);
  ticks(120);
  ok(Math.abs(sp(0, 1, 0)) < .1, `nor one that is wholly under water (${sp(0, 1, 0).toFixed(2)})`);
}

{
  channel();
  b(-3, 1, 0, 'water_wheel', 2);
  b(1, 1, 0, 'water_wheel', 2);
  ticks(160);
  const f = sp(-3, 1, 0),
    g = sp(1, 1, 0);
  ok(g < f * .85 && g > .2, `a second one right behind it gets less (${f.toFixed(2)}, ${g.toFixed(2)})`);
}
// ---- water that falls
const tower = (blocks, side = 1) => {
  clear();
  flow = 0;
  b(0, 2, 0, 'water_wheel', 2);
  for (let y = 0; y < 2; y++) b(0, y, 1, 'stone');
  b(0, 2, 1, 'stone');
  // a trough above one side with a hole over the paddles; the ground around drains it
  for (let i = -3; i <= 3; i++)
    for (let j = -2; j <= 2; j++)
      for (let y = 4; y < 8; y++)
        if (y === 4 || Math.abs(i) === 3 || Math.abs(j) === 2) b(i, y, j, 'stone');
  for (let j = -1; j <= 1; j++)
    for (let i = -2; i <= 2; i++)
      for (let y = 5; y < 8 && blocks > 0; y++, blocks--) lq(i, y, j);
  ticks(10);
  b(side, 4, 0, 0);
};
{
  tower(45);
  let top = 0,
    when = 0;
  for (let i = 0; i < 700; i++) {
    server.tick();
    const v = sp(0, 2, 0);
    if (Math.abs(v) > Math.abs(top)) {
      top = v;
      when = i;
    }
  }
  ok(Math.abs(top) > 1.5, `falling water turns it, harder than a river (${top.toFixed(2)})`);
  ok(Math.abs(sp(0, 2, 0)) < .1, 'and it stops when the water has run out');
  tower(45, -1);
  let t2 = 0;
  for (let i = 0; i < 200; i++) {
    server.tick();
    if (Math.abs(sp(0, 2, 0)) > Math.abs(t2)) t2 = sp(0, 2, 0);
  }
  ok(t2 * top < 0, 'on the other side it turns the other way');
}

{
  let n = 0;
  tower(45);
  ticks(600);
  for (let i = -14; i <= 14; i++)
    for (let j = -14; j <= 14; j++)
      for (let y = -1; y < 9; y++) n += liqAmount(cellLiquid(world.cell(X + i, Y + y, Z + j)));
  ok(n <= 45 * LIQ_FULL,
  `no water comes out of nothing (${(n / LIQ_FULL).toFixed(1)} of 45 blocks are still here)`);
}
// ---- shafts and the generator
{
  channel();
  flow = 1.6;
  b(0, 1, 0, 'water_wheel', 2);
  for (let j = 1; j < 5; j++) b(0, 1, j, 'shaft', 2);
  b(0, 1, 5, 'generator');
  for (let j = 6; j < 12; j++) b(0, 1, j, 'iron');
  b(1, 1, 5, 'iron');
  ticks(140);
  const w = sp(0, 1, 5);
  ok(w > .4 && Math.abs(w - sp(0, 1, 0)) < .01, `shafts carry it to a generator (${w.toFixed(2)})`);
  let gaps = 0;
  for (let i = 0; i < 120; i++) {
    server.tick();
    if (!live2(0, 1, 11) || !live2(1, 1, 5)) gaps++;
  }
  ok(gaps === 0, 'the wire is live all the time');
  ok(!live2(0, 1, 5) && !live2(0, 1, 2), 'not the generator or the wooden shaft');
  b(0, 1, 2, 0);
  ticks(150);
  ok(sp(0, 1, 5) === 0 && !live2(0, 1, 11), 'a gap in the shaft ends it');
  b(0, 1, 2, 'shaft', 1);
  ticks(120);
  ok(sp(0, 1, 5) === 0, 'a shaft that lies across does not join');
  b(0, 1, 2, 'shaft', 2);
  ticks(120);
  ok(live2(0, 1, 11), 'mended: live again');
}

{
  const free = () => {
      channel();
      b(0, 1, 0, 'water_wheel', 2);
      ticks(160);
      return sp(0, 1, 0);
    },
    a = free();
  b(0, 1, 1, 'generator');
  ticks(160);
  const one = sp(0, 1, 0);
  b(0, 1, -1, 'generator');
  ticks(160);
  const two = sp(0, 1, 0);
  b(0, 1, -1, 0);
  b(0, 1, 1, 'water_wheel', 2);
  b(0, 1, 2, 'generator');
  ticks(200);
  const pair = sp(0, 1, 0);
  ok(a > one && one > two && two > R.minSpeed,
    `generators hold it back (${a.toFixed(2)}, ${one.toFixed(2)}, ${two.toFixed(2)})`);
  ok(pair > one, `two wheels on one axle are stronger (${pair.toFixed(2)})`);
}

{
  channel();
  b(0, 1, 0, 'water_wheel', 2);
  for (let j = 1; j < 5; j++) b(0, 1, j, 'shaft', 2);
  b(0, 1, 5, 'generator');
  b(1, 1, 5, 'sticky_piston', 0);
  b(2, 1, 5, 'stone');
  ticks(160);
  let held = 0;
  for (let i = 0; i < 100; i++) {
    server.tick();
    if (at(3, 1, 5) === id('stone')) held++;
  }
  ok(held === 100, 'a piston beside the generator stays out');
  flow = 0;
  ticks(200);
  ok(at(2, 1, 5) === id('stone') && at(3, 1, 5) === 0, 'and goes in when the river stops');
}

{
  channel();
  flow = 1.6;
  b(0, 1, 0, 'water_wheel', 2);
  for (let j = 1; j < 5; j++) b(0, 1, j, 'shaft', 2);
  b(0, 1, 5, 'generator');
  for (let i = 2; i < 9; i++) put(i, 2, 10);
  b(1, 0, 5, 'stone');
  ticks(160);
  ok(live(8, 2, 10), 'it feeds a thin wire of iron chunks');
  b(1, 0, 5, 0);
  let water = false;
  for (let i = 0; i < 40; i++) {
    server.tick();
    water ||= live2(0, 0, 0);
  }
  ok(!water, 'the river does not become live');
}
// ---- part of a machine
{
  channel();
  flow = 1.6;
  const l = [
    [0, 1, 0, 'water_wheel', 2],
    [0, 1, 1, 'shaft', 2],
    [0, 1, 2, 'shaft', 2],
    [0, 1, 3, 'generator', 0],
    [0, 1, 4, 'iron', 0],
    [0, 1, 5, 'iron', 0],
    [0, 0, 4, 'stone', 0],
    [0, 0, 5, 'stone', 0],
    [1, 0, 5, 'stone', 0],
    [-1, 0, 5, 'stone', 0],
    [0, 0, 6, 'stone', 0]
  ];
  for (const q of l) b(...q);
  const e = physicsWorld.gridFromWorld(l.map(q => [X + q[0], Y + q[1], Z + q[2]]));
  ok(!!e, 'a mill as a machine');
  ticks(200);
  const B = physicsWorld.bodies.get(e),
    kw = [...B.cells].find(([, q]) => q.id === id('water_wheel'))[0],
    ki = [...B.cells].filter(([, q]) => q.id === id('iron')).map(([k]) => k);
  ok(rot.speedOn(e, kw) > .4, `turns too (${rot.speedOn(e, kw).toFixed(2)})`);
  let gaps = 0;
  for (let i = 0; i < 80; i++) {
    server.tick();
    if (!ki.every(k => physicsWorld.grids.get(e, 'charge', k))) gaps++;
  }
  ok(!gaps, 'and its wire is live');
  ok(physicsWorld.grids.get(e, 'spin', kw)?.v > 128, 'clients get to know');
}
// ---- a river carries things
{
  channel(3);
  flow = 1.6;
  const a = entities.spawn('apple', { x: X - 5, y: Y + 2.9, z: Z + .5 }, {
    vel: { x: 0, y: 0, z: 0 }
  });
  const crit = get('system:critters'),
    e = crit.add('sheep', X - 5, Y + 2.4, Z - .5, 0);
  crit.all.get(e).think = 1e9;
  b(-6, 3, 1, 'oak_planks');
  const r = physicsWorld.gridFromWorld([
    [X - 6, Y + 3, Z + 1]
  ]);
  ticks(80);
  const dx = q => components.pos.get(q) ? components.pos.get(q).x - X : NaN;
  ok(dx(a) > -2, `an apple drifts (${dx(a).toFixed(1)})`);
  ok(dx(e) > -3, `a sheep too (${dx(e).toFixed(1)})`);
  ok(dx(r) > -3.5, `and a floating plank (${dx(r).toFixed(1)})`);
}

{
  channel(3);
  flow = 1.6;
  const mv = get('movement'),
    body = { vx: 0, vy: 0, vz: 0, ground: false },
    q = { x: X - 6, y: Y + 1.4, z: Z + .5 },
    step = (n, mz) => {
      for (let i = 0; i < n; i++) mv.step(q, body, { mx: 0, mz, jump: false }, Math.PI / 2, 1 / 30);
      return q.x - X;
    };
  const x0 = step(60, 0),
    x1 = step(45, 0);
  ok(x1 - x0 > 1, `a swimmer who does nothing is carried (${(x1 - x0).toFixed(1)})`);
  const up = [1, -1].map(m => {
    q.x = X;
    body.vx = 0;
    return step(60, m);
  });
  ok(Math.min(...up) < -.8, `and can swim up it (${Math.min(...up).toFixed(1)})`);
}

{
  clear();
  flow = 0;
  b(0, 0, 0, 'water_wheel', 2);
  b(1, 0, 0, 0);
  world.set(X, Y, Z, 0);
  ticks(8);
  ok(rot.placed.size === 0, 'broken: forgotten');
}

// ---- the rivers of the real world
{
  const { server: s2 } = await testServer({ biomes: true }), g = n => s2.container.get(n), T = g('terrain'), w = g('world'), cu = g('current'), riv = g(
    'system:currents').river;
  let best = null;
  // a river well above the sea (rivers have their own surface: rust/src/rivers.rs), running, not frozen, not at a fall
  for (let r = 0; r < 4000 && !best; r += 12)
    for (let i = 0; i < r / 6 + 1 && !best; i++) {
      const x = Math.round(Math.cos(i / (r / 6 + 1) * 6.283) * r),
        z = Math.round(Math.sin(i / (r / 6 + 1) * 6.283) * r),
        q = T.course(x, z);
      if (!q || q.pool || q.fall || q.k < .6 || q.top < T.SEA + 3 || T.cold(x, z)) continue;
      const Y = Math.ceil(q.top) - .5;
      if (Math.hypot(cu.at(x + .5, Y, z + .5).x, cu.at(x + .5, Y, z + .5).z) > .5) best = { x, z, q, Y };
    }
  ok(!!best, `there is a river (${best && [best.x, best.z]})`);
  const { x, z, q, Y } = best, a = cu.at(x + .5, Y, z + .5, {});
  ok(Math.abs(a.x * q.z - a.z * q.x) < .05 * Math.hypot(a.x, a.z) && Math.hypot(a.x, a.z) > .5,
    `it runs (${Math.hypot(a.x, a.z).toFixed(2)} blocks/s)`);
  ok(!cu.at(x + .5, Y + 2, z + .5).x, 'not above the water');
  let X2 = x,
    Z2 = z,
    n = 0;
  while (n < 400) {
    const o = T.course(Math.floor(X2), Math.floor(Z2));
    if (!o || o.pool) break;
    X2 += o.x;
    Z2 += o.z;
    n++;
  }
  ok(n > 60, `what floats on it goes a long way (${n} blocks)`);
  const s = [...g('sessions')][0];
  g('system:chunkLoader').loadAround(x, z, 3);
  const top = Math.ceil(q.top),
    px = x + q.x * 5,
    pz = z + q.z * 5,
    cells = [];
  for (let u = -24; u <= 24; u += .5)
    for (const f of [0, .5]) {
      const i = Math.floor(px - q.z * u + q.x * f),
        j = Math.floor(pz + q.x * u + q.z * f);
      for (let y = top; y > top - 10; y--)
        if (cellLiquid(w.cell(i, y, j))) {
          cells.push([i, y, j]);
          w.setCell(i, y, j, g('registry').id('stone'), 0, 0);
        }
    }
  riv.forget();
  const d = cu.at(x + .5, Y, z + .5, {});
  ok(!d.x && !d.z, `a dam of ${cells.length} blocks stops it`);
  for (const [i, y, j] of cells)
    if (y > top - 6) w.setCell(i, y, j, 0, 0, makeLiq(W, LIQ_FULL));
  riv.forget();
  ok(Math.hypot(cu.at(x + .5, Y, z + .5, d).x, d.z) > .5, 'and it runs again when that is open');
}
end();
