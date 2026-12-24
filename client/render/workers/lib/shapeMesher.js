// Meshes every block that is not a full opaque cube (kd[i] === 2): slabs, stairs, snow layers, partial sand and any
// transparent block (glass). Liquids are a separate layer: lib/liquidMesher.js. Each box face of the block's shape is
// emitted unless the neighbour hides it:
//   - opaque neighbour whose shape covers that face (union of its boundary rectangles), or
//   - same transparent block (glass next to glass)
// Flowing blocks (sand) follow Project 2's rules: the surface sits at level/8 (full when the same block is above), sides
// between two cells of the same block show only the height difference, the top of a full cell is hidden by anything above.
import { quad, JOB } from './buffers.js';
import { faceLight, partLight, cellLight } from './lighting.js';
import { SHAPE, RENDER } from '../../../../shared/registry/BlockRegistry.js';
import { OPP, rectCovered, fluidHeightOf } from '../../../../shared/world/shapes.js';

const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1];

/** emit face f of box b (block-local) of the cell at chunk-local (x,y,z) */
function boxFace(x, y, z, b, f, t, tr) {
  const d = f >> 1, s = f & 1 ? -1 : 1;
  if (d === 0) quad(x + (s > 0 ? b[3] : b[0]), y + b[1], z + b[2], 0, 1, 0, 0, 0, 1, b[4] - b[1], b[5] - b[2], t, 0, s, tr);
  else if (d === 1) quad(x + b[0], y + (s > 0 ? b[4] : b[1]), z + b[2], 0, 0, 1, 1, 0, 0, b[5] - b[2], b[3] - b[0], t, 1, s, tr);
  else quad(x + b[0], y + b[1], z + (s > 0 ? b[5] : b[2]), 1, 0, 0, 0, 1, 0, b[3] - b[0], b[4] - b[1], t, 2, s, tr);
}

export { boxFace };
// plants (shape cross): two diagonal planes, each emitted facing both ways (the opaque pass culls back faces). Each
// plant is moved by up to 1/4 block (as in Minecraft: seen from above, plants do not line up in a grid) and is 3/4 to 1 block tall, from a hash of its world position (fixed per block).
function cross(x, y, z, t, lit, i) {
  let h = Math.imul(JOB.x0 + x, 73856093) ^ Math.imul(JOB.z0 + z, 19349663) ^ Math.imul(y, 83492791); h = Math.imul(h ^ h >>> 13, 1274126177) >>> 0;
  const ox = x + ((h & 3) - 1.5) / 6, oz = z + (((h >> 2) & 3) - 1.5) / 6, ht = .75 + ((h >> 4) & 3) / 12, e = .0625;
  if (lit) cellLight(i, y);
  for (const s of [1, -1]) {
    quad(ox + e, y, oz + e, 1, 0, 1, 0, 1, 0, 1 - 2 * e, ht, t, 3, s, false);
    quad(ox + 1 - e, y, oz + e, -1, 0, 1, 0, 1, 0, 1 - 2 * e, ht, t, 3, s, false);
  }
}
// lit: corner light from the cell in front of a face on the cell boundary, else from the block's own cell (lib/lighting.js)
export function meshShapes(a, st, kd, W, H, n, cOff, reg, shapes, o = 1, lit = false) {
  const sX = H, sZ = H * W, rect = [0, 0, 1, 1], box = [0, 0, 0, 1, 1, 1];
  const above = (i, y, id) => y + 1 < H && a[i + 1] === id;
  // does the neighbour at index j hide a face rect of our block (id, transparent?) at face f?
  function hidden(j, ny, f, r, id, tr) {
    if (ny < 0) return true; if (ny >= H) return false;
    const nid = a[j]; if (!nid) return false;
    if (kd[j] === 1) return true;
    const nr = reg.render[nid];
    if (nr !== RENDER.OPAQUE && !(tr && nid === id)) return false;
    const info = shapes.info(nid, st[j], reg.shape[nid] === SHAPE.FLUID && above(j, ny, nid));
    return rectCovered(r, info.cover[OPP[f]]);
  }
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const col = sX * (x + o) + sZ * (z + o);
    for (let y = cOff; y < cOff + n; y++) {
      const i = y + col; if (kd[i] !== 2) continue;
      const id = a[i], s = st[i], tr = reg.render[id] === RENDER.TRANSPARENT, tb = id * 6;
      if (reg.shape[id] === SHAPE.CROSS) { cross(x, y, z, reg.faceTile[tb], lit, i); continue; }
      if (reg.shape[id] === SHAPE.FLUID) {
        const h = fluidHeightOf(s, above(i, y, id)); if (h <= 0) continue;
        box[4] = h;
        for (let f = 0; f < 6; f++) {
          const ny = y + DY[f], j = i + DY[f] + sX * DX[f] + sZ * DZ[f], nid = ny < 0 ? -1 : ny >= H ? 0 : a[j];
          if (f === 2) { if (h >= 1 && nid) continue; box[1] = 0; if (lit) faceLight(h >= 1 ? j : i, h >= 1 ? ny : y, 1, i, y); boxFace(x, y, z, box, f, reg.faceTile[tb + f], tr); continue; }
          rect[0] = 0; rect[1] = 0; rect[2] = 1; rect[3] = f === 3 ? 1 : h;
          if (hidden(j, ny, f, rect, id, false)) continue;
          let low = 0;
          if (nid === id) { if (f === 3) continue; low = fluidHeightOf(st[j], above(j, ny, id)); if (low >= h) continue; }
          box[1] = low; if (lit) faceLight(j, ny, f >> 1, i, y); boxFace(x, y, z, box, f, reg.faceTile[tb + f], tr);
        }
        box[1] = 0; box[4] = 1;
        continue;
      }
      const info = shapes.info(id, s);
      for (const fc of info.faces) {
        const f = fc.f;
        const ny = y + DY[f], j = i + DY[f] + sX * DX[f] + sZ * DZ[f];
        if (fc.boundary && hidden(j, ny, f, fc.rect, id, tr)) continue;
        if (lit) { if (fc.boundary) faceLight(j, ny, f >> 1, i, y); else faceLight(i, y, f >> 1); partLight(f >> 1, fc.box); }
        boxFace(x, y, z, fc.box, f, fc.box.length > 6 ? reg.boxTile(id, fc.box, f) : reg.faceTile[tb + f], tr);
      }
    }
  }
}
