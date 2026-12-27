// Gearboxes: which way each side turns, teeth in gaps, on a mill, where they go when they are built, on machines (node tools/tests/gearbox.test.mjs)
import { arena, check } from './kit.mjs';
import { makeLiq, LIQ_FULL } from '../../shared/world/coords.js';
import { mesh, network, axleAt, boxSides, boxOf, AXLE, TEETH, TOUCH, COORD } from '../../shared/world/rotors.js';
import { ways } from '../../vanilla/glue/smart.js';
import { resolvePlacement } from '../../shared/world/placement.js';
import { key, kx, ky, kz } from '../../vanilla/physics/cells.js';
const { ok, end } = check('gearbox');
// ---- the rules
ok([...Array(12).keys()].every(q => {
    const [d, e] = boxSides(q);
    return boxOf(d, e) === q && boxOf(e, d) === q && axleAt('gearbox', q % 3, d) && axleAt('gearbox', q % 3,
      e) && !d.some((v, i) => v && e[i]);
  }) && new Set([...Array(12).keys()].map(q => boxSides(q).join('|'))).size === 12,
  'twelve ways to stand, the two cogs always on open sides next to each other');
const kinds = ['shaft', 'cog', 'large_cog', 'wheel', 'gearbox'],
  all = [];
for (const a of kinds)
  for (const b of kinds)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        for (const d of TOUCH) {
          const m = mesh(a, i, b, j, d);
          if (m) all.push({
            a,
            b,
            i,
            j,
            d,
            m,
            back: mesh(b, j, a, i, d.map(v => -v))
          });
        }
const boxes = all.filter(q => q.a === 'gearbox' || q.b === 'gearbox');
ok(boxes.length > 100 && all.every(q => q.back && Math.abs(q.back.s * q.m.s - 1) < 1e-9),
  `both sides of a pair agree (${boxes.length} pairs with a gearbox)`);
{
  const S = d => axleAt('gearbox', 0, d)?.s;
  ok(S([1, 0, 0]) === -S([-1, 0, 0]) && S([0, 0, 1]) === -S([0, 0, -1]) && S([1, 0, 0]) === -S([0, 0, 1]) && S([1,
      0, 0
    ]) === S([0, 0, -1]) && !S([0, 1, 0]) && !S([0, -1, 0]),
    'opposite sides turn against each other, the two across the ring are closed');
}

// its own four cogs: where two neighbours touch, both rims move the same way, and a tooth of one is where the other has a gap
{
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    angle = (ax, d) => Math.atan2(d.reduce((n, v, i) => n + v * AXLE[ax].w[i], 0), d.reduce((n, v, i) => n + v *
      AXLE[ax].u[i], 0));
  let slip = 0,
    worst = 0,
    n = 0;
  for (let axis = 0; axis < 3; axis++)
    for (const d of TOUCH)
      for (const e of TOUCH) {
        const p = axleAt('gearbox', axis, d),
          q = axleAt('gearbox', axis, e);
        if (!p || !q || d.some((v, i) => v && e[i])) continue;
        n++;
        const xd = COORD.indexOf(d.findIndex(v => v)),
          xe = COORD.indexOf(e.findIndex(v => v));
        const vd = cross(AXLE[xd].a.map(v => v * p.s), e),
          ve = cross(AXLE[xe].a.map(v => v * q.s), d);
        slip = Math.max(slip, ...vd.map((v, i) => Math.abs(v - ve[
        i]))); // seen from cog d its neighbour is in direction e
        for (let a = 0; a < 7; a += .3) {
          const t = (ax, o, dir) => ((angle(ax, dir) - (o.s * a + o.f)) * TEETH.cog / 2 / Math.PI % 1 + 1) % 1,
            u = t(xd, p, e),
            w = t(xe, q, d);
          const near0 = Math.min(u, 1 - u),
            near1 = Math.min(w, 1 - w);
          worst = Math.max(worst, Math.abs(near0 + near1 - .5));
        }
      }
  ok(n === 24 && slip < 1e-9, 'its cogs roll on each other without slipping');
  ok(worst < 1e-6, 'and their teeth stay in the gaps');
}

{
  const nodes = [
      [0, 0, 0, 'shaft', 1],
      [1, 0, 0, 'gearbox', 0],
      [2, 0, 0, 'shaft', 1],
      [1, 0, 1, 'gearbox', 1],
      [1, 1, 1, 'cog', 0],
      [2, 1, 1, 'cog', 0]
    ].map(([x, y, z, kind, axis]) => ({ x, y, z, kind, axis })),
    near = (n, d) => nodes.find(o => o.x === n.x + d[0] && o.y === n.y + d[1] && o.z === n.z + d[2]),
    { list, clash } = network(nodes[0], near);
  ok(list.length === 6 && !clash && nodes[2].r === -1 && nodes.every(n => Math.abs(n.r) === 1),
    'through two gearboxes round two corners');
  let off = 0;
  for (const n of nodes)
    for (const d of TOUCH) {
      const o = near(n, d),
        p = o && axleAt(n.kind, n.axis, d),
        q = p && axleAt(o.kind, o.axis, d.map(v => -v));
      if (!q) continue;
      for (const th of [0, .4, 2]) {
        const A = p.s * (n.r * th + n.f) + p.f,
          B = q.s * (o.r * th + o.f) + q.f,
          quarter = (A - B) / (Math.PI / 2);
        off = Math.max(off, Math.abs(quarter - Math.round(quarter)));
      }
    }
  ok(off < 1e-9, 'square axles that meet lie the same way');
}

{
  const side = (r, cell = [0, 0, 0], face = 0, p = [.9, .5, .5]) => ({ cell, face, p, rotor: c => c.join() === cell.join() ? r : null }),
    now = { x: 0, y: 0, z: 0, w: 1 };
  const w = ways(side({ kind: 'shaft', axis: 1 }, [0, 0, 0], 1, [0, .5, .5]), side({ kind: 'gearbox', axis: 0 }), now, true);
  ok(w?.length && w.every(q => axleAt('gearbox', 0, TOUCH.find(d => [0, 1, 2].every(i => d[i] === [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1]
    ][q.b.face][i])))) && w[0].b.face === 0 && w[0].turns === 0,
    'the slimeball puts a shaft on the tapped side of a gearbox');
  ok(ways(side({ kind: 'gearbox', axis: 0 }), side(null), now, true) === null, 'and a gearbox on a plain block like any block');
}

// ---- on the server
const {
  server,
  k,
  get,
  cl: client,
  c,
  world,
  reg: registry,
  items,
  id,
  ticks,
  s: session,
  p,
  a,
  X,
  Y,
  Z,
  st: structure,
  ph: physicsWorld,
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
  b(0, 1, 4, 'gearbox', 0);
  b(0, 1, 5, 'shaft', 2);
  b(1, 1, 4, 'shaft', 1);
  b(-1, 1, 4, 'cog', 1);
  b(0, 2, 4, 'shaft', 0);
  ticks(160);
  const w = sp(0, 1, 0);
  ok(w > .5 && near(sp(0, 1, 5), -w) && near(Math.abs(sp(1, 1, 4)), w) && near(sp(-1, 1, 4), -sp(1, 1, 4)),
    `a mill turns it: in ${w.toFixed(2)}, opposite ${sp(0, 1, 5).toFixed(2)}, sides ${sp(1, 1, 4).toFixed(2)} and ${sp(-1, 1, 4).toFixed(2)}`
    );
  ok(sp(0, 2, 4) === 0, 'a shaft on a closed side stays still');
  b(2, 1, 4, 'gearbox', 2);
  b(2, 2, 4, 'shaft', 0);
  b(2, 3, 4, 'generator');
  ticks(160);
  const v = sp(0, 1, 0);
  ok(v > .1 && v < w && near(Math.abs(sp(2, 3, 4)), v),
    `and on through a vertical one up to a generator (${sp(2, 3, 4).toFixed(2)})`);
}

{
  mill();
  b(0, 1, 4, 'gearbox', 0);
  b(1, 1, 4, 'generator');
  ticks(160);
  ok(near(Math.abs(sp(1, 1, 4)), sp(0, 1, 0)) && sp(1, 1, 4), 'a generator right at its side');
  b(1, 1, 4, 0);
  b(0, 2, 4, 'generator');
  ticks(60);
  ok(sp(0, 2, 4) === 0, 'but not on a closed one');
}

{
  mill();
  b(0, 1, 4, 'gearbox', 0);
  b(1, 1, 4, 'gearbox', 0);
  b(0, 1, 5, 'gearbox', 0);
  ticks(160);
  ok(Math.abs(sp(1, 1, 4)) > .3, 'gearboxes drive each other');
  b(1, 1, 5, 'gearbox', 0);
  ticks(80);
  ok(at(1, 1, 5) && sp(0, 1, 0) > .3, 'a square of four turns');
  mill();
  b(0, 1, 4, 'gearbox', 0);
  b(0, 1, 5, 'cog', 2);
  b(1, 1, 5, 'cog', 2);
  b(1, 1, 4, 'gearbox', 0);
  ticks(20);
  const left = [at(0, 1, 4), at(0, 1, 5), at(1, 1, 5), at(1, 1, 4)].filter(Boolean).length;
  ticks(80);
  ok(left >= 3 && sp(0, 1, 0) > .3, `a ring through cogs: ${left} of 4 stay, the mill turns`);
}

{
  mill();
  b(0, 1, 3, 'cog', 2);
  b(0, 1, 4, 'gearbox', 0);
  b(0, 1, 5, 'cog', 2);
  b(1, 1, 3, 'cog', 2);
  b(1, 1, 4, 'shaft', 2);
  ticks(80);
  const w = sp(0, 1, 0);
  b(1, 1, 5, 'cog', 2);
  ticks(12);
  ok(w > .3 && !at(1, 1, 5) && at(0, 1, 5) && at(0, 1, 4), 'the last one of a ring that cannot turn breaks');
  ticks(60);
  ok(sp(0, 1, 0) > .3, 'and the rest goes on');
}
// ---- building: where a tap puts them
const access = {
    cell: (x, y, z) => world.cell(x, y, z),
    id: (x, y, z) => world.id(x, y, z)
  },
  tap = (n, [x, y, z], face, [px, py, pz] = [.5, .5, .5], look = { x: 0, y: 0, z: 1 }) => {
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
      }, id(n), look);
    return r ? [r.x - X, r.y - Y, r.z - Z, r.state].join() : null;
  };
const X1 = { x: 1, y: 0, z: 0 },
  lies = r => r?.split(',').map((v, i) => i === 3 ? v % 3 : v).join(),
  cogs = r => boxSides(+r.split(',')[3]).join(' '); // the axis of its state / where its two cogs are
{
  clear();
  b(0, 0, 0, 'stone');
  const f = tap('gearbox', [0, 0, 0], 2),
    v = tap('vertical_gearbox', [0, 0, 0], 2),
    v1 = tap('vertical_gearbox', [0, 0, 0], 2, undefined, X1);
  ok(lies(f) === '0,1,0,0' && cogs(f) === '1,0,0 0,0,-1',
    'a gearbox lies flat, one of its cogs towards whoever puts it');
  ok(lies(v) === '0,1,0,1' && cogs(v) === '0,1,0 0,0,-1' && lies(v1) === '0,1,0,2' && cogs(v1) === '-1,0,0 0,1,0',
    'a vertical one has one on top and one towards them');
  ok(cogs(tap('gearbox', [0, 0, 0], 2, undefined, { x: .3, z: -.9 })) === '-1,0,0 0,0,1', 'seen askew, both cogs are on the near sides');
  b(3, 3, 0, 'shaft', 1);
  b(4, 3, 0, 'shaft', 1);
  ok(lies(tap('gearbox', [3, 3, 0], 0)) === '5,3,0,0' && lies(tap('gearbox', [4, 3, 0], 2, [.2, 1, .5])) ===
    '2,3,0,0', 'on a line of shafts it goes on the end');
  ok(lies(tap('vertical_gearbox', [4, 3, 0], 0)) === '5,3,0,2' && lies(tap('vertical_gearbox', [4, 3, 0], 0,
    undefined, X1)) === '5,3,0,2', 'so that the shaft goes in, wherever one looks');
  b(-3, 3, 0, 'shaft', 0);
  ok(lies(tap('gearbox', [-3, 3, 0], 2)) === '-3,4,0,1' && lies(tap('vertical_gearbox', [-3, 3, 0], 2, undefined,
    X1)) === '-3,4,0,2', 'on an upright shaft both stand');
  b(-3, 4, 0, 'gearbox', 2 + 9);
  ok(tap('shaft', [-3, 4, 0], 0) === '-2,4,0,1' && tap('shaft', [-3, 4, 0], 2) === '-3,5,0,0' && tap('cog', [-3, 4,
      0
    ], 1) === '-4,4,0,1' && lies(tap('gearbox', [-3, 4, 0], 2)) === '-3,5,0,1',
    'what is put on an open side goes on its axle');
  b(-2, 4, 0, 'shaft', 1);
  ok(tap('shaft', [-3, 4, 0], 0) === '-1,4,0,1' && tap('generator', [-3, 4, 0], 0) === '-1,4,0,0',
    'or behind what is there');
  b(0, 5, 5, 'gearbox', 0);
  b(1, 5, 4, 'stone');
  ok(tap('shaft', [1, 5, 4], 4) === '1,5,5,1', 'beside its open side a shaft joins it too');
}
// ---- chemistry and machines
{
  clear();
  structure.enabled = true;
  b(0, 0, 0, 'stone');
  b(0, 1, 0, 'gearbox', 0);
  b(1, 1, 0, 'shaft', 1);
  ticks(40);
  ok(at(0, 1, 0) && at(1, 1, 0), 'it stands and holds a shaft');
  ok(registry.flammable[id('gearbox')] && !registry.conducts[id('gearbox')], 'it is wood: burns, does not conduct');
  structure.enabled = false;
}

{
  clear();
  b(0, 1, 0, 'oak_planks');
  b(0, 2, 0, 'shaft', 0);
  b(0, 3, 0, 'vertical_gearbox', 5);
  b(1, 3, 0, 'shaft', 1);
  session.creative = true;
  const before = new Set([...physicsWorld.bodies.keys()]);
  Object.assign(p, { x: X + .5, y: Y, z: Z - 2.5 });
  get('actions').get('assemble')(session, {
    hit: { x: X, y: Y + 1, z: Z, face: 5 }
  });
  ticks(2);
  const e = [...physicsWorld.bodies.keys()].find(q => !before.has(q)),
    g = physicsWorld.bodies.get(e);
  ok(!!g && g.cells.size === 4, `the wrench takes it along (${g?.cells.size} blocks)`);
  if (g) {
    const find = n => [...physicsWorld.bodies.get(e).cells].filter(([, q]) => q.id === id(n)),
      [
        [q, was]
      ] = find('vertical_gearbox');
    ok(was.state === 5, 'it stands as before');
    ticks(60);
    const reach = () => {
      const v = physicsWorld.cellWorld(physicsWorld.bodies.get(e), q, { x: 0, y: 0, z: 0 });
      Object.assign(p, { x: v.x + 1.5, y: v.y - 1, z: v.z + 1.5 });
    };
    reach();
    client.send('grid_place', {
      e,
      item: items.get('gearbox').id,
      x: kx(q),
      y: ky(q),
      z: kz(q),
      face: 2,
      sub: 0,
      at: [0, .5, 0]
    });
    ticks(3);
    const [n] = find('gearbox');
    ok(!!n && ky(n[0]) === ky(q) + 1 && n[1].state % 3 !== 0, 'one built on it takes its axle');
    // a machine that turned a quarter goes back into the world: its cogs are on the sides they had turned to
    const B = physicsWorld.bodies.get(e),
      t = B.body.translation();
    B.body.setRotation({ x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }, true);
    B.body.setTranslation({ x: t.x, y: Y + .02, z: t.z }, true);
    B.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    B.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    ticks(60);
    reach();
    Object.assign(p, { x: p.x + 1.5, z: p.z + 1.5 });
    get('actions').get('assemble')(session, {
      grid: { e, k: q }
    });
    ticks(3);
    let st1 = -1;
    for (let i = -8; i < 9; i++)
      for (let j = 0; j < 8; j++)
        for (let l = -8; l < 9; l++)
          if (at(i, j, l) === id('vertical_gearbox')) st1 = world.state(X + i, Y + j, Z + l);
    ok(st1 >= 0 && boxSides(was.state).every(d => boxSides(st1).some(h => h.join() === [d[2], d[1], -d[0] || 0].join())), `turned a quarter, its cogs turned with it (${was.state} -> ${st1})`);
  }
}
end();
