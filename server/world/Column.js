// A 16x256x16 column of cells, stored as 16 sections of 16^3. Three layers per cell: block id, block state, liquid byte.
// A section that is all one value (air above ground, stone deep down, open sea) is not allocated: it is stored as
// `uniform[s]` (packed cell) until something writes into it.
// Local index everywhere: i = x | z << 4 | y << 8 (x,z 0..15, y 0..255).
import { packCell, cellId, cellState, cellLiquid } from '../../shared/world/coords.js';

const SEC = 4096;
export class Column {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz;
    this.ids = new Array(16).fill(null);
    this.sts = new Array(16).fill(null);
    this.liq = new Array(16).fill(null);
    this.uniform = new Array(16).fill(0);   // packed cell of a uniform section
    this.changed = new Set();               // local indexes changed since generation (sent to clients, saved on unload)
  }
  /** build from full generated arrays (same local layout) */
  static fromArrays(cx, cz, ids, sts, liq) {
    const c = new Column(cx, cz);
    for (let s = 0; s < 16; s++) {
      const o = s * SEC, a = ids[o], b = sts[o], l = liq[o]; let same = true;
      for (let i = 1; i < SEC && same; i++) if (ids[o + i] !== a || sts[o + i] !== b || liq[o + i] !== l) same = false;
      if (same) c.uniform[s] = packCell(a, b, l);
      else { c.ids[s] = ids.slice(o, o + SEC); c.sts[s] = sts.slice(o, o + SEC); c.liq[s] = liq.slice(o, o + SEC); }
    }
    return c;
  }
  /** is a section stored as one value? (random ticks skip uniform sections without tickable content) */
  isUniform(s) { return !this.ids[s]; }
  cell(i) { const s = i >> 12, a = this.ids[s]; if (!a) return this.uniform[s]; const j = i & 4095; return packCell(a[j], this.sts[s][j], this.liq[s][j]); }
  id(i) { const s = i >> 12, a = this.ids[s]; return a ? a[i & 4095] : cellId(this.uniform[s]); }
  _alloc(s) {
    const u = this.uniform[s];
    this.ids[s] = new Uint16Array(SEC).fill(cellId(u)); this.sts[s] = new Uint8Array(SEC).fill(cellState(u)); this.liq[s] = new Uint16Array(SEC).fill(cellLiquid(u));
  }
  /** write all three layers; false when unchanged */
  set(i, id, st, liq) {
    const s = i >> 12;
    if (!this.ids[s]) { if (this.uniform[s] === packCell(id, st, liq)) return false; this._alloc(s); }
    const j = i & 4095, A = this.ids[s], S = this.sts[s], L = this.liq[s];
    if (A[j] === id && S[j] === st && L[j] === liq) return false;
    A[j] = id; S[j] = st; L[j] = liq; this.changed.add(i);
    return true;
  }
  /** changed cells as {idx, cells} typed arrays (protocol COLUMN_EDITS) */
  edits() {
    const n = this.changed.size, idx = new Uint32Array(n), cells = new Uint32Array(n); let k = 0;
    for (const i of this.changed) { idx[k] = i; cells[k++] = this.cell(i); }
    return { idx, cells };
  }
}
export const localIndex = (x, y, z) => (x & 15) | ((z & 15) << 4) | (y << 8);
