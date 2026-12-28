// Sparse per-cell state layers: the "element" state of the voxel world (fire = burning face mask, charge = electrified,
// later wet, frozen, heat...). Layers are declared by modules (module.js "cellStates"), hold one unsigned number per
// cell (0 = nothing) and are replicated automatically: Replication sends every change near a client and a full
// snapshot of a column when it comes into range, so a late joiner sees a forest that was already burning.
//
//   const fire = cellStates.layer('fire');
//   fire.set(x, y, z, mask)    fire.get(x, y, z)    fire.has(x, y, z)    fire.size
//   fire.onChange((x, y, z, value, old) => ...)     for (const [key, v] of fire) ...
//
// A system that needs private data per cell (fire's burn progress) keeps it in its own Map keyed by cellKey and
// listens to onChange. Layers with "persist": true are saved with their column when it unloads; the others are
// cleared (their onChange listeners see the cells go to 0).
import { cellKey, cellFromKey, colKey, COL } from '../../shared/world/coords.js';
import { localIndex } from './Column.js';

class Layer {
  constructor(def, owner) {
    this.def = def; this.name = def.name; this.owner = owner;
    this.cells = new Map(); this.byCol = new Map(); this.changed = new Map(); this.listeners = [];
    this.max = def.type === 'u8' ? 255 : def.type === 'u16' ? 65535 : 4294967295;
  }
  get size() { return this.cells.size; }
  [Symbol.iterator]() { return this.cells.entries(); }
  get(x, y, z) { return this.cells.get(cellKey(x, y, z)) || 0; }
  has(x, y, z) { return this.cells.has(cellKey(x, y, z)); }
  getKey(k) { return this.cells.get(k) || 0; }
  onChange(fn) { this.listeners.push(fn); }
  set(x, y, z, v) {
    v = v > 0 ? Math.min(this.max, v >>> 0) : 0;
    const k = cellKey(x, y, z), old = this.cells.get(k) || 0; if (old === v) return false;
    const ck = colKey(Math.floor(x / COL), Math.floor(z / COL));
    if (v) {
      this.cells.set(k, v);
      if (!old) { let s = this.byCol.get(ck); if (!s) { this.byCol.set(ck, s = new Set()); this.owner._colAdd(ck); } s.add(k); }
    } else {
      this.cells.delete(k);
      const s = this.byCol.get(ck); if (s) { s.delete(k); if (!s.size) { this.byCol.delete(ck); this.owner._colRemove(ck); } }
    }
    this.changed.set(k, v);
    for (const f of this.listeners) f(x, y, z, v, old);
    return true;
  }
  /** cell keys of one column (for snapshots) */
  inColumn(ck) { return this.byCol.get(ck) || EMPTY; }
}
const EMPTY = new Set();

export class CellStates {
  constructor({ schema, events }) {
    this.layers = new Map(); this.cols = new Map();   // colKey -> number of layers with cells there
    for (const def of schema.layers.values()) this.layers.set(def.name, new Layer(def, this));
    // Keep absent modules' layers opaque during a column unload/reload cycle.
    const unknown = new WeakMap();
    const c = [0, 0, 0];
    events.on('columnUnloading', (col, extra) => {
      if (unknown.has(col)) extra.cellStates = unknown.get(col);
      const ck = colKey(col.cx, col.cz);
      for (const L of this.layers.values()) {
        const keys = [...L.inColumn(ck)]; if (!keys.length) continue;
        if (L.def.persist) (extra.cellStates ||= {})[L.name] = keys.map(k => { cellFromKey(k, c); return [localIndex(c[0], c[1], c[2]), L.snapshotValue?.(k) ?? L.cells.get(k)]; });
        for (const k of keys) { cellFromKey(k, c); L.set(c[0], c[1], c[2], 0); }
      }
    });
    events.on('columnLoaded', (col, extra) => {
      for (const [name, list] of Object.entries(extra.cellStates || {})) {
        const L = this.layers.get(name);
        if (!L) {
          if (!unknown.has(col)) unknown.set(col, Object.create(null));
          unknown.get(col)[name] = list;
          continue;
        }
        for (const [i, v] of list) L.set(col.cx * COL + (i & 15), i >> 8, col.cz * COL + ((i >> 4) & 15), v);
      }
    });
  }
  layer(name) { const L = this.layers.get(name); if (!L) throw new Error('Unknown cell state layer ' + name + ' (is its module loaded?)'); return L; }
  /** names of the layers that have something at a cell (what a block takes along when it leaves its place) */
  at(x, y, z) { const out = []; for (const L of this.layers.values()) if (L.size && L.has(x, y, z)) out.push(L.name); return out; }
  _colAdd(ck) { this.cols.set(ck, (this.cols.get(ck) || 0) + 1); }
  _colRemove(ck) { const n = (this.cols.get(ck) || 1) - 1; if (n) this.cols.set(ck, n); else this.cols.delete(ck); }
  /** changes since the last call: [{layer, keys: [cellKey...], values: [...]}] (Replication sends them) */
  drain() {
    const out = [];
    for (const L of this.layers.values()) {
      if (!L.changed.size) continue;
      out.push({ layer: L, keys: [...L.changed.keys()], values: [...L.changed.values()] }); L.changed.clear();
    }
    return out;
  }
}
