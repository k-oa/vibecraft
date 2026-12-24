// Sun shadows as a horizon map: for every column of a heightmap around the camera, the height S above which a point
// sees the sun. One sweep from the sun's side computes it for the whole map:
//     S(p) = max(top(p), S(p + one step towards the sun) - step length * tan(sun elevation))
// so a mountain's shadow reaches as far as the mountain is high, trees cast small ones, and the shader needs one texel
// fetch per pixel (render/terrain/TerrainPass.js). Two levels: 512 x 512 columns of 1 block around the camera (trees,
// buildings) inside 512 x 512 cells of 4 blocks (mountains up to ~1 km away); the fine level's border continues the
// coarse level's shadows.
//   {type:'init', blocks, liquids, worldgen, seed}
//   {type:'hm', level, x0, z0, N, cell, cols: Float32Array [x, z, top]...}   heightmap (top = first y above the column)
//   {type:'sweep', id, dir: [x, y, z]}  ->  {sweep: id, levels: [{level, x0, z0, N, cell, S: Float32Array}], ms}
import { BlockRegistry } from '../../../shared/registry/BlockRegistry.js';
import { LiquidRegistry } from '../../../shared/registry/LiquidRegistry.js';
import { createTerrain } from '../../../shared/worldgen/Terrain.js';

let T; const L = [null, null];
function top(x, z) { return Math.max(T.height(x, z), T.canopyTop(x, z)) + 1; }
const KEEP = [null, null];   // per level: the generated heights (before edited columns), to shift when the camera moves
function heightmap({ level, x0, z0, N, cell, cols }) {
  const h = new Float32Array(N * N), o = cell / 2, P = KEEP[level], have = new Uint8Array(N * N);
  // most of the old map is still inside after a move: shift it (only the new strip is worked out, which on a phone
  // is seconds less, and the fine shadows are not left behind where the player was)
  if (P && P.N === N && P.cell === cell && (x0 - P.x0) % cell === 0 && (z0 - P.z0) % cell === 0) {
    const di = (x0 - P.x0) / cell, dj = (z0 - P.z0) / cell;
    for (let j = Math.max(0, -dj); j < Math.min(N, N - dj); j++) for (let i = Math.max(0, -di); i < Math.min(N, N - di); i++) { h[i + j * N] = P.g[i + di + (j + dj) * N]; have[i + j * N] = 1; }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (have[i + j * N]) continue;
    const x = x0 + i * cell, z = z0 + j * cell;
    // coarse cells: the highest of 4 samples, so thin ridges still cast shadows
    h[i + j * N] = cell === 1 ? top(x, z) : Math.max(top(x + o, z + o), top(x, z), top(x + cell - 1, z), top(x, z + cell - 1), top(x + cell - 1, z + cell - 1));
  }
  KEEP[level] = { x0, z0, N, cell, g: h.slice() };
  for (let k = 0; k < cols.length; k += 3) {   // edited columns (buildings, holes): the main thread knows their top
    const i = Math.floor((cols[k] - x0) / cell), j = Math.floor((cols[k + 1] - z0) / cell); if (i < 0 || j < 0 || i >= N || j >= N) continue;
    h[i + j * N] = cell === 1 ? cols[k + 2] : Math.max(h[i + j * N], cols[k + 2]);
  }
  L[level] = { level, x0, z0, N, cell, h, S: new Float32Array(N * N) };
}
// S of level `lv` at world (x, z), or -1 outside
function sampleS(lv, x, z) {
  if (!lv) return -1; const i = Math.floor((x - lv.x0) / lv.cell), j = Math.floor((z - lv.z0) / lv.cell);
  return i < 0 || j < 0 || i >= lv.N || j >= lv.N ? -1 : lv.S[i + j * lv.N];
}
function sweep(lv, dir, outer) {
  const { N, cell, h, S, x0, z0 } = lv, hor = Math.hypot(dir[0], dir[2]);
  if (dir[1] <= 0 || hor < 1e-4) { S.set(h); return; }   // sun straight up: only the column itself
  const xMain = Math.abs(dir[0]) >= Math.abs(dir[2]);
  const a = xMain ? dir[0] : dir[2], b = xMain ? dir[2] : dir[0], s = Math.sign(a), r = b / Math.abs(a);   // per main step
  const drop = Math.hypot(1, r) * cell * dir[1] / hor;   // height lost per step away from the sun
  const at = (u, v) => xMain ? u + v * N : v + u * N;
  for (let k = 0; k < N; k++) {
    const u = s > 0 ? N - 1 - k : k, up = u + s;   // walk from the sun's side
    for (let v = 0; v < N; v++) {
      const hv = h[at(u, v)];
      let prev;
      if (up < 0 || up >= N) {   // border: continue the coarse level's shadow
        const wu = (xMain ? x0 : z0) + (up + .5) * cell, wv = (xMain ? z0 : x0) + (v + r + .5) * cell;
        prev = outer ? sampleS(outer, xMain ? wu : wv, xMain ? wv : wu) : -1;
      } else {
        const vp = v + r, v0 = Math.floor(vp), f = vp - v0;
        const p0 = v0 >= 0 && v0 < N ? S[at(up, v0)] : -1, p1 = v0 + 1 >= 0 && v0 + 1 < N ? S[at(up, v0 + 1)] : -1;
        prev = p0 < 0 ? p1 : p1 < 0 ? p0 : p0 * (1 - f) + p1 * f;
      }
      S[at(u, v)] = Math.max(hv, prev - drop);
    }
  }
}
self.onmessage = ({ data }) => {
  if (data.type === 'init') { const reg = new BlockRegistry(data.blocks); T = createTerrain({ ...data.worldgen, seed: data.seed }, reg, new LiquidRegistry(data.liquids, reg)); return; }
  if (data.type === 'hm') { heightmap(data); return; }
  if (data.type === 'sweep') {
    const t0 = performance.now(), out = [], tr = [];
    if (L[1]) sweep(L[1], data.dir, null);
    if (L[0]) sweep(L[0], data.dir, L[1]);
    for (const lv of L) if (lv) { const S = lv.S.slice(); out.push({ level: lv.level, x0: lv.x0, z0: lv.z0, N: lv.N, cell: lv.cell, S }); tr.push(S.buffer); }
    self.postMessage({ sweep: data.id, levels: out, ms: performance.now() - t0 }, tr);
  }
};
