// Client options (Project 1's performance menu), saved in localStorage. Everything else reads options.values.
export const DEFAULTS = {
  frustum: true, backface: true, faceCull: true, occlusion: true, lod: true, greedy: true, smooth: true, antialias: true, idle: false,
  chunk: 32, workers: Math.max(1, Math.min(6, (globalThis.navigator?.hardwareConcurrency || 4) - 1)),
  radius: 5000, res: 1.5, d2: 100, d4: 200, d8: 400, d16: 800, d32: 1600, d64: 3200, stats: false,
};
export class Options {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage; this.values = { ...DEFAULTS };
    try { Object.assign(this.values, JSON.parse(storage.vibecraftOptions)); } catch (e) { /* first run */ }
  }
  save() { try { this.storage.vibecraftOptions = JSON.stringify(this.values); } catch (e) { /* private mode */ } }
  reset() { try { delete this.storage.vibecraftOptions; } catch (e) { /* ignore */ } }
  /** radius (blocks) the server should send world changes for: full-detail distance + one chunk */
  syncRadius() { return Math.max(96, (this.values.lod ? this.values.d2 : Math.min(this.values.radius, 480)) + this.values.chunk * 2); }
}
