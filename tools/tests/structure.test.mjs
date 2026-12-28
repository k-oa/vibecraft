// Structural integrity tests (node tools/tests/structure.test.mjs): vanilla/structure on the real server.
// Natural terrain never collapses; trees fall when their trunk is cut; built blocks reach out only as far as their
// material's span; blocks that lose support fall and land as blocks (leaves break).
import { check, testServer, fakeClient, pace } from './kit.mjs';
import { cellId } from '../../shared/world/coords.js';
const { ok, fail, end } = check('structure');

const { server } = await testServer({
  onError: (where, err) => {
    fail('ERROR ' + where + ': ' + err.stack);
  }
});
const cl = fakeClient(server),
  w = cl.of('welcome')[0];
const k = server.container,
  world = k.get('world'),
  registry = k.get('registry'),
  ecs = k.get('ecs'),
  st = k.get('system:structure');
const id = n => registry.id(n),
  blk = (x, y, z) => cellId(world.cell(x, y, z));
const ticks = n => {
  for (let i = 0; i < n; i++) server.tick();
};
const settle = (sec = 15) => {
  for (let i = 0; i < sec * 20; i++) {
    server.tick();
    if (!st.pending && !st.falling) return true;
  }
  return false;
};
ticks(60);
const [sx, , sz] = w.spawn.x !== undefined ? [w.spawn.x, w.spawn.y, w.spawn.z] : w.spawn;
const X = Math.round(sx),
  Z = Math.round(sz);
const ground = (x, z) => {
  for (let y = world.H - 1; y > 0; y--) {
    const b = blk(x, y, z);
    if (b && b !== id('leaves') && b !== id('wood') && registry.hasCollision(b)) return y;
  }
  return 0;
};
// a flat open n x m patch (same ground height, nothing above it) near (x, z), searched in rings of 8
function flat(x, z, n, m = n) {
  for (let r = 0; r < 12; r++)
    for (let a = -r; a <= r; a++)
      for (const [qx, qz] of [
          [x + a * 8, z - r * 8],
          [x + a * 8, z + r * 8],
          [x - r * 8, z + a * 8],
          [x + r * 8, z + a * 8]
        ]) {
        const g = ground(qx, qz);
        let good = g > 0;
        for (let i = -1; i <= n && good; i++)
          for (let j = -1; j <= m && good; j++) {
            if (ground(qx + i, qz + j) !== g) good = false;
            for (let y = g + 1; y < g + 16 && good; y++) {
              const b = blk(qx + i, y, qz + j);
              if (b && registry.hasCollision(b)) good = false;
            } // grass and flowers do not count
          }
        if (good) return [qx, g, qz];
      }
  throw new Error('no flat patch near ' + x + ' ' + z);
}
const count = (x0, x1, y0, y1, z0, z1, b) => {
  let n = 0;
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) n += blk(x, y, z) === b;
  return n;
};

// ---- natural terrain: digging out a cave under it does not bring anything down
{
  const gx = X + 3,
    gz = Z + 3,
    gy = ground(gx, gz);
  for (let x = gx - 2; x <= gx + 2; x++)
    for (let z = gz - 2; z <= gz + 2; z++)
      for (let y = gy - 4; y <= gy - 2; y++) world.set(x, y, z, 0);
  settle();
  ok(blk(gx, gy, gz) !== 0 && blk(gx, gy - 1, gz) !== 0 && !st.falling,
    `a 5x5 cave dug under the ground: the ground above stays (natural terrain is anchored)`);
}

// ---- a generated tree: standing as generated, falls when its trunk is cut; logs land, leaves break
{
  let tree = null;
  for (let r = 0; r < 60 && !tree; r++)
    for (let a = -r; a <= r && !tree; a++)
      for (const [x, z] of [
          [X + a, Z - r],
          [X + a, Z + r],
          [X - r, Z + a],
          [X + r, Z + a]
        ]) {
        const gy = ground(x, z);
        const freeTrunk = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ].every(([i, j]) => !blk(x + i, gy + 1, z + j) && !blk(x + i, gy + 2, z + j) && !blk(x + i, gy + 3, z +
          j));
        if (freeTrunk && blk(x, gy + 1, z) === id('wood') && blk(x, gy + 5, z) === id('wood') && blk(x, gy + 6,
          z) !== id('wood') && world.isNatural(x, gy + 1, z)) {
          tree = [x, gy, z];
          break;
        }
      }
  ok(!!tree, 'found a generated tree near spawn' + (tree ? ' at ' + tree.join(' ') : ''));
  if (tree) {
    const [tx, ty, tz] = tree, logs = () => count(tx - 3, tx + 3, ty + 1, ty + 9, tz - 3, tz + 3, id('wood')),
      leaves = () => count(tx - 2, tx + 2, ty + 4, ty + 8, tz - 2, tz + 2, id('leaves'));
    const L0 = leaves();
    // touching the canopy (taking one leaf) checks the tree: as generated, every leaf is held
    world.set(tx + 2, ty + 4, tz + 2, 0);
    settle();
    ok(leaves() === L0 - (L0 > 0 ? 1 : 0) || leaves() >= L0 - 1,
      `a generated tree stands as generated: ${leaves()} of ${L0} leaves still there after touching it`);
    world.set(tx, ty + 1, tz, 0);
    ok(settle(), 'the tree finished falling');
    const leafLeft = leaves(),
      logGrids = [...ecs.c.grid.values()].filter(g => {
        for (let i = 1; i < g.cells.length; i += 2)
          if ((g.cells[i] & 4095) === id('wood')) return true;
        return false;
      });
    if (blk(tx, ty + 5, tz) === id('wood')) {
      const col = [];
      for (let y = ty; y <= ty + 8; y++) col.push(registry.def(blk(tx, y, tz)).name);
      console.log('  trunk column now:', col.join(' '));
    }
    ok(blk(tx, ty + 5, tz) !== id('wood') && logGrids.length === 1,
      `cutting the bottom log brings the tree down as one physics body (vanilla/physics; tools/tests/physics.test.mjs covers the fall)`
      );
    ok(leafLeft === 0, `no leaves of it are left in the world (${leafLeft} of ${L0})`);
  }
}

// ---- leaves can't hold a log: one placed on top of a canopy crashes down through it to the ground
{
  let spot = null;
  for (let r = 0; r < 60 && !spot; r++)
    for (let a = -r; a <= r && !spot; a++)
      for (const [x, z] of [
          [X + a, Z - r],
          [X + a, Z + r],
          [X - r, Z + a],
          [X + r, Z + a]
        ]) {
        let y = world.H - 1;
        while (y > 0 && !blk(x, y, z)) y--;
        if (blk(x, y, z) === id('leaves') && blk(x, y - 1, z) === id('leaves') && world.isNatural(x, y, z)) {
          spot = [x, y, z];
          break;
        }
      }
  ok(!!spot, 'found the top of a canopy');
  if (spot) {
    const [x, y, z] = spot, g = ground(x, z);
    world.set(x, y + 1, z, id('wood'));
    settle();
    ok(blk(x, y + 1, z) === 0 && blk(x, y, z) !== id('leaves') && blk(x, g + 1, z) === id('wood'),
      `a log placed on leaves crashed through the canopy and landed on the ground (${y + 1} -> ${g + 1})`);
  }
}

// ---- built structures: a stone bridge reaches 8 blocks out from its pillar, the 9th falls
{
  const [bx, g0, bz] = flat(X + 8, Z - 12, 12, 1), by = g0 + 8;
  for (let y = g0 + 1; y <= by; y++) world.set(bx, y, bz, id('stone'));
  for (let a = 1; a <= 10; a++) world.set(bx + a, by, bz, id('stone'));
  settle();
  const span = [];
  for (let a = 1; a <= 10; a++) span.push(blk(bx + a, by, bz) === id('stone') ? 1 : 0);
  ok(span.slice(0, 8).every(v => v) && !span[8] && !span[9],
    `stone bridge from a pillar: ${span.join('')} (8 blocks held, the rest fell)`);
  // take the pillar out from under: everything on it comes down
  world.set(bx, g0 + 1, bz, 0);
  settle();
  const pieces = [...ecs.c.grid.values()].map(g => g.cells.length / 2).sort((a, b) => b - a);
  ok(count(bx, bx + 10, by, by, bz, bz, id('stone')) === 0 && pieces[0] >= 14,
    `the pillar was knocked out at the bottom: the whole bridge came down as one rigid body (${pieces[0]} blocks)`
    );
}

// ---- a block placed in mid-air falls; a slab hanging under a held block stays
{
  const [hx, g1, hz] = flat(X - 10, Z + 10, 6, 1), hy = g1 + 12;
  world.set(hx, hy, hz, id('stone'));
  settle(); // (there is water below: wood would float, chemistry.test.mjs)
  ok(blk(hx, hy, hz) === 0 && blk(hx, g1 + 1, hz) === id('stone'),
    'a stone placed in mid-air fell and landed on the ground');
  for (let y = g1 + 1; y <= hy; y++) world.set(hx + 3, y, hz, id('stone'));
  world.set(hx + 4, hy, hz, id('stone'));
  world.set(hx + 4, hy - 1, hz, id('wood_slab'));
  settle();
  ok(blk(hx + 4, hy, hz) === id('stone') && blk(hx + 4, hy - 1, hz) === id('wood_slab'),
    'a slab hanging under a held block stays');
}

// ---- natural ground holds as long as it is part of the earth: a clump that was dug free falls with what stands on it; a small island that always floated stays
{
  let q = null;
  for (let r = 0; r < 120 && !q; r += 2)
    for (let a = 0; a < 12 && !q; a++) {
      const x = X + Math.round(Math.cos(a * .52) * r),
        z = Z + Math.round(Math.sin(a * .52) * r),
        g = ground(x, z);
      let good = g > 3;
      for (let i = -2; i < 3 && good; i++)
        for (let j = -2; j < 3 && good; j++) {
          if (ground(x + i, z + j) !== g) good = false;
          for (let y = -2; y < 16 && good; y++) {
            const v = blk(x + i, g + y, z + j);
            if (y > 0 ? v && registry.hasCollision(v) : !v || registry.flows[v] || !world.isNatural(x + i, g + y,
                z + j)) good = false;
          }
        }
      if (good) q = [x, g, z];
    }
  const [cx, g1, cz] = q, dig = (x, y, z) => world.set(cx + x, g1 + y, cz + z, 0);
  world.set(cx, g1 + 1, cz, id('wood'));
  world.set(cx, g1 + 2, cz, id('wood'));
  settle();
  for (let x = -1; x < 2; x++)
    for (let z = -1; z < 2; z++)
      if (x || z) {
        dig(x, 0, z);
        dig(x, -1, z);
      } settle();
  ok(blk(cx, g1 + 2, cz) === id('wood') && blk(cx, g1, cz), 'a post on a pillar of earth stays');
  const was = blk(cx, g1, cz);
  dig(0, -1, 0);
  settle();
  ok(was && blk(cx, g1 + 2, cz) !== id('wood') && !world.isNatural(cx, g1, cz),
    'dug free underneath it comes down, earth and all');
  const nat = world.isNatural.bind(world),
    gen = world.terrain.genPacked,
    iy = g1 + 14,
    isle = (x, y, z) => y === iy && Math.abs(x - cx) < 3 && Math.abs(z - cz) < 3;
  st.enabled = false;
  for (let x = -2; x < 3; x++)
    for (let z = -2; z < 3; z++) world.set(cx + x, iy, cz + z, id('stone'));
  st.enabled = true;
  world.isNatural = (x, y, z) => isle(x, y, z) && !!blk(x, y, z) || nat(x, y, z);
  world.terrain.genPacked = (x, y, z) => isle(x, y, z) ? id('stone') : gen.call(world.terrain, x, y, z);
  world.set(cx, iy + 1, cz, id('wood'));
  world.set(cx + 2, iy, cz + 2, 0);
  settle();
  ok(blk(cx, iy + 1, cz) === id('wood') && blk(cx + 1, iy, cz) === id('stone'),
    'one can build and dig on a small island that floats by nature');
  world.isNatural = nat;
  world.terrain.genPacked = gen;
}

// ---- sand is a block like others, on a beach and in the air
{
  const [cx, g1, cz] = flat(X - 14, Z - 14, 5, 1), y = g1 + 5;
  world.set(cx, y, cz, id('sand'));
  settle();
  ok(blk(cx, y, cz) === 0 && blk(cx, g1 + 1, cz) === id('sand'), 'sand put in the air falls');
  for (let a = g1 + 1; a <= y; a++) world.set(cx + 3, a, cz, id('sand'));
  world.set(cx + 4, y, cz, id('sand'));
  world.set(cx + 5, y, cz, id('sand'));
  settle();
  ok(blk(cx + 4, y, cz) === id('sand') && !blk(cx + 5, y, cz), 'it reaches one block out from a pillar');
}

// ---- big structures cost a bounded amount of work: a 40x40 stone floor on one corner pillar
{
  const fx = X + 40,
    fz = Z + 40;
  const me = ecs.c.pos.get(k.get('sessions').map.values().next().value.e);
  me.x = fx + 20;
  me.z = fz + 20;
  ticks(40); // load the columns there
  const fy = Math.max(ground(fx, fz), 0) + 20;
  for (let y = ground(fx, fz) + 1; y < fy; y++) world.set(fx, y, fz, id('stone'));
  st.enabled = false;
  for (let a = 0; a < 40; a++)
    for (let b = 0; b < 40; b++) world.set(fx + a, fy, fz + b, id('stone'));
  st.enabled = true;
  world.set(fx + 1, fy, fz, 0);
  const t0 = performance.now(),
    lost = st.check(fx + 20, fy, fz + 20),
    ms = performance.now() - t0;
  ok(ms < 50 * pace() && lost.length > 1000,
    `the 1600-block floor is checked in ${ms.toFixed(1)} ms: ${lost.length} blocks out of reach of the pillar`);
  settle();
  ok(blk(fx + 3, fy, fz + 3) === id('stone') && blk(fx + 30, fy, fz + 30) === 0,
    'near the pillar the floor stays, far corners fell');
}

end();
