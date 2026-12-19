// Authoritative voxel world. Columns near players are loaded (generated + saved edits applied) and simulated; others
// keep only their edits (cells that differ from generation) in `saved`. Reading an unloaded cell is still correct
// (generator + saved edits), it is just slower; writing one is refused (simulation only happens where it is loaded).
//
// Cells have a block layer (id, state) and a liquid layer (level | type << 4). set() changes the block and keeps the
// liquid; setLiquid() changes only the liquid. A block that leaves less room than the liquid needs is handled by
// the fluids system ('block' event -> displacement).
//
// Events (EventBus 'events'):
//   'block' (x, y, z, id, state, liq)     after every successful write (block or liquid)
//   'blockChanged' (x, y, z, id, oldId)   after a write that changed the block (not only its liquid)
//   'columnLoaded' (column, savedExtra)   savedExtra: whatever systems stored when it unloaded (see 'columnUnloading')
//   'columnUnloading' (column, extra)     systems may put data into extra (e.g. fallen apples); it comes back on load
import { Column, localIndex } from './Column.js';
import { COL, colKey, packCell, cellId, cellState, cellLiquid } from '../../shared/world/coords.js';

export class ServerWorld {
  constructor({ terrain, events }) {
    this.terrain = terrain; this.events = events;
    this.H = terrain.H;
    this.columns = new Map();
    this.saved = new Map();          // colKey -> { edits: Map<localIndex, packed>, extra: {} }
    this.editedCols = new Set();     // colKeys that have edits (loaded or saved)
    this.changes = [];               // flat x,y,z,packed since the last drainChanges()
    const n = COL * COL * 256;
    this._ids = new Uint16Array(n); this._sts = new Uint8Array(n); this._liq = new Uint16Array(n);
  }
  column(cx, cz) { return this.columns.get(colKey(cx, cz)); }
  isLoaded(x, z) { return this.columns.has(colKey(Math.floor(x / COL), Math.floor(z / COL))); }

  loadColumn(cx, cz) {
    const key = colKey(cx, cz); if (this.columns.has(key)) return this.columns.get(key);
    const x0 = cx * COL, z0 = cz * COL, ids = this._ids, sts = this._sts, liq = this._liq;
    ids.fill(0); sts.fill(0); liq.fill(0);
    this.terrain.fill(x0, z0, x0 + COL - 1, z0 + COL - 1, ids, sts, liq, x0, z0, 1, COL, COL * COL);
    const col = Column.fromArrays(cx, cz, ids, sts, liq), sv = this.saved.get(key);
    if (sv) { for (const [i, v] of sv.edits) col.set(i, cellId(v), cellState(v), cellLiquid(v)); col.changed = new Set(sv.edits.keys()); this.saved.delete(key); }
    this.columns.set(key, col);
    this.events.emit('columnLoaded', col, sv ? sv.extra : {});
    return col;
  }
  unloadColumn(key) {
    const col = this.columns.get(key); if (!col) return;
    const extra = {};
    this.events.emit('columnUnloading', col, extra);
    const edits = new Map(); for (const i of col.changed) edits.set(i, col.cell(i));
    if (edits.size || Object.keys(extra).length) this.saved.set(key, { edits, extra });
    this.columns.delete(key);
  }
  /** packed cell (id | state << 16 | liquid << 24) */
  cell(x, y, z) {
    if (y < 0) return this.terrain.B.STONE; if (y >= this.H) return 0;
    const key = colKey(Math.floor(x / COL), Math.floor(z / COL)), col = this.columns.get(key), i = localIndex(x, y, z);
    if (col) return col.cell(i);
    const sv = this.saved.get(key); if (sv && sv.edits.has(i)) return sv.edits.get(i);
    return this.terrain.genPacked(x, y, z);
  }
  id(x, y, z) { return cellId(this.cell(x, y, z)); }
  /** is the cell still as the generator made it? (never edited; structural integrity anchors natural ground) */
  isNatural(x, y, z) {
    const key = colKey(Math.floor(x / COL), Math.floor(z / COL)), col = this.columns.get(key), i = localIndex(x, y, z);
    if (col) return !col.changed.has(i);
    const sv = this.saved.get(key); return !(sv && sv.edits.has(i));
  }
  state(x, y, z) { return cellState(this.cell(x, y, z)); }
  liquid(x, y, z) { return cellLiquid(this.cell(x, y, z)); }
  /** write every layer; false when unchanged or not loaded */
  setCell(x, y, z, id, state, liq) {
    if (y < 0 || y >= this.H) return false;
    const key = colKey(Math.floor(x / COL), Math.floor(z / COL)), col = this.columns.get(key);
    if (!col) return false;
    const i = localIndex(x, y, z), old = col.cell(i);
    if (!col.set(i, id, state, liq)) return false;
    this.editedCols.add(key);
    this.changes.push(x, y, z, packCell(id, state, liq));
    this.events.emit('block', x, y, z, id, state, liq);
    if ((old & 0xfffff) !== (id | state << 12)) this.events.emit('blockChanged', x, y, z, id, cellId(old));
    return true;
  }
  /** change the block, keep the liquid */
  set(x, y, z, id, state = 0) { return this.setCell(x, y, z, id, state, this.liquid(x, y, z)); }
  /** change the liquid, keep the block */
  setLiquid(x, y, z, liq) { const v = this.cell(x, y, z); return this.setCell(x, y, z, cellId(v), cellState(v), liq); }
  drainChanges() { const c = this.changes; this.changes = []; return c; }
  /** edits of a column for COLUMN_EDITS, or null when it has none */
  columnEdits(key, cx, cz) {
    const col = this.columns.get(key);
    if (col) return col.changed.size ? { cx, cz, ...col.edits() } : null;
    const sv = this.saved.get(key); if (!sv || !sv.edits.size) return null;
    const n = sv.edits.size, idx = new Uint32Array(n), cells = new Uint32Array(n); let k = 0;
    for (const [i, v] of sv.edits) { idx[k] = i; cells[k++] = v; }
    return { cx, cz, idx, cells };
  }
}
