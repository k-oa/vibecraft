// Client view of the voxel world: the shared generator (same seed as the server) + the edits the server sent.
// Implements `cell(x,y,z)` (packed id | state << 16 | liquid << 24) for physics, raycasts and gameplay. The renderer listens to
// onEdit() to re-mesh. Edits are never dropped: the server re-sends a column's full edit list when it comes back
// into range, which overwrites anything stale.
import { cellKey, cellFromKey, COL } from '../../shared/world/coords.js';
import { S2C } from '../../shared/protocol/messages.js';

export class ClientWorld {
  constructor({ terrain, net }) {
    this.terrain = terrain; this.H = terrain.H;
    this.edits = new Map(); this.listeners = [];
    this.genCache = new Map();
    net.on(S2C.COLUMN_EDITS, m => {
      for (const c of m.cols) {
        const x0 = c.cx * COL, z0 = c.cz * COL;
        for (let i = 0; i < c.idx.length; i++) { const v = c.idx[i]; this.apply(x0 + (v & 15), v >>> 8, z0 + ((v >>> 4) & 15), c.cells[i]); }
      }
    });
    net.on(S2C.BLOCKS, m => { const a = m.xyz; for (let j = 0; j < m.cells.length; j++) this.apply(a[j * 3], a[j * 3 + 1], a[j * 3 + 2], m.cells[j]); });
  }
  onEdit(fn) { this.listeners.push(fn); }
  unkey(k) { return cellFromKey(k); }
  apply(x, y, z, v) {
    const k = cellKey(x, y, z); if (this.edits.get(k) === v) return;
    this.edits.set(k, v);
    for (const fn of this.listeners) fn(x, y, z, v);
  }
  gen(x, y, z) {
    const k = cellKey(x, y, z); let v = this.genCache.get(k);
    if (v === undefined) {
      if (this.genCache.size > 200000) this.genCache.clear();
      v = this.terrain.genPacked(x, y, z); this.genCache.set(k, v);
    }
    return v;
  }
  cell(x, y, z) {
    if (y < 0) return this.terrain.B.STONE; if (y >= this.H) return 0;
    const e = this.edits.size ? this.edits.get(cellKey(x, y, z)) : undefined;
    return e !== undefined ? e : this.gen(x, y, z);
  }
  id(x, y, z) { return this.cell(x, y, z) & 4095; }
}
