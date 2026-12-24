// Grass and leaf colours, Minecraft style: there is one grass block and one set of green leaves, and each biome gives them
// its colour (biomes.json grass, leaves). This keeps two blurred colour maps around the camera, a fine one (4 blocks a
// texel, 1 km, blurred over about 25 blocks so biomes fade into each other) and a coarse one (32 blocks a texel, 8 km),
// painted by client/render/workers/field.worker.js ('tint'), and hands them to the terrain shader (TerrainPass.setTint).
// Which tiles take a colour, and how bright each is on average, is worked out here from the atlas (tintKinds).
const URL_ = new URL('../workers/field.worker.js', import.meta.url);
const LEVELS = [{ N: 256, cell: 4, blur: 3 }, { N: 256, cell: 32, blur: 1 }];
/** tiles tinted with the grass colour (whole tile), the grass colour where the texel is green (the side of a grass block),
 * and the leaf colour. Other leaves keep their own colours (birch, spruce, pine, autumn maples, blossoms...). */
const GRASS = ['grass_top', 'tall_grass', 'fern'], GRASS_GREEN = ['grass_side'], LEAVES = ['leaves', 'jungle_leaves', 'acacia_leaves', 'darkoak_leaves', 'palm_leaves', 'vine'];

/** a table for the shader, 2 bytes per tile: kind (0 none, 1 grass, 2 grass where green, 3 leaves), average brightness of the tinted texels */
export function tintKinds(registry, atlas) {
  const n = registry.tiles.length, out = new Uint8Array(512 * 2), idx = new Map(registry.tiles.map((t, i) => [t, i])), d = atlas.data;
  const put = (names, kind) => {
    for (const name of names) {
      const t = idx.get(name); if (t === undefined || t >= n) continue; let s = 0, c = 0;
      for (let p = 0; p < 256; p++) {
        const o = (t * 256 + p) * 4, r = d[o] / 255, g = d[o + 1] / 255, b = d[o + 2] / 255; if (d[o + 3] < 128) continue;
        if (kind === 2 && !(g > r * 1.04 && g > b)) continue; s += r * .299 + g * .587 + b * .114; c++;
      }
      out[t * 2] = kind; out[t * 2 + 1] = Math.max(12, Math.round((c ? s / c : .45) * 255));
    }
  };
  put(GRASS, 1); put(GRASS_GREEN, 2); put(LEAVES, 3); return out;
}

export class TintView {
  constructor(pass, terrain, bump) { this.pass = pass; this.tr = terrain; this.bump = bump; this.w = null; this.busy = [false, false]; this.at = [null, null]; this.on = false; }
  /** has: the world has biomes (else grass keeps its painted colour); eye: the camera */
  update(has, eye) {
    this.pass.tintOn = has && this.on ? 1 : 0; if (!has) return;
    if (!this.w) {
      this.w = this.tr.worker(URL_, data => { this.busy[data.level] = false; this.pass.setTint(data.level, data); if (data.level === 1 || this.pass.tintLv[1]) this.on = true; this.bump(); });
    }
    for (let l = 0; l < 2; l++) {
      const { N, cell, blur } = LEVELS[l], span = N * cell, a = this.at[l]; if (this.busy[l] || (a && Math.abs(eye.x - a[0]) < span / 5 && Math.abs(eye.z - a[1]) < span / 5)) continue; const dry = cell >= 16; if (!dry && !this.tr.landReady(eye.x - span / 2, eye.z - span / 2, eye.x + span / 2, eye.z + span / 2)) continue;   // the coarse map does without rivers: it is there at once
      this.busy[l] = true; this.at[l] = [eye.x, eye.z];
      this.w.postMessage({ type: 'tint', level: l, dry, N, cell, blur, x0: Math.floor((eye.x - span / 2) / cell) * cell, z0: Math.floor((eye.z - span / 2) / cell) * cell });
    }
  }
}
