// Lighting state of the client: sun on/off (/dark), sun direction (/sun), the player's settings (brightness, AO, smooth
// lighting, directional sun, dynamic light) and the light at any point for things drawn by three.js.
// The terrain shader (render/terrain/TerrainPass.js) and lightColor() below use the same formula, so a player standing on
// lit ground is lit like the ground:
//   brightness(l) = f / (4 - 3f), f = l / 15          (Minecraft's lightmap curve)
//   light = brightness(sky) * sun * skyColour + brightness(block r,g,b)   (sky and block light add up, like Minecraft)
//   then the brightness setting (gamma: mix towards 1 - (1 - x)^4) and Minecraft's 4% ambient floor.
// Day/night cycle (server time: game/time, /cycle seconds), Minecraft's numbers (ClientLevel.getSkyDarken + LightTexture):
//   a = celestial angle (0 = noon, 0.5 = midnight), d = 1 - clamp(1 - (cos(2 pi a) * 2 + 0.2)) -> d * 0.8 + 0.2
//   sun = d * 0.95 + 0.05 (night sky light is ~24 % of noon), sky light colour = (sun, sun, 1) mixed 35 % towards white
//   (moonlight is bluish). The sun turns a full circle east -> west; below the horizon the moon lights from the
//   opposite side. While the cycle runs, sky light is shaded by the direction of the sun / moon.
// The directional part fades out as the sun reaches the horizon and the moon's fades in as it rises (no jump at dusk /
// dawn); sun shadows come from render/lighting/SunShadows.js.
import { THREE } from '../../lib/three.js';
import { SKY } from '../terrain/TerrainMaterial.js';
import { SunShadows } from './SunShadows.js';

const NIGHT = 0x05070d;
const br = l => { const f = Math.max(0, Math.min(1, l / 15)); return f / (4 - 3 * f); };

export class Lighting {
  constructor({ renderer, terrainRenderer, options, registry, world }) {
    this.r = renderer; this.tr = terrainRenderer; this.O = options.values; this.reg = registry;
    this.shadows = new SunShadows({ terrain: terrainRenderer, init: terrainRenderer.init, world, registry });
    this.dirVec = [0, 1, 0]; this.dirStr = 1;
    this.dark = false; this.sun = 1; this.sunDir = new THREE.Vector3(.45, .8, .35).normalize();
    this.cycle = 0; this.time = 0; this.dayLight = 1; this.skyCol = [1, 1, 1]; this.lightDir = this.sunDir.clone();
    this.day = new THREE.Color(SKY); this.night = new THREE.Color(NIGHT); this.sky = new THREE.Color(SKY);
    this.lv = [0, 0, 0, 0]; this.dv = [0, 0, 0];
    this.dirLight = renderer.scene.children.find(o => o.isDirectionalLight);
    this.apply();
  }
  /** /dark: switch the sun's light off (or on) */
  setDark(on) { this.dark = on; this.r.bump(); }
  /** /sun: direction from azimuth and elevation (degrees) */
  setSun(az, el) { const a = az * Math.PI / 180, e = el * Math.PI / 180; this.sunDir.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)); this.apply(); this.r.bump(); }
  /** the server's time of day (game/time): t seconds into a day of `cycle` seconds (cycle 0 = stopped at noon) */
  setTime(t, cycle) { this.cycle = Math.max(0, cycle); this.time = this.cycle ? t : 0; this.r.bump(); }
  /** time of day, 0 = noon, 0.25 = sunset, 0.5 = midnight, 0.75 = sunrise */
  get angle() { return this.cycle ? (this.time / this.cycle) % 1 : 0; }
  apply() {
    const L = this.tr.pass.light, O = this.O, cyc = this.cycle > 0, a = this.angle * Math.PI * 2;
    let d = 1, dir = this.sunDir, str = this.sunDir.y > 0 ? 1 : 0;
    if (cyc) {
      d = 1 - Math.min(1, Math.max(0, 1 - (Math.cos(a) * 2 + .2))); d = d * .8 + .2;
      // the sun rises in the east (+x), passes overhead (tilted a little to the south), sets in the west
      this.lightDir.set(-Math.sin(a), Math.cos(a), .25).normalize();
      if (this.lightDir.y < 0) this.lightDir.negate();   // the moon, opposite the sun
      dir = this.lightDir;
      const e = dir.y; str = e <= 0 ? 0 : e >= .2 ? 1 : (t => t * t * (3 - 2 * t))(e / .2);   // fade near the horizon
    }
    this.dirVec[0] = dir.x; this.dirVec[1] = dir.y; this.dirVec[2] = dir.z; this.dirStr = str;
    const s = cyc ? d * .95 + .05 : 1;
    this.dayLight = s; const k = cyc ? .35 : 1;
    this.skyCol[0] = this.skyCol[1] = s + (1 - s) * k; this.skyCol[2] = 1;
    L.sun = this.sun * s; L.skyCol = this.skyCol; L.gamma = O.brightness; L.ao = O.ao; L.dir = O.dirSun || cyc ? 1 : 0; L.sunDir = [dir.x * str, dir.y * str, dir.z * str];
    this.sky.copy(this.night).lerp(this.day, this.sun * Math.max(0, Math.min(1, (s - .24) / .76)));
    this.tr.pass.sky.copy(this.sky); this.r.R.setClearColor(this.sky, 1);
    if (this.dirLight) this.dirLight.position.copy(O.dirSun || cyc ? dir : DEFAULT_DIR);
  }
  /** once per frame: the sun fades in/out over half a second (/dark), the day goes on (/cycle) */
  update(dt) {
    const target = this.dark ? 0 : 1;
    if (this.sun !== target) { this.sun += Math.sign(target - this.sun) * Math.min(Math.abs(target - this.sun), dt * 2); this.r.bump(); }
    if (this.cycle) { this.time += dt; this.r.bump(); }
    this.apply();
    this.shadows.update(dt, this.r.cam.position, this.dirVec, this.O.shadows && (this.O.dirSun || this.cycle > 0) && this.dirStr > 0);
  }
  /** light levels at a point: [r, g, b, sky] (block light includes dynamic light) */
  levels(x, y, z, out = this.lv) {
    const v = this.tr.lightField.get(x, y, z);
    if (v < 0) { out[0] = out[1] = out[2] = 0; out[3] = 15; } else { out[0] = (v >> 8) & 15; out[1] = (v >> 4) & 15; out[2] = v & 15; out[3] = v >> 12; }
    if (this.O.dynLight && this.tr.dyn.sample(x, y, z, this.dv)) for (let c = 0; c < 3; c++) out[c] = Math.max(out[c], this.dv[c]);
    return out;
  }
  /** colour multiplier for an object at (x,y,z) (THREE.Color) */
  lightColor(x, y, z, out) {
    const l = this.levels(x, y, z), g = this.O.brightness, sc = this.skyCol;
    let s = br(l[3]) * this.sun * this.dayLight; if (this.tr.pass.shadowOn) s *= .7 + .3 * (1 - this.dirStr + this.dirStr * this.shadows.lit(x, y, z));
    const f = c => { let v = Math.min(1, s * sc[c] + br(l[c])); v = v + (1 - Math.pow(1 - v, 4) - v) * g; return v * .96 + .03; };
    return out.setRGB(f(0), f(1), f(2));
  }
  /** light an item emits when held: [r,g,b] or null */
  emitOf(item) {
    if (!item || item.kind !== 'block') return null;
    const e = this.reg.lightEmit[item.block]; return e ? [e >> 8, (e >> 4) & 15, e & 15] : null;
  }
}
const DEFAULT_DIR = new THREE.Vector3(.4, 1, .6);

/** multiply every mesh colour under `root` by `col` (materials are cloned once per mesh so shared ones stay untouched) */
export function tintObject(root, col) {
  root.traverse(o => {
    if (!o.material || o.userData.noTint) return;
    const ud = o.userData;
    if (ud.tintOf !== o.material) {
      const cl = m => { const c = m.clone(); c.userData.base = (m.color || new THREE.Color(1, 1, 1)).clone(); return c; };
      o.material = Array.isArray(o.material) ? o.material.map(cl) : cl(o.material); ud.tintOf = o.material;
    }
    const set = m => { if (m.color) m.color.copy(m.userData.base).multiply(col); };
    if (Array.isArray(o.material)) o.material.forEach(set); else set(o.material);
  });
}
