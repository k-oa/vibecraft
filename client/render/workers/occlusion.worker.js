// Occlusion worker (Project 1): decides which meshes are hidden behind terrain by tracing sight lines over the heightmap.
// Uses only the generated heightmap (edits are ignored), which stays conservative because it uses the lowest corner.
import { BlockRegistry } from '../../../shared/registry/BlockRegistry.js';
import { LiquidRegistry } from '../../../shared/registry/LiquidRegistry.js';
import { createTerrain } from '../../../shared/worldgen/Terrain.js';

let height, SEA;
// fixed-size direct-mapped cache (zero allocations). Per cell: lowest and highest of its 4 corners
const OC_N = 65536, OC_M = OC_N - 1, OCx = new Int32Array(OC_N).fill(0x7fffffff), OCz = new Int32Array(OC_N), OCc = new Int32Array(OC_N), OCh = new Int16Array(OC_N), OCt = new Int16Array(OC_N);
function cell(x, z, c) {
  const i = Math.floor(x / c), j = Math.floor(z / c); let h = Math.imul(i, 0x9E3779B1) ^ Math.imul(j, 0x85EBCA77) ^ Math.imul(c, 0xC2B2AE3D); h ^= h >>> 15; const k = h & OC_M;
  if (OCx[k] !== i || OCz[k] !== j || OCc[k] !== c) {
    const xi = i * c, zj = j * c, a = height(xi, zj), b = height(xi + c, zj), d = height(xi, zj + c), e = height(xi + c, zj + c);
    OCx[k] = i; OCz[k] = j; OCc[k] = c; OCh[k] = Math.min(a, b, d, e); OCt[k] = Math.max(a, b, d, e);
  }
  return k;
}
const solid = (x, z, c) => OCh[cell(x, z, c)];
const top = (x, z) => OCt[cell(x, z, 4)];
function seen(ex, ey, ez, x, y, z) {
  const dx = x - ex, dy = y - ey, dz = z - ez, d = Math.hypot(dx, dz);
  for (let t = 12; t < d - 8;) { const c = t < 250 ? 4 : t < 900 ? 16 : 64, f = t / d; if (solid(ex + dx * f, ez + dz * f, c) > ey + dy * f + 1) return false; t += Math.max(c, t * .03); }
  return true;
}
self.onmessage = ({ data }) => {
  if (data.type === 'init') { const reg = new BlockRegistry(data.blocks), T = createTerrain({ ...data.worldgen, seed: data.seed }, reg, new LiquidRegistry(data.liquids, reg)); height = T.height; SEA = T.SEA; return; }
  const { eye: [ex, ey, ez], boxes, count } = data, t0 = performance.now(), hidden = new Int32Array(count); let nh = 0;
  for (let idx = 0; idx < count; idx++) {
    const b = idx * 7, id = boxes[b], x0 = boxes[b + 1], y0 = boxes[b + 2], z0 = boxes[b + 3], x1 = boxes[b + 4], y1 = boxes[b + 5], z1 = boxes[b + 6];
    if (Math.hypot(Math.max(x0 - ex, 0, ex - x1), Math.max(z0 - ez, 0, ez - z1)) < 64) continue;
    const n = Math.min(12, Math.max(4, Math.ceil((x1 - x0) / 48))); let vis = false;
    for (let i = 0; i <= n && !vis; i++) for (let j = 0; j <= n && !vis; j++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * j / n, y = Math.max(y0, Math.min(y1, Math.max(top(x, z), SEA) + 9)); vis = seen(ex, ey, ez, x, y, z); }
    if (!vis) hidden[nh++] = id;
  }
  const out = hidden.slice(0, nh);
  self.postMessage({ hidden: out, ms: performance.now() - t0 }, [out.buffer]);
};
