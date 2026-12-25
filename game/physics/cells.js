// Grid cells, shared by server and client: a grid's blocks in local coordinates (0..255 per axis) packed as pairs
// [x | y << 8 | z << 16, id | state << 12] in the replicated `grid.cells` (Uint32Array).
export const key = (x, y, z) => x | y << 8 | z << 16;
export const kx = k => k & 255, ky = k => (k >> 8) & 255, kz = k => (k >> 16) & 255;
import { DIRS as N6, flood } from '../../shared/world/coords.js';
export { N6 };   // face order of shapes.js

/** the face between two neighbouring cells of a machine: the difference of their keys -> 0..5 */
export const FACE_OF = new Map(N6.map(([x, y, z], f) => [x + y * 256 + z * 65536, f]));

/** Uint32Array pairs -> Map key -> {id, state} */
export function unpack(cells) {
  const m = new Map();
  for (let i = 0; i + 1 < cells.length; i += 2) m.set(cells[i], { id: cells[i + 1] & 4095, state: (cells[i + 1] >>> 12) & 255 });
  return m;
}
/** cells of a grid that carry an element ('fire', 'charge'), from its replicated gridState */
export const stateLayer = (gs, name) => { if (gs) for (const l of gs.layers) if (l.name === name) return l; return null; };
export const stateCells = (gs, name) => stateLayer(gs, name)?.cells || null;
/** Map -> Uint32Array pairs (sorted by key, so the same blocks always give the same array) */
export function pack(map) {
  const ks = [...map.keys()].sort((a, b) => a - b), out = new Uint32Array(ks.length * 2);
  ks.forEach((k, i) => { const b = map.get(k); out[i * 2] = k; out[i * 2 + 1] = b.id | b.state << 12; });
  return out;
}
/** connected groups of a cell map (6-neighbour), largest first. linked(a, b, face) = do the blocks at two neighbouring keys touch? */
export function components(map, linked = null, more = null) {   // more(k, block) = other keys it holds on to (cogs by their teeth)
  const seen = new Set(), out = [];
  for (const k0 of map.keys()) {
    if (seen.has(k0)) continue;
    out.push(flood([k0], k => k, (k, add) => {
      const x = kx(k), y = ky(k), z = kz(k);
      for (let f = 0; f < 6; f++) {
        const nx = x + N6[f][0], ny = y + N6[f][1], nz = z + N6[f][2]; if (nx < 0 || ny < 0 || nz < 0 || nx > 255 || ny > 255 || nz > 255) continue;
        const nk = key(nx, ny, nz); if (map.has(nk) && !seen.has(nk) && (!linked || linked(map.get(k), map.get(nk), f))) add(nk);
      }
      if (more) for (const nk of more(k, map.get(k), map)) add(nk);
    }, Infinity, seen));
  }
  return out.sort((a, b) => b.length - a.length);
}
/** rotate vector v {x,y,z} by quaternion q {x,y,z,w} into out */
export function qrot(q, v, out = { x: 0, y: 0, z: 0 }) {
  const { x, y, z } = v, qx = q.x, qy = q.y, qz = q.z, qw = q.w;
  const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
  out.x = ix * qw + iw * -qx + iy * -qz - iz * -qy; out.y = iy * qw + iw * -qy + iz * -qx - ix * -qz; out.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
  return out;
}
export const qinv = q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
/** the rotation b, then a */
export const qmul = (a, b) => ({ x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z });
const R2 = Math.SQRT1_2, TILT = [[0, 0, 0, 1], [R2, 0, 0, R2], [1, 0, 0, 0], [-R2, 0, 0, R2], [0, 0, R2, R2], [0, 0, -R2, R2]];
/** the 24 ways a block can stand: 0..3 quarter turns around y (upright), then the same after it was tipped over */
export const rotQ = n => { const [x, y, z, w] = TILT[n >> 2], a = (n & 3) * Math.PI / 4; return qmul({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }, { x, y, z, w }); };
