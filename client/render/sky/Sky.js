// The sky as the client sees it (service 'sky'): sun and moon direction, colours for the moment, weather, and the
// things that draw it: dome (gradient, sun, moon, stars, high clouds), 3D clouds, sun glare.
// Lighting.js calls set() with the sun's angle every frame; TerrainPass reads it for haze, reflections, cloud shadows.
import { SkyPalette } from './SkyPalette.js';
import { SkyDome } from './SkyDome.js';
import { Clouds } from './Clouds.js';
import { SunGlare } from './SunGlare.js';

export class Sky {
  constructor({ renderer, options, resources, terrain }) {
    this.r = renderer; this.O = options.values; this.terrain = terrain;
    this.palette = new SkyPalette(resources.sky); this.angle = 0; this.sun = [.45, .8, .35]; this.time = 0;
    this.weather = { cover: .34, gloom: 0, ox: 0, oz: 0 };   // vanilla/weather replaces it with the replicated state
    // the air between things (vanilla/ambience writes it): fog colour + density per block, under water 0..1, wet ground 0..1,
    // aurora and rainbow strength 0..1, breeze = how much plants sway, feet = the player's position (plants lean away)
    this.air = { fog: [1, 1, 1, 0], cave: [0, 0, 0, 0], under: 0, wet: 0, aurora: 0, rainbow: 0, breeze: .2, feet: null };
    this.hidden = false;   // deep under the ground: nothing of the sky is drawn
    this.forced = null; this.palette.eval(0);
    this.dome = new SkyDome(this); this.clouds = new Clouds(this); this.glare = new SunGlare(this);
  }
  /** angle in turns (0 = noon), dir = unit vector to the sun (also when it is below the horizon) */
  set(angle, dir) { this.angle = angle; this.sun[0] = dir.x; this.sun[1] = dir.y; this.sun[2] = dir.z; this.palette.eval(angle, this.weather.gloom); }
  /** /sky: show one profile everywhere (null = by biome) */
  force(name) { if (name && !this.palette.profiles[name]) throw new Error('profiles: ' + Object.keys(this.palette.profiles).join(', ')); this.forced = name; this.r.bump(); }
  update(dt) {
    this.time += dt; const cam = this.r.cam.position, T = this.terrain, map = this.palette.cfg.biomes;
    if (this.forced) this.palette.setBiomes([[this.forced, 1]]);
    else if (T.biomeAt) { const b = T.biomeAt(Math.floor(cam.x), Math.floor(cam.z)); if (!this.own) { this.own = new Map(); for (const q of T.biomes || []) this.own.set(q.name, q.sky); } this.palette.setBiomes((Array.isArray(b) ? b : [[b, 1]]).map(([n, w]) => [map[n] || this.own.get(n) || 'default', w])); }   // sky.json biomes first, then the biome's own sky (biomes.json)
    else this.palette.setBiomes([['default', 1]]);
    this.palette.update(dt);
    this.clouds.update(dt, this.r.cam); this.dome.update(); if (this.hidden) { this.clouds.group.visible = false; if (this.dome.arc) this.dome.arc.visible = false; } this.dome.mesh.visible = !this.hidden;
  }
}
