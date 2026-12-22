// Particles: small camera-facing pixels simulated on the CPU, drawn with one instanced call (service 'particles').
//   particles.add({x, y, z, vx, vy, vz, color: 0xrrggbb, size, life, ...})
//     size2 end size, g gravity, drag 1/s, a opacity, wind share of the wind, sway side to side (blocks/s), fade in/out times,
//     kind: 0 square, 1 soft glow (adds light), 2 round puff, 3 leaf (tumbling), 4 heart, 5 Z, 6 note;  lit: takes the world's light;
//     floor: stop on solid blocks (and `bounce`)
//   particles.burst(n, base, spread)   n copies with random offsets: spread = {p: position, v: velocity, size, life}; the count follows the player's setting
import { THREE } from '../../lib/three.js';
const MAX = 1400, F = 24;   // floats per particle: x y z vx vy vz size size2 t life g drag a wind sway kind r g b rot spin floor bounce fade

export class Particles {
  constructor({ renderer, wind, physics, lighting, options }) {
    this.O = options.values; this.r = renderer; this.wind = wind; this.physics = physics; this.lighting = lighting; this.n = 0; this.d = new Float32Array(MAX * F); this.time = 0; this.air = { x: 0, y: 0, z: 0 }; this.airT = 0; this.col = new THREE.Color();
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); this.rgb = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); this.kr = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('ip', this.pos); g.setAttribute('ic', this.rgb); g.setAttribute('kr', this.kr);
    const m = this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 ip, ic; attribute vec2 kr; varying vec2 uv2; varying vec4 col; varying float kind, sz;
void main(){ sz = ip.w; uv2 = position.xy * 2.; col = ic; kind = kr.x; float c = cos(kr.y), s = sin(kr.y); vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c); if (kind > 2.5 && kind < 3.5) q.x *= .35 + .65 * abs(cos(kr.y * 1.7));
  vec4 v = viewMatrix * vec4(ip.xyz, 1.); v.xy += q * ip.w; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `precision highp float; varying vec2 uv2; varying vec4 col; varying float kind, sz;
void main(){ float a = floor(col.a * 5. + .6) / 5., add = 1., N = clamp(floor(sz * 5.) + .5, 2.5, 9.5), r = length(floor(uv2 * N + .5) / N);   // N: pixels of ~1/10 block whatever the size
  vec3 col2 = col.rgb;
  if (kind > .5 && kind < 1.5) { a *= r < .3 ? 1. : r < .62 ? .42 : r < .95 ? .14 : 0.; add = 0.; }
  else if (kind > 1.5 && kind < 2.5) { if (r > 1.) discard; a *= r > .8 ? .55 : 1.; }   // a pixel cloud
  else if (kind > 2.5 && kind < 3.5) { vec2 p = floor(uv2 * 2.5 + .5); if (abs(p.x) + abs(p.y) > 2.5 || (p.y < -1.5 && p.x != 0.)) discard; if (p.x == 0.) col2 *= .82; else if (p.x + p.y > .5) col2 *= 1.12; }
  else if (kind > 5.5) { vec2 p = floor(uv2 * 3.5 + .5); bool n = (p.x == 1. && p.y > -2.5) || (p.x > 0. && p.x < 3.5 && p.y > 1.5 + (p.x - 1.) * -.5 && p.y < 3.5) || (p.x > -2.5 && p.x < 1.5 && p.y < -.5 && p.y > -3.5 && !(p.x < -1.5 && p.y > -1.5)); if (!n) discard; }   // a note
  else if (kind > 4.5) { vec2 p = floor(uv2 * 2.5 + .5); if (max(abs(p.x), abs(p.y)) > 2.5 || (abs(p.y) < 1.5 && p.x != p.y)) discard; }   // a Z
  else if (kind > 3.5) { vec2 p = floor(uv2 * 3.5 + .5); float ok = step(abs(p.x), 3.) * step(-3., p.y) * step(p.y, 3. - step(abs(p.x), .5) - step(2.5, abs(p.x))) * step(abs(p.x) - 3. , p.y + .5 ); if (ok < .5 || abs(p.x) > p.y + 3.5) discard; }
  gl_FragColor = vec4(col2 * a, a * add); }` }));
    m.frustumCulled = false; m.renderOrder = 70; m.userData.noTint = true; renderer.scene.add(m); g.instanceCount = 0;
  }
  add(o) {
    if (this.n >= MAX) return; const d = this.d, i = this.n++ * F, c = o.color ?? 0xffffff; let lr = 1, lg = 1, lb = 1;
    if (o.lit) { this.lighting.lightColor(o.x, o.y, o.z, this.col); lr = Math.max(.3, this.col.r); lg = Math.max(.3, this.col.g); lb = Math.max(.32, this.col.b); }
    d[i] = o.x; d[i + 1] = o.y; d[i + 2] = o.z; d[i + 3] = o.vx || 0; d[i + 4] = o.vy || 0; d[i + 5] = o.vz || 0; d[i + 6] = o.size ?? .1; d[i + 7] = o.size2 ?? o.size ?? .1; d[i + 8] = 0; d[i + 9] = o.life ?? 1; d[i + 10] = o.g || 0; d[i + 11] = o.drag || 0; d[i + 12] = o.a ?? 1; d[i + 13] = o.wind || 0; d[i + 14] = o.sway || 0; d[i + 15] = o.kind || 0;
    d[i + 16] = (c >> 16 & 255) / 255 * lr; d[i + 17] = (c >> 8 & 255) / 255 * lg; d[i + 18] = (c & 255) / 255 * lb; d[i + 19] = o.rot ?? (o.kind === 3 ? Math.random() * 6 : 0); d[i + 20] = o.spin || 0; d[i + 21] = o.floor ? 1 : 0; d[i + 22] = o.bounce || 0; d[i + 23] = o.fade ?? .3;
  }
  burst(n, o, s = {}) {
    const r = k => (Math.random() * 2 - 1) * k, P = s.p || 0, V = s.v || 0, Vy = s.vy ?? V;
    n = Math.round(n * (.25 + .75 * this.O.particles)); for (let i = 0; i < n; i++) this.add({ ...o, color: Array.isArray(o.color) ? o.color[Math.random() * o.color.length | 0] : o.color, x: o.x + r(P), y: o.y + r(s.py ?? P), z: o.z + r(P), vx: (o.vx || 0) + r(V), vy: (o.vy || 0) + r(Vy), vz: (o.vz || 0) + r(V), size: (o.size ?? .1) * (1 + r(s.size ?? .3)), life: (o.life ?? 1) * (1 + r(s.life ?? .3)), rot: s.rot ? Math.random() * 6.28 : o.rot });
  }
  update(dt, cam) {
    if (this.r.stage) { this.geo.instanceCount = 0; return; }
    this.time += dt; if ((this.airT -= dt) <= 0) { this.airT = .2; this.wind.at(cam.x, cam.y, cam.z, this.air); }
    const d = this.d, P = this.pos.array, C = this.rgb.array, K = this.kr.array, ph = this.physics;
    for (let k = 0; k < this.n;) {
      const i = k * F; d[i + 8] += dt; if (d[i + 8] >= d[i + 9]) { this.n--; if (k < this.n) d.copyWithin(i, this.n * F, this.n * F + F); continue; }
      const w = d[i + 13], dr = Math.exp(-d[i + 11] * dt); d[i + 4] -= d[i + 10] * dt; d[i + 3] = (d[i + 3] - this.air.x * w) * dr + this.air.x * w; d[i + 4] *= dr; d[i + 5] = (d[i + 5] - this.air.z * w) * dr + this.air.z * w;
      const sw = d[i + 14] ? Math.sin(this.time * 2.3 + d[i + 9] * 40) * d[i + 14] : 0, nx = d[i] + (d[i + 3] + sw) * dt, ny = d[i + 1] + d[i + 4] * dt, nz = d[i + 2] + (d[i + 5] + sw * .6) * dt;
      if (d[i + 21] && ph.pointSolid(nx, ny, nz)) { if (d[i + 22] && d[i + 4] < -.6) { d[i + 4] *= -d[i + 22]; d[i + 3] *= .6; d[i + 5] *= .6; } else { d[i + 3] = d[i + 4] = d[i + 5] = 0; d[i + 10] = 0; d[i + 20] = 0; d[i + 14] = 0; d[i + 13] = 0; } } else { d[i] = nx; d[i + 1] = ny; d[i + 2] = nz; }
      d[i + 19] += d[i + 20] * dt; const t = d[i + 8] / d[i + 9], fd = d[i + 23], a = d[i + 12] * Math.min(1, t / Math.max(.02, fd * .4), (1 - t) / Math.max(.02, fd)), o = k * 4;
      P[o] = d[i]; P[o + 1] = d[i + 1]; P[o + 2] = d[i + 2]; P[o + 3] = d[i + 6] + (d[i + 7] - d[i + 6]) * t; C[o] = d[i + 16]; C[o + 1] = d[i + 17]; C[o + 2] = d[i + 18]; C[o + 3] = a; K[k * 2] = d[i + 15]; K[k * 2 + 1] = d[i + 19]; k++;
    }
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.pos.needsUpdate = this.rgb.needsUpdate = this.kr.needsUpdate = true; this.r.bump(); }
  }
}
