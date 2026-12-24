// Land for the server: columns made by a helper thread (gen.worker.js) ahead of time, or right here when there is none (tests) or somebody cannot wait.
//   ask(cx, cz)    make it ahead; take(cx, cz) -> its cells (Terrain.js column) or null while it is not there yet
//   ahead(x, z)    see to the rivers around a player before he comes near them (a tile takes many ticks' time)
import { colKey } from '../../shared/world/coords.js';
export class Generator {
  /** worker: a started helper that has got its init message, or null */
  constructor({ terrain, tiles, worker = null, onError = console.error }) {
    this.terrain = terrain; this.tiles = tiles; this.w = worker; this.ready = new Map(); this.asked = new Set(); if (!worker) return; const post = this.post = m => worker.postMessage(m); tiles.join(worker, post);
    worker.onmessage = ({ data }) => { if (data.type === 'tile') tiles.add(data, post); else if (data.type === 'col') { const k = colKey(data.cx, data.cz); this.asked.delete(k); if (this.ready.size > 400) this.ready.clear(); this.ready.set(k, data.part); } };
    worker.onerror = e => { onError('land helper', new Error(e.message || 'stopped')); this.w = null; };   // without it the ticks do the work
  }
  get threaded() { return !!this.w; }
  ask(cx, cz) { const k = colKey(cx, cz); if (!this.w || this.asked.size > 40 || this.asked.has(k) || this.ready.has(k)) return; this.asked.add(k); this.post({ type: 'col', cx, cz }); }
  take(cx, cz) { const k = colKey(cx, cz), p = this.ready.get(k); if (!p) return null; this.ready.delete(k); return p; }
  ahead(x, z) { if (this.w) for (const t of this.tiles.lacks(x - 300, z - 300, x + 300, z + 300)) this.tiles.ask(t, this.post); }
  stop() { this.w?.terminate?.(); this.w = null; }
}
