// Dynamic light (torches held by players), done the voxel way instead of LambDynamicLights' way.
// LambDynamicLights (and OptiFine) raise the light level around a moving source and re-mesh the chunk sections it touches,
// which costs chunk rebuilds while you walk; shader packs light per pixel by distance, which shines through walls. Here a
// worker runs the same BFS as the light engine (walls block it, it goes round corners) in a 32^3 box around the camera,
// in 1/16 levels seeded from the exact source position, and the result is a texture (32 stacked slices) the terrain
// shader samples with linear filtering (render/terrain/TerrainPass.js): smooth movement, no re-meshing. The CPU copy lights entities.
// A new box is requested when a source moved 1/4 block, the camera left the middle of the box, or an edit touched it.
const NEAR = 32, WIDE = 48;   // the box: for torches in hands, and as soon as a machine carries lights

export class DynamicLight {
  constructor({ terrain, workerUrl, init }) {
    this.tr = terrain; this.S = NEAR; this.rgb = null; this.box = null; this.busy = false; this.sig = ''; this.dirty = false; this.id = 0; this.ms = 0; this.jobs = 0;
    this.w = new Worker(workerUrl, { type: 'module' }); this.w.postMessage(init);
    this.w.onmessage = ({ data }) => {
      this.busy = false; if (data.dyn !== this.id) return;
      this.rgb = data.rgb; this.box = [data.x0, data.y0, data.z0]; this.boxS = data.S; this.ms = data.ms; this.jobs++;
      this.tr.pass.setDynamic(data.rgb, data.S, data.x0, data.y0, data.z0); this.tr.r.bump();
    };
  }
  /** an edit at (x,y,z): the box must be recomputed if it contains it */
  edit(x, y, z) { const S = this.S, b = this.want || this.box; if (b && x >= b[0] - 1 && x <= b[0] + S && y >= b[1] - 1 && y <= b[1] + S && z >= b[2] - 1 && z <= b[2] + S) this.dirty = true; }
  /** once per frame: sources = [x,y,z, r,g,b]... (world position, light levels 0..15 per channel) */
  update(sources, eye, enabled, wide = false) {
    if (!enabled || !sources.length) {
      if (this.rgb) { this.rgb = null; this.box = null; this.want = null; this.sig = ''; this.tr.pass.setDynamic(null); this.tr.r.bump(); }
      return;
    }
    const S = wide ? WIDE : NEAR; if (S !== this.S) { this.S = S; this.want = null; }
    let b = this.want;
    const c = [Math.floor(eye.x) - S / 2, Math.floor(eye.y) - S / 2, Math.floor(eye.z) - S / 2];
    if (!b || Math.abs(c[0] - b[0]) > 4 || Math.abs(c[1] - b[1]) > 4 || Math.abs(c[2] - b[2]) > 4) b = this.want = c;
    const q = v => Math.round(v * 4);
    let sig = S + ':' + b.join(',');
    for (let i = 0; i < sources.length; i += 6) sig += '|' + q(sources[i]) + ',' + q(sources[i + 1]) + ',' + q(sources[i + 2]) + ',' + sources[i + 3] + sources[i + 4] + sources[i + 5];
    if ((sig === this.sig && !this.dirty) || this.busy) return;
    const same = this.lastBox && this.lastS === S && this.lastBox.join(',') === b.join(',') && !this.dirty;
    this.sig = sig; this.dirty = false; this.busy = true; this.lastBox = b.slice(); this.lastS = S;
    const edits = same ? new Int32Array(0) : this.tr.collectRange(b[0], b[2], b[0] + S - 1, b[2] + S - 1);
    this.w.postMessage({ type: 'dyn', id: ++this.id, x0: b[0], y0: b[1], z0: b[2], S, edits, same, src: sources.slice() }, [edits.buffer]);
  }
  /** dynamic light at a point: [r,g,b] levels (fractional), or null outside the box */
  sample(x, y, z, out) {
    const b = this.box, S = this.boxS; if (!this.rgb) return null;
    const i = Math.floor(x) - b[0], j = Math.floor(y) - b[1], k = Math.floor(z) - b[2];
    if (i < 0 || j < 0 || k < 0 || i >= S || j >= S || k >= S) return null;
    const o = (i + S * (j + S * k)) * 4; out[0] = this.rgb[o] / 16; out[1] = this.rgb[o + 1] / 16; out[2] = this.rgb[o + 2] / 16; return out;
  }
  dispose() { this.w.terminate(); }
}
