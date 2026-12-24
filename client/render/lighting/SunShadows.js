// Directional shadows from the sun (or moon): keeps the shadow worker's heightmaps centred on the camera, asks for a new
// sweep when the light direction moved, and hands the result to the terrain pass (render/workers/shadow.worker.js has
// the method). Edited columns (buildings, holes) are measured here from ClientWorld and sent with the heightmap.
import { cellFromKey } from '../../../shared/world/coords.js';

const URL_ = new URL('../workers/shadow.worker.js', import.meta.url);
const LEVELS = [{ N: 512, cell: 1, move: 96 }, { N: 512, cell: 4, move: 384 }];

export class SunShadows {
  constructor({ terrain, world, registry }) {
    this.tr = terrain; this.world = world; this.reg = registry; this.H = 256;
    this.centre = [null, null]; this.dir = null; this.busy = false; this.id = 0; this.dirty = false; this.last = 0; this.ms = 0;
    this.cpu = [null, null];   // the last result, for entities
    this.w = terrain.worker(URL_, data => {
      this.busy = false; this.ms = data.ms;
      for (const lv of data.levels) { this.cpu[lv.level] = lv; this.tr.pass.setShadow(lv.level, lv); }
      this.tr.r.bump();
    });
    this.editTimer = 0; terrain.onEditHook = () => this.edit();
  }
  /** an edit: the fine heightmap is rebuilt (debounced) if it is inside */
  edit() { if (this.editTimer <= 0) this.editTimer = .4; }
  _top(x, z, ymax) {
    const reg = this.reg; for (let y = Math.min(this.H - 1, ymax); y >= 0; y--) { const id = this.world.cell(x, y, z) & 4095; if (id && reg.render[id] !== 3 && reg.shapeOf(id).shadow !== false) return y + 1; /* not torches or plants */ } return 0;
  }
  /** false: the rivers there are not known yet, ask again */
  _heightmap(level, cx, cz) {
    const { N, cell } = LEVELS[level], x0 = Math.floor(cx / cell) * cell - N * cell / 2, z0 = Math.floor(cz / cell) * cell - N * cell / 2;
    if (!this.tr.landReady(x0, z0, x0 + N * cell, z0 + N * cell)) return false; this.centre[level] = [cx, cz];
    // edited columns inside: their real top (gen + edits)
    const cols = [], seen = new Map(), c = [0, 0, 0], NB = this.tr.O.chunk, x1 = x0 + N * cell, z1 = z0 + N * cell;
    for (const [ck, m] of this.tr.chunkEdits) {
      const [a, b] = ck.split(',').map(Number); if ((a + 1) * NB <= x0 || a * NB >= x1 || (b + 1) * NB <= z0 || b * NB >= z1) continue;
      for (const [k] of m) { cellFromKey(k, c); const kk = c[0] + ',' + c[2]; seen.set(kk, Math.max(seen.get(kk) ?? -1, c[1])); }
    }
    const T = this.world.terrain;
    for (const [kk, ymax] of seen) { const [x, z] = kk.split(',').map(Number); cols.push(x, z, this._top(x, z, Math.max(ymax, T.height(x, z), T.canopyTop(x, z)))); }
    const f = new Float32Array(cols);
    this.w.postMessage({ type: 'hm', level, x0, z0, N, cell, cols: f }, [f.buffer]);
    return this.dirty = true;
  }
  /** once per frame: dir = unit direction towards the light (y > 0), or null when off */
  update(dt, cam, dir, on) {
    if (!on || !dir || dir[1] <= .01) { if (this.on) { this.on = false; this.tr.pass.shadowOn = 0; this.tr.r.bump(); } return; }
    if (!this.on) { this.on = true; this.dirty = true; }
    // the fine level first, and its shadows swept at once: the coarse one (four times the area) comes after (the worker
    // takes messages in order)
    for (let l = 0; l <= 1; l++) { const c = this.centre[l]; if (!c || Math.hypot(cam.x - c[0], cam.z - c[1]) > LEVELS[l].move) {
      if (!this._heightmap(l, cam.x, cam.z)) continue;
      if (l === 0 && this.dir && dir) { this.dir = dir.slice(); this.dirty = false; this.busy = true; this.last = 0; this.w.postMessage({ type: 'sweep', id: ++this.id, dir: this.dir }); this.dirty = true; } } }
    if (this.editTimer > 0 && (this.editTimer -= dt) <= 0 && this.centre[0]) this._heightmap(0, this.centre[0][0], this.centre[0][1]);
    const d = this.dir, moved = !d || d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2] < .99999;   // ~0.25 degrees
    this.last += dt;
    if ((moved || this.dirty) && this.centre[0] && !this.busy && this.last > .1) {
      this.dir = dir.slice(); this.dirty = false; this.busy = true; this.last = 0;
      this.w.postMessage({ type: 'sweep', id: ++this.id, dir: this.dir });
    }
    // only while the fine level covers the camera: after a long jump the coarse one alone draws 4-block shadows of
    // the wrong shape up close, which looks worse than none for the second or two the fine one takes
    const f = this.cpu[0], inside = f && cam.x > f.x0 + 64 && cam.x < f.x0 + f.N * f.cell - 64 && cam.z > f.z0 + 64 && cam.z < f.z0 + f.N * f.cell - 64;
    const was = this.tr.pass.shadowOn; this.tr.pass.shadowOn = this.cpu[1] && inside ? 1 : 0; if (was !== this.tr.pass.shadowOn) this.tr.r.bump();
  }
  /** 1 = sunlit, 0 = in shadow (for entities) */
  lit(x, y, z) {
    for (const lv of this.cpu) {
      if (!lv) continue; const i = Math.floor((x - lv.x0) / lv.cell), j = Math.floor((z - lv.z0) / lv.cell);
      if (i < 0 || j < 0 || i >= lv.N || j >= lv.N) continue;
      return Math.max(0, Math.min(1, y - lv.S[i + j * lv.N] + .5));
    }
    return 1;
  }
}
