// The Rust part (rust/, shared/native): the world is the one it has always been, the light rules here and there agree, threads that share rivers get the same land.
//   node tools/tests/rust.test.mjs --write     after a change that is meant to change the world: takes the new one as the one to keep
import fs from 'node:fs';
import { check, shared } from './kit.mjs';
import { createTerrain } from '../../shared/worldgen/Terrain.js';
import { TileShare } from '../../shared/worldgen/TileShare.js';
import { Generator } from '../../server/world/Generator.js';
import { Column } from '../../server/world/Column.js';
import { create } from '../../client/render/workers/native.js';
import { createLightEngine, lightRegion } from '../../shared/lighting/LightEngine.js';
import { Reach } from '../../client/render/terrain/Reach.js';
import { sources, built } from '../rust.mjs';
const { ok, end } = check('rust'), S = await shared(null, { seed: 12345 }), W0 = S.res.worldgen, FILE = new URL('./world.json', import.meta.url);
ok(built() === sources(), 'shared/native/wasm.js is built from the Rust that is here (node tools/rust.mjs)');

// ---- the world: a fingerprint of some places. It was the same in the JavaScript generator that this one took over from (0.51.1)
const print = (...arrays) => {
  let h = 2166136261;
  for (const a of arrays)
    for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619) ^ h >>> 15;
  return (h >>> 0).toString(16);
};
const world = (seed, biomes = W0.biomes) => createTerrain({
    ...W0,
    seed,
    biomes
  }, S.registry, S.liquids),
  now = {};
const box = (T, x, z, n = 32) => {
  const ids = new Uint8Array(n * n * 256),
    sts = new Uint8Array(ids.length),
    liq = new Uint16Array(ids.length);
  T.fill(x, z, x + n - 1, z + n - 1, ids, sts, liq, x, z, 256, 256 * n, 1);
  return [ids, sts, liq];
};
for (const seed of [12345, -324046398]) {
  const T = world(seed);
  for (const [x, z] of [
      [0, 0],
      [2500, -1800],
      [-5200, 3100],
      [9000, 9000],
      [251, -1580],
      [-40000, 61000]
    ]) now[`${seed} ${x} ${z}`] = print(...box(T, x, z));
}

{
  const T = world(77, null);
  for (const [x, z] of [
      [0, 0],
      [700, -400],
      [-3000, 50]
    ]) now[`classic ${x} ${z}`] = print(...box(T, x, z));
}

{
  const W = create({ blocks: S.res.blocks, liquids: S.res.liquids, worldgen: W0, seed: 12345 });
  for (const [x0, z0, sc] of [
      [0, 0, 1],
      [2496, -1792, 1],
      [2560, -1792, 4],
      [0, 0, 32]
    ]) {
    const m = W.mesh({ x0, z0, sc, N: 32 });
    now[`mesh ${x0} ${z0} ${sc}`] = print(...m.out.map(o => o.p), ...(m.probe ? [m.probe.d] : []));
  }
}
if (process.argv.includes('--write')) {
  fs.writeFileSync(FILE, JSON.stringify(now, null, 1) + '\n');
  console.log('written: tools/tests/world.json');
}
const kept = JSON.parse(fs.readFileSync(FILE, 'utf8')),
  other = Object.keys(now).filter(k => now[k] !== kept[k]);
ok(!other.length,
  `the world is the one that it was, in ${Object.keys(kept).length} places${other.length ? ': NOT at ' + other.join(' | ') + ' (meant? node tools/tests/rust.test.mjs --write)' : ''}`
  );

// ---- the order of questions changes nothing (it did, now and then, up to 0.51.1: a column took its biome from the numbers of a neighbour)
{
  const a = world(12345),
    b = world(12345),
    N = 260,
    X = 3000,
    Z = -2000,
    A = new Uint16Array(N * N);
  let bad = 0;
  const q = (T, x, z) => T.biome(x, z).index * 256 + T.surf(T.height(x, z), x, z);
  for (let z = 0; z < N; z++)
    for (let x = 0; x < N; x++) A[x + z * N] = q(a, X + x, Z + z);
  for (let x = N - 1; x >= 0; x--)
    for (let z = N - 1; z >= 0; z--)
      if (q(b, X + x, Z + z) !== A[x + z * N]) bad++;
  ok(!bad, `columns are the same in whatever order they are asked for (${bad} of ${N * N} are not)`);
}

// ---- light: the engine for machines (JavaScript) and the one for the land (Rust) follow the same rules
{
  const N = 32,
    G = 15,
    w = N + 2 * G,
    id = n => S.registry.id(n),
    T = S.terrain,
    x0 = 160,
    z0 = 64,
    y0 = T.height(x0 + 16, z0 + 16),
    e = [];
  const put = (x, y, z, v) => e.push(x0 + x, y0 + y, z0 + z, v);
  for (let x = 2; x < 26; x++)
    for (let z = 2; z < 26; z++)
      for (let y = 2; y < 9; y++) {
        const wall = x === 2 || x === 25 || z === 2 || z === 25 || y === 8 || x === 13 && y < 8 && z !== 9;
        put(x, y, z, wall ? (x + z) % 7 === 3 ? id('stone_slab') + 4096 * (y & 1) : id('stone') : 0);
      }
  put(8, 3, 8, id('torch_orange'));
  put(20, 4, 19, id('lamp'));
  put(5, 8, 5, 0);
  put(16, 3, 9, id('stone_stairs'));
  put(17, 3, 9, id('leaves'));
  put(30, 3, 30, id('torch_orange'));
  const edits = Int32Array.from(e);
  const p = create({ blocks: S.res.blocks, liquids: S.res.liquids, worldgen: W0, seed: 12345 }).mesh({ x0, z0, sc: 1, edits, N }).probe,
    R = lightRegion(w, w, 256),
    E = createLightEngine(S.registry, S.liquids, S.shapes),
    [a, st, lq] = box(T, x0 - G, z0 - G, w),
    at = (x, y, z) => y + 256 * (x + G) + 256 * w * (z + G);
  for (let i = 0; i < edits.length; i += 4) {
    const k = at(edits[i] - x0, edits[i + 1], edits[i + 2] - z0),
      v = edits[i + 3];
    a[k] = v & 255;
    st[k] = v >> 12 & 255;
    lq[k] = v >>> 20;
  }
  Object.assign(R, { a, st, lq, top: 256, yLow: 0 });
  E.prepare(R);
  E.sky(R);
  E.block(R);
  let bad = 0,
    lit = 0;
  const h = p.y1 - p.y0 + 1;
  for (let z = 0; z < N; z++)
    for (let x = 0; x < N; x++)
      for (let y = p.y0; y <= p.y1; y++) {
        const v = p.d[h * (x + N * z) + y - p.y0],
          u = R.sky[at(x, y, z)] << 12 | R.blk[at(x, y, z)];
        if (v & 4095) lit++;
        if (u !== v) bad++;
      }
  ok(!bad && lit > 500, `land and machines are lit by the same rules (${lit} cells lit by lamps, ${bad} differ)`);
}

// ---- what no way leads to is not drawn (client/render/terrain/Reach.js), and leaves deep inside a crown neither
{
  const W = create({ blocks: S.res.blocks, liquids: S.res.liquids, worldgen: W0, seed: 12345 }),
    N = 32,
    id = n => S.registry.id(n),
    y0 = 200,
    room = hole => {
      const e = [];
      for (let x = 20; x < 76; x++)
        for (let y = 180; y < 236; y++)
          for (let z = 20; z < 76; z++) {
            const edge = v => v === 20 || v === 75,
              wall = edge(x) || edge(z) || y === 180 || y === 235;
            if (wall && !(hole && x === 75 && y > 200 && y < 206 && z > 48 && z < 52)) e.push(x, y, z, id('stone'));
          }
      return Int32Array.from(e);
    };
  const look = (hole, eye) => {
    const R = new Reach(N);
    for (let a = -1; a < 4; a++)
      for (let b = -1; b < 4; b++) R.set(a, b, W.mesh({ x0: a * N, z0: b * N, sc: 1, edits: room(hole), N }).links);
    R.update(...eye);
    return R;
  };
  const shut = look(false, [50, 206, 50]),
    open = look(true, [50, 206, 50]),
    out = look(false, [-20, 206, 50]);
  ok(shut.has(1, 6, 1) && shut.has(2, 6, 1) && !shut.has(3, 6, 1) && !shut.has(1, 4, 1) && !shut.has(-1, 6, 1),
    'from a closed hall nothing beyond its walls is drawn');
  ok(shut.hides(100, 200, 50, 101, 202, 51) && !shut.hides(60, 200, 50, 61, 202, 51),
    'nor who stands out there, but who stands in here is');
  ok(open.has(3, 6, 1) && !open.has(-1, 6, 1),
    'through a hole in the wall one sees what lies that way, and only that');
  ok(out.has(3, 7, 1) && out.has(-1, 6, 1), 'from outside one sees past it');
  const e = [];
  for (let x = 0; x < 9; x++)
    for (let y = 0; y < 9; y++)
      for (let z = 0; z < 9; z++) e.push(8 + x, y0 + y, 8 + z, id('leaves'));
  const q = d => W.mesh({ x0: 0, z0: 0, sc: 1, edits: Int32Array.from(e), N, leafDepth: d }).out.reduce((t, o) => {
    for (let i = 0; i < o.p.length; i += 12)
      if (o.p[i + 1] >= y0 * 8) t += o.p[i + 4] * o.p[i + 5] / 64;
    return t;
  }, 0);
  ok(q(0) === 6 * 9 * 81 && q(2) === 6 * 2 * 81,
    `a crown is drawn two leaves deep, not all through (${q(0)} and ${q(2)} faces)`);
}

// ---- rivers: one thread works a tile out, the others take it, and get the same land
{
  const a = world(12345),
    b = world(12345),
    c = world(12345),
    told = [];
  const A = new TileShare(a),
    B = new TileShare(b);
  A.join(null, m => {
    told.push(m);
    B.add(structuredClone(m));
  });
  const want = A.lacks(2000, -2000, 2400, -1600);
  ok(want.length > 0, `places that nobody has looked at lack their rivers (${want.length} tiles)`);
  for (const [i, j] of want) a.tiles.make(i, j);
  A.own();
  ok(told.length >= want.length && B.covers(2000, -2000, 2400, -1600), 'what one works out the other knows');
  let same = 0;
  for (let x = 2000; x < 2400; x += 7)
    for (let z = -2000; z < -1600; z += 7)
      if (JSON.stringify([b.height(x, z), b.waterAt(x, z), b.course(x, z)]) === JSON.stringify([c.height(x, z), c.waterAt(x, z), c.course(x, z)
        ])) same++;
  ok(same === 58 * 58, 'the land is the same with rivers from somebody else');
  ok(!b.tiles.made(), 'and nothing was worked out twice');
}

// ---- the server's helper thread: the same columns, only made elsewhere
{
  const { Worker } = await import('node:worker_threads'), { compiled } = await import('../../shared/native/native.js'), T = world(12345), t = new Worker(new URL(
    '../../server/node/gen.mjs', import.meta.url)), w = {
    postMessage: (m, l) => t.postMessage(m, l),
    terminate: () => t.terminate()
  };
  t.on('message', data => w.onmessage({ data }));
  t.on('error', e => {
    throw e;
  });
  w.postMessage({
    type: 'init',
    blocks: S.res.blocks,
    liquids: S.res.liquids,
    worldgen: W0,
    seed: 12345,
    native: compiled()
  });
  const tiles = new TileShare(T),
    G = new Generator({ terrain: T, tiles, worker: w });
  G.ask(12, -7);
  G.ask(13, -7);
  let p = null,
    q = null;
  for (let i = 0; i < 400 && !(p && q); i++) {
    await new Promise(f => setTimeout(f, 25));
    p ||= G.take(12, -7);
    q ||= G.take(13, -7);
  }
  G.stop();
  const cells = part => {
    const c = Column.from(0, 0, part),
      o = new Float64Array(65536);
    for (let i = 0; i < o.length; i++) o[i] = c.cell(i);
    return print(o);
  };
  ok(p && q && cells(p) === cells(T.column(12, -7)) && cells(q) === cells(T.column(13, -7)),
    'the helper thread makes the same columns');
}
end();
