// Sky colours for a sun angle, blended between biome profiles (shared/resources/sky.json) and greyed by bad weather.
// eval(angle, gloom) fills `now`: plain arrays the sky dome, clouds, terrain fog, lighting and glare all read, so
// everything agrees. Biomes: setBiomes([[profileName, weight], ...]) blends over blendSeconds; the sky follows the
// camera by itself once the terrain generator has biomeAt(x, z) (Sky.js).
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
const COLORS = ['zenith', 'mid', 'horizon', 'glow', 'sun', 'cloudLit', 'cloudShade'], VECS = ['ambient', 'light'], NUMS = ['glowK', 'stars'];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const GLOOM = { zenith: hex('#5b6a86'), mid: hex('#7f8ea6'), horizon: hex('#a9b4c2'), glow: hex('#b4bcc8'), sun: hex('#d8dce2'), cloudLit: hex('#9aa6b8'), cloudShade: hex('#5f6b82') };

export class SkyPalette {
  constructor(cfg) {
    this.cfg = cfg; this.profiles = {}; this.blend = new Map([['default', 1]]); this.target = [['default', 1]]; this.now = {};
    for (const n of Object.keys(cfg.profiles)) this._profile(n);
  }
  _profile(name) {
    if (this.profiles[name]) return this.profiles[name];
    const p = this.cfg.profiles[name]; if (!p) throw new Error('sky.json has no profile ' + name);
    let keys = p.keys ? p.keys.map(k => { const o = { at: k.at }; for (const c of COLORS) o[c] = hex(k[c]); for (const v of VECS) o[v] = k[v].slice(); for (const n of NUMS) o[n] = k[n]; return o; }).sort((a, b) => a.at - b.at)
      : this._profile(p.extends || 'default').map(k => ({ ...k }));
    // a tint is a daylight colour: scaled by how bright the original is, so tinted nights stay dark
    for (const [c, [col, t]] of Object.entries(p.tint || {})) { const h = hex(col), top = Math.max(...h); for (const k of keys) { const m = Math.max(...k[c]) / top; k[c] = lerp3(k[c], h.map(v => Math.min(1, v * m)), t); } }
    return this.profiles[name] = keys;
  }
  setBiomes(list, now = false) {
    const sum = list.reduce((s, x) => s + x[1], 0) || 1; this.target = list.map(([n, w]) => [this.profiles[n] ? n : 'default', w / sum]);
    if (now) this.blend = new Map(this.target);
  }
  update(dt) {
    const want = new Map(this.target), step = dt / this.cfg.blendSeconds; let sum = 0;
    for (const n of new Set([...this.blend.keys(), ...want.keys()])) {
      const a = this.blend.get(n) || 0, b = want.get(n) || 0, v = a + Math.max(-step, Math.min(step, b - a));
      if (v <= 1e-4) this.blend.delete(n); else { this.blend.set(n, v); sum += v; }
    }
    for (const [n, v] of this.blend) this.blend.set(n, v / sum);
  }
  eval(angle, gloom = 0) {
    const a = ((angle % 1) + 1) % 1, out = this.now;
    for (const c of [...COLORS, ...VECS]) out[c] = [0, 0, 0]; for (const n of NUMS) out[n] = 0;
    for (const [name, w] of this.blend) {
      const K = this.profiles[name]; let i = K.length - 1; while (i > 0 && K[i].at > a) i--;
      const p = K[i], q = K[(i + 1) % K.length], span = (q.at - p.at + 1) % 1 || 1; let t = (a - p.at) / span; t = t * t * (3 - 2 * t) * .5 + t * .5;
      for (const c of [...COLORS, ...VECS]) for (let j = 0; j < 3; j++) out[c][j] += w * (p[c][j] + (q[c][j] - p[c][j]) * t);
      for (const n of NUMS) out[n] += w * (p[n] + (q[n] - p[n]) * t);
    }
    if (gloom > 0) {
      const g = gloom * .85, day = Math.max(...out.horizon);
      for (const c in GLOOM) out[c] = lerp3(out[c], GLOOM[c].map(v => v * day), g);
      out.light = out.light.map(v => v * (1 - .75 * gloom)); out.ambient = lerp3(out.ambient, out.ambient.map(() => (out.ambient[0] + out.ambient[1] + out.ambient[2]) / 3 * .8), g);
      const st = Math.max(0, (gloom - .78) / .22); if (st > 0) { for (const c in GLOOM) out[c] = [out[c][0] * (1 - .5 * st), out[c][1] * (1 - .44 * st), out[c][2] * (1 - .34 * st)]; out.ambient = out.ambient.map((v, i) => v * (1 - [.36, .3, .2][i] * st)); }   // a thunderstorm: dark blue-violet
      out.stars *= 1 - gloom; out.glowK *= 1 - .8 * gloom;
    }
    return out;
  }
}
