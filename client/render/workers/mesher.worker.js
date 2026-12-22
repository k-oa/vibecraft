// Mesher worker (Project 1): builds the mesh for one chunk column (scale 1) or one LOD node (scale 2..64).
// Terrain is regenerated here from the shared generator + seed; only edits (cells that differ from generation, received
// from the server) are sent with each job. Messages:
//   {type:'init', blocks, liquids, worldgen, seed}
//   {key, x0, z0, sc, edits: Int32Array [x,y,z,packed]..., N, merge, smooth, fancy}   (fancy: see-through leaves)  ->  {key, out:[{p, gr, bb, tr, lit}], probe, ms}
//   {type:'dyn', id, x0, y0, z0, S, edits, src: [x,y,z, r,g,b]...}  ->  {dyn: id, x0, y0, z0, S, rgb: Uint8Array(S^3 * 4)}
// Full-detail chunks are lit (shared/lighting/LightEngine.js): the voxel buffer covers the chunk plus MG = 15 blocks on
// each side, because light from up to 14 blocks away (a torch) or from a sky opening 14 blocks away reaches the chunk.
// The light of the chunk's own cells is returned too (probe: entities sample it to get lit like the terrain).
// 'dyn' jobs compute dynamic light (held torches) in a small box with the same rules, in 1/16 levels.
import { BlockRegistry, SHAPE, RENDER, TILE } from '../../../shared/registry/BlockRegistry.js';
import { LiquidRegistry } from '../../../shared/registry/LiquidRegistry.js';
import { Shapes } from '../../../shared/world/shapes.js';
import { createTerrain } from '../../../shared/worldgen/Terrain.js';
import { newG, take, quad } from './lib/buffers.js';
import { greedy } from './lib/greedy.js';
import { meshShapes } from './lib/shapeMesher.js';
import { meshLiquids } from './lib/liquidMesher.js';
import { setLightData } from './lib/lighting.js';
import { setLit, setTileFlags, JOB } from './lib/buffers.js';
import { createLightEngine, lightRegion } from '../../../shared/lighting/LightEngine.js';

let reg, liquids, shapes, T, H, SEA, N = 32, GM = true, KIND, TREES_FAR = true, LE, LR = null, SMOOTH = true, FANCY = null, TF_FANCY, TF_FAST;
const MG = 15;
let A = null, ST = null, LQ = null, KD = null, cap = 0, farH = null, farB = null, farVis = null, farCap = 0;
// far LOD draws the sea as an opaque flat top; WATER_FAR is a pseudo block id that maps to the water tile
const WATER_FAR = 255, tileOf = (id, face) => id === WATER_FAR ? liquids.tile[liquids.WATER] : reg.faceTile[id * 6 + face];
function ensureChunk(sz) { if (cap < sz) { A = new Uint8Array(sz); ST = new Uint8Array(sz); LQ = new Uint16Array(sz); KD = new Uint8Array(sz); cap = sz; } else { A.fill(0, 0, sz); ST.fill(0, 0, sz); LQ.fill(0, 0, sz); } }
let cT = null, cB = null, cI = null, cS = null;
function ensureFar(n) { const w = n + 2, sz = w * w; if (farCap < sz) { farH = new Int16Array(sz); farB = new Uint16Array(sz); farVis = new Uint8Array(n * n); cT = new Int16Array(sz); cB = new Int16Array(sz); cI = new Uint8Array(sz); cS = new Uint8Array(sz); farCap = sz; } else farVis.fill(0); }

// full-detail chunk column: voxel buffer (terrain, trees, ores, edits) meshed in N-high sections
function meshNear(x0, z0, edits, out) {
  const W = N + 2 * MG, sX = H, sZ = H * W, size = W * W * H; ensureChunk(size);
  const a = A, st = ST, lq = LQ, kd = KD;
  let { minH, maxY } = T.fill(x0 - MG, z0 - MG, x0 + N + MG - 1, z0 + N + MG - 1, a, st, lq, x0 - MG, z0 - MG, sX, sZ, 1);
  let eMin = H, eMax = -1, yLow = minH - 1;
  for (let e = 0; e < edits.length; e += 4) {
    const i = edits[e] - x0, y = edits[e + 1], k = edits[e + 2] - z0, v = edits[e + 3];
    if (i < -MG || i >= N + MG || k < -MG || k >= N + MG || y < 0 || y >= H) continue;
    if (y - 1 < yLow) yLow = y - 1;
    const idx = y + sX * (i + MG) + sZ * (k + MG); a[idx] = v & 4095; st[idx] = (v >>> 12) & 255; lq[idx] = v >>> 20;
    if (i >= -1 && i <= N && k >= -1 && k <= N) { if (y < eMin) eMin = y; if (y > eMax) eMax = y; }
    if (y + 2 > maxY) maxY = y + 2;
  }
  const top = Math.min(H, maxY);
  // kinds: 1 = opaque full cube (greedy), 4 = cutout cube (see-through leaves, greedy pass 2), 2 = anything else that
  // needs the shape mesher, 0 = air or a model (torch).
  // Only the chunk and a 1-block border are meshed / sampled for AO.
  for (let z = MG - 1; z <= MG + N; z++) for (let x = MG - 1; x <= MG + N; x++) {
    const b = sX * x + sZ * z; kd.fill(0, b + top, b + H);
    for (let y = 0; y < top; y++) {
      const i = b + y, id = a[i]; let k = KIND[id];
      if (k === 3) k = (st[i] >= 8 || (y + 1 < H && a[i + 1] === id)) ? 1 : 2;   // opaque fluid (sand): full cells are cubes
      kd[i] = k;
    }
  }
  // light for the whole buffer
  const R = LR = lightRegion(W, W, H, LR); Object.assign(R, { a, st, lq, top, yLow });
  LE.prepare(R); LE.sky(R); LE.block(R);
  setLightData({ sky: R.sky, blk: R.blk, kd, M: R.M, H, sX, sZ, smooth: SMOOTH }); setLit(true);
  // caves are separate meshes: a section that lies wholly under the ground is only drawn from inside or near an entrance (TerrainRenderer.cull)
  let hMin = H; for (let z = -1; z <= N; z++) for (let x = -1; x <= N; x++) { const h = T.height(x0 + x, z0 + z); if (h < hMin) hMin = h; }
  const touched = c => eMax >= 0 && eMin <= c + N && eMax >= c - 1;
  for (let c = 0; c < H; c += N) {
    if (!touched(c) && (c > maxY || c + N <= minH - 4)) continue;
    greedy(a, kd, W, H, N, c, tileOf, GM, MG, true);
    meshShapes(a, st, kd, W, H, N, c, reg, shapes, MG, true);
    meshLiquids(a, st, lq, W, H, N, c, reg, liquids, shapes, MG, true, GM);
    const n0 = out.length; take(out); if (T.caves && c + N <= hMin) for (let k = n0; k < out.length; k++) out[k].cave = true;
  }
  return probe(R, top);
}
// light of the chunk's own cells, packed sky << 12 | rgb, for y0..y1 (below: 0, above: open sky 0xF000)
function probe(R, top) {
  const sX = H, sZ = H * R.WX, sky = R.sky, blk = R.blk; let y0 = top, y1 = -1;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const b = sX * (x + MG) + sZ * (z + MG);
    for (let y = 0; y < top; y++) { const v = sky[b + y] << 12 | blk[b + y]; if (v && y < y0) y0 = y; if (v !== 0xF000 && y > y1) y1 = y; }
  }
  if (y1 < y0) { y0 = top; y1 = top - 1; }
  const h = y1 - y0 + 1, d = new Uint16Array(Math.max(0, h) * N * N);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const b = sX * (x + MG) + sZ * (z + MG), o = h * (x + N * z);
    for (let y = y0; y <= y1; y++) d[o + y - y0] = sky[b + y] << 12 | blk[b + y];
  }
  return { y0, y1, n: N, d };
}
// dynamic light box: terrain + edits for S x S columns, BFS from the sources, the box's y range copied out as RGBA
let DR = null, DA = null, DS = null, DL = null, DOUT = null;
function dynJob({ x0, y0, z0, S, edits, src, same }) {
  const n = S * S * H, sX = H, sZ = H * S;
  // same box, no new edits: the masks from the last job are still valid, only the sources moved
  if (!same || !DR || DR.x0 !== x0 || DR.z0 !== z0 || DR.y0 !== y0) {
    if (!DA || DA.length < n) { DA = new Uint8Array(n); DS = new Uint8Array(n); DL = new Uint16Array(n); DOUT = new Uint8Array(n * 3); } else { DA.fill(0, 0, n); DS.fill(0, 0, n); DL.fill(0, 0, n); }
    let { maxY, minH } = T.fill(x0, z0, x0 + S - 1, z0 + S - 1, DA, DS, DL, x0, z0, sX, sZ, 1), yLow = Math.min(minH - 1, y0 - 1);
    for (let e = 0; e < edits.length; e += 4) {
      const i = edits[e] - x0, y = edits[e + 1], k = edits[e + 2] - z0, v = edits[e + 3];
      if (i < 0 || i >= S || k < 0 || k >= S || y < 0 || y >= H) continue;
      const idx = y + sX * i + sZ * k; DA[idx] = v & 4095; DS[idx] = (v >>> 12) & 255; DL[idx] = v >>> 20; if (y + 2 > maxY) maxY = y + 2; if (y - 1 < yLow) yLow = y - 1;
    }
    const R = DR = lightRegion(S, S, H, DR); Object.assign(R, { a: DA, st: DS, lq: DL, top: Math.min(H, Math.max(maxY, y0 + S + 1)), yLow, x0, y0, z0 });
    LE.prepare(R);
  }
  const R = DR;
  // seeds: cells around each source, level = emit - euclidean distance to the cell centre (1/16 steps)
  const seeds = [];
  for (let s = 0; s < src.length; s += 6) {
    const px = src[s] - x0, py = src[s + 1], pz = src[s + 2] - z0;
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = Math.floor(px) + dx, cy = Math.floor(py) + dy, cz = Math.floor(pz) + dz;
      if (cx < 0 || cx >= S || cz < 0 || cz >= S || cy < 0 || cy >= H) continue;
      const dist = Math.hypot(cx + .5 - px, cy + .5 - py, cz + .5 - pz); if (dist > 1.75) continue;
      const lv = c => Math.max(0, Math.round((c - dist) * 16));
      seeds.push(cy + sX * cx + sZ * cz, lv(src[s + 3]), lv(src[s + 4]), lv(src[s + 5]));
    }
  }
  LE.dynamic(R, seeds, DOUT);
  const rgb = new Uint8Array(S * S * S * 4);
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const yy = y0 + y, o = (x + S * (y + S * z)) * 4; if (yy < 0 || yy >= H) continue;
    const i = (yy + sX * x + sZ * z) * 3; rgb[o] = DOUT[i]; rgb[o + 1] = DOUT[i + 1]; rgb[o + 2] = DOUT[i + 2];
  }
  return rgb;
}
// distant terrain: flat-topped columns with greedy merging on top faces (Project 1), tree canopies included, no edits
function meshFar(x0, z0, sc, out) {
  const W = N + 2; ensureFar(N); const hs = farH, bs = farB, vis = farVis, half = sc * .5;
  // (the heights around a point tell how steep it is, so far mountains show the same bare rock)
  const HF = (x, z) => hs[Math.max(0, Math.min(W - 1, x + 1)) + Math.max(0, Math.min(W - 1, z + 1)) * W], steep = (x, z, g) => { let lo = g, hi = g; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = HF(x + i, z + j); if (q < lo) lo = q; if (q > hi) hi = q; } const k = Math.min(sc, 8) * 1.05; return g - lo >= 1.6 * k && hi - g >= 1.2 * k ? 2 : 0; };
  for (let z = -1; z <= N; z++) for (let x = -1; x <= N; x++) hs[(z + 1) * W + x + 1] = T.height(x0 + x * sc + half, z0 + z * sc + half);
  for (let z = -1; z <= N; z++) {
    const wz = z0 + z * sc + half, row = (z + 1) * W;
    for (let x = -1; x <= N; x++) {
      const wx = x0 + x * sc + half, g = hs[row + x + 1] = T.height(wx, wz);
      bs[row + x + 1] = g < SEA ? (T.cold(wx, wz) ? T.B.ICE : WATER_FAR) : T.surf(g, wx, wz, T.farFeature ? steep(x, z, g) : 0);
      // forests (Voxy-style: trees survive in LOD): canopy sampled like the terrain, one point per cell, drawn as a
      // floating leaf slab from the lowest to the highest leaf (very far away it reaches the ground: trunks are not sampled)
      if (T.farFeature) { const f = TREES_FAR ? T.farFeature(Math.floor(wx), Math.floor(wz)) : null, up = f && f.top > g; cT[row + x + 1] = up ? f.top + 1 : 0; const lo = Math.max(g, SEA) + 1; cB[row + x + 1] = up ? (!f.slab && f.bottom - lo < 26 && (sc > 2 || !reg.isCutoutCube(f.id)) ? lo : Math.max(f.bottom, lo)) : 0; cI[row + x + 1] = up ? f.id : 0; cS[row + x + 1] = up ? (f.slab ? f.side : f.id) : 0; continue; }
      const ct = TREES_FAR && g >= SEA ? T.canopyTop(Math.floor(wx), Math.floor(wz)) : -1;
      cT[row + x + 1] = ct > g ? ct + 1 : 0; cB[row + x + 1] = ct > g ? T.canopyBottom(Math.floor(wx), Math.floor(wz)) : 0; cI[row + x + 1] = cS[row + x + 1] = T.B.LEAVES;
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
  // canopies: top + bottom face per cell, sides only where the neighbour's canopy does not cover them
  const ci = (x, z) => x + 1 + W * (z + 1);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = ci(x, z), top = cT[i]; if (!top) continue; const bot = cB[i], tl = tileOf(cI[i], 2), ts = sc > 2 ? tileOf(cS[i], 2) : tileOf(cS[i], 0), tb = tileOf(cS[i], 3);
    quad(x * sc, top, z * sc, 0, 0, 1, 1, 0, 0, sc, sc, tl, 1, 1, false);
    quad(x * sc, bot, z * sc, 0, 0, 1, 1, 0, 0, sc, sc, tb, 1, -1, false);
    for (const [d, s, dx, dz] of [[0, 1, 1, 0], [0, -1, -1, 0], [2, 1, 0, 1], [2, -1, 0, -1]]) {
      const j = ci(x + dx, z + dz), nt = cT[j], nb = cB[j];
      const ox = (x + (dx > 0)) * sc, oz = (z + (dz > 0)) * sc;
      const spans = !nt ? [[bot, top]] : [[Math.max(bot, nt), top], [bot, Math.min(top, nb)]];
      for (const [lo, hi] of spans) {
        if (hi <= lo) continue;
        if (d === 0) quad(ox, lo, oz, 0, 1, 0, 0, 0, 1, hi - lo, sc, ts, 0, s, false);
        else quad(ox, lo, oz, 1, 0, 0, 0, 1, 0, sc, hi - lo, ts, 2, s, false);
      }
    }
  }
  take(out);
}
function kinds(fancy) {
  FANCY = fancy; setTileFlags(fancy ? TF_FANCY : TF_FAST);
  for (let id = 1; id < 256; id++) if (reg.def(id)) KIND[id] = reg.render[id] === RENDER.MODEL || reg.render[id] === RENDER.NONE ? 0 : reg.isOpaqueCube(id) ? 1 : reg.isCutoutCube(id) ? (fancy ? 4 : 1) : (reg.shape[id] === SHAPE.FLUID && reg.render[id] === RENDER.OPAQUE) ? 3 : 2;
}
self.onmessage = ({ data }) => {
  if (data.type === 'init') {
    reg = new BlockRegistry(data.blocks); liquids = new LiquidRegistry(data.liquids, reg); shapes = new Shapes(reg);
    T = createTerrain({ ...data.worldgen, seed: data.seed }, reg, liquids); H = T.H; SEA = T.SEA;
    LE = createLightEngine(reg, liquids, shapes);
    KIND = new Uint8Array(256); FANCY = null;
    // tile flags: with fancy leaves off, leaf tiles lose the cutout bit (holes drawn dark, leaves are opaque cubes)
    TF_FANCY = new Uint8Array(512); TF_FANCY.set(reg.tileFlags); TF_FAST = TF_FANCY.slice();
    for (let id = 1; id < 256; id++) if (reg.def(id) && reg.isCutoutCube(id)) for (let f = 0; f < 6; f++) TF_FAST[reg.faceTile[id * 6 + f]] &= ~TILE.CUTOUT;
    return;
  }
  if (data.type === 'dyn') {
    const t0 = performance.now(), rgb = dynJob(data);
    self.postMessage({ dyn: data.id, x0: data.x0, y0: data.y0, z0: data.z0, S: data.S, rgb, ms: performance.now() - t0 }, [rgb.buffer]);
    return;
  }
  const { key, x0, z0, sc, edits, N: n, merge, trees, smooth, fancy = true } = data;
  if (fancy !== FANCY) kinds(fancy); JOB.x0 = x0; JOB.z0 = z0;
  N = n; GM = merge; TREES_FAR = trees !== false; SMOOTH = smooth !== false; const t0 = performance.now(), out = []; newG();
  let pr = null;
  if (sc === 1) pr = meshNear(x0, z0, edits, out); else { setLit(false); meshFar(x0, z0, sc, out); }
  const tr = out.flatMap(g => [g.p.buffer, g.gr.buffer]); if (pr) tr.push(pr.d.buffer);
  self.postMessage({ key, out, probe: pr, ms: performance.now() - t0 }, tr);
};
