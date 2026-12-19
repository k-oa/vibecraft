// Liquid layer mesher (transparent pass). Each cell with liquid is drawn as a box from the cell's bottom to the liquid
// surface; the block in the same cell (slab, stairs, snow layer, partial sand) is drawn by the block passes and hides
// the part of the box inside it: the liquid material has a small depth offset, so where a block face and a liquid face
// lie in the same plane the block face wins. Faces are skipped:
//   - top: when the cell is full and liquid continues above, or an opaque block above covers it
//   - sides/bottom: against the same liquid as high or higher, or an opaque neighbour whose shape covers that face
// Surface height = Shapes.liquidFit(block).height(amount), rounded to the vertex grid (1/8), at least 1/8 when any liquid
// is there; equal neighbours therefore meet exactly (flat lakes, no slivers).
import { RENDER, SHAPE } from '../../../../shared/registry/BlockRegistry.js';
import { OPP, rectCovered } from '../../../../shared/world/shapes.js';
import { boxFace } from './shapeMesher.js';
import { faceLight } from './lighting.js';

const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1];

export function meshLiquids(a, st, lq, W, H, n, cOff, reg, liquids, shapes, o = 1, lit = false) {
  const sX = H, sZ = H * W, box = [0, 0, 0, 1, 1, 1], rect = [0, 0, 1, 1];
  // surface height of the liquid at buffer index i (0 when none)
  const surface = (i, y) => {
    const l = lq[i]; if (!l) return 0;
    const fit = shapes.liquidFit(a[i], st[i]), L = l & 255;
    if (L >= fit.cap && y + 1 < H && (lq[i + 1] >> 8) === (l >> 8)) return 1;
    return Math.max(1, Math.round(fit.height(L) * 8)) / 8;
  };
  const coversFace = (j, ny, f, r) => {
    const nid = a[j]; if (!nid || reg.render[nid] !== RENDER.OPAQUE) return false;
    const info = shapes.info(nid, st[j], reg.shape[nid] === SHAPE.FLUID && ny + 1 < H && a[j + 1] === nid);
    return rectCovered(r, info.cover[OPP[f]]);
  };
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const col = sX * (x + o) + sZ * (z + o);
    for (let y = cOff; y < cOff + n; y++) {
      const i = y + col, l = lq[i]; if (!l) continue;
      const T = l >> 8, t = liquids.tile[T], h = surface(i, y); if (h <= 0) continue;
      box[4] = h;
      for (let f = 0; f < 6; f++) {
        const ny = y + DY[f]; if (ny < 0) continue;
        const j = i + DY[f] + sX * DX[f] + sZ * DZ[f], inside = ny < H, nl = inside ? lq[j] : 0, same = nl && (nl >> 8) === T;
        if (f === 2) {
          if (h >= 1 && inside && (same || coversFace(j, ny, f, rect))) continue;
          box[1] = 0; if (lit) { if (h >= 1) faceLight(j, ny, 1, i, y); else faceLight(i, y, 1); } boxFace(x, y, z, box, f, t, true); continue;
        }
        if (f === 3) { if (same && surface(j, ny) >= 1) continue; rect[3] = 1; if (inside && coversFace(j, ny, f, rect)) continue; box[1] = 0; if (lit) faceLight(j, ny, 1, i, y); boxFace(x, y, z, box, f, t, true); continue; }
        let low = 0;
        if (same) { low = surface(j, ny); if (low >= h) continue; }
        rect[1] = low; rect[3] = h;
        if (inside && coversFace(j, ny, f, rect)) continue;
        box[1] = low; if (lit) faceLight(j, ny, f >> 1, i, y); boxFace(x, y, z, box, f, t, true);
      }
      box[1] = 0; box[4] = 1; rect[1] = 0; rect[3] = 1;
    }
  }
}
