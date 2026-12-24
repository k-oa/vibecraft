// Liquid layer mesher (transparent pass). Each cell with liquid is drawn as a box from the cell's bottom to the liquid
// surface; the block in the same cell (slab, stairs, snow layer, partial sand) is drawn by the block passes and hides
// the part of the box inside it: the liquid material has a small depth offset, so where a block face and a liquid face
// lie in the same plane the block face wins. Faces are skipped:
//   - top: when the cell is full and liquid continues above, or an opaque block above covers it
//   - sides/bottom: against the same liquid as high or higher, or an opaque neighbour whose shape covers that face
// Surface height = Shapes.liquidFit(block).height(amount), rounded to the vertex grid (1/8), at least 1/8 when any liquid
// is there; equal neighbours therefore meet exactly (flat lakes, no slivers).
// Where neighbours stand a little differently (less than BLEND) their surfaces run into each other: every corner is as high as the mean of the up to four cells around it, also when the
// surface goes from one layer of cells to the next. Such cells are drawn one by one (quadSlant), and nothing is drawn between them.
import { RENDER, SHAPE } from '../../../../shared/registry/BlockRegistry.js';
import { OPP, rectCovered } from '../../../../shared/world/shapes.js';
import { boxFace } from './shapeMesher.js';
import { quad, quadSlant } from './buffers.js';
import { faceLight, lightFromKey } from './lighting.js';
import { CUR } from './buffers.js';

// Open surfaces merge like the ground does (greedy rectangles per height, tile and light): a calm lake or the sea is a
// few big quads per chunk instead of one per cell. A cell whose corners are lit differently stays a quad of its own.
const planes = new Map(), ctz = v => 31 - Math.clz32(v & -v);
function collect(key, x, z, n) { let p = planes.get(key); if (!p) planes.set(key, p = new Int32Array(n)); p[x] |= 1 << z; }
function flush(n, lit) {
  for (const [key, m] of planes) {
    const up = key % 2, y8 = (key - up) / 2 % 4096, r = ((key - up) / 2 - y8) / 4096, t = r % 512, lk = (r - t) / 512; if (lit) { lightFromKey(lk % 4194304); mark(Math.floor(lk / 4194304)); }
    for (let x = 0; x < n; x++) while (m[x]) {
      const z = ctz(m[x]), inv = ~(m[x] >>> z), h = inv ? ctz(inv) : 32, bits = h === 32 ? -1 : ((1 << h) - 1) << z; let w = 1;
      m[x] &= ~bits; while (x + w < n && (m[x + w] & bits) === bits) { m[x + w] &= ~bits; w++; }
      quad(x, y8 / 8, z, 0, 0, 1, 1, 0, 0, h, w, t, 1, up ? 1 : -1, true);
    }
  }
  planes.clear();
}

// Which way the water goes is in the record where other faces keep their corner shading (8 bits): direction in 32 steps, speed 0..7 (TerrainPass makes the pattern
// run that way). (A river's current is not marked here: FlowMap.js.) Water runs from where it stands higher to where it stands lower, and down the sides of a fall.
const mark = f => { CUR[5] = CUR[5] & ~(255 << 5) | f << 5; };
const code = (x, z, k) => { const v = Math.hypot(x, z); if (v < 1e-3) return 0; const s = Math.max(1, Math.min(7, Math.round(k))); return (Math.round(Math.atan2(z, x) / 6.28319 * 32) + 64) % 32 | s << 5; };

const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1];

const BLEND = .65, near9 = new Float32Array(9), crn = new Float32Array(4), foot = new Float32Array(4), h4 = [0, 0, 0, 0];
export function meshLiquids(a, st, lq, W, H, n, cOff, reg, liquids, shapes, o = 1, lit = false, merge = true) {
  const sX = H, sZ = H * W, box = [0, 0, 0, 1, 1, 1], rect = [0, 0, 1, 1], FALL = liquids.FALLING, K = liquids.tile.map((_, T) => T === FALL ? liquids.WATER : T), kind = l => l ? K[l >> 8] : 0;   // water and falling water are one body of water
  // falling water stands on the surface it falls into, it is not more of it
  const onto = i => lq[i] >> 8 !== FALL && lq[i + 1] >> 8 === FALL;
  // surface height of the liquid at buffer index i (0 when none)
  const surface = (i, y) => {
    const l = lq[i]; if (!l) return 0;
    const fit = shapes.liquidFit(a[i], st[i]), L = l & 255;
    if (y + 1 < H && lq[i + 1] >> 8 === l >> 8 && (L >= fit.cap || !a[i])) return 1;
    return Math.max(1, Math.round(fit.height(L) * 8)) / 8;
  };
  const coversFace = (j, ny, f, r) => {
    const nid = a[j]; if (!nid || reg.render[nid] !== RENDER.OPAQUE) return false;
    const info = shapes.info(nid, st[j], reg.shape[nid] === SHAPE.FLUID && ny + 1 < H && a[j + 1] === nid);
    return rectCovered(r, info.cover[OPP[f]]);
  };
  const flow = (i, x, y, z, h, T) => {
    let fx = 0, fz = 0; for (const f of [0, 1, 4, 5]) { const j = i + sX * DX[f] + sZ * DZ[f], l = lq[j]; let d = 0; if (l && kind(l) === T) d = h - surface(j, y); else if (!a[j] && y > 0) d = lq[j - 1] ? h : !a[j - 1] ? 1 : 0; fx += DX[f] * d; fz += DZ[f] * d; }
    const g = Math.hypot(fx, fz); if (g > .3) return code(fx, fz, 2 + g * 4); return 0;
  };
  /** how high the same liquid stands in the column of buffer index i, against the bottom of layer y: looked for in the layers y - 1 .. y + 1; NaN = none */
  const stand = (i, y, T) => {
    if (y + 1 < H && kind(lq[i + 1]) === T && !(lq[i] && onto(i))) return y + 2 < H && kind(lq[i + 2]) === T && !onto(i + 1) ? NaN : 1 + surface(i + 1, y + 1);
    if (kind(lq[i]) === T) return surface(i, y); return y > 0 && !a[i] && kind(lq[i - 1]) === T ? surface(i - 1, y - 1) - 1 : NaN;
  };
  /** the corners of the surface of cell i -> crn (x + 2 * z); false = it is level. near9: what stands around it, (dx + 1) + 3 * (dz + 1), NaN = does not belong to it */
  const corners = (i, y, h, T) => {
    let level = true; for (let q = 0; q < 9; q++) { const v = q === 4 ? h : stand(i + sX * (q % 3 - 1) + sZ * ((q / 3 | 0) - 1), y, T); near9[q] = Math.abs(v - h) < BLEND ? v : NaN; if (Math.abs(near9[q] - h) > 1e-4) level = false; }
    const falls = lq[i] >> 8 === FALL; if (level && !falls) return false; for (let c = 0; c < 4; c++) { const q = (c & 1) + 3 * (c >> 1); let s = 0, m = 0; for (const e of [q, q + 1, q + 3, q + 4]) if (near9[e] === near9[e]) { s += near9[e]; m++; } crn[c] = s / m; }
    if (falls) for (let c = 0; c < 4; c++) {   // the outer edge of a fall is round
      let held = false; const X = (c & 1) - 1, Z = (c >> 1) - 1; for (let p = 0; p < 4; p++) { const j = i + sX * (X + (p & 1)) + sZ * (Z + (p >> 1)); if (y >= 0 && lq[j] && lq[j] >> 8 !== FALL || y > 0 && lq[j - 1] && lq[j - 1] >> 8 !== FALL && surface(j - 1, y - 1) > .5 && a[j - 1] === 0 && !lq[j]) held = true; } if (!held) crn[c] -= .3;
    }
    return true;
  };
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const col = sX * (x + o) + sZ * (z + o);
    for (let y = cOff; y < cOff + n; y++) {
      const i = y + col, l = lq[i]; if (!l) continue;
      const T = kind(l), falls = l >> 8 === FALL, t = liquids.tile[T], h = surface(i, y); if (h <= 0) continue;
      box[4] = h; let sole = 0; if (falls && y > 0 && lq[i - 1] && lq[i - 1] >> 8 !== FALL) { const s = surface(i - 1, y - 1); if (lit && !a[i - 1] && corners(i - 1, y - 1, s, T)) { foot.set(crn); sole = 2; } else if (s < 1) { foot.fill(s); sole = 1; } }   // a waterfall goes down to the water, wherever that stands
      const slant = lit && !a[i] && !(y + 1 < H && kind(lq[i + 1]) === T && !onto(i)) && corners(i, y, h, T);
      for (let f = 0; f < 6; f++) {
        const ny = y + DY[f]; if (ny < 0) continue;
        const j = i + DY[f] + sX * DX[f] + sZ * DZ[f], inside = ny < H, nl = inside ? lq[j] : 0, same = nl && kind(nl) === T;
        if (slant && f === 2) { if (h >= 1 && inside && coversFace(j, ny, f, rect)) continue; if (h >= 1) faceLight(j, ny, 1, i, y); else faceLight(i, y, 1); mark(flow(i, x, y, z, h, T)); h4[0] = crn[0]; h4[1] = crn[2]; h4[2] = crn[1]; h4[3] = crn[3]; quadSlant(x, y, z, 1, 1, t, h4); continue; }
        if (slant && f !== 3 && near9[4 + DX[f] + 3 * DZ[f]] === near9[4 + DX[f] + 3 * DZ[f]]) continue;   // the two surfaces meet
        if (f === 2) {
          if (h >= 1 && inside && (same && !onto(i) || coversFace(j, ny, f, rect))) continue;
          box[1] = 0; const lk = lit ? h >= 1 ? faceLight(j, ny, 1, i, y) : faceLight(i, y, 1) : 0;
          const run = lit ? flow(i, x, y, z, h, T) : 0; if (merge && lk >= 0) collect((((run * 4194304 + lk) * 512 + t) * 4096 + Math.round((y + h) * 8)) * 2 + 1, x, z, n); else { if (lit) mark(run); boxFace(x, y, z, box, f, t, true); } continue;
        }
        if (f === 3) { if (same && (falls || surface(j, ny) >= 1)) continue; rect[3] = 1; if (inside && coversFace(j, ny, f, rect)) continue; box[1] = 0; const lk = lit ? faceLight(j, ny, 1, i, y) : 0; if (merge && lk >= 0) collect(((lk * 512 + t) * 4096 + y * 8) * 2, x, z, n); else { if (lit) mark(0); boxFace(x, y, z, box, f, t, true); } continue; }
        let low = 0;
        if (same) { low = surface(j, ny); if (low >= h) continue; }
        rect[1] = low; rect[3] = h;
        if (inside && coversFace(j, ny, f, rect)) continue;
        box[1] = low; if (lit) { faceLight(j, ny, f >> 1, i, y); mark((falls || flow(i, x, y, z, h, T) >> 5 > 2 || y + 1 < H && lq[i + 1] ? 6 : 0) << 5); }
        if (slant) { const e = f < 2; for (let k = 0; k < 2; k++) { const top = e ? crn[(f === 0 ? 1 : 0) + 2 * k] : crn[k + (f === 4 ? 2 : 0)]; h4[e ? k * 2 : k] = Math.min(low, top); h4[e ? k * 2 + 1 : k + 2] = top; } quadSlant(x + (f === 0 ? 1 : 0), y, z + (f === 4 ? 1 : 0), f >> 1, f & 1 ? -1 : 1, t, h4); } else boxFace(x, y, z, box, f, t, true);
        if (sole) { const e = f < 2, s0 = foot[f === 0 ? 1 : f === 4 ? 2 : 0], s1 = foot[f === 0 ? 3 : f === 1 ? 2 : f === 4 ? 3 : 1]; if (sole === 1 && !lit) { box[1] = s0; box[4] = 1; boxFace(x, y - 1, z, box, f, t, true); box[4] = h; } else if (s0 < 1 || s1 < 1) { h4[0] = Math.min(1, s0); h4[e ? 2 : 1] = Math.min(1, s1); h4[e ? 1 : 2] = h4[3] = 1; quadSlant(x + (f === 0 ? 1 : 0), y - 1, z + (f === 4 ? 1 : 0), f >> 1, f & 1 ? -1 : 1, t, h4); } }
      }
      box[1] = 0; box[4] = 1; rect[1] = 0; rect[3] = 1;
    }
  }
  flush(n, lit);
}
