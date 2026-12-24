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
  if (!same || !DR || DR.WX !== S || DR.x0 !== x0 || DR.z0 !== z0 || DR.y0 !== y0) {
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
// distant terrain: flat-topped columns with greedy merging on top faces (Project 1), tree canopies and floating land included, no edits.
// It has to look like the near one from afar: a gentle slope shows the side of its top block, a steeper one soil below that, a cliff bare rock
// (Terrain.farRock), and single samples are asked for their real steepness only where the coarse heights say that it matters.
let rT = null, rB = null, rI = null, wT = null; const span = [];
function meshFar(x0, z0, sc, out) {
  const W = N + 2; ensureFar(N); const hs = farH, bs = farB, vis = farVis, half = sc * .5; if (!rT || rT.length < W * W) { rT = new Int16Array(W * W); rB = new Int16Array(W * W); rI = new Uint8Array(W * W * 3); wT = new Int16Array(W * W); }
  const HF = (x, z) => hs[Math.max(0, Math.min(W - 1, x + 1)) + Math.max(0, Math.min(W - 1, z + 1)) * W];
  const steep = (x, z, g) => { let lo = g, hi = g; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = HF(x + i, z + j); if (q < lo) lo = q; if (q > hi) hi = q; } return hi - lo >= 1.3 * sc ? undefined : 0; };   // undefined: let the terrain look closely
  // wT: the top of what is seen: the ground, or the water over it (the sea's level, or a lake's own: Terrain.waterAt)
  for (let z = -1; z <= N; z++) for (let x = -1; x <= N; x++) { const i = (z + 1) * W + x + 1, X = x0 + x * sc + half, Z = z0 + z * sc + half, g = hs[i] = T.height(X, Z), w = T.waterAt ? T.waterAt(Math.floor(X), Math.floor(Z)) : g < SEA ? SEA : 0; wT[i] = w > g ? w : g; }
  for (let z = -1; z <= N; z++) {
    const wz = z0 + z * sc + half, row = (z + 1) * W;
    for (let x = -1; x <= N; x++) {
      const wx = x0 + x * sc + half, i = row + x + 1, g = hs[i], fx = Math.floor(wx), fz = Math.floor(wz);
      bs[i] = wT[i] > g ? (T.cold(wx, wz) ? T.B.ICE : WATER_FAR) : T.surf(g, wx, wz, T.farFeature ? steep(x, z, g) : 0); cT[i] = cB[i] = rT[i] = rB[i] = 0;
      if (T.farFeature) {   // forests (Voxy-style: trees survive in LOD): sampled like the terrain, one point per cell
        const f = T.farColumn(fx, fz); if (f.roof1) { rT[i] = f.roof1 + 1; rB[i] = f.roof0; rI[i * 3] = f.roofTop; rI[i * 3 + 1] = f.roofSoil; rI[i * 3 + 2] = f.roofRock; }
        const base = f.roof1 || wT[i]; if (!TREES_FAR || f.tree1 <= base) continue; cT[i] = f.tree1 + 1; cI[i] = f.leaf; cS[i] = f.trunk || f.leaf;
        const lo = base + 1, low = Math.max(f.tree0, lo); cB[i] = low - lo < 26 && sc > 2 ? lo : low; continue;   // very far away a crown reaches the ground: trunks are too thin to be hit
      }
      const ct = TREES_FAR && wT[i] === g ? T.canopyTop(fx, fz) : -1; cT[i] = ct > g ? ct + 1 : 0; cB[i] = ct > g ? T.canopyBottom(fx, fz) : 0; cI[i] = cS[i] = T.B.LEAVES;
    }
  }
  const ci = (x, z) => x + 1 + W * (z + 1), h = (x, z) => hs[ci(x, z)], top = (x, z) => wT[ci(x, z)], blk = (x, z) => bs[ci(x, z)];
  /** a side face from lo to hi */
  const face = (d, s, ox, oz, lo, hi, t) => { if (hi <= lo) return; if (d === 0) quad(ox, lo, oz, 0, 1, 0, 0, 0, 1, hi - lo, sc, t, 0, s, false); else quad(ox, lo, oz, 1, 0, 0, 0, 1, 0, sc, hi - lo, t, 2, s, false); };
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const vi = x + z * N; if (vis[vi]) continue;
    const y = top(x, z) + 1, b = blk(x, z);
    const same = (xx, zz) => top(xx, zz) + 1 === y && blk(xx, zz) === b;
    let mw = 1; while (x + mw < N && !vis[x + mw + z * N] && same(x + mw, z)) mw++;
    let mh = 1;
    outer: while (z + mh < N) { for (let dx = 0; dx < mw; dx++) if (vis[x + dx + (z + mh) * N] || !same(x + dx, z + mh)) break outer; mh++; }
    for (let dz = 0; dz < mh; dz++) vis.fill(1, x + (z + dz) * N, x + mw + (z + dz) * N);
    quad(x * sc, y, z * sc, 0, 0, 1, 1, 0, 0, mh * sc, mw * sc, tileOf(b, 2), 1, 1, false);
  }
  const SIDES = [[0, 1, 1, 0], [0, -1, -1, 0], [2, 1, 0, 1], [2, -1, 0, -1]];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const g = h(x, z); if (top(x, z) > g) continue; const y = g + 1, b = blk(x, z); let rock = null;
    for (const [d, s, dx, dz] of SIDES) {
      const edge = x + dx < 0 || x + dx >= N || z + dz < 0 || z + dz >= N, real = top(x + dx, z + dz) + 1, drop = y - real;
      let low = real; if (edge) low = Math.min(low, y) - sc; if (low >= y) continue;
      const ox = (x + (dx > 0)) * sc, oz = (z + (dz > 0)) * sc, f = d === 0 ? (s > 0 ? 0 : 1) : (s > 0 ? 4 : 5), ts = tileOf(b, f);
      if (!T.farRock || drop < 1.5 * sc) { face(d, s, ox, oz, low, y, ts); continue; }
      rock = rock ?? T.farRock(x0 + x * sc + half, z0 + z * sc + half, g); const m = y - Math.min(sc > 2 ? sc >> 1 : 1, drop >> 1); face(d, s, ox, oz, m, y, ts); face(d, s, ox, oz, low, m, tileOf(rock, f));
    }
  }
  // what floats or stands above the ground: top and bottom face per cell, sides only where the neighbour's does not cover them. side(i, f) -> [[from top, tile], ...]
  const layer = (hi, lo, top, bottom, side) => {
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = ci(x, z), t = hi[i]; if (!t) continue; const b = lo[i]; quad(x * sc, t, z * sc, 0, 0, 1, 1, 0, 0, sc, sc, top(i), 1, 1, false); quad(x * sc, b, z * sc, 0, 0, 1, 1, 0, 0, sc, sc, bottom(i), 1, -1, false);
      for (const [d, s, dx, dz] of SIDES) {
        const j = ci(x + dx, z + dz), nt = hi[j], nb = lo[j], ox = (x + (dx > 0)) * sc, oz = (z + (dz > 0)) * sc, f = d === 0 ? (s > 0 ? 0 : 1) : (s > 0 ? 4 : 5); span.length = 0; side(i, f);
        for (const [p, q] of !nt ? [[b, t]] : [[Math.max(b, nt), t], [b, Math.min(t, nb)]]) for (let k = 0; k < span.length; k += 2) { const u = Math.min(q, t - span[k]), v = Math.max(p, k + 2 < span.length ? t - span[k + 2] : b); face(d, s, ox, oz, v, u, span[k + 1]); }
      }
    }
  };
  layer(rT, rB, i => tileOf(rI[i * 3], 2), i => tileOf(rI[i * 3 + 2], 3), (i, f) => { const m = Math.max(1, sc >> 1); span.push(0, tileOf(rI[i * 3], f), m, tileOf(rI[i * 3 + 1], f), m + 3, tileOf(rI[i * 3 + 2], f)); });
  layer(cT, cB, i => tileOf(cI[i], 2), i => tileOf(cS[i], 3), (i, f) => { span.push(0, tileOf(cI[i], f)); if (cS[i] !== cI[i]) span.push(Math.max(2, sc), tileOf(cS[i], f)); });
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
