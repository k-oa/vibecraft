// Models of things that turn (game/rotation): the water wheel and its shaft, axle along +y, 1 = one block. Geometry with vertex colours (planks, dark rims, iron hub).
import { THREE } from '../../lib/three.js';
const PLANK = [0xe2ab72, 0xcf9362, 0xd89f69, 0xc88a5a], DARK = 0x8a5a44, RIM = 0xa86e4c, IRON = 0x8b93b8;
/** boxes -> one geometry. box: [w, h, d, x, y, z, turn around the axle, colour] */
function build(list) {
  const pos = [], col = [], c = new THREE.Color(), M = new THREE.Matrix4(), v = new THREE.Vector3(), n = new THREE.Vector3(), SUN = new THREE.Vector3(.35, .8, .5).normalize();
  for (const [w, h, d, x, y, z, a, color] of list) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), P = g.attributes.position, N = g.attributes.normal; M.makeRotationY(a); c.set(color);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).add(n.set(x, y, z)).applyMatrix4(M); pos.push(v.x, v.y, v.z); n.fromBufferAttribute(N, i); const k = .8 + .2 * Math.abs(n.y) - .12 * Math.abs(n.x) + 0 * SUN.x; col.push(c.r * k, c.g * k, c.b * k); }
    g.dispose();
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere(); return g;
}
export const WHEEL_R = 1.42;
export function shaftGeometry() { return build([[.34, 1, .34, 0, 0, 0, 0, 0xcf9362], [.38, .12, .38, 0, -.42, 0, 0, IRON], [.38, .12, .38, 0, .42, 0, 0, IRON]]); }
export function wheelGeometry() {
  const l = [[.36, 1, .36, 0, 0, 0, 0, 0xcf9362], [.56, .86, .56, 0, 0, 0, Math.PI / 8, IRON], [.5, .92, .5, 0, 0, 0, Math.PI / 8 + .3, 0x6c7398]], N = 8, R = 1.13, side = 2 * R * Math.tan(Math.PI / N);
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2;
    for (const y of [-.33, .33]) { l.push([.13, .1 + (i & 1) * .012, side + .06, R, y, 0, a, i & 1 ? RIM : DARK]); l.push([R - .1, .09 + (i & 1) * .01, .12, R / 2 + .05, y * .98, 0, a + Math.PI / N, PLANK[i & 3]]); }   // two rims, spokes
    l.push([WHEEL_R - .86, .8, .09, (WHEEL_R + .86) / 2, 0, 0, a + Math.PI / N, PLANK[(i + 1) & 3]]); l.push([.07, .83, .13, WHEEL_R - .02, 0, 0, a + Math.PI / N, DARK]);   // paddle with a dark edge
  }
  return build(l);
}
