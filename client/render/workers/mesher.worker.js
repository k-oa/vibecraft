// Mesher worker (Project 1): builds the mesh for one chunk column (scale 1) or one LOD node (scale 2..64).
// Terrain is regenerated here from the shared generator + seed; only edits (cells that differ from generation, received
// from the server) are sent with each job. Messages:
//   {type:'init', blocks, liquids, worldgen, seed}
//   {key, x0, z0, sc, edits: Int32Array [x,y,z,packed]..., N, merge}  ->  {key, out:[{p, gr, bb, tr}], ms}
import { BlockRegistry, SHAPE, RENDER } from '../../../shared/registry/BlockRegistry.js';
import { LiquidRegistry } from '../../../shared/registry/LiquidRegistry.js';
import { Shapes } from '../../../shared/world/shapes.js';
import { createTerrain } from '../../../shared/worldgen/Terrain.js';
import { newG, take, quad } from './lib/buffers.js';
import { greedy } from './lib/greedy.js';
import { meshShapes } from './lib/shapeMesher.js';
import { meshLiquids } from './lib/liquidMesher.js';

let reg, liquids, shapes, T, H, SEA, N = 32, GM = true, KIND;
let A = null, ST = null, LQ = null, KD = null, cap = 0, farH = null, farB = null, farVis = null, farCap = 0;
// far LOD draws the sea as an opaque flat top; WATER_FAR is a pseudo block id that maps to the water tile
const WATER_FAR = 255, tileOf = (id, face) => id === WATER_FAR ? liquids.tile[liquids.WATER] : reg.faceTile[id * 6 + face];
function ensureChunk(sz) { if (cap < sz) { A = new Uint8Array(sz); ST = new Uint8Array(sz); LQ = new Uint16Array(sz); KD = new Uint8Array(sz); cap = sz; } else { A.fill(0, 0, sz); ST.fill(0, 0, sz); LQ.fill(0, 0, sz); } }
function ensureFar(n) { const w = n + 2, sz = w * w; if (farCap < sz) { farH = new Int16Array(sz); farB = new Uint16Array(sz); farVis = new Uint8Array(n * n); farCap = sz; } else farVis.fill(0); }

// full-detail chunk column: voxel buffer (terrain, trees, ores, edits) meshed in N-high sections
function meshNear(x0, z0, edits, out) {
  const W = N + 2, sX = H, sZ = H * W, size = W * W * H; ensureChunk(size);
  const a = A, st = ST, lq = LQ, kd = KD;
  let { minH, maxY } = T.fill(x0 - 1, z0 - 1, x0 + N, z0 + N, a, st, lq, x0 - 1, z0 - 1, sX, sZ, 1);
  let eMin = H, eMax = -1;
  for (let e = 0; e < edits.length; e += 4) {
    const i = edits[e] - x0, y = edits[e + 1], k = edits[e + 2] - z0, v = edits[e + 3];
    if (i < -1 || i > N || k < -1 || k > N || y < 0 || y >= H) continue;
    const idx = y + sX * (i + 1) + sZ * (k + 1); a[idx] = v & 4095; st[idx] = (v >>> 12) & 255; lq[idx] = v >>> 20;
    if (y < eMin) eMin = y; if (y > eMax) eMax = y;
  }
  const top = Math.min(H, Math.max(maxY, eMax + 2));
  // kinds: 1 = opaque full cube (greedy), 2 = anything else that needs the shape mesher, 0 = air
  for (let c = 0; c < W * W; c++) {
    const b = c * H; kd.fill(0, b + top, b + H);
    for (let y = 0; y < top; y++) {
      const i = b + y, id = a[i]; let k = KIND[id];
      if (k === 3) k = (st[i] >= 8 || (y + 1 < H && a[i + 1] === id)) ? 1 : 2;   // opaque fluid (sand): full cells are cubes
      kd[i] = k;
    }
  }
  const touched = c => eMax >= 0 && eMin <= c + N && eMax >= c - 1;
  for (let c = 0; c < H; c += N) {
    if (!touched(c) && (c > maxY || c + N <= minH - 4)) continue;
    greedy(a, kd, W, H, N, c, tileOf, GM);
    meshShapes(a, st, kd, W, H, N, c, reg, shapes);
    meshLiquids(a, st, lq, W, H, N, c, reg, liquids, shapes);
    take(out);
  }
}
// distant terrain: flat-topped columns with greedy merging on top faces, no trees or edits (Project 1)
function meshFar(x0, z0, sc, out) {
  const W = N + 2; ensureFar(N); const hs = farH, bs = farB, vis = farVis, half = sc * .5;
  for (let z = -1; z <= N; z++) {
    const wz = z0 + z * sc + half, row = (z + 1) * W;
    for (let x = -1; x <= N; x++) {
      const wx = x0 + x * sc + half, g = T.height(wx, wz);
      hs[row + x + 1] = g; bs[row + x + 1] = g < SEA ? (T.cold(wx, wz) ? T.B.ICE : WATER_FAR) : T.surf(g, wx, wz);
    }
  }
  const h = (x, z) => hs[x + 1 + W * (z + 1)], blk = (x, z) => bs[x + 1 + W * (z + 1)];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const vi = x + z * N; if (vis[vi]) continue;
    const g = h(x, z), y = (g < SEA ? SEA : g) + 1, b = blk(x, z);
    const same = (xx, zz) => { const g2 = h(xx, zz); return (g2 < SEA ? SEA : g2) + 1 === y && blk(xx, zz) === b; };
    let mw = 1; while (x + mw < N && !vis[x + mw + z * N] && same(x + mw, z)) mw++;
    let mh = 1;
    outer: while (z + mh < N) { for (let dx = 0; dx < mw; dx++) if (vis[x + dx + (z + mh) * N] || !same(x + dx, z + mh)) break outer; mh++; }
    for (let dz = 0; dz < mh; dz++) vis.fill(1, x + (z + dz) * N, x + mw + (z + dz) * N);
    quad(x * sc, y, z * sc, 0, 0, 1, 1, 0, 0, mh * sc, mw * sc, tileOf(b, 2), 1, 1, false);
  }
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const g = h(x, z); if (g < SEA) continue; const y = g + 1, b = blk(x, z);
    for (const [d, s, dx, dz] of [[0, 1, 1, 0], [0, -1, -1, 0], [2, 1, 0, 1], [2, -1, 0, -1]]) {
      const edge = x + dx < 0 || x + dx >= N || z + dz < 0 || z + dz >= N;
      let low = Math.max(h(x + dx, z + dz), SEA) + 1; if (edge) low = Math.min(low, y) - sc; if (low >= y) continue;
      const ox = (x + (dx > 0)) * sc, oz = (z + (dz > 0)) * sc, t = sc > 2 ? tileOf(b, 2) : tileOf(b, d === 0 ? (s > 0 ? 0 : 1) : (s > 0 ? 4 : 5));
      if (d === 0) quad(ox, low, oz, 0, 1, 0, 0, 0, 1, y - low, sc, t, 0, s, false);
      else quad(ox, low, oz, 1, 0, 0, 0, 1, 0, sc, y - low, t, 2, s, false);
    }
  }
  take(out);
}
self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    reg = new BlockRegistry(data.blocks); liquids = new LiquidRegistry(data.liquids, reg); shapes = new Shapes(reg);
    T = createTerrain({ ...data.worldgen, seed: data.seed }, reg, liquids); H = T.H; SEA = T.SEA;
    KIND = new Uint8Array(256);
    for (let id = 1; id < 256; id++) if (reg.def(id)) KIND[id] = reg.isOpaqueCube(id) ? 1 : (reg.shape[id] === SHAPE.FLUID && reg.render[id] === RENDER.OPAQUE) ? 3 : 2;
    return;
  }
  const { key, x0, z0, sc, edits, N: n, merge } = data;
  N = n; GM = merge; const t0 = performance.now(), out = []; newG();
  if (sc === 1) meshNear(x0, z0, edits, out); else meshFar(x0, z0, sc, out);
  self.postMessage({ key, out, ms: performance.now() - t0 }, out.flatMap(g => [g.p.buffer, g.gr.buffer]));
};
