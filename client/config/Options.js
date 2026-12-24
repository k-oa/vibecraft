// Client options (Project 1's performance menu), saved in localStorage. Everything else reads options.values.
//
// LOD distances. A far LOD node with cells of `sc` blocks samples the terrain every sc blocks, so its surface can be off
// by about sc/2 blocks. At distance d that error covers  (sc/2) * H / (2 d tan(fov/2))  pixels (H = screen height).
// Keeping it under E pixels gives the switch distance for each level:
//     d(sc) = sc * H / (4 * tan(fov/2) * E)
// so distances double with every level (constant node count per ring). Presets pick E; 'custom' uses the sliders.
// H is in CSS pixels, so a preset looks the same on any screen density.
export const DEFAULTS = {
  frustum: true, backface: true, farTrees: true, faceCull: true, occlusion: true, lod: true, greedy: true, smooth: true, antialias: true, idle: false,
  chunk: 32, workers: Math.max(1, Math.min(6, (globalThis.navigator?.hardwareConcurrency || 4) - 1)),
  radius: 5000, res: 1.5, lodPreset: 'balanced', d2: 100, d4: 200, d8: 400, d16: 800, d32: 1600, d64: 3200, stats: false,
  // lighting (render/lighting/Lighting.js): smooth light + AO per vertex, AO strength, Minecraft's brightness slider
  // (0 = moody, 1 = bright), torches in hand light the world, sky light shaded by the sun's direction
  // debug: the Debug button is shown (/debug)
  debug: false, showLod: false, showGreedy: false, showField: 0, flySpeed: 12,
  // looks: leaves you can see through (off: opaque leaves, fewer faces), tiles turned per block (grass, sand, snow, stone)
  // leafDepth: inside a crown a leaf's face is left out when the next so many blocks that way are leaves too (0: draw them all)
  fancyLeaves: true, leafDepth: 2, variedTextures: true,
  // sky (render/sky): 3D clouds, their shadows on the ground, lens ghosts and rays, airflow strings (game/weather)
  clouds: true, cloudShadows: true, sunFlare: true, airflow: true,
  // controls: the target button next to the sword's (off: you aim by looking, moves still find the nearest enemy)
  targetButton: false,
  // sound (audio/Sound.js) and things in the air (game/ambience): particles = how many, 0..1
  volume: .7, music: true, voice: true, particles: 1, shake: true,
  // game/feel: slow motion on finishing blows, a wider view and streaks at speed, phone vibration (off until wanted)
  cinema: true, speedFx: true, vibration: false,
  // pulling oneself up a ledge two blocks high with a second press of jump (off: it went off by accident while hopping up hills)
  ledgeClimb: false,
  smoothLight: true, ao: 1, brightness: .5, dynLight: true, dirSun: false, shadows: true,
};
export class Options {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage; this.values = { ...DEFAULTS };
    try { Object.assign(this.values, JSON.parse(storage.vibecraftOptions)); } catch (e) { /* first run */ }
  }
  save() { try { this.storage.vibecraftOptions = JSON.stringify(this.values); } catch (e) { /* private mode */ } }
  /** back to the defaults, in place: everything holds a reference to `values` */
  reset() { Object.assign(this.values, DEFAULTS); try { delete this.storage.vibecraftOptions; } catch (e) { /* ignore */ } }
  /** distance (blocks) beyond which LOD level `sc` (2, 4, ... 64 blocks per cell) replaces the finer one */
  lodDistance(sc, fovDeg = 70) {
    const p = PRESETS[this.values.lodPreset];
    if (!p) return this.values['d' + sc];
    const H = globalThis.innerHeight || 720;
    return Math.max((p.minD2 || 0) * sc / 2, Math.min(p.maxD2 * sc / 2, Math.round(sc * H / (4 * Math.tan(fovDeg * Math.PI / 360) * p.errorPx))));
  }
  /** radius (blocks) the server should send world changes for: full-detail distance + one chunk */
  syncRadius() { return Math.max(96, (this.values.lod ? this.lodDistance(2) : Math.min(this.values.radius, 480)) + this.values.chunk * 2); }
}

/** errorPx = allowed LOD error on screen; maxD2 caps the full-detail distance on tall screens (memory, meshing time) */
export const PRESETS = {
  ultra: { label: 'Ultra', errorPx: 1, maxD2: 480 },
  high: { label: 'High', errorPx: 2, maxD2: 320 },
  balanced: { label: 'Balanced', errorPx: 2.4, maxD2: 200, minD2: 128 },
  low: { label: 'Low', errorPx: 6, maxD2: 120, minD2: 64 },
};
