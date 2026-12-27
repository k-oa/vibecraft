// Lighting state of the client: sun on/off (/dark), sun direction (/sun), the player's settings (brightness, AO, smooth
// lighting, directional sun, dynamic light) and the light at any point for things drawn by three.js.
// The terrain shader (render/terrain/TerrainPass.js) and lightColor() below use the same formula, so a player standing on
// lit ground is lit like the ground:
//   brightness(l) = f / (4 - 3f), f = l / 15          (Minecraft's lightmap curve)
//   light = brightness(sky) * sun * skyColour + brightness(block r,g,b)   (sky and block light add up, like Minecraft)
//   then the brightness setting (gamma: mix towards 1 - (1 - x)^4) and Minecraft's 4% ambient floor.
// Day/night cycle (server time: vanilla/time, /cycle seconds): shared/atmosphere sunAngle() turns the clock into the sun's
//   angle (it lingers near the horizon), sky.json gives the colours of that moment: `ambient` lights everything under the
//   open sky (cool in the shade by day, violet at dusk, blue at night), `light` is what the sun (or the moon, from the
//   opposite side) adds on surfaces that face it. So sunset turns one side of every hill gold and the other violet.
//   With the clock stopped (/cycle 0) /sun az el aims the sun, and the sky takes the colours of that height.
// The directional part fades out as the sun reaches the horizon and the moon's fades in as it rises (no jump at dusk /
// dawn); sun shadows come from render/lighting/SunShadows.js.
import { THREE } from '../../lib/three.js';
import { sunAngle } from '../../../shared/atmosphere/atmosphere.js';
import { SunShadows } from './SunShadows.js';

const br = l => { const f = Math.max(0, Math.min(1, l / 15)); return f / (4 - 3 * f); };

export class Lighting {
  constructor({ renderer, terrainRenderer, options, registry, world, sky }) {
    this.skyView = sky; terrainRenderer.pass.sky = sky; sky.lightDir = [0, 1, 0];
    this.r = renderer; this.tr = terrainRenderer; this.O = options.values; this.reg = registry;
    this.shadows = new SunShadows({ terrain: terrainRenderer, world, registry });
    this.dirVec = [0, 1, 0]; this.dirStr = 1;
    this.dark = false; this.sun = 1; this.sunDir = new THREE.Vector3(.45, .8, .35).normalize();
    this.cycle = 0; this.time = 0; this.trueSun = new THREE.Vector3(0, 1, 0); this.amb = [1, 1, 1]; this.lit = [0, 0, 0]; this.lightDir = this.sunDir.clone();
    this.lv = [0, 0, 0, 0]; this.dv = [0, 0, 0];
    this.dirLight = renderer.scene.children.find(o => o.isDirectionalLight);
    this.apply();
  }
  /** how bright the open sky is now (0..1): torch glow fades by day */
  get dayLight() { return Math.min(1, (this.amb[1] + this.lit[1]) / 1.05); }
  /** /dark: switch the sun's light off (or on) */
  setDark(on) { this.dark = on; this.r.bump(); }
  /** /sun: direction from azimuth and elevation (degrees) */
  setSun(az, el) { const a = az * Math.PI / 180, e = el * Math.PI / 180; this.sunDir.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)); this.apply(); this.r.bump(); }
  /** the server's time of day (vanilla/time): t seconds into a day of `cycle` seconds (cycle 0 = stopped at noon) */
  setTime(t, cycle) { this.cycle = Math.max(0, cycle); this.time = this.cycle ? t : 0; this.r.bump(); }
  /** the sun's angle: 0 = noon, 0.25 = sunset, 0.5 = midnight, 0.75 = sunrise */
  get angle() { return this.cycle ? sunAngle(this.time / this.cycle) : (.25 - Math.asin(Math.max(-1, Math.min(1, this.sunDir.y))) / (Math.PI * 2)) * .92; }
  apply() {
    const L = this.tr.pass.light, O = this.O, cyc = this.cycle > 0, angle = this.angle, a = angle * Math.PI * 2, S = this.trueSun;
    if (cyc) S.set(-Math.sin(a), Math.cos(a), .25).normalize(); else S.copy(this.sunDir);   // rises in the east (+x), passes a little to the south
    const dir = this.lightDir.copy(S); if (dir.y < 0) dir.negate();                          // the moon, opposite the sun
    const e = dir.y, str = e <= .01 ? 0 : e >= .16 ? 1 : (t => t * t * (3 - 2 * t))((e - .01) / .15);   // fades at the horizon: no jump when sun and moon swap
    this.skyView.set(angle, S); const P = this.skyView.palette.now, on = this.sun, dirMode = cyc || O.dirSun;
    this.dirVec[0] = dir.x; this.dirVec[1] = dir.y; this.dirVec[2] = dir.z; this.dirStr = str; this.skyView.lightDir = this.dirVec;
    if (dirMode) { this.amb = P.ambient; this.lit = P.light.map(v => v * str); }
    else { this.amb = [0, 1, 2].map(i => P.ambient[i] * .85 + P.light[i] * .85); this.lit = [0, 0, 0]; }
    L.sun = on; L.skyAmb = this.amb; L.sunCol = this.lit; L.gamma = O.brightness; L.ao = O.ao; L.dir = dirMode ? 1 : 0; L.sunDir = [dir.x, dir.y, dir.z];
    this.tr.pass.cloudShadow = O.clouds && O.cloudShadows && dirMode ? .62 * Math.max(0, Math.min(1, (e - .10) / .15)) : 0;
    const h = this.skyView.hidden ? this.skyView.air.fog : P.horizon; this.r.R.setClearColor(CLEAR.setRGB(h[0], h[1], h[2]), 1);
    if (this.dirLight) this.dirLight.position.copy(dirMode ? dir : DEFAULT_DIR);
  }
  /** once per frame: the sun fades in/out over half a second (/dark), the day goes on (/cycle) */
  update(dt) {
    const target = this.dark ? 0 : 1;
    if (this.sun !== target) { this.sun += Math.sign(target - this.sun) * Math.min(Math.abs(target - this.sun), dt * 2); this.r.bump(); }
    if (this.cycle) { this.time += dt; this.r.bump(); }
    this.apply(); this.skyView.update(dt); this.skyView.glare.update(dt);
    this.shadows.update(dt, this.r.cam.position, this.dirVec, this.O.shadows && (this.O.dirSun || this.cycle > 0) && this.dirStr > 0);
  }
  /** light levels at a point: [r, g, b, sky] (block light includes dynamic light) */
  levels(x, y, z, out = this.lv, most = null) {   // most: the dynamic light is at most this much (a machine leaves out its own torches: they are baked into it)
    const v = this.tr.lightField.get(x, y, z);
    if (v < 0) { out[0] = out[1] = out[2] = 0; out[3] = 15; } else { out[0] = (v >> 8) & 15; out[1] = (v >> 4) & 15; out[2] = v & 15; out[3] = v >> 12; }
    if (this.O.dynLight && this.tr.dyn.sample(x, y, z, this.dv)) for (let c = 0; c < 3; c++) out[c] = Math.max(out[c], most ? Math.min(most[c], this.dv[c]) : this.dv[c]);
    return out;
  }
  /** what lights a thing at (x,y,z), in parts, for whoever adds light of its own (machines): sky [r,g,b] linear, block [r,g,b] 0..1 levels, sea: the least it can be.
   *  colour = tone(sky + br(block)), see mix() */
  parts(x, y, z, P, most = null) {
    const l = this.levels(x, y, z, this.lv, most), s = br(l[3]) * this.sun, sea = this.skyView.air.under * Math.min(1, this.dayLight + .15), cv = this.skyView.air.cave; let k = 1;
    if (this.tr.pass.shadowOn) k = this.shadows.lit(x, y, z);
    if (this.tr.pass.cloudShadow) k *= 1 - this.tr.pass.cloudShadow * this.skyView.clouds.shadeAt(x, y, z);
    for (let c = 0; c < 3; c++) { P.sky[c] = s * (this.amb[c] * 1.12 + this.lit[c] * .62 * k) + cv[c] * cv[3] * (1 - br(l[3])) * .9; P.block[c] = l[c] / 15; P.sea[c] = sea ? sea * (.36 + .1 * c) : 0; }
    return P;
  }
  static newParts() { return { sky: [0, 0, 0], block: [0, 0, 0], sea: [0, 0, 0] }; }
  /** parts -> colour multiplier. own: more block light [r,g,b] 0..1 */
  mix(P, out, own = null) {
    const g = this.O.brightness, f = c => { let v = Math.min(1, P.sky[c] + br(15 * (own ? Math.max(own[c], P.block[c]) : P.block[c]))); v = v + (1 - Math.pow(1 - v, 4) - v) * g; return Math.max(v * .96 + .03, P.sea[c]); };
    return out.setRGB(f(0), f(1), f(2));
  }
  /** colour multiplier for an object at (x,y,z) (THREE.Color) */
  lightColor(x, y, z, out) { return this.mix(this.parts(x, y, z, PARTS), out); }
  /** light an item emits when held: [r,g,b] or null */
  emitOf(item) {
    if (!item || item.kind !== 'block') return null;
    const e = this.reg.lightEmit[item.block]; return e ? [e >> 8, (e >> 4) & 15, e & 15] : null;
  }
}
const CLEAR = new THREE.Color(), PARTS = Lighting.newParts();
const DEFAULT_DIR = new THREE.Vector3(.4, 1, .6);

/** multiply every mesh colour under `root` by `col` (materials are cloned once per mesh so shared ones stay untouched) */
/** takes the colour out of somebody, 0 = as he is, 1 = grey (who a succubus drinks from: vanilla/succubi). Works on the materials tintObject made, which belong to this body alone */
export function greyObject(root, k) {
  root.traverse(o => {
    if (!o.material || o.userData.noTint || o.userData.tintOf !== o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      let u = m.userData.grey; if (!u) {
        if (k <= 0) continue; u = m.userData.grey = { value: 0 }; const was = m.onBeforeCompile;
        m.onBeforeCompile = (s, r) => { if (was) was.call(m, s, r); s.uniforms.grey = u; s.fragmentShader = 'uniform float grey;\n' + s.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(.3, .59, .11))) * .92, grey);\n#include <dithering_fragment>'); };
        m.customProgramCacheKey = () => 'grey'; m.needsUpdate = true;
      } u.value = k;
    }
  });
}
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
