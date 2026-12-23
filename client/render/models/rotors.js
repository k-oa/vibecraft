// Models of things that turn (game/rotation): shaft, water wheel, cog, large cog, gearbox (an open frame and four times `gear`); the axle along +y, 1 = one block, with teeth at angle 0 and every 360 / teeth degrees
// (that is what shared/world/rotors.js counts on). Boxes with the game's own block textures, 16 pixels to a block, shaded by vertex colours.
import { THREE } from '../../lib/three.js';
import { TEETH, TOUCH, axleAt } from '../../../shared/world/rotors.js';
const PLANK = 'oak_planks', DARK = 'spruce_planks', IRON = 'iron', LOG = 'beam', TAU = Math.PI * 2;
/** boxes -> one geometry. box: [w, h, d, x, y, z, turn around the axle, tile, tint = 1] */
function build(list, tiles) {
  const pos = [], col = [], uvs = [], M = new THREE.Matrix4(), v = new THREE.Vector3(), n = new THREE.Vector3(), NT = tiles.length;
  list.forEach(([w, h, d, x, y, z, a, tile, tint = 1], b) => {
    const g = new THREE.BoxGeometry(w, h, d), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index.array, t = tiles.indexOf(tile); M.makeRotationY(a);
    for (const i of I) {
      const f = i >> 2, [su, sv] = f < 2 ? [d, h] : f < 4 ? [w, d] : [w, h], turn = sv > su, [lu, lv] = (turn ? [sv, su] : [su, sv]).map(s => Math.min(1, s)), o = (b * 5 % 16) / 16 * (1 - lv);   // boards run along the longer side; every piece shows another strip
      let p = U.getX(i), q = U.getY(i); if (turn) [p, q] = [q, p]; uvs.push((t + .002 + (.5 + (p - .5) * lu) * .996) / NT, .004 + (o + q * lv) * .992);
      v.fromBufferAttribute(P, i).add(n.set(x, y, z)).applyMatrix4(M); pos.push(v.x, v.y, v.z); n.fromBufferAttribute(N, i); const k = tint * (.82 + .18 * Math.abs(n.y) - .16 * Math.abs(n.x)); col.push(k, k, k);
    }
    g.dispose();
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.computeBoundingSphere(); return g;
}
export const WHEEL_R = 1.42;
const axle = () => [[.34, 1, .34, 0, 0, 0, 0, LOG], [.38, .1, .38, 0, -.44, 0, 0, IRON, .75], [.38, .1, .38, 0, .44, 0, 0, IRON, .75]];
/** an iron hub of eight sides */
const hub = (r, h) => [0, 1].map(i => [r * 2, h + i * .012, r * 2, 0, 0, 0, i * Math.PI / 4, IRON, .72 + i * .1]);
function cog(teeth) {
  const big = teeth === TEETH.large_cog, l = [...axle(), ...hub(big ? .3 : .24, big ? .5 : .46)], tip = big ? 1.05 : .57, root = big ? .86 : .42, step = TAU / teeth;
  if (big) {
    for (let i = 0; i < 4; i++) l.push([1.5, .2 + i * .01, .17, 0, 0, 0, i * Math.PI / 4 + step / 2, PLANK, .95]);                                                    // spokes from rim to rim
    for (let i = 0; i < teeth; i++) l.push([.24, .36 + (i & 1) * .012, 2 * root * Math.tan(step / 2) + .012, root - .12, 0, 0, i * step + step / 2, DARK, i & 1 ? 1.15 : 1.25]);   // the rim
  } else for (let i = 0; i < 4; i++) l.push([root * 2, .34 + i * .012, 2 * root * Math.tan(step / 2), 0, 0, 0, i * step + step / 2, i & 1 ? PLANK : DARK, i & 1 ? 1 : 1.25]);   // a disc of eight sides
  for (let i = 0; i < teeth; i++) { const a = i * step, w = tip - root + .06, x = tip - w / 2; l.push([w, .3 + (i & 1) * .008, .18, x, 0, 0, a, PLANK, 1.05], [.05, .315 + (i & 1) * .008, .13, tip - .005, 0, 0, a, DARK, .95]); }   // teeth with a dark, narrower tip
  return l;
}
function wheel() {
  const N = 8, R = 1.13, side = 2 * R * Math.tan(Math.PI / N), l = [...axle(), ...hub(.28, .86)];
  for (let i = 0; i < N; i++) {
    const a = i / N * TAU;
    for (const y of [-.33, .33]) { l.push([.13, .1 + (i & 1) * .012, side + .06, R, y, 0, a, DARK, i & 1 ? 1.15 : 1.3]); l.push([R - .1, .09 + (i & 1) * .01, .12, R / 2 + .05, y * .98, 0, a + Math.PI / N, PLANK, .9]); }   // two rims, spokes
    l.push([WHEEL_R - .86, .8, .09, (WHEEL_R + .86) / 2, 0, 0, a + Math.PI / N, PLANK, 1.05]); l.push([.07, .83, .13, WHEEL_R - .02, 0, 0, a + Math.PI / N, DARK]);   // paddle with a dark edge
  }
  return l;
}
/** gearbox: a dark frame open on all sides, corners bound in iron, a plank across each of the four sides an axle comes out of. The ring lies across y */
function frame() {
  const l = [], S = [-1, 1], BAR = 'darkoak_planks';
  for (const a of S) for (const b of S) {
    l.push([.1, .8, .1, a * .435, 0, b * .435, 0, BAR, 1], [.76, .09, .09, 0, a * .435, b * .435, 0, BAR, 1.25], [.09, .088, .76, a * .435, b * .435, 0, 0, BAR, 1.25]);
    for (const c of S) l.push([.14, .14, .14, a * .425, c * .425, b * .425, 0, IRON, .75]);
  }
  for (const a of S) l.push([.05, .13, .78, a * .44, 0, 0, 0, BAR, 1.1], [.78, .13, .05, 0, 0, a * .44, 0, BAR, 1.1]);
  return l;
}
/** one of its four cogs with its axle, which comes out at y = .5; the teeth reach as far across as the next cog is deep, so each bites into its neighbours */
function gear() {
  const n = TEETH.cog, step = TAU / n, at = .29, root = .245, l = [[.24, .3, .24, 0, .35, 0, 0, LOG, 1.05], [.28, .05, .28, 0, .474, 0, 0, IRON, .75], [.17, .04, .17, 0, .19, 0, 0, IRON, .95]];
  for (let i = 0; i < 4; i++) l.push([root * 2, .1 + i * .004, 2 * root * Math.tan(step / 2), 0, at, 0, i * step + step / 2, DARK, i & 1 ? 1.1 : 1.2]);
  for (let i = 0; i < n; i++) l.push([.16, .115 + (i & 1) * .004, .095, .285, at, 0, i * step, PLANK, 1.35], [.02, .1, .07, .365, at, 0, i * step, PLANK, 1.1]);
  return l;
}
const MAKE = { gearbox: frame, gear,  shaft: axle, wheel, cog: () => cog(TEETH.cog), large_cog: () => cog(TEETH.large_cog) }, made = new Map();
/** kind = "rotor" in blocks.json; atlas: the block textures (its canvasTex goes on it). Shared: do not dispose */
export function rotorGeometry(kind, atlas) { if (!made.has(kind)) made.set(kind, build(MAKE[kind](), atlas.names)); return made.get(kind); }
const Y = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3(), Q = new THREE.Quaternion();
/** the four cogs of a gearbox that lies along `axis`: how each one stands (their model's axle is +y) and how it turns for the gearbox's angle a: angle = s * a + f, around the axle seen from outside */
export const GEARS = [0, 1, 2].map(axis => TOUCH.map(d => { const p = axleAt('gearbox', axis, d), way = d[0] + d[1] + d[2]; return p && { q: new THREE.Quaternion().setFromUnitVectors(Y, D.set(...d)), s: way * p.s, f: way * p.f }; }).filter(Boolean));
/** a whole rotor that does not turn, for the hand, icons and what flies to its place; as in the world for an axis state */
export function rotorModel(kind, atlas, axis = 0) {
  const g = new THREE.Group(), m = rotorMaterial(atlas), add = (k, q) => { const o = new THREE.Mesh(rotorGeometry(k, atlas), m); o.quaternion.copy(q); g.add(o); return o; };
  add(kind, Q.setFromUnitVectors(Y, D.set(axis === 1 ? 1 : 0, axis === 0 ? 1 : 0, axis === 2 ? 1 : 0))); if (kind === 'gearbox') for (const c of GEARS[axis]) add('gear', c.q).rotateY(c.f); return g;
}
export const rotorMaterial = atlas => new THREE.MeshBasicMaterial({ map: atlas.canvasTex, vertexColors: true });
export const ROTOR_R = { shaft: .5, wheel: WHEEL_R, cog: .57, large_cog: 1.05, gearbox: .5 };
