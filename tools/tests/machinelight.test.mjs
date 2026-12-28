// Torches on machines: where they hold, what takes them off, that they come along with the wrench and back, and the light they bake into the machine.
import { check, testServer, fakeClient, pace } from './kit.mjs';
import { createGridLight } from '../../vanilla/physics/gridLight.js';
import { key, kx, ky, kz, unpack } from '../../vanilla/physics/cells.js';
const { ok, end } = check('machine light');
const { server } = await testServer(), cl = fakeClient(server), k = server.container, get = n => k.get(n), world = get('world'),
  reg = get('registry'), c = get('ecs').c, items = get('items'), id = n => reg.id(n);
const ticks = n => {
  for (let i = 0; i < n; i++) server.tick();
};
ticks(60);
const s = [...get('sessions')][0],
  p = c.pos.get(s.e),
  X = Math.round(p.x),
  Z = Math.round(p.z),
  Y = 200;
get('system:survival').on = false;
get('system:weather').set('clear', true);
get('commands').run((s.op = true, s), 'weather hold');
get('system:structure').enabled = false;
{
  const nat = world.isNatural.bind(world);
  world.isNatural = (x, y, z) => y === Y - 1 || nat(x, y, z);
}
for (let x = -8; x <= 8; x++)
  for (let z = -8; z <= 8; z++)
    for (let y = Y - 1; y < Y + 8; y++) world.set(X + x, y, Z + z, y === Y - 1 ? id('stone') : 0);
Object.assign(p, { x: X + .5, y: Y, z: Z - 3 });
ticks(30);
const T = id('torch_orange'),
  item = n => items.byName.get(n).id,
  cells = e => unpack(c.grid.get(e).cells),
  torches = e => [...cells(e)].filter(([, b]) => b.id === T);
const wrench = (x, y, z) => {
  const was = new Set([...c.grid].map(([e]) => e));
  get('actions').get('assemble')(s, {
    hit: { x, y, z }
  });
  const e = [...c.grid].map(([e]) => e).find(e => !was.has(e));
  ticks(3);
  return e;
};
const place = (e, q, face, what = 'torch_orange') => {
  cl.send('grid_place', { e, item: item(what), x: q[0], y: q[1], z: q[2], face, sub: 0 });
  ticks(2);
};
// a wooden block of 3 x 1 x 1, a slab at its end
for (let x = 0; x < 3; x++) world.set(X + x, Y, Z, id('oak_planks'));
let e = wrench(X, Y, Z);
const org = [...cells(e).keys()].map(q => [kx(q), ky(q), kz(q)]).sort((a, b) => a[0] - b[0]);
place(e, org[1], 2);
ok(torches(e).length === 1 && torches(e)[0][1].state === 0, 'a torch stands on a machine');
place(e, org[1], 3);
ok(torches(e).length === 1, 'none under it');
place(e, org[1], 5);
ok(torches(e).length === 2 && torches(e).some(([, b]) => b.state === 3), 'one hangs on its side');
const find = st => torches(e).find(([, b]) => b.state === st)[0],
  at = q => [kx(q), ky(q), kz(q)];
const n0 = cells(e).size;
place(e, at(find(0)), 2, 'oak_planks');
place(e, at(find(0)), 0);
ok(cells(e).size === n0 && c.grid.size === 1, 'nothing can be put on a torch');
ticks(20 * 60);
ok(torches(e).length === 2 && cells(e).size === n0 && !(c.gridState.get(e)?.layers.length),
  'a minute later nothing burns and both are there');
// back into the world, and again
get('actions').get('assemble')(s, {
  grid: { e }
});
ticks(5);
const inWorld = () => {
  let n = 0;
  for (let x = -4; x < 7; x++)
    for (let y = -1; y < 4; y++)
      for (let z = -4; z < 5; z++)
        if (world.id(X + x, Y + y, Z + z) === T) n++;
  return n;
};
ok(!c.grid.has(e) && inWorld() === 2, 'the wrench puts it back with its torches');
let w0 = null;
for (let x = -4; x < 7 && !w0; x++)
  for (let y = -1; y < 3 && !w0; y++)
    for (let z = -4; z < 5; z++)
      if (world.id(X + x, Y + y, Z + z) === id('oak_planks')) {
        w0 = [X + x, Y + y, Z + z];
        break;
      }
e = wrench(...w0);
ok(e && torches(e).length === 2 && !inWorld(), 'and takes them along again');
// taking away what they hang on
const mid = [...cells(e)].find(([q, b]) => b.id !== T && torches(e).every(([t]) => Math.abs(kx(t) - kx(q)) + Math.abs(ky(t) - ky(q)) + Math.abs(kz(t) - kz(q)) === 1))[0];
cl.send('grid_break', { e, x: kx(mid), y: ky(mid), z: kz(mid), sub: 0 });
ticks(3);
ok([...c.grid].every(([g]) => !torches(g).length), 'without the block they hang on they are gone');
for (const [g] of [...c.grid]) get('entities').remove(g);
// water
for (let x = 0; x < 2; x++) world.set(X + x, Y, Z, id('oak_planks'));
e = wrench(X, Y, Z);
place(e, at([...cells(e).keys()][0]), 2);
ok(torches(e).length === 1, 'another torch');
const t0 = torches(e)[0][0],
  b0 = get('system:physicsWorld').bodies.get(e),
  w = get('system:physicsWorld').cellWorld(b0, t0);
const wx = Math.floor(w.x),
  wy = Math.floor(w.y),
  wz = Math.floor(w.z);
for (let y = 0; y < 3; y++)
  for (let x = -3; x <= 3; x++)
    for (let z = -3; z <= 3; z++) world.setCell(wx + x, wy + y, wz + z, 0, 0, get('liquids').WATER << 8 | 8);
const lit = world.liquid(wx, wy, wz);
ticks(8);
ok(lit && !torches(e).length, 'water puts it out');
// ---- the light in its blocks: a wall with a torch on one side
const GL = createGridLight({ registry: reg, liquids: get('liquids'), shapes: get('shapes') }),
  M = new Map(),
  W = id('stone');
for (let x = 0; x < 12; x++)
  for (let z = 0; z < 9; z++) M.set(key(x + 5, 5, z + 5), { id: W, state: 0 });
for (let y = 6; y < 10; y++)
  for (let z = 0; z < 9; z++) M.set(key(11, y, z + 5), { id: W, state: 0 });
ok(GL.bake(M) === null, 'no torch, no light');
M.set(key(8, 6, 9), { id: T, state: 0 });
const B = GL.bake(M),
  o = [0, 0, 0],
  r = q => q >> 8;
ok(r(B.level(8, 6, 9)) === 14 && r(B.level(9, 6, 9)) === 13 && r(B.level(10, 6, 9)) === 12 && B.level(11, 6, 9) ===
  -1, 'levels fall by one a block, as in the world');
ok(r(B.level(12, 6, 9)) < 6, `behind the wall it is dark (${r(B.level(12, 6, 9))} instead of 10)`);
const near = GL.corner(B, [8, 6, 9], 1, 1, [0, 0, 0])[0],
  far = GL.corner(B, [5, 6, 5], 1, 1, o)[0];
ok(near > .85 && far < near && far > .3,
  `the floor is bright by the torch and darker away from it (${near.toFixed(2)}, ${far.toFixed(2)})`);
ok(GL.sources(M).length === 1 && String(GL.sources(M)[0].emit) === '14,9,3',
  'it shines on the world once, in its own colour');
const big = new Map();
for (let x = 0; x < 16; x++)
  for (let y = 0; y < 16; y++)
    for (let z = 0; z < 16; z++) big.set(key(x, y, z), { id: W, state: 0 });
big.set(key(8, 16, 8), { id: T, state: 0 });
const t1 = performance.now();
GL.bake(big);
const bake = performance.now() - t1;
ok(bake < 60 * pace(), `the largest machine takes ${bake.toFixed(1)} ms`);
end();
