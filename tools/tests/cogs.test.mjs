// Cogs: what drives what, teeth in gaps, rings that cannot turn, where they go when they are built (node tools/tests/cogs.test.mjs)
import { arena, check } from './kit.mjs';
import { makeLiq, LIQ_FULL } from '../../shared/world/coords.js';
import { mesh, network, culprit, AXLE, TEETH, COORD } from '../../shared/world/rotors.js';
import { resolvePlacement } from '../../shared/world/placement.js';
import { key, kx, ky, kz } from '../../vanilla/physics/cells.js';
const { ok, end } = check('cog');
// ---- the rules
const all = [];
for (const a of ['shaft', 'cog', 'large_cog', 'wheel'])
  for (const b of ['shaft', 'cog', 'large_cog', 'wheel'])
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        for (let x = -2; x < 3; x++)
          for (let y = -2; y < 3; y++)
            for (let z = -2; z < 3; z++) {
              const d = [x, y, z],
                m = mesh(a, i, b, j, d);
              if (m) all.push({ a, b, i, j, d, m });
            }
ok(all.every(q => {
  const r = mesh(q.b, q.j, q.a, q.i, q.d.map(v => -v));
  return r && Math.abs(r.s * q.m.s - 1) < 1e-9;
}), `both sides of a pair agree (${all.length} pairs)`);
const S = (a, i, b, j, d) => mesh(a, i, b, j, d)?.s ?? null;
ok(S('cog', 0, 'cog', 0, [1, 0, 0]) === -1 && S('large_cog', 0, 'cog', 0, [1, 0, 1]) === -2 && S('cog', 0,
    'large_cog', 0, [1, 0, -1]) === -.5 && S('shaft', 1, 'cog', 1, [1, 0, 0]) === 1,
  'small on small -1, large to small -2, small to large -1/2, along the axle 1');
ok(S('cog', 0, 'cog', 0, [1, 0, 1]) === null && S('large_cog', 0, 'large_cog', 0, [1, 0, 0]) === null && S('cog', 0,
  'cog', 1, [1, 0, 0]) === null && S('shaft', 0, 'shaft', 1, [0, 1, 0]) === null && S('large_cog', 0, 'cog', 0,
  [1, 0, 0]) === null, 'and nothing else');
ok(all.filter(q => q.i !== q.j).every(q => q.a === 'large_cog' && q.b === 'large_cog' && Math.abs(q.m.s) === 1) &&
  all.some(q => q.i !== q.j), 'two large ones go round a corner');
/** surfaces at the contact really move the same way: velocity of the rim = axle x radius */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dir = (ax, f) => AXLE[ax].u.map((v, n) => v * Math.cos(f) + AXLE[ax].w[n] * Math.sin(f));
ok(all.filter(q => q.m.teeth).every(({ a, b, i, j, m }) => {
  const va = cross(AXLE[i].a, dir(i, m.teeth[0])).map(v => v * TEETH[a]),
    vb = cross(AXLE[j].a, dir(j, m.teeth[1])).map(v => v * TEETH[b] * m.s);
  return va.every((v, n) => Math.abs(v - vb[n]) < 1e-9);
}), 'where teeth meet both rims move the same way at the same speed');
/** and at any angle a tooth of one is where the other has a gap */
const web = l => {
  const m = new Map(l.map(([x, y, z, kind, axis]) => [
    [x, y, z].join(), { x, y, z, kind, axis }
  ]));
  return {
    list: [...m.values()],
    near: (n, d) => m.get([n.x + d[0], n.y + d[1], n.z + d[2]].join())
  };
};
{
  const w = web([
      [0, 0, 0, 'cog', 0],
      [1, 0, 0, 'cog', 0],
      [2, 0, 1, 'large_cog', 0],
      [3, -1, 1, 'large_cog', 1],
      [4, -1, 1, 'shaft', 1],
      [5, -1, 1, 'cog', 1],
      [5, 0, 1, 'cog', 1]
    ]),
    { list, clash } = network(w.list[0], w.near);
  let worst = 0;
  for (let th = 0; th < 7; th += .37)
    for (const n of list)
      for (let x = -1; x < 2; x++)
        for (let y = -1; y < 2; y++)
          for (let z = -1; z < 2; z++) {
            const o = w.near(n, [x, y, z]),
              m = o && o !== n && mesh(n.kind, n.axis, o.kind, o.axis, [x, y, z]);
            if (!m?.teeth) continue;
            const ph = (q, c) => ((q.r * th + q.f - c) * TEETH[q.kind] / (2 * Math.PI));
            const v = ph(n, m.teeth[0]) - Math.sign(m.s) * ph(o, m.teeth[1]) - .5;
            worst = Math.max(worst, Math.abs(v - Math.round(v)));
          }
  ok(list.length === 7 && !clash && worst < 1e-6,
    `teeth stay in gaps through a train of ${list.length}, round a corner too`);
}

{
  const w = web([
    [0, 0, 0, 'cog', 0],
    [1, 0, 0, 'cog', 0],
    [1, 0, 1, 'cog', 0],
    [0, 0, 1, 'cog', 0]
  ]);
  ok(!network(w.list[0], w.near).clash, 'a ring of four can turn');
  const v = web([
    [0, 0, 0, 'large_cog', 0],
    [1, 0, 1, 'cog', 0],
    [1, 1, 1, 'shaft', 0],
    [1, 2, 1, 'cog', 0],
    [0, 2, 1, 'cog', 0],
    [0, 2, 0, 'cog', 0],
    [0, 1, 0, 'shaft', 0]
  ]);
  ok(!!network(v.list[0], v.near).clash && culprit(v.list, v.near) === v.list[6],
    'one with two different ratios cannot, and the youngest is to blame');
}

// ---- on the server
const {
  server,
  get,
  cl: client,
  c,
  world,
  reg: registry,
  items,
  id,
  ticks,
  s: session,
  p: playerPosition,
  a,
  X,
  Y,
  Z,
  st: structure,
  ph,
  floor,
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
let flow = 0;
get('current').addSource((x, y, z, o) => {
  if (y >= Y && y < Y + 3) o.x += flow;
});
/** a river with a wheel in it whose shaft comes out at z = 4 */
const mill = () => {
  clear();
  for (let i = -10; i <= 10; i++)
    for (let j = -3; j <= 3; j++)
      if (Math.abs(j) === 3 || Math.abs(i) === 10) b(i, 0, j, 'stone');
      else world.setLiquid(X + i, Y, Z + j, makeLiq(W, LIQ_FULL));
  flow = 1.6;
  b(0, 1, 0, 'water_wheel', 2);
  for (let z = 1; z < 4; z++) b(0, 1, z, 'shaft', 2);
};
{
  mill();
  ticks(160);
  const w0 = sp(0, 1, 0);
  ok(w0 > .8 && near(sp(0, 1, 3), w0), `a wheel turns the shafts on its axle (${w0.toFixed(2)})`);
  b(0, 1, 4, 'large_cog', 2);
  b(1, 2, 4, 'cog', 2);
  b(1, 2, 5, 'large_cog', 2);
  b(2, 3, 5, 'cog', 2);
  b(3, 3, 5, 'cog', 2);
  ticks(200);
  const w = sp(0, 1, 0);
  ok(w > .5 && near(sp(1, 2, 4), -2 * w) && near(sp(2, 3, 5), 4 * w) && near(sp(3, 3, 5), -4 * w),
    `geared up twice: ${[w, sp(1, 2, 4), sp(2, 3, 5), sp(3, 3, 5)].map(v => v.toFixed(2)).join(' ')}`);
  b(3, 3, 6, 'generator');
  ticks(200);
  const v = sp(0, 1, 0);
  ok(v < w * .9 && v > 0 && near(sp(3, 3, 6), -4 * v),
    `a generator behind the gears is heavier for the wheel (${w.toFixed(2)} -> ${v.toFixed(2)}) and turns at ${sp(3, 3, 6).toFixed(2)}`
    );
}

{
  mill();
  b(0, 1, 4, 'cog', 2);
  b(1, 1, 4, 'cog', 2);
  b(1, 2, 4, 'cog', 2);
  ticks(160);
  ok(sp(1, 2, 4) > .5, 'three cogs in an L turn');
  b(0, 2, 4, 'cog', 2);
  ticks(120);
  ok(at(0, 2, 4) && sp(0, 2, 4) < -.5, 'and a ring of four');
  b(0, 1, 5, 'large_cog', 2);
  b(1, 2, 5, 'cog', 2);
  ticks(12);
  ok(!at(1, 2, 5) && at(0, 1, 5) && at(1, 2, 4), 'one that would turn against the others breaks, the others stay');
  ticks(60);
  ok(sp(0, 1, 0) > .5, 'and all go on');
}

{
  mill();
  b(0, 1, 4, 'large_cog', 2);
  b(1, 1, 5, 'large_cog', 1);
  b(2, 1, 5, 'shaft', 1);
  ticks(160);
  ok(near(Math.abs(sp(2, 1, 5)), Math.abs(sp(0, 1, 0))) && sp(2, 1, 5),
    `round the corner (${sp(0, 1, 0).toFixed(2)}, ${sp(2, 1, 5).toFixed(2)})`);
}
// ---- building: where a tap puts them
const access = {
    cell: (x, y, z) => world.cell(x, y, z),
    id: (x, y, z) => world.id(x, y, z)
  },
  tap = (n, [x, y, z], face, [px, py, pz]) => {
    const d = [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1]
      ][face],
      r = resolvePlacement(registry, access, {
        x: X + x,
        y: Y + y,
        z: Z + z,
        face,
        px: X + x + px,
        py: Y + y + py,
        pz: Z + z + pz,
        prev: [X + x + d[0], Y + y + d[1], Z + z + d[2]]
      }, id(n), { x: 0, y: 0, z: 1 });
    return r ? [r.x - X, r.y - Y, r.z - Z, r.state].join() : null;
  };
{
  clear();
  b(0, 3, 0, 'water_wheel', 2);
  ok(tap('shaft', [0, 3, 0], 0, [.7, .5, .8]) === '0,3,1,2' && tap('shaft', [0, 3, 0], 2, [.5, .7, .2]) ===
    '0,3,-1,2' && tap('shaft', [0, 3, 0], 4, [.5, .5, 1]) === '0,3,1,2',
    'a shaft on a wheel goes on its axle, wherever it is tapped');
  b(0, 3, 1, 'shaft', 2);
  ok(tap('shaft', [0, 3, 1], 0, [.7, .5, .6]) === '0,3,2,2' && tap('large_cog', [0, 3, 0], 4, [.5, .5, 1]) ===
    '0,3,2,2', 'and on to the end of what is there');
  ok(tap('generator', [0, 3, 1], 4, [.5, .5, 1])?.startsWith('0,3,2'), 'a generator too');
}

{
  clear();
  b(0, 3, 0, 'cog', 0);
  ok(tap('cog', [0, 3, 0], 0, [1, .5, .5]) === '1,3,0,0' && tap('cog', [0, 3, 0], 2, [.5, .7, .05]) === '0,3,-1,0',
    'a cog on the teeth of a cog goes beside it');
  ok(tap('cog', [0, 3, 0], 2, [.5, 1, .5]) === '0,4,0,0', 'on its axle on top of it');
  ok(tap('large_cog', [0, 3, 0], 0, [1, .5, .7]) === '1,3,1,0', 'a large one diagonal to it');
  b(0, 3, 0, 'large_cog', 0);
  ok(tap('cog', [0, 3, 0], 5, [.3, .5, 0]) === '-1,3,-1,0', 'a small one on a large one the same');
  ok(tap('large_cog', [0, 3, 0], 0, [1, .65, .5]) === '1,4,0,1', 'a large one on a large one round the corner');
  ok(tap('cog', [0, 3, 0], 0, [1, .5, .5]) !== '1,3,0,0', 'never right beside a large one');
  b(0, 0, 5, 'shaft', 1);
  b(4, 0, 5, 'stone');
  ok(tap('shaft', [4, 0, 5], 1, [0, .5, .5]) === '3,0,5,1', 'on a wall it stands out');
  b(1, 0, 6, 'stone');
  ok(tap('cog', [1, 0, 6], 5, [.5, .5, 0]) === '1,0,5,1', 'and beside the end of a shaft it goes on it');
}
// ---- cogs hold each other
{
  clear();
  structure.enabled = true;
  b(0, 0, 0, 'stone');
  b(0, 1, 0, 'shaft', 0);
  b(0, 2, 0, 'large_cog', 0);
  b(1, 2, 1, 'cog', 0);
  ticks(40);
  ok(at(1, 2, 1) === id('cog'), 'a cog hangs on the teeth of another');
  b(0, 2, 0, null);
  ticks(40);
  ok(at(1, 2, 1) === 0, 'and falls when that one goes');
  structure.enabled = false;
}
// ---- on a machine
{
  clear();
  b(0, 1, 0, 'oak_planks');
  b(0, 2, 0, 'shaft', 0);
  b(0, 3, 0, 'large_cog', 0);
  b(1, 3, 1, 'cog', 0);
  session.creative = true;
  const before = new Set([...ph.bodies.keys()]);
  Object.assign(playerPosition, { x: X + .5, y: Y, z: Z - 2.5 });
  get('actions').get('assemble')(session, {
    hit: { x: X, y: Y + 1, z: Z, face: 5 }
  });
  ticks(2);
  const e = [...ph.bodies.keys()].find(q => !before.has(q)),
    g = ph.bodies.get(e);
  ok(!!g && g.cells.size === 4, `the wrench takes cogs by their teeth (${g?.cells.size} blocks)`);
  if (g) {
    const find = n => [...ph.bodies.get(e).cells].filter(([, q]) => q.id === id(n)).map(([q]) => q),
      [q] = find('cog');
    ticks(60);
    ok(ph.bodies.get(e).cells.size === 4, 'and it stays one machine');
    const pos = ph.cellWorld(ph.bodies.get(e), q, { x: 0, y: 0, z: 0 });
    Object.assign(playerPosition, { x: pos.x + 1.5, y: pos.y - 1, z: pos.z + 1.5 });
    client.send('grid_place', {
      e,
      item: items.get('cog').id,
      x: kx(q),
      y: ky(q),
      z: kz(q),
      face: 0,
      sub: 0,
      at: [.5, 0, 0]
    });
    ticks(3);
    const l = find('cog');
    ok(l.length === 2 && Math.abs(kx(l[0]) - kx(l[1])) === 1, 'a cog built on it goes beside the first');
  }
}
end();
