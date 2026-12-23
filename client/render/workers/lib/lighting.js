// Per-vertex light and ambient occlusion for the mesher (Minecraft's smooth lighting):
//   - light at a face corner = average of the 4 cells in front of the face around that corner (the cell in front, the two
//     side cells, the diagonal), skipping cells that block light; the diagonal is skipped when both sides are solid
//     (Minecraft, and Sodium's "smooth" pipeline). Values are kept in half levels (0..30) so averages stay smooth.
//   - AO at a corner = 0fps' rule from the same cells: both sides solid -> 0, else 3 - (side1 + side2 + diagonal).
//   - the quad's triangle diagonal is flipped when that makes the shading symmetric (no AO "bow-tie" artefacts).
// Results go into CUR (render/workers/lib/buffers.js), the light part of the next quad record. faceLight() returns a key
// when all 4 corners are equal (the greedy mesher may merge such faces) or -1.
import { CUR } from './buffers.js';
import { OPAQUE } from '../../../../shared/lighting/LightEngine.js';

let sky, blk, kd, M, H = 256, sX = 0, sZ = 0, SMOOTH = true;
/** buffers of the current job (same indexing as the mesher's: i = y + sX * x + sZ * z) */
export function setLightData(d) { ({ sky, blk, kd, M } = d); H = d.H; sX = d.sX; sZ = d.sZ; SMOOTH = d.smooth !== false; }

const L = new Int32Array(16);   // per corner: r, g, b, sky (half levels)
const AO = new Int32Array(4);
/** step in the buffer along the face's u / v edge directions (x faces: u=y v=z, y faces: u=z v=x, z faces: u=x v=y) */
const stepU = d => d === 0 ? 1 : d === 1 ? sZ : sX, stepV = d => d === 0 ? sZ : d === 1 ? sX : 1;

// light of one sample cell: 0 when it blocks light (caller skips it)
function add(c, k, yc) {
  if (yc >= H) { L[k + 3] += 30; return 1; }               // above the world: open sky
  if (yc < 0 || (M[c] & OPAQUE)) return 0;
  const v = blk[c]; L[k] += 2 * (v >> 8); L[k + 1] += 2 * ((v >> 4) & 15); L[k + 2] += 2 * (v & 15); L[k + 3] += 2 * sky[c];
  return 1;
}
const solid = (c, yc) => yc >= 0 && yc < H && kd[c] === 1;

/**
 * Light for a face of axis d whose light comes from cell p (the cell in front of it; y = py). `own` (+ y oy) is used
 * instead when p blocks light (a liquid surface against rock, a shape face inside its own cell).
 */
export function faceLight(p, py, d, own = -1, oy = 0) {
  if (own >= 0 && (py < 0 || (py < H && (M[p] & OPAQUE)))) { p = own; py = oy; }
  const su = stepU(d), sv = stepV(d), uy = d === 0 ? 1 : 0, vy = d === 2 ? 1 : 0;
  if (!SMOOTH) {
    L.fill(0); add(p, 0, py); const r = L[0], g = L[1], b = L[2], s = L[3], rgb = r | g << 5 | b << 10;
    CUR[0] = CUR[1] = CUR[2] = CUR[3] = rgb; CUR[4] = s | s << 5 | s << 10; CUR[5] = s | 255 << 5;
    return rgb | s << 15 | 3 << 20;
  }
  L.fill(0);
  for (let kv = 0; kv < 2; kv++) for (let ku = 0; ku < 2; ku++) {
    const c = ku + 2 * kv, k = c * 4, du = ku ? su : -su, dv = kv ? sv : -sv, yu = ku ? uy : -uy, yv = kv ? vy : -vy;
    const s1 = p + du, s2 = p + dv, s3 = p + du + dv, o1 = solid(s1, py + yu), o2 = solid(s2, py + yv);
    let n = add(p, k, py); n += add(s1, k, py + yu); n += add(s2, k, py + yv);
    if (!(o1 && o2)) n += add(s3, k, py + yu + yv);
    AO[c] = o1 && o2 ? 0 : 3 - (o1 + o2 + solid(s3, py + yu + yv));
    if (n > 1) for (let q = 0; q < 4; q++) L[k + q] = Math.round(L[k + q] / n);
  }
  let uni = true, b0 = 0, b1 = 0, b2 = 0, b3 = 0;
  for (let c = 0; c < 4; c++) {
    const k = c * 4, rgb = L[k] | L[k + 1] << 5 | L[k + 2] << 10; CUR[c] = rgb;
    if (c && (rgb !== CUR[0] || L[k + 3] !== L[3] || AO[c] !== AO[0])) uni = false;
    const br = (AO[c] + 1) * (1 + Math.max(L[k], L[k + 1], L[k + 2], L[k + 3]));
    if (c === 0) b0 = br; else if (c === 1) b1 = br; else if (c === 2) b2 = br; else b3 = br;
  }
  pack(L, AO, b0 + b3 > b1 + b2 ? 1 : 0);
  return uni ? CUR[0] | L[3] << 15 | AO[0] << 20 : -1;
}
function pack(L, AO, flip) {
  CUR[4] = L[3] | L[7] << 5 | L[11] << 10;
  CUR[5] = L[15] | (AO[0] | AO[1] << 2 | AO[2] << 4 | AO[3] << 6) << 5 | flip << 13;
}
const L2 = new Int32Array(16), AO2 = new Int32Array(4);
/** after faceLight: the face is only the part of box b (0..1 in the cell) of it, so its corners get the light of where they are in the whole face. Otherwise every
 *  half of a block (stairs, small blocks) shows the shading of a whole one, with a dark band across the middle */
export function partLight(d, b) {
  if (!SMOOTH) return; const u = (d + 1) % 3, v = (d + 2) % 3, u0 = b[u], u1 = b[u + 3], v0 = b[v], v1 = b[v + 3]; if (u0 <= 0 && v0 <= 0 && u1 >= 1 && v1 >= 1) return;
  const br = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const x = c & 1 ? u1 : u0, y = c & 2 ? v1 : v0, mix = (a, s, o) => (a[o] * (1 - x) + a[s + o] * x) * (1 - y) + (a[2 * s + o] * (1 - x) + a[3 * s + o] * x) * y, k = c * 4;
    for (let q = 0; q < 4; q++) L2[k + q] = Math.round(mix(L, 4, q)); AO2[c] = Math.round(mix(AO, 1, 0));
    CUR[c] = L2[k] | L2[k + 1] << 5 | L2[k + 2] << 10; br[c] = (AO2[c] + 1) * (1 + Math.max(L2[k], L2[k + 1], L2[k + 2], L2[k + 3]));
  }
  pack(L2, AO2, br[0] + br[3] > br[1] + br[2] ? 1 : 0);
}
/** set CUR from a key returned by faceLight (merged greedy rectangles) */
export function lightFromKey(key) {
  const rgb = key & 32767, s = (key >> 15) & 31, ao = (key >> 20) & 3;
  CUR[0] = CUR[1] = CUR[2] = CUR[3] = rgb; CUR[4] = s | s << 5 | s << 10; CUR[5] = s | (ao * 85) << 5;
}
/** light of a plant plane: the light of its own cell at all four corners, the two bottom corners shaded (AO 1) */
export function cellLight(p, py) {
  L.fill(0); add(p, 0, py); const rgb = L[0] | L[1] << 5 | L[2] << 10, s = L[3];
  CUR[0] = CUR[1] = CUR[2] = CUR[3] = rgb; CUR[4] = s | s << 5 | s << 10; CUR[5] = s | (1 | 1 << 2 | 3 << 4 | 3 << 6) << 5;
}
