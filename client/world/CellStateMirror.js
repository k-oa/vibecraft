// Client copy of the server's cell-state layers (fire, charge...: server/world/CellStates.js). The server sends
// changes near the client and replaces whole columns when they come into range ('cell_states').
//   const fire = cellStates.layer('fire');   fire.get(x, y, z)   fire.onChange((x, y, z, value, old) => ...)
// Views draw from onChange; nothing here knows what a layer means.
import { cellKey, cellFromKey, colKey, COL } from '../../shared/world/coords.js';

class LayerMirror {
  constructor(name) { this.name = name; this.cells = new Map(); this.byCol = new Map(); this.listeners = []; }
  get size() { return this.cells.size; }
  get(x, y, z) { return this.cells.get(cellKey(x, y, z)) || 0; }
  onChange(fn) { this.listeners.push(fn); }
  set(x, y, z, v) {
    const k = cellKey(x, y, z), old = this.cells.get(k) || 0; if (old === v) return;
    const ck = colKey(Math.floor(x / COL), Math.floor(z / COL));
    if (v) { this.cells.set(k, v); let s = this.byCol.get(ck); if (!s) this.byCol.set(ck, s = new Set()); s.add(k); }
    else { this.cells.delete(k); const s = this.byCol.get(ck); if (s) { s.delete(k); if (!s.size) this.byCol.delete(ck); } }
    for (const f of this.listeners) f(x, y, z, v, old);
  }
  resetColumn(cx, cz) {
    const s = this.byCol.get(colKey(cx, cz)); if (!s) return;
    const c = [0, 0, 0]; for (const k of [...s]) { cellFromKey(k, c); this.set(c[0], c[1], c[2], 0); }
  }
}

export class CellStateMirror {
  constructor({ net, schema }) {
    this.layers = new Map();
    for (const d of schema.layers.values()) this.layers.set(d.name, new LayerMirror(d.name));
    net.on('cell_states', m => {
      for (const rec of m.layers) {
        const d = schema.layersById[rec.layer]; if (!d) continue;
        const L = this.layers.get(d.name), r = rec.reset, a = rec.xyz, v = rec.values;
        // a snapshot replaces the column: apply the new cells first, then clear the ones that are gone (no flicker)
        if (r.length) {
          const keep = new Set(); for (let j = 0; j < v.length; j++) keep.add(cellKey(a[j * 3], a[j * 3 + 1], a[j * 3 + 2]));
          for (let i = 0; i < r.length; i += 2) {
            const s = L.byCol.get(colKey(r[i], r[i + 1])); if (!s) continue;
            const c = [0, 0, 0]; for (const k of [...s]) if (!keep.has(k)) { cellFromKey(k, c); L.set(c[0], c[1], c[2], 0); }
          }
        }
        for (let j = 0; j < v.length; j++) L.set(a[j * 3], a[j * 3 + 1], a[j * 3 + 2], v[j]);
      }
    });
  }
  layer(name) { const L = this.layers.get(name); if (!L) throw new Error('Unknown cell state layer ' + name + ' (is its module loaded?)'); return L; }
}
