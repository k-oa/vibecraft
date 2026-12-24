// Debug view "Colour the land by" (⚙ Debug > Show): keeps two maps of a generator number around the camera, a fine one
// (2 blocks a texel, 512 blocks) and a coarse one (32 blocks a texel, 8 km), painted by client/render/workers/field.worker.js,
// and hands them to the terrain shader (TerrainPass.setField). The worker starts the first time the view is turned on.
const URL_ = new URL('../workers/field.worker.js', import.meta.url);
const LEVELS = [{ N: 256, cell: 2 }, { N: 256, cell: 32 }];
export class FieldView {
  constructor(pass, terrain, bump) { this.pass = pass; this.tr = terrain; this.bump = bump; this.w = null; this.field = 0; this.busy = [false, false]; this.at = [null, null]; this.id = 0; }
  update(field, eye) {
    if (field !== this.field) { this.field = field; this.at = [null, null]; this.id++; }
    this.pass.fieldOn = field ? 1 : 0; if (!field) return;
    if (!this.w) { this.w = this.tr.worker(URL_, data => { this.busy[data.level] = false; if (data.id === this.id) { this.pass.setField(data.level, data); this.bump(); } }); }
    for (let l = 0; l < 2; l++) {
      const { N, cell } = LEVELS[l], span = N * cell, a = this.at[l]; if (this.busy[l] || (a && Math.abs(eye.x - a[0]) < span / 5 && Math.abs(eye.z - a[1]) < span / 5)) continue; if (!this.tr.landReady(eye.x - span / 2, eye.z - span / 2, eye.x + span / 2, eye.z + span / 2)) continue;
      this.busy[l] = true; this.at[l] = [eye.x, eye.z];
      this.w.postMessage({ id: this.id, level: l, field, N, cell, x0: Math.floor((eye.x - span / 2) / cell) * cell, z0: Math.floor((eye.z - span / 2) / cell) * cell });
    }
  }
}
