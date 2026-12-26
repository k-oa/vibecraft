// Client options (Project 1's performance menu), saved in localStorage. Everything else reads options.values.
//
// LOD distances. Real chunks go as far as the preset says (`real`): they are what costs, and the first far level looks the same from about 130 blocks on. Beyond it a cell of `sc`
// blocks may cover so many pixels: at distance d its surface is off by about sc/2 blocks, that is (sc/2) * H / (2 d tan(fov/2)) pixels (H = screen height). Under E pixels:
//     d(sc) = sc * H / (4 * tan(fov/2) * E)
// so distances double with every level (constant node count per ring). H is in CSS pixels, so a preset looks the same on any screen density. 'custom' uses the sliders.
export const DEFAULTS = {
  frustum: true, backface: true, farTrees: true, faceCull: true, occlusion: true, lod: true, greedy: true, smooth: true, antialias: true, idle: false,
  chunk: 32, workers: Math.max(1, Math.min(6, (globalThis.navigator?.hardwareConcurrency || 4) - 1)),
  radius: 5000, res: 1.5, lodPreset: 'midrange', d2: 100, d4: 200, d8: 400, d16: 800, d32: 1600, d64: 3200, stats: false,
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
  // how fast a finger turns the camera
  lookSpeed: 1,
  // the big button beside jump for whatever is in the hand (bow, blocks, tools), aimed with the middle of the screen; the sword has it always. Off: one taps and holds the world
  handButton: false,
  // how the signs look (client/ui/glyphs.js STYLES): in menus, and on the buttons one plays with (colour or pixel)
  // The windows are neutral (dusk, white signs): what lies in them is what has colour. The other looks are there to choose; places of their own (tabThemes) and the belt wait for containers
  iconStyle: 'pixel', buttonIcons: 'colour', pixelFont: false, theme: 'dusk', tabThemes: false, belt: false, candle: true,
  looks: 2,   // counts up when the defaults of the line above change for everybody: older choices of these are dropped once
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
    try { const had = JSON.parse(storage.vibecraftOptions); if (!(had.looks >= DEFAULTS.looks)) for (const k of ['iconStyle', 'pixelFont', 'theme', 'tabThemes', 'belt', 'looks']) delete had[k]; Object.assign(this.values, had); } catch (e) { /* first run */ }
    if (OLD[this.values.lodPreset]) this.values.lodPreset = OLD[this.values.lodPreset];   // only the distances: what else was set stays as it was
  }
  /** take a preset with all that belongs to it */
  choose(name) { const p = PRESETS[name]; if (p) Object.assign(this.values, p.set); else this.keepDistances(); this.values.lodPreset = name; this.save(); }
  /** Custom begins where the preset was: its distances go into the sliders */
  keepDistances() { if (PRESETS[this.values.lodPreset]) for (let sc = 2; sc <= 64; sc *= 2) this.values['d' + sc] = Math.min(5000, Math.round(this.lodDistance(sc) / 10) * 10); }
  save() { try { this.storage.vibecraftOptions = JSON.stringify(this.values); } catch (e) { /* private mode */ } }
  /** back to the defaults, in place: everything holds a reference to `values` */
  reset() { Object.assign(this.values, DEFAULTS); try { delete this.storage.vibecraftOptions; } catch (e) { /* ignore */ } }
  /** distance (blocks) beyond which LOD level `sc` (2, 4, ... 64 blocks per cell) replaces the finer one */
  lodDistance(sc, fovDeg = 70) {
    const p = PRESETS[this.values.lodPreset]; if (!p) return this.values['d' + sc]; if (sc === 2) return p.real;
    const H = globalThis.innerHeight || 720; return Math.round(Math.max(p.real * sc / 2, sc * H / (4 * Math.tan(fovDeg * Math.PI / 360) * p.errorPx)));
  }
  /**
   * How much of that distance one node needs, by how much of it stands under trees (0..1, rust/src/far.rs) and how many quads it has. From measured pictures (tools/dev/lod.mjs, ARCHITECTURE.md 7):
   * land without trees looks right from much nearer, trees take the longest. How rough the ground is makes no difference, since a far cell stands exactly as high as its blocks.
   * Real chunks cost about the same everywhere, so there only the looks count; between far levels flat land is nearly free and a wood is not, so quads count too.
   */
  need(wooded, sc, quads) {
    if (wooded === undefined || sc > 16) return 1; const seen = .038 + .055 * Math.min(1, wooded / .12);
    return sc === 2 ? Math.min(1, Math.max(.75, Math.sqrt(seen / .093))) : Math.min(1.4, Math.max(.7, Math.cbrt(seen / .066 * 1800 / Math.max(100, quads))));
  }
  /** the share of that for land no sight line reaches: it is kept for the moment one comes over the hill */
  unseen() { return .4; }
  /** radius (blocks) the server should send world changes for: full-detail distance + one chunk */
  syncRadius() { return Math.max(96, (this.values.lod ? this.lodDistance(2) : Math.min(this.values.radius, 480)) + this.values.chunk * 2); }
}

/** real: how far real chunks go (blocks); errorPx: allowed error of far land on the screen (CSS pixels); set: the other settings that go with it. Changing one of those by hand makes it Custom */
export const PRESETS = {
  flagship: { label: 'Flagship', real: 192, errorPx: 1, set: { radius: 5000, res: 2, antialias: true, variedTextures: true, particles: 1 } },
  midrange: { label: 'Midrange', real: 128, errorPx: 2, set: { radius: 5000, res: 1.5, antialias: true, variedTextures: true, particles: 1 } },
  budget: { label: 'Budget', real: 80, errorPx: 3, set: { radius: 3000, res: 1, antialias: false, variedTextures: false, particles: .5 } },
};
/** the presets there were up to 0.54 */
const OLD = { ultra: 'flagship', high: 'midrange', balanced: 'midrange', low: 'budget' };
