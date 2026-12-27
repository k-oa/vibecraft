// The body of a troll: groups that turn around joints, each one merged mesh made of boxes whose every pixel has its own colour (vertex colours, no
// textures), so that moss creeps down from the shoulders, stone has cracks and fur has strands. Sizes in troll pixels (U blocks each; the body is about
// 31 high = 4.3 blocks). `solids` are the boxes one can stand on and climb (ride.js), in the same joints.
import { THREE } from '../../../client/lib/three.js';
import { KINDS } from '../shared.js';
import { describe } from '../../../client/anim/body.js';
export const U = 1.8 / 13;
const hash = (x, y, z, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647) ^ Math.imul(s | 0, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const LOOK = {
  forest: { skin: [0x8a7a5c, 0x7d6d52, 0x94866a, 0x6f6048], belly: [0xb3a07a, 0xa8946e, 0xbcab86], top: [0x6fae4a, 0x5a9a42, 0x86c25a, 0x4a8238], hair: [0x4f7a3a, 0x3f6630, 0x66934a], nose: 0xb07a5e, eye: 0xffc93d, cloth: [0x6b4a34, 0x5a3d2b] },
  rock: { skin: [0x7f8694, 0x737a88, 0x8d94a1, 0x666c7a], belly: [0x9ea4ae, 0x949aa6, 0xaab0ba], top: [0x9c9f8a, 0x8a9270, 0xaeb09a, 0x76805e], hair: [0x3e3f4c, 0x4c4d5c, 0x32333f], nose: 0x9a8a92, eye: 0xff9a3d, cloth: [0x7a5a44, 0x69493a] },
  frost: { skin: [0x7fa3c4, 0x7096ba, 0x8fb2cf, 0x6287ac], belly: [0xa9c8de, 0x9dbdd6, 0xb8d3e5], top: [0xf4f8ff, 0xe3ecfa, 0xffffff, 0xd2dff2], hair: [0xe9f0fb, 0xd3dff0, 0xffffff], nose: 0x6a86b8, eye: 0x9ff4ff, cloth: [0x55608a, 0x474f78] },
};
const C = new THREE.Color(), pick = (l, r) => l[Math.min(l.length - 1, Math.floor(r * l.length))];

/** collects boxes for one joint and turns them into one mesh. fn(x, y, z, face, u, v, w, h) -> colour of a pixel (face: 0 +x 1 -x 2 +y 3 -y 4 +z 5 -z) */
class Part {
  constructor(seed) { this.p = []; this.n = []; this.c = []; this.s = seed; this.k = 0; }
  box(cx, cy, cz, w, h, d, fn, { ry = 0, rz = 0, rx = 0 } = {}) {
    const e = (this.k = this.k % 6 + 1) * .035, S = [w / 2 + e, h / 2 + e, d / 2 + e], col = typeof fn === 'number' ? () => fn : fn, M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(cx, cy, cz), V = new THREE.Vector3(), N = new THREE.Vector3();
    const F = [[0, 1, 2, 1, 1], [0, 1, 2, 1, -1], [1, 2, 0, 1, 1], [1, 2, 0, 1, -1], [2, 0, 1, 1, 1], [2, 0, 1, 1, -1]];
    F.forEach(([a, b, c, , sg], f) => {
      const nb = Math.max(1, Math.round([w, h, d][b])), nc = Math.max(1, Math.round([w, h, d][c])); N.set(0, 0, 0).setComponent(a, sg).transformDirection(M);
      for (let i = 0; i < nb; i++) for (let j = 0; j < nc; j++) {
        const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([x, y]) => { V.setComponent(a, sg * S[a]).setComponent(b, (x / nb * 2 - 1) * S[b]).setComponent(c, (y / nc * 2 - 1) * S[c]); return V.clone(); });
        const m = q[0].clone().add(q[2]).multiplyScalar(.5), kk = col(cx + m.x, cy + m.y, cz + m.z, f, m.y / h + .5); if (kk === null) continue; const shade = f === 3 ? .72 : f === 2 ? 1.06 : 1; C.set(kk); const r = C.r * shade, g = C.g * shade, bl = C.b * shade;
        const o = sg > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; for (const t of o) { const v = q[t].clone().applyMatrix4(M); this.p.push(v.x * U, v.y * U, v.z * U); this.n.push(N.x, N.y, N.z); this.c.push(r, g, bl); }
      }
    }); return this;
  }
  mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); return new THREE.Mesh(g, mat); }
}

export function buildTroll(look, scene) {
  const kind = KINDS[look % 3], K = LOOK[kind], seed = look >>> 2, R = i => hash(i, 7, 3, seed), stone = { value: 0 }, line = { value: -1e4 }, mats = [];
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); mats.push(mat);
  // turned to stone: grey, a little blue, with the light and dark of the colours kept
  mat.onBeforeCompile = s => { s.uniforms.uStone = stone; s.uniforms.uLine = line; s.vertexShader = 'varying float vHigh;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vHigh = (modelMatrix * vec4(transformed, 1.)).y;'); s.fragmentShader = 'uniform float uStone, uLine; varying float vHigh;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n float gy = dot(vColor, vec3(.3, .55, .15)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * (vec3(.15, .16, .185) + gy * vec3(.84, .87, .94)), max(uStone, step(vHigh, uLine))); if (uLine > -1000. && abs(vHigh - uLine) < .07) diffuseColor.rgb = vec3(1., .85, .45);').replace('void main() {', 'void main() {\n float near = 1. / gl_FragCoord.w; if (near < .6 || near < 1.25 && mod(floor(gl_FragCoord.x / 3.) + floor(gl_FragCoord.y / 3.), 2.) < 1.) discard;'); };   // and what is right in front of the camera is seen through
  const root = new THREE.Group(), J = {}, solids = [], parts = [];
  const joint = (name, parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x * U, y * U, z * U); g.name = name; (parent || root).add(g); J[name] = g; const p = new Part(seed); parts.push([g, p]); return p; };
  const solid = (name, x, y, z, w, h, d) => solids.push({ g: J[name], x: x * U, y: y * U, z: z * U, w: w / 2 * U, h: h / 2 * U, d: d / 2 * U });
  // ---- colours of the hide
  const rough = (x, y, z, l) => pick(l, hash(Math.floor(x / 2 + 50), Math.floor(y / 2 + 50), Math.floor(z / 2 + 50), seed) * .75 + hash(Math.floor(x * 2), Math.floor(y * 2), Math.floor(z * 2), seed) * .25);
  const crack = (x, y, z) => kind === 'rock' && (Math.abs(Math.sin(x * .9 + y * .6 + seed) + Math.sin(y * 1.1 - z * .8)) < .09);
  const hide = (x, y, z, f) => crack(x, y, z) ? 0x4a4f5c : rough(x, y, z, K.skin);
  /** what grows from above: moss, lichen or snow. edge = height where it ends, ragged */
  const grown = (edge, base = hide) => (x, y, z, f) => f === 2 || y > edge + hash(Math.floor(x * 1.01 + 90), 3, Math.floor(z * 1.01 + 90), seed) * 3.4 - 1.7 ? rough(x, y, z, K.top) : base(x, y, z, f);
  const belly = (x, y, z, f) => f === 4 && Math.abs(x) < 4.6 && y < 8 ? rough(x, y, z, K.belly) : hide(x, y, z, f);
  const strand = (x, y, z) => pick(K.hair, hash(Math.floor(x + 40), Math.floor(y / 3 + 40), Math.floor(z + 40), seed + 5)), cloth = (x, y, z, f, v) => (v < .14 && hash(Math.floor(x + 9), 1, Math.floor(z + 9), seed) < .5) ? null : pick(K.cloth, hash(Math.floor(x + 40), Math.floor(y + 40), 2, seed));
  /** a fringe of hanging hair along a line */
  const fringe = (P, x0, x1, y, z, len, d = 1) => { for (let x = x0; x <= x1; x++) { const l = len * (.55 + .7 * hash(x + 30, Math.floor(z) + 30, 8, seed)); P.box(x, y - l / 2, z, 1, l, d, strand); } };
  const claw = 0xe8dcc0, horn = kind === 'frost' ? 0xcfeeff : 0xe3d3ae;

  // ---- pelvis, legs
  const hips = joint('hips', null, 0, 10, 0); hips.box(0, .6, -.2, 9.6, 5, 7.6, hide); solid('hips', 0, .6, -.2, 9.6, 5, 7.6);
  hips.box(0, 2.6, -.1, 10.6, 1.4, 8.6, pick(K.cloth, .1)); hips.box(0, -1.6, 4.4, 6, 7, .7, cloth); hips.box(0, -1.4, -4.6, 6.6, 7, .7, cloth); hips.box(3.4, .8, 4.6, 2.4, 2.8, 1.4, 0x8a6242); hips.box(3.4, 1.9, 4.8, 2.7, .8, 1.5, 0x6b4a34);
  for (const [n, s] of [['legR', -1], ['legL', 1]]) {
    const t = joint(n, J.hips, s * 3.1, -.6, .2); t.box(0, -2.4, 0, 4.6, 6, 5, hide); solid(n, 0, -2.4, 0, 4.6, 6, 5); if (kind !== 'rock') fringe(t, -2, 2, -1.8, 2.7, 3);
    const l = joint(n + '2', J[n], 0, -4.8, 0); l.box(0, -2, -.1, 4.2, 5, 4.4, hide); l.box(0, -3.9, 1, 5, 1.7, 7, hide); for (const x of [-1.7, 0, 1.7]) l.box(x, -4.05, 4.8, 1.3, 1.2, 1.2, claw); solid(n + '2', 0, -2, -.1, 4.2, 5, 4.4); solid(n + '2', 0, -3.9, 1, 5, 1.7, 7);
    if (kind === 'frost') for (const f of [-1.5, .5, 2.5]) fringe(l, -2, 2, -.4, f, 3.2, 1); if (kind === 'forest') l.box(s * 1.6, -.4, 2.2, 1.6, 1, 1, K.top[2]);
  }
  // ---- trunk
  const tr = joint('trunk', J.hips, 0, 2, 0); tr.box(0, 3.6, .7, 11, 8.6, 9, grown(11, belly)); tr.box(0, 9.6, -.3, 13, 7, 8.6, grown(9.6)); tr.box(0, 13.4, -2.2, 10, 4, 7, grown(8)); tr.box(0, 15.6, -2.6, 6.4, 1.6, 4.6, grown(8));
  solid('trunk', 0, 3.6, .7, 11, 8.6, 9); solid('trunk', 0, 9.6, -.3, 13, 7, 8.6); solid('trunk', 0, 13.7, -2.3, 9.4, 4.8, 6.6);
  tr.box(0, .9, 5.35, .9, .9, .4, 0x5a4636);   // the navel
  if (kind !== 'rock') { fringe(tr, -6, 6, 8.6, 4.3, 4); fringe(tr, -6, 6, 9, -4.9, 7); for (const s of [-1, 1]) for (let z = -3; z <= 3; z++) tr.box(s * 6.8, 6.6 - hash(z + 9, s + 4, 2, seed) * 2, z, 1, 4.6, 1, strand); }
  // a cord with bones and a found treasure
  for (let i = -4; i <= 4; i++) tr.box(i * 1.05, 8.2 - (16 - i * i) * .14, 4.75, 1, .7, .8, 0x4a3626); for (const [x, y, c] of [[-2.2, 5.2, 0xf3e6cc], [0, 4.6, kind === 'frost' ? 0x8ff8e2 : 0xf9c22b], [2.2, 5.2, 0xf3e6cc]]) tr.box(x, y, 5.3, x ? .9 : 1.8, x ? 2 : 1.8, .8, c);
  // ---- arms: long, hands almost on the ground
  for (const [n, s] of [['armR', -1], ['armL', 1]]) {
    const a = joint(n, J.trunk, s * 7.7, 11, .2); a.box(s * .4, -3, 0, 4.4, 9, 5, grown(-1.6)); solid(n, s * .4, -3, 0, 4.4, 9, 5); if (kind !== 'rock') fringe(a, s > 0 ? 0 : -2, s > 0 ? 2 : 0, -1, -2.8, 5); else a.box(s * 1.4, 1.2, 0, 4, 2.6, 5.6, grown(1, hide));
    const l = joint(n + '2', J[n], s * .4, -7, 0); l.box(0, -3.2, 0, 5, 7.4, 5.4, (x, y, z, f) => kind === 'forest' && f !== 4 && hash(Math.floor(x + 20), Math.floor(y / 2 + 20), Math.floor(z + 20), seed) < .16 ? K.top[1] : hide(x, y, z, f)); solid(n + '2', 0, -3.2, 0, 5, 7.4, 5.4); l.box(0, -1.2, 0, 5.6, 1, 6, pick(K.cloth, .9)); if (kind !== 'rock') fringe(l, -2, 2, -1.8, -3, 5);
    const h = joint(n + '3', J[n + '2'], 0, -7, 0); h.box(0, -1.4, .24, 4.6, 3.2, 5.06, (x, y, z) => rough(x, y, z, K.belly)); solid(n + '3', 0, -2, .2, 5, 5, 5.4); for (const z of [-1.7, 0, 1.7]) { h.box(s * -.3, -3.9, z, 1.5, 2.4, 1.4, hide); h.box(s * -.3, -5.2, z + .1, 1.1, .9, 1, claw); } h.box(-s * 1.6, -2.6, 2.6, 1.5, 2.4, 1.5, hide);   // three fingers and a thumb: trolls have four
  }
  // ---- head: low between the shoulders, a great nose
  const hd = joint('head', J.trunk, 0, 11.6, 4.4), top = (x, y, z, f) => f === 2 || (y > 4.6 && f !== 4) || y > 5.6 ? rough(x, y, z, K.top) : hide(x, y, z, f); hd.box(0, 1.9, 2.4, 9, 7.6, 7.4, top); solid('head', 0, 2, 2.5, 9, 7.8, 7.6);
  hd.box(0, 4.2, 6.5, 8.6, 1.5, 1.2, strand);   // the ridge; the brows on it move (below)
  const N = (x, y, z, f, v) => hash(Math.floor(x + 20), Math.floor(y + 20), Math.floor(z + 20), seed) < .14 ? hide(x, y, z, f) : K.nose; hd.box(0, 2.6, 7.4, 2.4, 3, 3, N); hd.box(0, 1, 8.6, 3.6, 3, 3.6, N); hd.box(1.4, .3, 10.2, .9, .9, .8, 0x3a2a2a); hd.box(-1.4, .3, 10.2, .9, .9, .8, 0x3a2a2a); if (R(1) < .6) hd.box(1.7, 2.6, 9.4, 1, 1, 1, hide);   // a wart
  for (const s of [-1, 1]) hd.box(s * 2.7, 2.3, 6.05, 2.6, 2.2, .8, 0x2e222f);
  if (kind !== 'rock') { for (const s of [-1, 1]) for (let z = -1; z <= 4; z++) { const l = 5 + 3 * hash(z + 9, s + 3, 5, seed); hd.box(s * 4.9, 4.6 - l / 2, z, 1, l, 1, strand); } fringe(hd, -4, 4, 5, -1.6, 8); fringe(hd, -3, 3, 6.4, 6.3, 2.2, .8); }
  // horns, ice or none
  if (kind === 'frost') for (const s of [-1, 1]) { hd.box(s * 4.6, 6.4, 2, 2.4, 2.2, 2.2, horn, { rz: -s * .7 }); hd.box(s * 6.4, 8.2, 2, 1.7, 3.6, 1.7, horn, { rz: -s * .35 }); hd.box(s * 7, 10.7, 2, 1, 2.6, 1, 0xffffff); }
  if (kind === 'rock') { for (const [x, y, z, h] of [[-2.6, 6.6, .6, 3], [.6, 7.2, 1.4, 4], [3, 6.4, .2, 2.4]]) hd.box(x, y, z, 2, h, 2, (a, b, c, f, v) => v > .7 ? 0xc8a8ff : 0x9a7bd8, { rz: x * -.08 }); }
  // jaw with an underbite
  const jw = joint('jaw', J.head, 0, -.6, 2.4); jw.box(0, -1.4, 1.1, 8, 2.2, 6.4, (x, y, z, f) => hide(x, y, z, f)); for (const s of [-1, 1]) { jw.box(s * 2.7, .4, 4.3, 1.1, 2.4, 1.1, claw); } for (const x of [-1.1, .3, 1.5]) jw.box(x, -.1, 4, .8, .9, .7, claw); if (kind !== 'rock') fringe(jw, -3, 3, -1.8, 4.5, 5, .9); else jw.box(0, -2.8, 3.6, 4, 1.6, 2, hide);
  // eyes: glow, pupil and lids are small meshes of their own
  const eye = new THREE.MeshBasicMaterial({ color: K.eye }), dark = new THREE.MeshBasicMaterial({ color: 0x241626 }), cube = new THREE.BoxGeometry(U, U, U), wet = new THREE.MeshBasicMaterial({ color: 0xffffff }), eyes = [], lids = [], lows = [], brows = []; mats.push(eye, dark, wet);
  for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(s * 2.7 * U, 2.3 * U, 6.5 * U); J.head.add(g); const w = new THREE.Mesh(cube, eye), p = new THREE.Mesh(cube, dark); w.scale.set(2, 1.7, .4); p.scale.set(.8, 1.1, .46); p.position.z = .05 * U; const h = new THREE.Mesh(cube, wet); h.scale.set(.42, .42, .5); h.visible = false; g.add(w, p, h); eyes.push({ g, w, p, h }); const l = new THREE.Group(), lp = new Part(seed); lp.box(0, -.95, 0, 2.5, 1.9, .7, (x, y, z, f) => rough(x, y, z, K.skin)); l.position.set(s * 2.7 * U, 3.3 * U, 6.75 * U); l.add(lp.mesh(mat)); J.head.add(l); lids.push(l);
    const lo = new THREE.Group(), op = new Part(seed); op.box(0, .7, 0, 2.44, 1.4, .66, (x, y, z, f) => rough(x, y, z, K.skin)); lo.position.set(s * 2.7 * U, 1.35 * U, 6.72 * U); lo.add(op.mesh(mat)); J.head.add(lo); lows.push(lo);
    const br = new THREE.Group(), bp = new Part(seed); bp.box(0, 0, 0, 3.5, 1.25, 1.1, strand); br.position.set(s * 2.4 * U, 4.6 * U, 7 * U); br.userData.y = 4.6 * U; br.userData.s = s; br.add(bp.mesh(mat)); J.head.add(br); brows.push(br); }
  // ears: large and hanging, they lag behind the head
  for (const [n, s] of [['earR', -1], ['earL', 1]]) { const e = joint(n, J.head, s * 4.6, 2.8, 1.2); e.box(s * 2.4, .1, 0, 5, 3, 1.2, hide); e.box(s * 2.4, 0, .5, 3.6, 1.8, .8, K.nose); e.box(s * 5.6, -.6, 0, 2, 1.8, 1, hide); if (R(s + 5) < .7) e.box(s * 4.4, -2, .2, .9, 1.6, .9, 0xf9c22b); }
  // ---- tail with a tuft
  let pa = J.hips; for (let i = 0; i < 5; i++) { const w = 2.2 - i * .28, t = joint('tail' + i, pa, 0, i ? 0 : .4, i ? -2.8 : -3.4); t.box(0, 0, -1.5, w, w, 3.4, hide); pa = J['tail' + i]; if (i === 4) { t.box(0, 0, -3.8, 2.2, 2.2, 2.4, strand); t.box(0, -.3, -5.4, 1.4, 1.4, 1.6, strand); } }
  // ---- what grows on the back (sways)
  const gr = joint('grow', J.trunk, 0, 16, -2.6), shroom = (P, x, y, z, k, c) => { P.box(x, y + k * .8, z, .9 * k, 1.8 * k, .9 * k, 0xf3e6cc); P.box(x, y + k * 2, z, 2.6 * k, 1.2 * k, 2.6 * k, (a, b, d, f) => hash(Math.floor(a * 2), Math.floor(b * 2), Math.floor(d * 2), seed) < .16 ? 0xffffff : c); P.box(x, y + k * 2.8, z, 1.6 * k, .8 * k, 1.6 * k, c); };
  if (kind === 'forest') {
    const birch = R(3) < .5, bark = birch ? [0xf2efe6, 0xe2ddd0, 0x4a4450, 0xf2efe6] : [0x6b4a34, 0x5a3d2b, 0x7a5a40], lf = birch ? [0x9ccf4a, 0x86bd3e, 0xb4de62] : [0x4a9a4a, 0x3d8640, 0x66b35a], leaf = (x, y, z, f) => hash(Math.floor(x * 1.3 + 60), Math.floor(y * 1.3 + 60), Math.floor(z * 1.3 + 60), seed) < .1 ? null : rough(x * 1.7, y * 1.7, z * 1.7, lf);
    gr.box(1, 3.6, 0, 1.3, 8, 1.3, (x, y) => pick(bark, hash(Math.floor(x + 9), Math.floor(y + 9), 4, seed))); gr.box(-.4, 4.4, 0, 2.6, .8, .8, bark[0], { rz: -.6 }); gr.box(1, 8, 0, 6, 3.6, 6, leaf); gr.box(1.4, 10.4, .2, 4, 2.4, 4, leaf); gr.box(-1.8, 6.2, .4, 2.6, 2, 2.6, leaf);
    solid('grow', 1, 4, 0, 1.8, 11, 1.8); shroom(tr, -4, 13, .8, 1, 0xe04a4a); shroom(tr, -5.2, 13, -1.4, .7, 0xe04a4a); shroom(tr, 4.6, 13, 1, .8, 0xd9a05a); for (const [x, z] of [[-3, 1.6], [3, 1.7], [5, -2]]) for (const r of [-.5, 0, .5]) tr.box(x + r * 1.6, 14.2, z, .5, 2.6, .5, K.top[2], { rz: -r });
  } else if (kind === 'rock') {
    const slab = (x, y, z, f) => f === 2 ? rough(x, y, z, K.top) : crack(x, y, z) ? 0x4a4f5c : rough(x * .8, y * .8, z * .8, [0x6c7280, 0x5e6472, 0x7a8090]); gr.box(-2, .4, .4, 3.4, 4.6, 2.8, slab, { rz: .18 }); gr.box(1.6, 1.2, -.4, 3, 6, 3, slab, { rz: -.14 }); gr.box(3.8, -.6, .8, 2, 3.4, 2, slab, { rz: -.4 });
    solid('grow', 1.6, 1, -.4, 3, 6, 3); solid('grow', -2, .3, .4, 3.2, 4.4, 2.8); const cr = (x, y, z, f, v) => v > .72 ? 0xe6d6ff : v > .35 ? 0xb48ef0 : 0x8a63cf; tr.box(-5, 14, -1, 1.5, 4.4, 1.5, cr, { rz: .32 }); tr.box(-6.1, 13.4, .2, 1.1, 2.8, 1.1, cr, { rz: .6 }); tr.box(5.2, 13.6, -.6, 1.4, 3.4, 1.4, cr, { rz: -.4 });
  } else {
    const ice = (x, y, z, f, v) => v > .75 ? 0xffffff : v > .35 ? 0xbfeaff : 0x8fcdf2; for (const [x, z, h, r] of [[0, 0, 7, 0], [-2.4, .6, 5, .3], [2.4, .4, 5.4, -.28], [-1, 2, 3.4, .1], [1.4, -1.8, 4, -.1]]) { gr.box(x, h / 2 - 1, z, 1.9, h, 1.9, ice, { rz: r }); gr.box(x - r * h * .55, h - .6, z, 1, 1.6, 1, 0xffffff, { rz: r }); } solid('grow', 0, 2, .2, 3.4, 6, 3); for (const x of [-5, -3, 3, 5]) tr.box(x, 4.4 - Math.abs(x) * .3, -4.8, .8, 2.6, .8, ice);
  }
  // ---- the club: a young tree, a pillar, an icicle
  const cl = joint('club', J.armR3, 0, -2.4, .6); if (kind === 'forest') { cl.box(0, 0, 5, 2.4, 2.4, 17, (x, y, z) => pick([0x6b4a34, 0x5a3d2b, 0x7a5a40, 0x4a3224], hash(Math.floor(x + 9), Math.floor(y + 9), Math.floor(z / 3 + 9), seed))); cl.box(0, 0, 13, 3.6, 3.6, 5, (x, y, z) => pick([0x7a5a40, 0x5a3d2b, K.top[1]], hash(Math.floor(x + 9), Math.floor(y + 9), Math.floor(z + 9), seed))); for (const [x, y, z, a] of [[2.4, 0, 12, .7], [-2.2, 1, 14, -.6], [0, 2.6, 10, 0]]) cl.box(x, y, z, 1, 1, 3.4, 0x5a3d2b, { ry: a, rx: x ? 0 : -.7 }); for (const [x, y] of [[-1, -1], [1.2, .6], [0, 1.6]]) cl.box(x, y, 16.6, .8, .8, 3, 0x4a3224, { ry: x * .4, rx: -y * .3 }); }
  else if (kind === 'rock') { cl.box(0, 0, 3.6, 1.8, 1.8, 13, 0x5a3d2b); cl.box(0, 0, 12, 5.4, 5, 6, hide); cl.box(0, 0, 12, 5.8, 1.2, 6.4, 0x8a6242); cl.box(0, 0, 11, 6, 5.6, 1.2, 0x8a6242); }
  else { cl.box(0, 0, 3, 2, 2, 12, (x, y, z) => rough(x, y, z, [0x9ccdf0, 0xb8e0fa, 0x86bce4])); cl.box(0, 0, 11, 3.8, 3.8, 7, (x, y, z) => rough(x, y, z, [0x9ccdf0, 0xdff4ff, 0x86bce4])); cl.box(0, 0, 15.6, 2.2, 2.2, 3, 0xffffff); }
  // ---- the weak places: something glows under the hide (crown, between the shoulders, small of the back). Only one shows at a time (troll.spot)
  const glow = new THREE.MeshBasicMaterial({ color: 0xffd34d }), core = new THREE.MeshBasicMaterial({ color: 0xffffff }), spots = [null]; mats.push(glow, core);
  for (const [n, x, y, z, rx] of [['head', 0, 6.1, 3.6, -1.57], ['trunk', 0, 11.4, -4.9, 0], ['trunk', 0, 4.63, -4.7, 0]]) { const g = new THREE.Group(); g.position.set(x * U, y * U, z * U); g.rotation.x = rx; for (const [a, b, w, h, d, m] of [[0, 0, 1.5, 3.4, 1.1, glow], [0, 0, 3.4, 1.5, 1.0, glow], [0, 0, 1.6, 1.6, 1.7, core], [-1.7, 1.7, .7, .7, .8, glow], [1.7, -1.7, .7, .7, .8, glow], [1.7, 1.7, .7, .7, .8, glow], [-1.7, -1.7, .7, .7, .8, glow]]) { const q = new THREE.Mesh(cube, m); q.position.set(a * U, b * U, 0); q.scale.set(w, h, d); g.add(q); } g.visible = false; J[n].add(g); spots.push(g); }
  // a boulder in the left hand while it throws one
  const rk = new Part(seed), rock = new THREE.Group(); rk.box(0, 0, 0, 7, 6, 6.4, (x, y, z) => rough(x, y, z, LOOK.rock.skin)); rk.box(.6, .4, -.3, 5.4, 7.2, 5, (x, y, z) => rough(x, y, z, LOOK.rock.belly), { ry: .5 }); rock.add(rk.mesh(mat)); rock.position.set(0, -6.4 * U, 1 * U); rock.visible = false; J.armL3.add(rock);
  for (const [g, p] of parts) if (p.p.length) g.add(p.mesh(mat));
  scene.add(root); root.userData.being = 5; const size = .95 + R(9) * .12; root.scale.setScalar(size); root.traverse(o => { o.userData.noTint = true; });
  // how a troll wears the clips everybody else plays: longer arms, short legs, and it stoops
  for (const n of ['armR', 'armL', 'legR', 'legL']) J[n].lower = J[n + '2'];
  const body = describe({ root, hips: J.hips, upper: J.trunk, head: J.head, armR: J.armR, armL: J.armL, legR: J.legR, legL: J.legL, H: 9.4 * U, lift: .6 * U, arm: [7 * U, 9 * U], leg: [4.8 * U, 4.7 * U], trunk: 11.6 * U, half: 2.4 * U, skull: 3.6 * U, px: .95 * U, rest: { ux: .3, nx: -.24, arm: -.32, out: .1, elbow: -.24 } });
  const grey = new THREE.Color();
  /** shows a face: n = the numbers of a Feel (client/render/models/face.js), lid = how far the eyes are closed */
  function face(n, lid) {
    const big = 1 + .28 * Math.max(0, -n.lid); lids.forEach((l, i) => { l.scale.y = Math.max(.1, lid); l.rotation.z = (i ? 1 : -1) * n.slant * .3 * (1 - lid * .6); }); for (const l of lows) l.scale.y = Math.max(.05, n.low * .9); for (const x of brows) { x.position.y = x.userData.y + (n.brow * .75 - .1 * n.tilt) * U; x.rotation.z = x.userData.s * n.tilt * .34; } for (const x of eyes) { x.w.scale.y = 1.7 * big; x.p.scale.set(.8 * n.pupil, 1.1 * n.pupil, .46); x.p.position.x = n.gx * .52 * U; x.p.position.y = n.gy * .32 * U; x.h.visible = n.shine > .5; x.h.position.set(x.p.position.x + .16 * U, x.p.position.y + .1 * U, .09 * U); }
  }
  return { root, J, body, face, solids, spots, glow, rock, line, eyes, lids, lows, brows, kind, size, stone, top: K.top, chips: K.skin, tint(c) { mat.color.copy(c); const d = 1 - stone.value; eye.color.set(K.eye).lerp(grey.setRGB(.25 * c.r, .26 * c.g, .29 * c.b), 1 - d); }, dispose() { scene.remove(root); root.traverse(o => o.isMesh && o.geometry.dispose()); mats.forEach(m => m.dispose()); } };
}
/** v.want: how fast it goes, a moment ahead of v.sp, so that it leans into a start. Smoothed twice: positions come 20 times a second, so the speed measured from frame to frame (sp) jumps up and down, and whatever follows it trembles */
export function ahead(v, sp, dt) { const w = Math.min(1, dt * 14); v.quick += (sp - v.quick) * w; v.want += (v.quick - v.want) * w; }
/** a boulder on its own (in flight) */
export function boulder(look) { const p = new Part(look + 3), L = LOOK.rock, f = l => (x, y, z) => pick(l, hash(Math.floor(x + 40), Math.floor(y + 40), Math.floor(z + 40), look)); p.box(0, 0, 0, 7, 6, 6.4, f(L.skin)); p.box(.6, .4, -.3, 5.4, 7.2, 5, f(L.belly), { ry: .5 }); const m = p.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })), g = new THREE.Group(); g.add(m); g.userData.free = () => { m.geometry.dispose(); m.material.dispose(); }; return g; }
