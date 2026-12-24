// Electric arcs (service 'arcs'): jagged threads of light that jump to a new shape twenty times a second. All of them are one draw call.
//   arcs.add({ a: [x, y, z], b: [x, y, z], w: width .04, life: .12, jag: how far it wanders (share of its length), color, n: joints, sag, fork,
//              hot: how white its core is, .92; the weak red current .12 })
//   arcs.body(x, y, z, height, radius)   a few arcs around somebody
// Every arc is a white-hot core inside a coloured glow; its joints sit on the pixel grid of the world (1/16 block).
import { THREE } from '../../lib/three.js';
const MAX = 900, G = 1 / 16, snap = v => Math.round(v / G) * G, R = k => (Math.random() * 2 - 1) * k;
export class Arcs {
  constructor({ renderer }) {
    this.r = renderer; this.list = []; const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -.5, 0, 1, -.5, 0, 1, .5, 0, 0, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * s), s).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.A = at('pa', 3); this.B = at('pb', 3); this.Cc = at('co', 4); this.W = at('wd', 1); this.H = at('ho', 1);
    const m = this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 pa, pb; attribute vec4 co; attribute float wd, ho; varying vec4 c; varying float v, h; void main(){ c = co; h = ho; v = position.y * 2.;
  vec3 a = (viewMatrix * vec4(pa, 1.)).xyz, b = (viewMatrix * vec4(pb, 1.)).xyz, d = b - a; vec2 q = clamp(-vec2(a.z, b.z) / 4.5, .05, 1.); float th = mix(q.x, q.y, position.x) * wd; vec3 s = normalize(cross(d, mix(a, b, .5)) + vec3(1e-6)); vec3 e = normalize(d + vec3(1e-6)) * th * .5; gl_Position = projectionMatrix * vec4(mix(a - e, b + e, position.x) + s * position.y * th * 6., 1.); }`,
      fragmentShader: `precision highp float; varying vec4 c; varying float v, h; void main(){ float r = abs(floor(v * 6. + .5)) / 6.; float core = r < .2 ? 1. : 0., g = r < .2 ? 1. : r < .55 ? .34 : .09; vec3 q = mix(c.rgb, vec3(1.), core * h); gl_FragColor = vec4(q * g * c.a, core * c.a * .9); }` }));
    m.frustumCulled = false; m.renderOrder = 72; m.userData.noTint = true; renderer.scene.add(m); g.instanceCount = 0;
  }
  add(o) { if (this.list.length > 160 || ![...o.a, ...o.b].every(Number.isFinite) || o.a.length < 3 || o.b.length < 3) return;   // from or to somebody whose place is not known (yet)
    this.list.push({ w: .035, life: .13, jag: .16, color: 0x8ff8e2, sag: 0, fork: 0, hot: .92, ...o, t: 0, next: 0, pts: null }); }
  body(x, y, z, h = 1.6, r = .4, o = {}) { const a = Math.random() * 6.283, b = a + 1 + Math.random() * 2.4, y0 = y + Math.random() * h, y1 = y + Math.random() * h; this.add({ a: [x + Math.cos(a) * r, y0, z + Math.sin(a) * r], b: [x + Math.cos(b) * r, y1, z + Math.sin(b) * r], bulge: [x, (y0 + y1) / 2, z, r * 1.25], jag: .22, w: .028, life: .09, ...o }); }
  shape(o) {
    const [ax, ay, az] = o.a, [bx, by, bz] = o.b, L = Math.hypot(bx - ax, by - ay, bz - az), n = o.n || Math.max(3, Math.min(14, Math.round(L * 3.2 + 2))), J = o.jag * Math.min(2.2, L), P = [];
    for (let i = 0; i <= n; i++) { const t = i / n, k = Math.max(0, Math.sin(t * 3.1416)) ** .7; let x = ax + (bx - ax) * t + R(J) * k, y = ay + (by - ay) * t + R(J) * k - o.sag * k, z = az + (bz - az) * t + R(J) * k; if (o.flat) y = ay + (by - ay) * t + Math.random() * o.flat * k; if (o.bulge) { const [cx, , cz, r] = o.bulge, d = Math.hypot(x - cx, z - cz) || 1; if (d < r) { x = cx + (x - cx) / d * r; z = cz + (z - cz) / d * r; } } P.push(i && i < n ? [snap(x), snap(y), snap(z)] : [x, y, z]); }
    o.pts = [P]; for (let f = 0; f < o.fork; f++) { const s = P[1 + Math.floor(Math.random() * (n - 1))], l = L * (.15 + Math.random() * .25), u = l / (L || 1), dx = (bx - ax) * u + R(l), dy = (by - ay) * u + R(l), dz = (bz - az) * u + R(l); o.pts.push([s, [snap(s[0] + dx * .5 + R(.08)), snap(s[1] + dy * .5), snap(s[2] + dz * .5)], [s[0] + dx, s[1] + dy, s[2] + dz]]); }
  }
  update(dt) {
    let n = 0; const A = this.A.array, B = this.B.array, Q = this.Cc.array, W = this.W.array, H = this.H.array;
    for (let i = this.list.length; i--;) {
      const o = this.list[i]; if ((o.t += dt) > o.life) { this.list.splice(i, 1); continue; } if ((o.next -= dt) <= 0) { o.next = .045; this.shape(o); }
      const u = o.t / o.life, al = (u < .6 ? 1 : 1 - (u - .6) / .4) * (Math.random() < .1 ? .35 : 1), c = o.color;
      o.pts.forEach((P, f) => { for (let k = 0; k + 1 < P.length && n < MAX; k++) { const p = P[k], q = P[k + 1], j = n * 3; A[j] = p[0]; A[j + 1] = p[1]; A[j + 2] = p[2]; B[j] = q[0]; B[j + 1] = q[1]; B[j + 2] = q[2]; Q[n * 4] = (c >> 16 & 255) / 255; Q[n * 4 + 1] = (c >> 8 & 255) / 255; Q[n * 4 + 2] = (c & 255) / 255; Q[n * 4 + 3] = al * (f ? .7 : 1); W[n] = o.w * (f ? .6 : 1); H[n] = o.hot; n++; } });
    }
    this.geo.instanceCount = n; this.mesh.visible = n > 0; if (n) { this.A.needsUpdate = this.B.needsUpdate = this.Cc.needsUpdate = this.W.needsUpdate = this.H.needsUpdate = true; this.r.bump(); }
  }
}
