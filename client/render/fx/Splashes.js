// Water thrown up (service 'splashes'), drawn after the water surface so that nothing of it is washed over:
//   crown   a ring of water that shoots up with ragged tips, widens, tears and falls back (pixels of the world, 16 per block)
//   drops   small squares stretched along their way, falling back in and leaving a ring where they land
//   splashes.splash(x, y, z, k, size)       the whole thing: two crowns, a jet a moment later, drops. y = the surface, k 0.1 .. 1.6 strength
//   splashes.drops(n, {x, y, z, vx, vy, vz, size, life, surface}, {p, v, vy})      only drops (strokes of a swimmer, wet hair)
import { THREE } from '../../lib/three.js';
const MAXC = 24, MAXD = 420, F = 11, COL = [[1, 1, 1], [.56, .97, .89], [.56, .83, 1], [.30, .61, .90]], R = k => (Math.random() * 2 - 1) * k;

export class Splashes {
  constructor({ renderer, lighting, decals, options }) {
    Object.assign(this, { r: renderer, lighting, decals, O: options.values }); this.t = 0; this.i = 0; this.live = 0; this.n = 0; this.d = new Float32Array(MAXD * F); this.later = []; this.col = new THREE.Color();
    const inst = (g, name, max, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * s), s).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; }, base = { transparent: true, depthWrite: false, side: THREE.DoubleSide };
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true), g = this.cg = new THREE.InstancedBufferGeometry(); g.index = cyl.index; g.setAttribute('position', cyl.attributes.position); g.setAttribute('uv', cyl.attributes.uv); g.instanceCount = MAXC;
    this.A = inst(g, 'a', MAXC, 4); this.B = inst(g, 'b', MAXC, 4); this.L = inst(g, 'l', MAXC, 4);
    this.cm = new THREE.ShaderMaterial({ ...base, uniforms: { t: { value: 0 } },
      vertexShader: `attribute vec4 a, b, l; uniform float t; varying vec2 px; varying float k, seed, H, circ; varying vec3 lit;
void main(){ float life = l.w; k = clamp((t - a.w) / life, 0., 1.); float out1 = 1. - pow(1. - k, 2.2), y = position.y + .5, h = b.z * sin(3.1416 * pow(k, .55)); if (t < a.w || k >= 1.) h = 0.; H = h; seed = b.w; lit = l.rgb;
  float r = mix(b.x, b.y, out1), rr = r + y * h * (.22 + .3 * k); circ = 6.2832 * r; px = vec2(uv.x * circ, y * h); vec3 p = a.xyz + vec3(position.x * rr, y * h, position.z * rr); if (h <= 0.) p = a.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `precision highp float; varying vec2 px; varying float k, seed, H, circ; varying vec3 lit;
float h1(float n) { return fract(sin(n * 91.7 + seed * 37.3) * 4371.3); }
void main(){ if (H <= 0.) discard; vec2 q = floor(px * 16.); float n = max(6., floor(circ * 2.2)), a = px.x / circ * n, c = floor(a), f = fract(a), lobe = mix(h1(c), h1(mod(c + 1., n)), smoothstep(0., 1., f)), tip = .42 + .58 * lobe * (.72 + .28 * h1(floor(q.x / 2.) + 40.));   // broad tongues with ragged tips
  float top = floor(H * 16. * tip), y = q.y; if (y > top) discard; float d = top - y, n2 = h1(q.x * 1.7 + floor(y / 2.) * 13.1); if (n2 < (k - .45) * 1.7 * (1. - y / max(top, 1.) * .4)) discard;   // it tears
  vec3 col = d < 2.5 ? vec3(1.) : d < 4.5 ? vec3(.56, .97, .89) : n2 > .82 ? vec3(.56, .97, .89) : d < 10.5 ? vec3(.56, .83, 1.) : vec3(.30, .61, .90); float al = d < 4.5 ? 1. : d < 10.5 ? .9 : .78; /* white, mint, sky and blue of the palette (Resurrect 64), like every other effect */ gl_FragColor = vec4(col * lit, al); }` });
    const crown = new THREE.Mesh(g, this.cm);
    const dg = this.dg = new THREE.InstancedBufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); dg.setIndex([0, 1, 2, 0, 2, 3]); dg.instanceCount = 0; this.P = inst(dg, 'p', MAXD, 4); this.V = inst(dg, 'v', MAXD, 3); this.C = inst(dg, 'c', MAXD, 3);
    const drops = this.dm = new THREE.Mesh(dg, new THREE.ShaderMaterial({ ...base, vertexShader: `attribute vec4 p; attribute vec3 v, c; varying vec3 col; void main(){ col = c; vec4 q = viewMatrix * vec4(p.xyz, 1.); vec2 s = (viewMatrix * vec4(v, 0.)).xy; float L = length(s); vec2 u = L > .4 ? s / L : vec2(0., 1.), w = vec2(u.y, -u.x); q.xy += (w * position.x + u * position.y * (1. + min(L * .13, 1.3))) * p.w; gl_Position = projectionMatrix * q; }`, fragmentShader: 'precision highp float; varying vec3 col; void main(){ gl_FragColor = vec4(col, .95); }' }));
    for (const m of [crown, drops]) { m.frustumCulled = false; m.userData.noTint = true; decals.afterWater(m); } this.crownMesh = crown; crown.visible = drops.visible = false;
  }
  light(x, y, z) { this.lighting.lightColor(x, y + .4, z, this.col); const c = this.col, f = v => Math.min(1.1, .22 + v * .85); return [f(c.r), f(c.g), f(c.b)]; }
  crown(x, y, z, r0, r1, h, life, delay = 0, l = this.light(x, y, z)) { const i = this.i = (this.i + 1) % MAXC; this.A.setXYZW(i, x, y - .03, z, this.t + delay); this.B.setXYZW(i, r0, r1, h, Math.random()); this.L.setXYZW(i, ...l, life); this.A.needsUpdate = this.B.needsUpdate = this.L.needsUpdate = true; this.live = Math.max(this.live, this.t + delay + life); }
  drops(n, o, s = {}) {
    n = Math.round(n * (.3 + .7 * this.O.particles)); const l = this.light(o.x, o.y, o.z), d = this.d;
    for (; n > 0 && this.n < MAXD; n--) { const i = this.n++ * F, k = COL[Math.random() * 4 | 0], P = s.p || 0, V = s.v || 0; d[i] = o.x + R(P); d[i + 1] = o.y + Math.random() * P * .3; d[i + 2] = o.z + R(P); d[i + 3] = (o.vx || 0) + R(V); d[i + 4] = (o.vy || 0) + R(s.vy ?? V); d[i + 5] = (o.vz || 0) + R(V); d[i + 6] = (o.size || .09) * (.65 + Math.random() * .7); d[i + 7] = o.surface ?? o.y; d[i + 8] = k[0] * l[0]; d[i + 9] = k[1] * l[1]; d[i + 10] = k[2] * l[2]; }
  }
  splash(x, y, z, k, size = 1) {
    const l = this.light(x, y, z), r = .32 * size + .1 * k; this.crown(x, y, z, r, r * 2.1 + .35 * k, .45 + 1.05 * k, .5 + .22 * k, 0, l); if (k > .35) this.crown(x, y, z, r * .8, r * 3.3 + .5 * k, .22 + .42 * k, .62 + .25 * k, .07, l);
    // drops leave the rim outwards; a moment later the water closes and shoots up in the middle
    for (let i = 0, n = Math.round((8 + 18 * k) * (.3 + .7 * this.O.particles)); i < n; i++) { const a = i / n * 6.283 + R(.3), v = (1.3 + 1.7 * k) * (.6 + Math.random() * .6); this.drops(1, { x: x + Math.cos(a) * r, y: y + .1, z: z + Math.sin(a) * r, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 2.4 + 2.9 * k * (.5 + Math.random() * .7), size: .07 + .05 * k, surface: y }); }
    if (k > .4) this.later.push({ t: .2 + .08 * k, x, y, z, k, l });
  }
  update(dt) {
    this.t += dt; if (this.t > 900 && this.live < this.t && !this.later.length) { this.t = this.live = 0; for (let i = 0; i < MAXC; i++) this.A.setW(i, -99); this.A.needsUpdate = true; } this.cm.uniforms.t.value = this.t;
    for (let i = this.later.length; i--;) { const q = this.later[i]; if ((q.t -= dt) > 0) continue; this.later.splice(i, 1); this.crown(q.x, q.y, q.z, .16 + .05 * q.k, .1, .9 + .9 * q.k, .42 + .1 * q.k, 0, q.l); this.drops(5 + 7 * q.k, { x: q.x, y: q.y + .5, z: q.z, vy: 4.2 + 2.4 * q.k, size: .1 + .04 * q.k, surface: q.y }, { p: .12, v: .6, vy: 1.4 }); }
    const d = this.d, P = this.P.array, V = this.V.array, C = this.C.array; let rings = 0;
    for (let k = 0; k < this.n;) { const i = k * F; d[i + 4] -= 13 * dt; d[i] += d[i + 3] * dt; d[i + 1] += d[i + 4] * dt; d[i + 2] += d[i + 5] * dt;
      if (d[i + 1] < d[i + 7] - .02 && d[i + 4] < 0 || d[i + 1] < d[i + 7] - 6) { if (rings++ < 3 && Math.random() < .5) this.decals.add({ x: d[i], y: d[i + 7] + .012, z: d[i + 2], size: .08, size2: .5, life: .55, a: .6, kind: 1 }); this.n--; d.copyWithin(i, this.n * F, this.n * F + F); continue; }
      P[k * 4] = d[i]; P[k * 4 + 1] = d[i + 1]; P[k * 4 + 2] = d[i + 2]; P[k * 4 + 3] = d[i + 6]; for (let a = 0; a < 3; a++) { V[k * 3 + a] = d[i + 3 + a]; C[k * 3 + a] = d[i + 8 + a]; } k++; }
    this.crownMesh.visible = this.live > this.t; this.dm.visible = this.n > 0; this.dg.instanceCount = this.n; if (this.n) this.P.needsUpdate = this.V.needsUpdate = this.C.needsUpdate = true; if (this.n || this.crownMesh.visible) this.r.bump();
  }
}
