// What falls from the sky: rain, snow, ash and blowing sand, as instanced streaks that live entirely on the GPU. Each one has
// a fixed place in a box that wraps around the camera, so nothing is simulated. A small height map around the camera
// (which blocks are open to the sky, from the light field) hides the ones under roofs and trees.
import { THREE } from '../../lib/three.js';
const N = 2600, S = 48;
export const FALL = {
  rain: { v: [0, -21, 0], wind: .55, len: 1.05, w: .02, a: .5, color: 0x8fd3ff, sway: 0 }, snow: { v: [0, -2.1, 0], wind: .55, len: .075, w: .075, a: .95, color: 0xffffff, sway: .7 },
  ash: { v: [0, -1.1, 0], wind: .4, len: .07, w: .07, a: .8, color: 0x6a5f74, sway: .8 }, sand: { v: [0, -1.4, 0], wind: 1.15, len: .8, w: .03, a: .8, color: 0xffe9bf, sway: .3 },
};
export class Fall {
  constructor({ renderer, lighting }) {
    this.r = renderer; this.lighting = lighting; this.tops = new Float32Array(S * S).fill(-99); this.scan = 0; this.kind = null; this.k = 0; this.off = new THREE.Vector3();
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const h = new Float32Array(N * 4); for (let i = 0; i < h.length; i++) h[i] = Math.random(); g.setAttribute('h', new THREE.InstancedBufferAttribute(h, 4)); g.instanceCount = 0;
    this.tex = new THREE.DataTexture(this.tops, S, S, THREE.RedFormat, THREE.FloatType); this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter; this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping; this.tex.needsUpdate = true;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { off: { value: this.off }, vel: { value: new THREE.Vector3() }, look: { value: new THREE.Vector4() }, col: { value: new THREE.Vector4() }, time: { value: 0 }, tops: { value: this.tex }, box: { value: new THREE.Vector3(40, 26, 40) } },
      vertexShader: `attribute vec4 h; uniform vec3 off, vel, box; uniform vec4 look; uniform float time; uniform sampler2D tops; varying float al; varying vec2 u;
void main(){ vec3 b = h.xyz * box + off; b.x += sin(time * 1.3 + h.w * 40.) * look.z; b.z += cos(time * 1.1 + h.w * 30.) * look.z; vec3 w = mod(b - cameraPosition + box * .5, box) - box * .5 + cameraPosition;
  float top = texture2D(tops, (floor(w.xz) + .5) / ${S}.).r; vec3 dir = normalize(vel), to = normalize(cameraPosition - w), side = normalize(cross(dir, to)); if (look.x < look.y * 1.5) { side = normalize(cross(vec3(0., 1., 0.), to)); dir = cross(to, side); }
  vec3 q = w + side * position.x * look.y - dir * position.y * look.x; u = position.xy; float d = length(w - cameraPosition); al = (1. - smoothstep(box.x * .3, box.x * .5, d)) * smoothstep(.6, 2., d) * step(top, w.y); gl_Position = al > 0. ? projectionMatrix * viewMatrix * vec4(q, 1.) : vec4(2., 2., 2., 1.); }`,
      fragmentShader: 'precision highp float; varying float al; varying vec2 u; uniform vec4 col, look; void main(){ float a = col.a * al; if (look.x > look.y * 1.5) a *= u.y < .2 || u.y > .85 ? .4 : 1.; gl_FragColor = vec4(col.rgb, a); }' });
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 65; m.userData.noTint = true; renderer.scene.add(m);
  }
  /** lowest height open to the sky at a column near the camera (-99 unknown) */
  top(x, z) { const X = Math.floor(x), Z = Math.floor(z); return this.tops[(((Z % S) + S) % S) * S + (((X % S) + S) % S)]; }
  update(dt, cam, kind, k, air, light) {
    if (kind !== this.kind && k > 0) { if (this.k < .04) this.kind = kind; else k = 0; }
    this.k += Math.max(-dt * .5, Math.min(dt * .5, k - this.k)); const on = this.k > .02 && this.kind && !this.r.stage; this.mesh.visible = on; if (!on) return;
    // the open-sky map: a few columns per frame, all of them about three times a second
    const X0 = Math.floor(cam.x) - S / 2, Z0 = Math.floor(cam.z) - S / 2, LV = [0, 0, 0, 0];
    for (let n = 0; n < 150; n++) { const c = this.scan = (this.scan + 1) % (S * S), x = X0 + c % S, z = Z0 + (c / S | 0); let y = Math.floor(cam.y) + 14, lo = y - 30; while (y > lo && this.lighting.levels(x + .5, y + .5, z + .5, LV)[3] >= 15) y--; this.tops[(((z % S) + S) % S) * S + (((x % S) + S) % S)] = y + 1; } this.tex.needsUpdate = true;
    const F = FALL[this.kind], u = this.mat.uniforms; u.vel.value.set(F.v[0] + air.x * F.wind, F.v[1], F.v[2] + air.z * F.wind); this.off.addScaledVector(u.vel.value, dt); const B = u.box.value; this.off.x %= B.x; this.off.y %= B.y; this.off.z %= B.z; u.time.value += dt;
    u.look.value.set(F.len, F.w, F.sway, 0); const c = F.color, l = .35 + .65 * light; u.col.value.set((c >> 16) / 255 * l, (c >> 8 & 255) / 255 * l, (c & 255) / 255 * l, F.a * Math.min(1, this.k * 1.6)); this.geo.instanceCount = Math.round((this.kind === 'rain' || this.kind === 'sand' ? N : 1500) * Math.min(1, .25 + this.k * .75)); this.r.bump();
  }
}
