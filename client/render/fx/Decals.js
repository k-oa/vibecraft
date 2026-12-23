// Flat marks on the ground and on water (service 'decals'): footprints, ripples, wakes, scorch marks. A ring of MAX quads;
// the oldest is reused. Everything happens in the shader from the time it was made, so standing marks cost nothing.
// They are drawn in the pixels of the world (16 per block, not turned with the mark) and dissolve pixel by pixel.
//   decals.add({x, y, z, yaw, size, size2, life, a, color, kind})   kind 0 footprint, 1 ripple ring, 2 wake (V), 3 scorch, 4 foam, 5 cracks (glowing at first)
import { THREE } from '../../lib/three.js';
const MAX = 480;
export class Decals {
  constructor({ renderer }) {
    this.r = renderer; this.i = 0; this.t = 0; this.count = 0;
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, -.5, -.5, 0, .5, .5, 0, .5, .5, 0, -.5], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = n => new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n); this.A = { p: at(4), s: at(4), c: at(4) }; g.setAttribute('p', this.A.p); g.setAttribute('s', this.A.s); g.setAttribute('c', this.A.c); g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { t: { value: 0 }, light: { value: 1 } },
      vertexShader: `attribute vec4 p, s, c; uniform float t; varying vec2 w2; varying vec4 col, rot; varying float kind, age;
void main(){ float life = s.z, k = clamp((t - p.w) / max(life, .01), 0., 1.); age = k; kind = floor(s.w); float yaw = fract(s.w) * 6.28319, cs = cos(yaw), sn = sin(yaw), z = mix(s.x, s.y, 1. - (1. - k) * (1. - k)); if (k >= 1.) z = 0.;
  vec2 q = position.xz * (z + .13); w2 = vec2(q.x * cs + q.y * sn, -q.x * sn + q.y * cs); rot = vec4(cs, sn, z * .5, 0.); col = c; rot.w = fract(p.x * 7.13 + p.z * 3.7); w2 += fract(p.xz * .0625) * 16.; gl_Position = projectionMatrix * viewMatrix * vec4(p.x + q.x * cs + q.y * sn, p.y, p.z - q.x * sn + q.y * cs, 1.); vCtr = fract(p.xz * .0625) * 16.; }`.replace('varying float kind, age;', 'varying float kind, age; varying vec2 vCtr;'),
      fragmentShader: `precision highp float; varying vec2 w2, vCtr; varying vec4 col, rot; varying float kind, age; uniform float light;
float h2(vec2 p) { p = fract(p * vec2(.1234, .4561)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){ vec2 px = floor(w2 * 16.), q = (px + .5) / 16. - vCtr; float hz = max(rot.z, .03); vec2 u = vec2(q.x * rot.x - q.y * rot.y, q.x * rot.y + q.y * rot.x) / hz;   // the pixel of the world this fragment lies in
  float a = 0., r = length(u), p1 = .0625 / hz, keep = 1. - age, n = h2(px + rot.w * 91.); vec3 c = col.rgb;
  if (kind < .5) { a = abs(u.x) < .5 && abs(u.y) < .95 && abs(u.y + .3) > .13 ? col.a : 0.; if (n < (age - .75) * 4.) a = 0.; }
  else if (kind < 1.5) { float d = abs(r - (1. - p1)); if (d < p1 * .75 && n < keep * 1.5) a = col.a; else if (abs(r - .55) < p1 * .6 && n < keep * .8) { a = col.a * .75; c = mix(c, vec3(.56, .97, .89), step(.9, min(c.r, c.b))); } }
  else if (kind < 2.5) { float e = .1 + (u.y + 1.) * .42; if (abs(abs(u.x) - e) < p1 * 1.1 && u.y > -.95 && n < keep * 1.2 * (1. - max(u.y, 0.) * .7)) { a = col.a; if (n < keep * .55) c = vec3(.56, .97, .89); } }
  else if (kind < 3.5) { float e = .72 + .22 * sin(atan(u.y, u.x) * 5. + rot.w * 6.) ; if (r < e * .7) a = col.a; else if (r < e && mod(px.x + px.y, 2.) < .5) a = col.a; if (n < (age - .8) * 5.) a = 0.; }
  else if (kind > 4.5) { float an = atan(u.y, u.x) / 6.28319 * 8. + rot.w * 8., id = floor(an), sg = floor(r * 7.), bend = (h2(vec2(id * 3.1 + sg, sg * 1.7 + rot.w)) - .5) * .62, f = abs(fract(an) - .5 + bend) * r * .9, len = .5 + .5 * h2(vec2(id, rot.w * 40.)), w = p1 * (.95 - .75 * r); if (f < max(w, p1 * .34) && r < len && r > .12) a = col.a * (1. - .45 * r); else if (abs(r - .36 - .1 * h2(vec2(id, 7.))) < p1 * .55 && h2(vec2(id, 3. + rot.w)) > .45) a = col.a; else if (r < .2 && n < .38) a = col.a * .8; float hot = 1. - smoothstep(.0, .05, age); c = mix(c, r < .5 ? vec3(.98, .76, .17) : vec3(.98, .42, .11), hot * step(.3, n + hot * .5)); if (n < (age - .7) * 3.6) a = 0.; }
  else { if (r < 1. && n < keep * (1.15 - r * .8)) { a = col.a; c = n > keep * .62 ? vec3(.30, .61, .90) : n > keep * .34 ? vec3(.56, .97, .89) : c; } }
  if (a < .01) discard; gl_FragColor = vec4(c * light, a); }` });
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 20; m.userData.noTint = true; renderer.scene.add(m);
    // marks on water must be drawn after the water itself (the terrain's transparent pass)
    this.water = m.clone(); this.waterScene = new THREE.Scene(); this.waterScene.add(this.water); this.water.frustumCulled = false; this.wmat = this.mat.clone(); this.wmat.fragmentShader = this.mat.fragmentShader.replace('void main(){', 'void main(){ if (kind < .5 || (kind > 2.5 && kind < 3.5) || kind > 4.5) discard;'); this.water.material = this.wmat; this.mat.fragmentShader = this.mat.fragmentShader.replace('void main(){', 'void main(){ if ((kind > .5 && kind < 2.5) || (kind > 3.5 && kind < 4.5)) discard;');
  }
  /** something else drawn after the water (light shafts, splashes) */
  afterWater(o) { this.waterScene.add(o); (this.extra ||= []).push(o); }
  add({ x, y, z, yaw = 0, size = 1, size2 = size, life = 1, a = .5, color = 0xffffff, kind = 0 }) {
    const i = this.i; this.i = (i + 1) % MAX; this.count = Math.min(MAX, this.count + 1); const { p, s, c } = this.A, f = ((yaw / 6.28319) % 1 + 1) % 1 * .999;
    p.setXYZW(i, x, y, z, this.t); s.setXYZW(i, size, size2, life, kind + f); c.setXYZW(i, (color >> 16 & 255) / 255, (color >> 8 & 255) / 255, (color & 255) / 255, a);
    p.needsUpdate = s.needsUpdate = c.needsUpdate = true; this.geo.instanceCount = this.count; this.r.bump();
  }
  update(dt, light) { this.t += dt; for (const m of [this.mat, this.wmat]) { m.uniforms.t.value = this.t; m.uniforms.light.value = light; } }
  drawWater(R, cam) { if (this.count || this.extra?.some(o => o.visible)) R.render(this.waterScene, cam); }
}
