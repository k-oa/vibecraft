// Puffy 3D block clouds. The shared cloud map (shared/atmosphere) says how many levels thick each 12-block cell is for
// the current cover; the 256 x 256 map is cut into 8 x 8 pieces of 32 cells, each meshed once (tops and bottoms merged
// in rows, sides only where neighbours differ) and reused for every repeat of the map, so the whole sky is 64 small
// meshes however far you see. Drifting only moves them. When the cover changes, a few pieces per frame are re-meshed.
// They are opaque (they hide the sun, so the glare stops behind them) and fade into the sky colour with distance.
// Flying into one fills the screen with mist (SunGlare draws it: `inside`).
import { THREE } from '../../lib/three.js';
import { CLOUD, cloudLevels, cloudFoot, cloudCell } from '../../../shared/atmosphere/atmosphere.js';
import { SKY_GLSL, skyUniforms, setSkyUniforms } from './skyShader.js';

const { N, cell: C, level: LH, base: BASE } = CLOUD, PC = 32, PN = N / PC, SIZE = PC * C;

export class Clouds {
  constructor(sky) {
    this.sky = sky; this.group = new THREE.Group(); this.group.userData.noTint = true; sky.r.scene.add(this.group);
    this.top = new Uint8Array(N * N); this.foot = new Uint8Array(N * N); this.cover = -1; this.queue = []; this.inside = 0; this.shadowVersion = 0;
    this.shadow = new Uint8Array(N * N);   // 0..255 cloud cover for the terrain shader's cloud shadows
    this.geos = Array.from({ length: PN * PN }, () => new THREE.BufferGeometry()); this.pool = [];
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...skyUniforms(), lit: { value: null }, shade: { value: null }, lightDir: { value: new THREE.Vector3() }, far: { value: 2600 }, fog: { value: [1, 1, 1, 0] } },
      vertexShader: `attribute vec4 nrm; varying vec3 vw, vn; varying float vy, th;
void main(){ vec4 w = modelMatrix * vec4(position, 1.); vw = w.xyz - cameraPosition; vn = nrm.xyz; th = nrm.w; vy = position.y / ${(CLOUD.levels * LH).toFixed(1)}; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `precision highp float; varying vec3 vw, vn; varying float vy, th; uniform vec3 lit, shade, lightDir; uniform float far; uniform vec4 fog; ${SKY_GLSL}
void main(){
  float d = length(vw); vec3 v = vw / d;
  float l = vn.y > .5 ? .72 + .28 * max(lightDir.y, 0.) : vn.y < -.5 ? .62 - .085 * th : .22 + .38 * max(dot(vn, lightDir), 0.);
  l = clamp(l + vy * .42 * step(-.5, vn.y), 0., 1.);
  vec3 c = mix(shade, lit, l);
  float s = max(dot(v, skSun), 0.); c += skGlow * (pow(s, 10.) * .35 + pow(s, 60.) * .3) * skGlowK * (1. - .6 * vy);   // light shining through near the sun
  c = mix(c, skyAt(v), smoothstep(far * .30, far, length(vw.xz)));
  c = mix(c, fog.rgb, 1. - exp(-pow(d * fog.a, 1.35)));
  gl_FragColor = vec4(min(c, 1.) + dith(gl_FragCoord.xy), 1.);
}`,
    });
  }
  /** cloud over a world position: {y0, y1} or null (also used for shadows on characters) */
  at(x, z) { const w = this.sky.weather, c = cloudCell(x, z, w.ox, w.oz), t = this.top[c]; return t ? { y0: BASE + this.foot[c] * LH, y1: BASE + t * LH } : null; }
  shadeAt(x, y, z) { const s = this.sky.lightDir; if (!s || s[1] < .12 || y > BASE) return 0; const k = (BASE - y) / s[1]; return this.at(x + s[0] * k, z + s[2] * k) ? 1 : 0; }
  update(dt, cam) {
    const w = this.sky.weather, u = this.mat.uniforms, p = this.sky.palette.now, on = this.sky.O.clouds;
    this.group.visible = on;
    if (Math.abs(w.cover - this.cover) > .012 || (w.cover >= 1 && this.cover < 1)) this._cells(w.cover);
    for (let i = 0; i < 6 && this.queue.length; i++) this._mesh(this.queue.shift());
    setSkyUniforms(u, this.sky); u.lit.value = p.cloudLit; u.fog.value = this.sky.air.fog; u.shade.value = p.cloudShade; const L = this.sky.lightDir; if (L) u.lightDir.value.set(L[0], L[1], L[2]);
    if (!on) { this.inside = 0; return; }
    // place the pieces around the camera
    const far = u.far.value = 2600, x0 = Math.floor((cam.position.x - w.ox - far) / SIZE), x1 = Math.floor((cam.position.x - w.ox + far) / SIZE), z0 = Math.floor((cam.position.z - w.oz - far) / SIZE), z1 = Math.floor((cam.position.z - w.oz + far) / SIZE);
    const m = i => ((i % PN) + PN) % PN; let n = 0;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const px = x * SIZE + w.ox, pz = z * SIZE + w.oz, dx = Math.max(px - cam.position.x, 0, cam.position.x - px - SIZE), dz = Math.max(pz - cam.position.z, 0, cam.position.z - pz - SIZE);
      if (dx * dx + dz * dz > far * far) continue;
      const geo = this.geos[m(z) * PN + m(x)]; if (!geo.index) continue;
      let o = this.pool[n]; if (!o) { o = this.pool[n] = new THREE.Mesh(geo, this.mat); o.userData.noTint = true; this.group.add(o); }
      o.geometry = geo; o.position.set(px, BASE, pz); o.visible = true; n++;
    }
    for (; n < this.pool.length; n++) this.pool[n].visible = false;
    const c = this.at(cam.position.x, cam.position.z), hit = c && cam.position.y > c.y0 && cam.position.y < c.y1 ? 1 : 0;
    this.inside += (hit - this.inside) * Math.min(1, dt * 5);
  }
  _cells(cover) {
    this.cover = cover; const blur = this.shadow, T = this.top;
    for (let c = 0; c < N * N; c++) { T[c] = cloudLevels(c, cover); this.foot[c] = Math.min(cloudFoot(c, cover), T[c] - 1); if (!T[c]) this.foot[c] = 0; }
    const m = i => (i + N) % N;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += Math.min(3, T[m(z + j) * N + m(x + i)]) * (i || j ? 1 : 2); blur[z * N + x] = Math.min(255, s * 8.5); }
    this.shadowVersion++; this.queue = this.geos.map((_, i) => i);
  }
  _mesh(id) {
    const P = [], Nn = [], I = [], T = this.top, F = this.foot, cx = (id % PN) * PC, cz = Math.floor(id / PN) * PC, m = i => ((i % N) + N) % N;
    const at = (x, z) => m(cz + z) * N + m(cx + x);
    const quad = (a, b, c, d, n) => { const v = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) Nn.push(n[0], n[1], n[2], n[3] || 0); I.push(v, v + 1, v + 2, v, v + 2, v + 3); };
    for (let z = 0; z < PC; z++) {
      for (const [arr, up] of [[T, true], [F, false]]) for (let x = 0; x < PC;) {   // tops and bottoms in runs along x
        const c = at(x, z), h = arr[c]; if (!T[c]) { x++; continue; }
        let e = x + 1; while (e < PC && T[at(e, z)] && arr[at(e, z)] === h && (up || T[at(e, z)] === T[c])) e++;
        const y = h * LH, xa = x * C, xb = e * C, za = z * C, zb = za + C;
        if (up) quad([xa, y, za], [xa, y, zb], [xb, y, zb], [xb, y, za], [0, 1, 0]); else quad([xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb], [0, -1, 0, T[c]]);
        x = e;
      }
    }
    // sides: the part of this cell's height that the neighbour does not cover, merged along the wall
    const gap = (c, n) => { const a0 = F[c], a1 = T[c], b0 = F[n], b1 = T[n]; if (!a1) return []; if (!b1) return [[a0, a1]]; const r = []; if (a1 > b1) r.push([Math.max(a0, b1), a1]); if (a0 < b0) r.push([a0, Math.min(a1, b0)]); return r; };
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let line = 0; line < PC; line++) {
      let open = new Map();
      for (let i = 0; i <= PC; i++) {
        const x = dx ? line : i, z = dx ? i : line, now = new Map();
        if (i < PC) for (const [lo, hi] of gap(at(x, z), at(x + dx, z + dz))) now.set(lo * 16 + hi, open.get(lo * 16 + hi) ?? i);
        for (const [k, s] of open) if (!now.has(k)) {
          const lo = (k >> 4) * LH, hi = (k & 15) * LH, a = s * C, b = i * C, w = (line + (dx + dz > 0 ? 1 : 0)) * C;
          if (dx > 0) quad([w, lo, b], [w, lo, a], [w, hi, a], [w, hi, b], [1, 0, 0]); else if (dx < 0) quad([w, lo, a], [w, lo, b], [w, hi, b], [w, hi, a], [-1, 0, 0]);
          else if (dz > 0) quad([a, lo, w], [b, lo, w], [b, hi, w], [a, hi, w], [0, 0, 1]); else quad([b, lo, w], [a, lo, w], [a, hi, w], [b, hi, w], [0, 0, -1]);
        }
        open = now;
      }
    }
    const g = this.geos[id]; g.dispose();
    if (!I.length) { g.setIndex(null); return; }
    g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(P), 3)); g.setAttribute('nrm', new THREE.BufferAttribute(new Int8Array(Nn), 4));
    g.setIndex(new THREE.BufferAttribute(P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(SIZE / 2, CLOUD.levels * LH / 2, SIZE / 2), SIZE * .73);
    this.sky.r.bump();
  }
}
