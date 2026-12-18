// Collects quads per face direction into reusable typed arrays and packs them (take). From Project 1, extended:
//   - positions are fixed point (1/8 block) so slabs, stairs, snow layers and fluid levels fit the Int16 format
//   - 12 groups: 6 directions for the opaque pass, then 6 for the transparent pass (water, glass...)
// Vertex format: ONE Int16x4 attribute per vertex (8 bytes): x*8, y*8, z*8, w with w = tile | axis<<9 | positive<<11.
// UV and shade are derived in the vertex shader (render/terrain/TerrainMaterial.js); every quad uses the same index
// pattern (0,1,2, 0,2,3) so all meshes share one static index buffer.
export const FP = 8;
const G = []; for (let k = 0; k < 12; k++) G.push({ capQ: 512, nq: 0, P: new Int16Array(512 * 16), pl: null });
const BB = [[1e9, 1e9, 1e9, -1e9, -1e9, -1e9], [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]];
export function newG() { for (let k = 0; k < 12; k++) { G[k].nq = 0; G[k].pl = null; } for (const b of BB) { b[0] = b[1] = b[2] = 1e9; b[3] = b[4] = b[5] = -1e9; } }
function growQ(g) { const cap = g.capQ * 2, P = new Int16Array(cap * 16); P.set(g.P.subarray(0, g.nq * 16)); g.P = P; g.capQ = cap; }
/**
 * One quad. Origin (ox,oy,oz) and edge directions du/dv are in blocks (may be fractional); w, h = edge lengths.
 * d = axis (0 x, 1 y, 2 z), s = +1/-1 facing, t = tile, tr = transparent pass.
 */
export function quad(ox, oy, oz, dux, duy, duz, dvx, dvy, dvz, w, h, t, d, s, tr) {
  const g = G[(tr ? 6 : 0) + d * 2 + (s > 0 ? 0 : 1)]; if (g.nq >= g.capQ) growQ(g);
  const P = g.P, b = g.nq * 16, tag = t | d << 9 | (s > 0 ? 2048 : 0);
  const x1 = ox + dux * w, y1 = oy + duy * w, z1 = oz + duz * w, x2 = x1 + dvx * h, y2 = y1 + dvy * h, z2 = z1 + dvz * h, x3 = ox + dvx * h, y3 = oy + dvy * h, z3 = oz + dvz * h;
  const r = Math.round;
  // corner order 0,1,2,3 for front faces; 0,3,2,1 for back faces so one shared index pattern keeps the winding right
  P[b] = r(ox * FP); P[b + 1] = r(oy * FP); P[b + 2] = r(oz * FP); P[b + 3] = tag;
  P[b + 8] = r(x2 * FP); P[b + 9] = r(y2 * FP); P[b + 10] = r(z2 * FP); P[b + 11] = tag;
  if (s > 0) { P[b + 4] = r(x1 * FP); P[b + 5] = r(y1 * FP); P[b + 6] = r(z1 * FP); P[b + 12] = r(x3 * FP); P[b + 13] = r(y3 * FP); P[b + 14] = r(z3 * FP); }
  else { P[b + 4] = r(x3 * FP); P[b + 5] = r(y3 * FP); P[b + 6] = r(z3 * FP); P[b + 12] = r(x1 * FP); P[b + 13] = r(y1 * FP); P[b + 14] = r(z1 * FP); }
  P[b + 7] = tag; P[b + 15] = tag;
  const plv = d === 0 ? ox : d === 1 ? oy : oz;
  g.pl = g.pl === null ? plv : s > 0 ? (plv < g.pl ? plv : g.pl) : (plv > g.pl ? plv : g.pl);
  const bb = BB[tr ? 1 : 0];
  if (ox < bb[0]) bb[0] = ox; if (x2 > bb[3]) bb[3] = x2; if (oy < bb[1]) bb[1] = oy; if (y2 > bb[4]) bb[4] = y2; if (oz < bb[2]) bb[2] = oz; if (z2 > bb[5]) bb[5] = z2;
  if (x2 < bb[0]) bb[0] = x2; if (ox > bb[3]) bb[3] = ox; if (y2 < bb[1]) bb[1] = y2; if (oy > bb[4]) bb[4] = oy; if (z2 < bb[2]) bb[2] = z2; if (oz > bb[5]) bb[5] = oz;
  g.nq++;
}
// faces are stored per direction with the plane they lie on, so the camera can skip whole directions.
// out entries: {p, gr: 6 x [first index, index count, plane], bb, tr}
export function take(out) {
  for (let pass = 0; pass < 2; pass++) {
    let nq = 0; for (let k = 0; k < 6; k++) nq += G[pass * 6 + k].nq;
    if (!nq) continue;
    const p = new Int16Array(nq * 16), gr = new Float32Array(18); let q = 0;
    for (let k = 0; k < 6; k++) { const g = G[pass * 6 + k]; if (g.nq) p.set(g.P.subarray(0, g.nq * 16), q * 16); gr[k * 3] = q * 6; gr[k * 3 + 1] = g.nq * 6; gr[k * 3 + 2] = g.pl ?? 0; q += g.nq; }
    out.push({ p, gr, bb: BB[pass].slice(), tr: pass === 1 });
  }
  newG();
}
