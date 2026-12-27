// The windmill: any blocks on it are its sails (node tools/tests/windmill.test.mjs)
import { arena, check } from './kit.mjs';
import { key } from '../../vanilla/physics/cells.js';
const { ok, end } = check('windmill');
const {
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
  st: structure,
  ph: physicsWorld,
} = await arena({ bare: true });
const wm = get('system:windmill'),
  rot = get('system:rotation'),
  R = get('rules').rotation.windmill,
  wind = get('wind'),
  L = get('cellStates').layer('charge');
get('system:survival').on = false;
get('system:weather').set('clear', true);
get('commands').run(session, 'weather hold');
structure.enabled = false;
let air = 3.5,
  hot = 0;
wind.sources.length = 0;
wind.addSource((x, y, z, o) => {
  o.x += air;
  o.y += hot;
});
const said = [];
session.say = t => said.push(t);
const last = () => said[said.length - 1] || '';
const b = (x, y, z, n, state = 0) => world.set(X + x, Y + y, Z + z, n ? id(n) : 0, state),
  at = (x, y, z) => world.id(X + x, Y + y, Z + z),
  sp = () => rot.speed(X, Y, Z),
  M = () => wm.at(X, Y, Z);
const clear = () => {
  for (const [e] of [...components.grid]) get('entities').remove(e);
  for (let i = -9; i <= 9; i++)
    for (let j = -9; j <= 9; j++)
      for (let y = -9; y <= 9; y++)
        if (at(i, y, j)) world.setCell(X + i, Y + y, Z + j, 0, 0, 0);
  ticks(8);
};
/** a windmill with its axle along z on a wall; arms n long */
const mill = (n = 0, arms = 4, block = WOOL) => {
  clear();
  for (let y = -8; y <= 0; y++)
    for (let i = -1; i <= 1; i++) b(i, y, -1, 'stone');
  b(0, 0, 0, 'windmill', 2);
  const D = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1]
  ].slice(0, arms);
  for (const [i, j] of D)
    for (let q = 1; q <= n; q++) b(i * q, j * q, 0, block);
  ticks(4);
};
const WOOL = 'cotton_white',
  FRESH = R.freshWind;
const start = (way = 1) => wm.start(session, 0, X, Y, Z, way),
  grids = () => components.grid.size;

{
  mill(0, 4, WOOL);
  start();
  ok(!M() && /Attach/.test(last()), 'without blocks it does not start and says what to do');
}

{
  mill(4, 4, WOOL);
  start();
  ticks(4);
  ok(M() && grids() === 1 && !at(1, 0, 0) && at(0, 0, 0) === id('windmill'),
    'its sails leave the world and are one machine; the box stays');
  ticks(500);
  const w = sp();
  ok(w > .17 && w <= R.topSpeed * 16 / 128 + .01,
    `16 of cotton in a fresh wind: two turns a minute, as in Create (${(w * 9.549).toFixed(1)})`);
  const m = M(),
    g = physicsWorld.bodies.get(m.e),
    a = physicsWorld.cellWorld(g, m.k);
  ok(Math.hypot(a.x - X - .5, a.y - Y - .5, a.z - Z - .5) < .01, 'its hub stays in the box');
  ok(m.count === 16, 'every block counts');
  const a0 = m.a;
  ticks(20);
  const da = ((M().a - a0) % 6.2832 + 6.2832) % 6.2832;
  ok(Math.abs(da - w) < .03, `the sails go as fast as the axle (${da.toFixed(2)})`);
  air = 0;
  ticks(600);
  ok(Math.abs(sp()) < .02, 'no wind: it stops');
  air = 20;
  ticks(400);
  ok(sp() > w * 1.8 && sp() < w * 2.4, 'in a storm it is twice as fast, not more');
  air = FRESH;
  M().stop = true;
  ticks(300);
  ok(!M() && !grids() && at(4, 0, 0) === id(WOOL) && at(0, -4, 0) === id(WOOL) && at(-4, 0, 0) === id(WOOL),
    'stopped: the blocks are where they were');
}

{
  mill(4, 4, WOOL);
  start(-1);
  ticks(400);
  ok(sp() < -.15, 'the other way round');
}

{
  mill(4, 1, WOOL);
  start();
  air = 7;
  ticks(900);
  ok(sp() > .001 && M().a > .01, `one arm on one side turns too: nobody checks the shape (${sp().toFixed(3)})`);
  air = FRESH;
}
// strength: how much it can pull
/** a full disc of a block, how strong and how fast */
const disc = (n, block, w = FRESH) => {
  air = w;
  clear();
  for (let y = -8; y <= 0; y++) b(0, y, -1, 'stone');
  b(0, 0, 0, 'windmill', 2);
  let left = n;
  for (let r = 1; r <= 6; r++)
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++)
        if (Math.max(Math.abs(i), Math.abs(j)) === r && left > 0) {
          world.setCell(X + i, Y + j, Z, id(block), 0, 0);
          left--;
        } ticks(4);
  start();
  ticks(1600);
  const m = M(),
    v = sp(),
    f = rot.drives.get('windmill')({
      id: 'w' + [X, Y, Z],
      at: { x: X + .5, y: Y + .5, z: Z + .5 }
    });
  return { v, rpm: v * 9.549, pull: f.push, power: v * f.push, m };
};
{
  const c8 = disc(8, WOOL),
    i128 = disc(128, 'iron'),
    c128 = disc(128, WOOL),
    w128 = disc(128, 'oak_planks'),
    s128 = disc(128, 'stone');
  const t = q => `${q.rpm.toFixed(1)} turns/min, pull ${q.pull.toFixed(1)}`;
  console.log('     8 cotton:', t(c8), '| 128 iron:', t(i128), '| 128 stone:', t(s128), '| 128 planks:', t(w128),
    '| 128 cotton:', t(c128));
  ok(i128.pull <= c8.pull && i128.v <= c8.v, '128 of iron are no better than 8 of cotton');
  ok(c128.rpm > 14.5 && c128.rpm <= 16.1,
    `128 of cotton in a fresh wind: Create's 16 turns a minute (${c128.rpm.toFixed(1)})`);
  ok(w128.pull > s128.pull * 3 && c128.pull > w128.pull * 2, 'cotton, then planks, then stone');
  const calm = disc(128, WOOL, 1.75),
    storm = disc(128, WOOL, 7);
  ok(storm.power > calm.power * 5,
    `a storm gives ${(storm.power / calm.power).toFixed(1)} times the power of a calm day`);
  air = FRESH;
}

{
  const every = registry.defs.filter(d => d && registryCollides(d) && !d.hidden);
  let odd = [];
  for (const d of every) {
    const v = physicsWorld.bulk({ id: d.id, state: 0 }).v / (1 + (physicsWorld.density(d.id) / R.halfWeight) ** 1.5);
    if (!(v >= 0 && v <= 1.001)) odd.push(d.name);
  }
  ok(every.length > 100 && !odd.length,
  `every block has a worth from its material (${every.length} blocks) ${odd}`);
}

function registryCollides(d) {
  return registry.collision[d.id];
}
// ---- building while it turns
{
  mill(3, 4, WOOL);
  start();
  ticks(120);
  const hub = () => {
      const m = M(),
        g = physicsWorld.bodies.get(m.e);
      return [...g.cells].find(([, v]) => v.id === id('windmill_hub'))[0];
    },
    xyz = k => [k & 255, k >> 8 & 255, k >> 16 & 255];
  let gone = 0,
    off = 0;
  const attach = (dx, dy, dz, face) => {
    const m = M();
    if (!m) return gone++;
    const g = physicsWorld.bodies.get(m.e),
      q = xyz(hub()),
      at = [q[0] + dx, q[1] + dy, q[2] + dz],
      w = physicsWorld.cellWorld(g, key(...at));
    Object.assign(playerPosition, { x: w.x, y: w.y - 1, z: w.z + 2 });
    client.send('grid_place', {
      e: m.e,
      item: get('items').byName.get(WOOL).id,
      x: at[0],
      y: at[1],
      z: at[2],
      face,
      sub: 0,
      at: [0, 0, 0]
    });
    ticks(3);
  };
  for (let r = 3; r < 6; r++) {
    attach(r, 0, 0, 0);
    attach(-r, 0, 0, 1);
    attach(0, r, 0, 2);
    attach(0, -r, 0, 3);
    const m = M();
    if (m) {
      const a = physicsWorld.cellWorld(physicsWorld.bodies.get(m.e), hub());
      off = Math.max(off, Math.hypot(a.x - X - .5, a.y - Y - .5, a.z - Z - .5));
    }
  }
  ok(!gone && M()?.count === 24 && grids() === 1,
    `12 blocks attached to turning sails, on every side: they stay whole (${M()?.count} blocks, ${grids()} machine)`
    );
  ok(off < .02, 'and on their axle');
  const n = M()?.count;
  attach(6, 0, 0, 0);
  attach(2, 0, 0, 4);
  ok(M()?.count === n && /flat/.test(last()), 'not further out than 6, not out of their plane');
  ticks(100);
  M().stop = true;
  ticks(500);
  ok(!M() && at(6, 0, 0) === id(WOOL) && at(-6, 0, 0) === id(WOOL) && at(0, 6, 0) === id(WOOL) && at(0, -6, 0) ===
    id(WOOL), 'stopped: all of it is in the world, the new ones too');
}

{
  mill(5, 4, WOOL);
  start();
  const t = n => {
      for (let i = 1; i < 1200; i++) {
        ticks(1);
        if (sp() > n) return i / 20;
      }
      return 99;
    },
    light = t(.15);
  ok(light < 12, `it gets going in ${light} s`);
}

{
  clear();
  for (let y = -8; y <= 0; y++) b(0, y, -1, 'stone');
  b(0, 0, 0, 'windmill', 2);
  for (let i = -8; i <= 8; i++)
    for (let y = -8; y <= 8; y++)
      if (i || y) world.setCell(X + i, Y + y, Z, id(WOOL), 0, 0);
  ticks(3);
  start();
  ok(!M() && /hit something/.test(last()), 'blocks further out than 6 are not taken, and in the way: it says so');
  for (let i = -9; i <= 9; i++)
    for (let y = -9; y <= 9; y++)
      if (Math.max(Math.abs(i), Math.abs(y)) > 6) world.setCell(X + i, Y + y, Z, 0, 0, 0);
  ticks(3);
  start();
  ticks(5);
  ok(M()?.count === 168, `13 x 13 - 1 = ${M()?.count} blocks`);
  const f = rot.drives.get('windmill')({
    id: 'w' + [X, Y, Z],
    at: { x: X + .5, y: Y + .5, z: Z + .5 }
  });
  ok(Math.abs(f.push / (f.hold - M().weight * R.drag) - R.topSpeed) < .01 && Math.abs(f.hold - 128 * R.strength) <
    1, 'as strong as 128 of them, as in Create');
  const t0 = performance.now();
  ticks(100);
  console.log('ms per tick with 168 sails', ((performance.now() - t0) / 100).toFixed(2));
}

{
  mill(4, 4, WOOL);
  b(3, 3, 0, 'stone');
  ticks(2);
  start();
  ok(!M() && /Stone/.test(last()) && at(4, 0, 0) === id(WOOL),
    'something in the way of the round: it does not start, and names it');
}

{
  mill(4, 4, WOOL);
  start();
  ticks(200);
  b(4, 1, 0, 'stone');
  ticks(120);
  ok(sp() === 0 && M().blocked, 'a block put into its way stops it');
  const a = M().a;
  ticks(40);
  ok(M().a === a, 'it stands');
  b(4, 1, 0, 0);
  ticks(300);
  ok(sp() > .12, 'taken away: it goes on');
  b(0, 0, 0, 0);
  ticks(3);
  ok(!M() && ![...wm.mills].length, 'the box is mined');
  const g = [...components.grid][0]?.[0],
    y0 = components.pos.get(g)?.y;
  ticks(40);
  ok(g !== undefined && (!components.pos.get(g) || components.pos.get(g).y < y0 - 2), 'its sails fall');
}

{
  mill(4, 4, WOOL);
  start();
  ticks(60);
  const m = M(),
    g = physicsWorld.bodies.get(m.e),
    map = new Map(g.cells);
  for (const [q, v] of map)
    if (v.id !== id('windmill_hub')) {
      map.delete(q);
      break;
    } physicsWorld.setCells(m.e, map);
  ticks(3);
  ok(M()?.count >= 12 && M().count < 16, 'mine a block of a turning sail: what hung on it goes, the rest turns on');
}

{
  mill(4, 4, WOOL);
  for (let i = -8; i <= 8; i++)
    for (let j = -8; j <= 8; j++) world.setCell(X + i, Y + 9, Z + j, id('stone'), 0, 0);
  start();
  ticks(400);
  ok(Math.abs(sp()) < .02 && M().open === R.indoors, `under a wide roof next to nothing (${sp().toFixed(3)})`);
}

{
  mill(4, 4, WOOL);
  for (let i = -7; i <= 7; i++)
    for (let y = -7; y <= 7; y++)
      for (let j = -1; j <= 5; j++)
        if (Math.abs(i) === 7 || Math.abs(y) === 7 || j === 5 || j === -1) world.setCell(X + i, Y + y, Z + j, id(
          'stone'), 0, 0);
  start();
  ticks(60);
  ok(M()?.open === R.indoors, 'nor in a closed house, though the open air is near');
  hot = 6;
  ticks(100);
  ok(M().wind < .1, 'hot air does not push upright sails');
  hot = 0;
}

{
  clear();
  b(0, 0, 0, 'windmill', 0);
  for (let i = 1; i < 5; i++)
    for (const [q, r] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ]) b(q * i, 0, r * i, WOOL);
  air = 0;
  hot = 6;
  start();
  ticks(100);
  ok(M().wind > .2 && M().wind < .5,
    `sails lying flat over a fire turn a little (${M().wind.toFixed(2)} of a fresh wind)`);
  hot = 0;
  air = FRESH;
}
// on a machine
{
  mill(3, 4, WOOL);
  for (let i = -4; i <= 4; i++)
    for (let j = -7; j <= 7; j++) world.setCell(X + i, Y - 9, Z + j, id('stone'), 0, 0);
  const list = [];
  for (let y = -8; y <= 0; y++)
    for (let i = -1; i <= 1; i++) list.push([X + i, Y + y, Z - 1]);
  for (let i = -1; i <= 1; i++)
    for (let j = -5; j < -1; j++) {
      b(i, -8, j, 'stone');
      list.push([X + i, Y - 8, Z + j]);
    }
  list.push([X, Y, Z]);
  for (const [i, j] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1]
    ])
    for (let q = 1; q <= 3; q++) list.push([X + i * q, Y + j * q, Z]);
  const e = physicsWorld.gridFromWorld(list);
  ticks(20);
  let g = physicsWorld.bodies.get(e),
    hk = [...g.cells].find(([, v]) => v.id === id('windmill'))[0];
  const n = g.cells.size;
  wm.start(session, e, hk & 255, hk >> 8 & 255, hk >> 16 & 255, 1);
  ticks(5);
  g = physicsWorld.bodies.get(e);
  const m = wm.onMachine(e, hk & 255, hk >> 8 & 255, hk >> 16 & 255);
  ok(m && g.cells.size === n - 12, 'it works on a machine: the sails are a machine on it');
  ticks(500);
  const w = rot.speedOn(e, hk),
    a = physicsWorld.cellWorld(physicsWorld.bodies.get(m.e), m.k),
    o = physicsWorld.cellWorld(g, hk);
  ok(w > .08, `the wind turns it there (${w.toFixed(2)})`);
  ok(Math.hypot(a.x - o.x, a.y - o.y, a.z - o.z) < .05, 'and they stay on the axle');
  const a0 = m.a;
  ticks(20);
  ok(Math.abs(m.a - a0 - w) < .05, `as fast as the axle (${(m.a - a0).toFixed(2)})`);
  ok(/Stop the windmill/.test(physicsWorld.locks[0]({ e })), 'the wrench waits until it stands');
  m.stop = true;
  ticks(600);
  ok(!wm.onMachine(e, hk & 255, hk >> 8 & 255, hk >> 16 & 255) && physicsWorld.bodies.get(e)?.cells.size === n && grids() ===
    1, `stopped: one machine again (${physicsWorld.bodies.get(e)?.cells.size} of ${n} blocks)`);
}
end();
