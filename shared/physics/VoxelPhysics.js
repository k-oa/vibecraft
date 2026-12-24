// Collision and raycasts against the real block shapes (slabs, stairs, snow layers, partial sand...).
// `access.cell(x,y,z)` must return a packed cell (id | state << 16, see world/coords.js). Client and server both provide one.
import { cellId, cellState, cellLiquid, liqAmount } from '../world/coords.js';
import { SHAPE } from '../registry/BlockRegistry.js';

const EMPTY = [], EPS = 1e-4;

export class VoxelPhysics {
  /** set once something stands in the world that reaches into the cell above its own (sloping belts): from then on the cell below is looked at too */
  tall = false;
  constructor(registry, shapes, access) { this.reg = registry; this.shapes = shapes; this.access = access; }

  /** shape info of a cell (handles "same fluid above = full") */
  infoAt(x, y, z) {
    const v = this.access.cell(x, y, z), id = cellId(v);
    if (!id) return null;
    const above = this.reg.shape[id] === SHAPE.FLUID && cellId(this.access.cell(x, y + 1, z)) === id;
    return this.shapes.info(id, cellState(v), above);
  }
  /** block-local collision boxes of a cell, or [] */
  collisionBoxes(x, y, z) { const i = this.infoAt(x, y, z); return i && i.collides ? i.boxes : EMPTY; }
  /** does a cell have any collision? (climbing, camera, simple checks) */
  solidCell(x, y, z) { return this.collisionBoxes(x, y, z).length > 0; }
  /** is the point inside a colliding box? */
  pointSolid(px, py, pz) {
    const x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz), bs = this.collisionBoxes(x, y, z), lx = px - x, ly = py - y, lz = pz - z;
    for (const b of bs) if (lx >= b[0] && lx < b[3] && ly >= b[1] && ly < b[4] && lz >= b[2] && lz < b[5]) return true;
    if (this.tall && ly < .5) for (const b of this.collisionBoxes(x, y - 1, z)) if (b[4] > ly + 1 && lx >= b[0] && lx < b[3] && lz >= b[2] && lz < b[5]) return true;
    return false;
  }
  /** the same with everything that moves and carries (rafts, wheels, pistons: extraBoxes): what a body or the camera has to reckon with */
  solidAt(px, py, pz) { if (this.pointSolid(px, py, pz)) return true; if (this.extraBoxes) for (const b of this.extraBoxes([px - .01, py - .01, pz - .01], [px + .01, py + .01, pz + .01])) if (px >= b[0] && px < b[3] && py >= b[1] && py < b[4] && pz >= b[2] && pz < b[5]) return true; return false; }
  /** does the world box overlap any colliding block shape? */
  overlaps(x0, y0, z0, x1, y1, z1) {
    for (let x = Math.floor(x0); x <= Math.floor(x1 - EPS); x++)
      for (let y = Math.floor(y0) - (this.tall ? 1 : 0); y <= Math.floor(y1 - EPS); y++)
        for (let z = Math.floor(z0); z <= Math.floor(z1 - EPS); z++) {
          const bs = this.collisionBoxes(x, y, z);
          for (const b of bs) if (x0 < x + b[3] - EPS && x1 > x + b[0] + EPS && y0 < y + b[4] - EPS && y1 > y + b[1] + EPS && z0 < z + b[5] - EPS && z1 > z + b[2] + EPS) return true;
        }
    return false;
  }
  /**
   * Move an axis-aligned box (min corner arrays) by d along axis (0 x, 1 y, 2 z) and stop at the first block shape it
   * would enter. Returns the distance actually moved (same sign as d, |result| <= |d|).
   */
  sweep(min, max, axis, d) {
    if (!d) return 0;
    this.lastExtra = null;
    const lo = min.slice(), hi = max.slice();
    if (d > 0) hi[axis] += d; else lo[axis] += d;
    let best = d;
    for (let x = Math.floor(lo[0]); x <= Math.floor(hi[0] - EPS); x++)
      for (let y = Math.floor(lo[1]) - (this.tall ? 1 : 0); y <= Math.floor(hi[1] - EPS); y++)
        for (let z = Math.floor(lo[2]); z <= Math.floor(hi[2] - EPS); z++) {
          const bs = this.collisionBoxes(x, y, z); if (!bs.length) continue;
          const o = [x, y, z];
          for (const b of bs) {
            let sep = false;   // overlap on the two other axes?
            for (let a = 0; a < 3 && !sep; a++) if (a !== axis && !(min[a] < o[a] + b[a + 3] - EPS && max[a] > o[a] + b[a] + EPS)) sep = true;
            if (sep) continue;
            if (d > 0) { const gap = o[axis] + b[axis] - max[axis]; if (gap >= -EPS && gap < best) best = Math.max(0, gap); }
            else { const gap = o[axis] + b[axis + 3] - min[axis]; if (gap <= EPS && gap > best) best = Math.min(0, gap); }
          }
        }
    // moving things (game/physics grids on the client): world-space boxes from a provider; boxes the mover already
    // overlaps are ignored (a log that rolled into the player does not trap them)
    if (this.extraBoxes) for (const b of this.extraBoxes(lo, hi)) {
      let sep = false;
      for (let a = 0; a < 3 && !sep; a++) if (a !== axis && !(min[a] < b[a + 3] - EPS && max[a] > b[a] + EPS)) sep = true;
      if (sep) continue;
      if (d > 0) { const gap = b[axis] - max[axis]; if (gap >= -EPS && gap < best) { best = Math.max(0, gap); this.lastExtra = b; } }
      else { const gap = b[axis + 3] - min[axis]; if (gap <= EPS && gap > best) { best = Math.min(0, gap); this.lastExtra = b; } }
    }
    return best;
  }
  /**
   * Ray through the voxel grid (DDA), tested against each cell's real block shape. Liquids are not blocks, so rays pass
   * through water like air. filter(id, x, y, z) decides which blocks can be hit (default: any non-air). Returns {x,y,z, face, nx,ny,nz, t, px,py,pz, prev:[x,y,z]} or null.
   * `prev` is the cell in front of the hit face (where a block would be placed).
   */
  raycast(ox, oy, oz, dx, dy, dz, maxT, filter) {
    const len = Math.hypot(dx, dy, dz) || 1; dx /= len; dy /= len; dz /= len;
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
    const tdx = sx ? Math.abs(1 / dx) : Infinity, tdy = sy ? Math.abs(1 / dy) : Infinity, tdz = sz ? Math.abs(1 / dz) : Infinity;
    let tx = sx ? ((sx > 0 ? x + 1 - ox : ox - x) * tdx) : Infinity, ty = sy ? ((sy > 0 ? y + 1 - oy : oy - y) * tdy) : Infinity, tz = sz ? ((sz > 0 ? z + 1 - oz : oz - z) * tdz) : Infinity;
    for (let n = 0; n < 512; n++) {
      const v = this.access.cell(x, y, z), id = cellId(v);
      if (id && (!filter || filter(id, x, y, z))) {
        const info = this.infoAt(x, y, z);
        const hit = info && this._rayBoxes(info.boxes, ox - x, oy - y, oz - z, dx, dy, dz);
        if (hit && hit.t <= maxT) {
          const N = FACE_N[hit.face];
          return { x, y, z, face: hit.face, nx: N[0], ny: N[1], nz: N[2], t: hit.t, px: ox + dx * hit.t, py: oy + dy * hit.t, pz: oz + dz * hit.t, prev: [x + N[0], y + N[1], z + N[2]], id, state: cellState(v) };
        }
      }
      const tmin = Math.min(tx, ty, tz); if (tmin > maxT) return null;
      if (tx === tmin) { x += sx; tx += tdx; } else if (ty === tmin) { y += sy; ty += tdy; } else { z += sz; tz += tdz; }
    }
    return null;
  }
  /** surface height (0..1) of the liquid in a cell, 0 when none */
  liquidHeight(x, y, z) {
    const v = this.access.cell(x, y, z), l = cellLiquid(v); if (!l) return 0;
    const fit = this.shapes.liquidFit(cellId(v), cellState(v)), L = liqAmount(l);
    return L >= fit.cap && cellLiquid(this.access.cell(x, y + 1, z)) ? 1 : fit.height(L);
  }
  /** first liquid the ray enters (its surface or side), ignoring blocks: {x,y,z,t} or null. Skips the cell the ray starts in. */
  raycastLiquid(ox, oy, oz, dx, dy, dz, maxT) {
    const len = Math.hypot(dx, dy, dz) || 1; dx /= len; dy /= len; dz /= len;
    const sx0 = Math.floor(ox), sy0 = Math.floor(oy), sz0 = Math.floor(oz);
    return this._walk(ox, oy, oz, dx, dy, dz, maxT, (x, y, z) => {
      if (x === sx0 && y === sy0 && z === sz0) return null;
      const h = this.liquidHeight(x, y, z); if (!h) return null;
      const hit = this._rayBoxes([[0, 0, 0, 1, h, 1]], ox - x, oy - y, oz - z, dx, dy, dz);
      return hit && hit.t <= maxT ? { x, y, z, t: hit.t } : null;
    });
  }
  // DDA over cells; visit(x,y,z) returns a result to stop
  _walk(ox, oy, oz, dx, dy, dz, maxT, visit) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
    const tdx = sx ? Math.abs(1 / dx) : Infinity, tdy = sy ? Math.abs(1 / dy) : Infinity, tdz = sz ? Math.abs(1 / dz) : Infinity;
    let tx = sx ? ((sx > 0 ? x + 1 - ox : ox - x) * tdx) : Infinity, ty = sy ? ((sy > 0 ? y + 1 - oy : oy - y) * tdy) : Infinity, tz = sz ? ((sz > 0 ? z + 1 - oz : oz - z) * tdz) : Infinity;
    for (let n = 0; n < 512; n++) {
      const r = visit(x, y, z); if (r) return r;
      const tmin = Math.min(tx, ty, tz); if (tmin > maxT) return null;
      if (tx === tmin) { x += sx; tx += tdx; } else if (ty === tmin) { y += sy; ty += tdy; } else { z += sz; tz += tdz; }
    }
    return null;
  }
  _rayBoxes(boxes, ox, oy, oz, dx, dy, dz) {   // slab test per box, block-local; returns nearest {t, face}
    let best = null;
    const o = [ox, oy, oz], d = [dx, dy, dz];
    for (const b of boxes) {
      let t0 = -Infinity, t1 = Infinity, face = -1, ok = true;
      for (let a = 0; a < 3; a++) {
        if (Math.abs(d[a]) < 1e-12) { if (o[a] < b[a] || o[a] > b[a + 3]) { ok = false; break; } continue; }
        let ta = (b[a] - o[a]) / d[a], tb = (b[a + 3] - o[a]) / d[a], fa = a * 2 + 1, fb = a * 2;   // entering the min side = face -axis
        if (ta > tb) { const s = ta; ta = tb; tb = s; const f = fa; fa = fb; fb = f; }
        if (ta > t0) { t0 = ta; face = fa; }
        if (tb < t1) t1 = tb;
        if (t0 > t1) { ok = false; break; }
      }
      if (!ok || t1 < 0) continue;
      const t = Math.max(0, t0);
      if (face < 0) face = 2;
      if (!best || t < best.t) best = { t, face };
    }
    return best;
  }
}
// face index -> normal. Face order: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
export const FACE_N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
