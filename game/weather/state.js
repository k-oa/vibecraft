// Weather state, the same code on both sides: eases towards the current kind and drifts the clouds with the wind.
import { breeze, altitudeFactor, CLOUD } from '../../shared/atmosphere/atmosphere.js';

export class WeatherState {
  constructor(cfg, start = 0, terrain = null) {
    this.cfg = cfg; this.terrain = terrain; const k = cfg.kinds[0];
    this.v = { t: start, kind: 0, cover: k.cover, gloom: k.gloom, wind: k.wind, fall: 0, rainbow: 0, ox: 0, oz: 0 };
    this.air = { x: 0, z: 0 }; breeze(start, k.wind, cfg.wind, this.air);
  }
  load(m) { for (const k in this.v) this.v[k] = m[k]; }
  update(dt) {
    const v = this.v, k = this.cfg.kinds[v.kind], C = this.cfg.changeSeconds, ease = (a, b, s = C) => a + Math.max(-dt / s, Math.min(dt / s, b - a));
    v.t += dt; const was = v.fall;
    // a clear sky breathes: now a little more cloud, now a little less
    const cover = k.cover >= 1 ? 1 : k.cover + .07 * Math.sin(v.t * .009);
    v.cover = ease(v.cover, cover); v.gloom = ease(v.gloom, k.gloom); v.wind = ease(v.wind, k.wind, C / 2);
    v.fall = ease(v.fall, v.cover > .8 ? k.fall : 0, 12);                                    // it starts once the sky has closed
    // the rainbow: stored up while it rains, shown while the clouds open again, then fades
    if (v.fall > .3) v.rainbow = Math.min(1, v.rainbow + dt / 20); else if (k.fall === 0) v.rainbow = Math.max(0, v.rainbow - dt / this.cfg.rainbowSeconds); void was;
    breeze(v.t, v.wind, this.cfg.wind, this.air);
    const P = CLOUD.N * CLOUD.cell; v.ox = (v.ox + this.air.x * 1.5 * dt) % P; v.oz = (v.oz + this.air.z * 1.5 * dt) % P;
  }
  /** what falls at a place: 'rain' | 'snow' | 'sand' | 'ash' | null (dry clear sky), by biome and height */
  local(x, y, z) {
    const T = this.terrain, b = T && T.biome ? T.biome(Math.floor(x), Math.floor(z)) : null; if (y > 205) return null;   // above the clouds
    if (!b) return T && T.cold && T.cold(Math.floor(x), Math.floor(z)) ? 'snow' : 'rain';
    return b.snow || (y > 165 && !b.dry) ? 'snow' : b.weather || (b.dry ? 'sand' : 'rain');
  }
  /** how hard it falls at a place, 0..1: some biomes (biomes.json always) never see the sky clear */
  fallAt(x, y, z) { const T = this.terrain, b = T && T.biome ? T.biome(Math.floor(x), Math.floor(z)) : null; return b && b.always && y < 205 ? Math.max(.85, this.v.fall) : this.v.fall; }
  /** strength 0..1 of a sandstorm at a place */
  sand(x, y, z) { return this.v.fall > 0 && this.local(x, y, z) === 'sand' ? this.v.fall : 0; }
  /** wind source (shared/physics/Wind.js) */
  source() {
    return (x, y, z, out) => {
      const f = altitudeFactor(y), s = this.v.fall > .02 ? this.sand(x, y, z) : 0, h = Math.hypot(this.air.x, this.air.z) || 1, g = 1 + s * this.cfg.gale / h; out.x += this.air.x * f * g; out.z += this.air.z * f * g;
    };
  }
}
