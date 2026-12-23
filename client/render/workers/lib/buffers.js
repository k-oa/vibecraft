// Collects quads per face direction into reusable typed arrays and packs them (take).
// Format: ONE record per quad, expanded to 4 vertices on the GPU from gl_VertexID (vertex pulling, like Voxy's per-quad
// records). Flat records (far LOD) are 12 bytes (6 x Int16), lit records (full-detail chunks) 24 bytes (12 x Int16):
//   0..5   x*8, y*8, z*8, tag, w*8, h*8   with tag = tile | axis<<9 | positive<<11 | tile flags<<12 (TILE in
//          BlockRegistry: 1 rotate, 2 mirror, 4 cutout). axis 3 = a diagonal plant plane (shape cross): corner =
//          origin + (sign(w), 0, 1) * |w| * u + (0, 1, 0) * h * v, positive = which side faces front
//   6..9   corner c (= ku + 2*kv) block light: r | g << 5 | b << 10   (half levels 0..30)
//   10     sky light of corners 0, 1, 2 (5 bits each)
//   11     sky light of corner 3 | AO of corners 0..3 (2 bits each) << 5 | flip-diagonal << 13
//   Water that is not level (quadSlant): bit 14 of 11 is set, the piece is one block wide and 4, 5 hold how high its four corners are instead: a byte each, (height + .5) * 120: a layer of blocks is a whole number of steps, and so is 1/8
// Positions are fixed point (1/8 block) so slabs, stairs, snow layers and liquid levels fit. Corner = origin + u*w + v*h
// with the edge directions fixed per axis (x: u=y v=z, y: u=z v=x, z: u=x v=y); render/terrain/TerrainPass.js knows the
// same table and the record layout.
// 12 groups: 6 directions for the opaque pass, then 6 for the transparent pass (water, glass...).
export const FP = 8, QMAX = 12;
export let QUAD = 6;
/** light part of the next lit quad (filled by lib/lighting.js) */
export const CUR = new Int16Array(6);
/** lit records (12 shorts) or flat (6) for the following quads of this job */
export function setLit(on) { QUAD = on ? 12 : 6; }
/** tile flags (TILE bits) of this job, indexed by tile; the mesher clears cutout for leaves when fancy leaves are off */
export let TF = new Uint8Array(512);
export function setTileFlags(f) { TF = f; }
/** world origin of the current job's chunk (per-block random offsets of plants) */
export const JOB = { x0: 0, z0: 0 };
const G = []; for (let k = 0; k < 12; k++) G.push({ capQ: 512, nq: 0, P: new Int16Array(512 * QMAX), pl: null });
const BB = [[1e9, 1e9, 1e9, -1e9, -1e9, -1e9], [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]];
export function newG() { for (let k = 0; k < 12; k++) { G[k].nq = 0; G[k].pl = null; } for (const b of BB) { b[0] = b[1] = b[2] = 1e9; b[3] = b[4] = b[5] = -1e9; } }
function growQ(g) { const cap = g.capQ * 2, P = new Int16Array(cap * QMAX); P.set(g.P.subarray(0, g.nq * QUAD)); g.P = P; g.capQ = cap; }
/**
 * One quad. Origin (ox,oy,oz) in blocks (may be fractional); du/dv must be the axis' fixed u/v directions (see above);
 * w, h = edge lengths. d = axis (0 x, 1 y, 2 z), s = +1/-1 facing, t = tile, tr = transparent pass.
 */
export function quad(ox, oy, oz, dux, duy, duz, dvx, dvy, dvz, w, h, t, d, s, tr) {
  // diagonal plant planes go with the +y faces (seen from above the ground they stand on)
  const g = G[(tr ? 6 : 0) + (d === 3 ? 2 : d * 2 + (s > 0 ? 0 : 1))]; if (g.nq >= g.capQ) growQ(g);
  const P = g.P, b = g.nq * QUAD, r = Math.round;
  P[b] = r(ox * FP); P[b + 1] = r(oy * FP); P[b + 2] = r(oz * FP); P[b + 3] = t | d << 9 | (s > 0 ? 2048 : 0) | TF[t] << 12; P[b + 4] = r(w * FP) * (d === 3 && dux < 0 ? -1 : 1); P[b + 5] = r(h * FP);
  if (QUAD === 12) { P[b + 6] = CUR[0]; P[b + 7] = CUR[1]; P[b + 8] = CUR[2]; P[b + 9] = CUR[3]; P[b + 10] = CUR[4]; P[b + 11] = CUR[5]; }
  const x2 = ox + (dux * w + dvx * h), y2 = oy + (duy * w + dvy * h), z2 = oz + (duz * w + dvz * h);
  const plv = d === 0 ? ox : d === 1 || d === 3 ? oy : oz;
  g.pl = g.pl === null ? plv : s > 0 || d === 3 ? (plv < g.pl ? plv : g.pl) : (plv > g.pl ? plv : g.pl);
  const bb = BB[tr ? 1 : 0];
  if (ox < bb[0]) bb[0] = ox; if (x2 > bb[3]) bb[3] = x2; if (oy < bb[1]) bb[1] = oy; if (y2 > bb[4]) bb[4] = y2; if (oz < bb[2]) bb[2] = oz; if (z2 > bb[5]) bb[5] = z2;
  if (x2 < bb[0]) bb[0] = x2; if (ox > bb[3]) bb[3] = ox; if (y2 < bb[1]) bb[1] = y2; if (oy > bb[4]) bb[4] = oy; if (z2 < bb[2]) bb[2] = z2; if (oz > bb[5]) bb[5] = oz;
  g.nq++;
}
/** one block of water whose corners stand at heights h[0..3] (corner = ku + 2 * kv, blocks above oy, -.5 .. 1.5); arguments as for quad */
export function quadSlant(ox, oy, oz, d, s, t, h) {
  if (d === 0) quad(ox, oy, oz, 0, 1, 0, 0, 0, 1, 1, 1, t, 0, s, true); else if (d === 1) quad(ox, oy, oz, 0, 0, 1, 1, 0, 0, 1, 1, t, 1, s, true); else quad(ox, oy, oz, 1, 0, 0, 0, 1, 0, 1, 1, t, 2, s, true);
  const g = G[6 + d * 2 + (s > 0 ? 0 : 1)], b = (g.nq - 1) * QUAD, e = v => Math.max(0, Math.min(255, Math.round((v + .5) * 120 + 1e-3))), bb = BB[1];
  g.P[b + 4] = e(h[0]) | e(h[1]) << 8; g.P[b + 5] = e(h[2]) | e(h[3]) << 8; g.P[b + 11] |= 16384; if (d === 1 && g.pl > oy - .5) g.pl = oy - .5; if (oy + 1.5 > bb[4]) bb[4] = oy + 1.5; if (oy - .5 < bb[1]) bb[1] = oy - .5;
}
// faces are stored per direction with the plane they lie on, so the camera can skip whole directions.
// out entries: {p (Int16Array, QUAD per quad), gr: 6 x [first quad, quad count, plane], bb, tr, lit}
export function take(out) {
  for (let pass = 0; pass < 2; pass++) {
    let nq = 0; for (let k = 0; k < 6; k++) nq += G[pass * 6 + k].nq;
    if (!nq) continue;
    const p = new Int16Array(nq * QUAD), gr = new Float32Array(18); let q = 0;
    for (let k = 0; k < 6; k++) { const g = G[pass * 6 + k]; if (g.nq) p.set(g.P.subarray(0, g.nq * QUAD), q * QUAD); gr[k * 3] = q; gr[k * 3 + 1] = g.nq; gr[k * 3 + 2] = g.pl ?? 0; q += g.nq; }
    out.push({ p, gr, bb: BB[pass].slice(), tr: pass === 1, lit: QUAD === 12 });
  }
  newG();
}
