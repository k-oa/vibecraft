// Models of things that turn (vanilla/rotation): shaft, water wheel, cog, large cog, gearbox (a box, two times `gear`, two times `stub`); the axle along +y, 1 = one block, with teeth at angle 0 and every 360 / teeth degrees
// (that is what shared/world/rotors.js counts on). Boxes with the game's own block textures, 16 pixels to a block, shaded by vertex colours.
import { THREE } from '../../lib/three.js';
import { TEETH, TOUCH, AXLE, axleAt, boxSides } from '../../../shared/world/rotors.js';
import { RADIUS, partOf, lineDir } from '../../../shared/world/belts.js';
const PLANK = 'oak_planks', DARK = 'spruce_planks', BAR = 'darkoak_planks', IRON = 'iron', LOG = 'beam', TAU = Math.PI * 2;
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
const DECK = .36;   // how far the solid part of a gearbox reaches on the sides where its cogs are: they lie on it and still end within the block
/** gearbox: a solid box with iron corners. Its ring lies across y; cogs lie on it at +x and +z (`gear`), at -x and -z an axle comes out (`stub`) */
function box() {
  const S = [-1, 1], l = [[.8, .93, .8, -.07, 0, -.07, 0, DARK, 1]], lo = -.49, hi = DECK, B = .11, e = [lo + B / 2, hi - B / 2], m = (lo + hi) / 2, L = hi - lo - B, h = .49 - B / 2;
  for (const x of e) for (const z of e) { l.push([B, .84, B, x, 0, z, 0, BAR, 1.15]); for (const s of S) l.push([.15, .15, .15, x + (x < 0 ? .015 : -.015), s * (h - .015), z + (z < 0 ? .015 : -.015), 0, IRON, .75]); }
  for (const s of S) for (const v of e) l.push([L, B - .01, B - .01, m, s * h, v, 0, BAR, 1.35], [B - .012, B - .012, L, v, s * h, m, 0, BAR, 1.35]);
  l.push([.04, .44, .44, -.465, 0, 0, 0, IRON, .7], [.44, .44, .04, 0, 0, -.465, 0, IRON, .7]);   // bearings
  return l;
}
/** a cog on a side of a gearbox, with its axle, which ends at y = .5. Its teeth reach over the edge of the box as far as the next cog is thick, so the two bite into each other there */
function gear() {
  const n = TEETH.cog, step = TAU / n, at = (DECK + .49) / 2, T = .1, root = DECK, l = [[.3, .16, .3, 0, .42, 0, 0, LOG], ...hub(.21, T + .012).map(q => { q[4] = at; return q; })];
  for (let i = 0; i < 4; i++) l.push([root * 2, T - .02 + i * .004, 2 * root * Math.tan(step / 2), 0, at, 0, i * step + step / 2, PLANK, .86 + (i & 1) * .06]);
  for (let i = 0; i < n; i++) l.push([.19, T + (i & 1) * .004, .15, .395, at, 0, i * step, PLANK, 1.2], [.02, T - .012 + (i & 1) * .004, .11, .488, at, 0, i * step, DARK, .95]);
  return l;
}
const stub = () => [[.3, .1, .3, 0, .45, 0, 0, LOG], [.34, .03, .34, 0, .475, 0, 0, IRON, .95]];
// belts: the axle is +y, x = the way the belt runs, z = away from it. Eight ribs, four to a block (six to a block at 45 degrees), run round it; each model has as many as fit and is moved by
// less than the gap between two
const W = .875, SKIN = .05, SLOPE = Math.SQRT2;
/** the two strips of a cell in the middle; half: up to the axle, and round it */
const strip = (l, half = false) => {
  const out = [-1, 1].map(s => [half ? l / 2 : l, W, SKIN, half ? -l / 4 : 0, 0, s * (RADIUS - SKIN / 2), 0, 'belt', s > 0 ? 1.1 : .9]), n = 10, step = Math.PI / n;
  if (half) for (let i = 0; i < n; i++) { const a = (i + .5) * step; out.push([2 * RADIUS * Math.tan(step / 2) + .004, W - (i & 1) * .004, SKIN, 0, 0, RADIUS - SKIN / 2, a, 'belt', 1]); } return out;
};
const ribs = (n, gap) => Array.from({ length: n }, (_, i) => [.06, W + .02, .035, i * gap, 0, RADIUS, 0, 'belt', 1.7]);
const roundRibs = () => Array.from({ length: 4 }, (_, i) => [.06, W + .02, .035, 0, 0, RADIUS, i * Math.PI / 4, 'belt', 1.7]);
const drum = () => [...axle(), ...[0, 1, 2, 3].map(i => [.5, .8 + i * .004, .207, 0, 0, 0, i * Math.PI / 4, i & 1 ? PLANK : DARK, i & 1 ? 1 : 1.25])];
export const RIBS = { flat: [.25, 4], slope: [SLOPE / 6, 6] };   // [gap, how many to a cell]
/** hand crank: a foot on the block, an arm on the axle, a handle to hold. y = away from the block */
const foot = () => [[.42, .1, .42, 0, -.45, 0, 0, DARK, 1.1], [.3, .06, .3, 0, -.38, 0, 0, IRON, .75]];
const crank = () => [[.17, .5, .17, 0, -.2, 0, 0, LOG], [.26, .13, .26, 0, .06, 0, 0, IRON, .85], [.56, .1, .16, .22, .062, 0, 0, PLANK, 1.1], [.18, .13, .2, .44, .064, 0, 0, IRON, .75], [.11, .34, .11, .44, .28, 0, 0, DARK, 1.35], [.14, .05, .14, .44, .45, 0, 0, PLANK, 1.2]];
/** windmill: its two ends, which stand, with iron round the axle; between them `sails`: the four sides that turn, each a frame of dark beams with boards and iron corners where blocks are attached */
const mill = () => [-1, 1].flatMap(s => { const y = s * .435, B = .12, e = .43 - B / 2; return [[.84, .1, .84, 0, y, 0, 0, DARK, 1.05], ...[-e, e].flatMap(v => [[.86, .125, B, 0, y, v, 0, BAR, 1.3], [B, .121, .86 - 2 * B, v, y, 0, 0, BAR, 1.3]]), ...[-1, 1].flatMap(i => [-1, 1].map(j => [.16, .13, .16, i * (e - .015), y, j * (e - .015), 0, IRON, .75])), ...hub(.25, .112).map(q => { q[4] = y; return q; })]; });
const sails = () => { const l = [[.86, .7, .86, 0, 0, 0, 0, PLANK, 1.1]], H = .73, B = .12, r = .485; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; l.push([B, H, B, r - B / 2, 0, r - B / 2, a, DARK, 1.35]); for (const s of [-1, 1]) l.push([.05, B - .01, 2 * r - 2 * B, r - .03, s * (H / 2 - B / 2 - .003), 0, a, DARK, 1.35]); l.push([.03, .2, .2, .452, 0, 0, a, IRON, .8]); } return l; };
/** lever: a foot with two iron contacts and an arm that swings (its own origin is the joint, LEVER.joint above the foot's middle); button: a plate and a cap. They sit on -y; x = the way the arm swings */
const lever = () => [[.5, .12, .36, 0, -.44, 0, 0, DARK, 1.25], [.16, .1, .22, 0, -.35, 0, 0, IRON, .8], [.09, .06, .24, .18, -.36, 0, 0, IRON, 1.05], [.09, .061, .24, -.18, -.36, 0, 0, IRON, 1.05]];
const arm = () => [[.09, .34, .09, 0, .16, 0, 0, IRON, .7], [.15, .24, .15, 0, .42, 0, 0, 'terracotta_red', 1.25], [.11, .04, .11, 0, .55, 0, 0, LOG, 1.1]];
const plate = () => [[.5, .09, .4, 0, -.455, 0, 0, DARK, 1.25], [.36, .04, .28, 0, -.4, 0, 0, IRON, .75]], cap = () => [[.28, .16, .2, 0, -.33, 0, 0, 'terracotta_red', 1.25]];
export const LEVER = { joint: -.36, tilt: .62, press: .1 };
/** how a switch lies: its foot on the block it sits on; the way a lever swings: up and down on a wall */
export function switchPose(state) { const f = (state & 7) % 6, n = new THREE.Vector3(), s = new THREE.Vector3(0, 1, 0); n.setComponent(f >> 1, f & 1 ? -1 : 1); if (f >> 1 === 1) s.set(state & 16 ? 1 : 0, 0, state & 16 ? 0 : 1); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(s, n, new THREE.Vector3().crossVectors(s, n))); }
export function switchModel(atlas, kind) { const g = new THREE.Group(), m = rotorMaterial(atlas), a = new THREE.Mesh(rotorGeometry(kind === 'lever' ? 'arm' : 'cap', atlas), m); g.add(new THREE.Mesh(rotorGeometry(kind === 'lever' ? 'lever' : 'plate', atlas), m), a); if (kind === 'lever') { a.position.y = LEVER.joint; a.rotation.z = -LEVER.tilt; } g.children.forEach(o => { o.position.y += .25; }); const h = new THREE.Group(); h.add(g); return h; }
const MAKE = { lever, arm, plate, cap, windmill: mill, sails, strip: () => strip(1), strip_end: () => strip(1, true), slope: () => strip(SLOPE), slope_end: () => strip(SLOPE, true), ribs4: () => ribs(4, .25), ribs2: () => ribs(2, .25), ribs6: () => ribs(6, SLOPE / 6), ribs3: () => ribs(3, SLOPE / 6), ribs_round: roundRibs, drum, foot, crank, gearbox: box, gear, stub, shaft: axle, wheel, cog: () => cog(TEETH.cog), large_cog: () => cog(TEETH.large_cog) }, made = new Map();
/** kind = "rotor" in blocks.json; atlas: the block textures (its canvasTex goes on it). Shared: do not dispose */
export function rotorGeometry(kind, atlas) { if (!made.has(kind)) made.set(kind, build(MAKE[kind](), atlas.names)); return made.get(kind); }
const Y = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3();
/** a gearbox by its state: {q: how the box stands, parts: its four axles [{kind: gear or stub, q: how it stands (its model's axle is +y), s, f: it turns by s * a + f around the axle seen
 *  from outside for the gearbox's angle a}]} */
export const BOXES = Array.from({ length: 12 }, (_, state) => {
  const [p, r] = boxSides(state), X = new THREE.Vector3(...p), Z = new THREE.Vector3(...r), M = new THREE.Matrix4().makeBasis(X, new THREE.Vector3().crossVectors(Z, X), Z), same = (a, b) => a.every((v, i) => v === b[i]);
  return { q: new THREE.Quaternion().setFromRotationMatrix(M), parts: TOUCH.map(d => { const a = axleAt('gearbox', state % 3, d), way = d[0] + d[1] + d[2]; return a && { kind: same(d, p) || same(d, r) ? 'gear' : 'stub', q: new THREE.Quaternion().setFromUnitVectors(Y, D.set(...d)), s: way * a.s, f: way * a.f }; }).filter(Boolean) };
});
/** a whole gearbox that does not turn, for the hand and what flies to its place */
export function gearboxModel(atlas, state = 0) {
  const g = new THREE.Group(), m = rotorMaterial(atlas), B = BOXES[state], add = (k, q) => { const o = new THREE.Mesh(rotorGeometry(k, atlas), m); o.quaternion.copy(q); g.add(o); return o; };
  add('gearbox', B.q); for (const c of B.parts) add(c.kind, c.q).rotateY(c.f); return g;
}
/** how a cell of a belt lies: {q, slope, part}; x of its model = the way it runs, y = its axle */
export const BELTS = Array.from({ length: 48 }, (_, st) => { const X = new THREE.Vector3(...lineDir(st)).normalize(), A = new THREE.Vector3(...AXLE[st].a), Z = new THREE.Vector3().crossVectors(X, A); return { q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, A, Z)), slope: Math.abs(X.x * X.y * X.z) + Math.abs(X.x * X.y) + Math.abs(X.y * X.z) + Math.abs(X.x * X.z) > .1, part: partOf(st) }; });
/** how a hand crank stands, by its state; s: it turns by s * angle around its model's axle */
export const CRANKS = Array.from({ length: 6 }, (_, st) => ({ q: new THREE.Quaternion().setFromUnitVectors(Y, D.set(...AXLE[st].a).multiplyScalar(st > 2 ? -1 : 1)), s: st > 2 ? -1 : 1 }));
export function crankModel(atlas, state = 0) { const g = new THREE.Group(), m = rotorMaterial(atlas); for (const k of ['foot', 'crank']) { const o = new THREE.Mesh(rotorGeometry(k, atlas), m); o.quaternion.copy(CRANKS[state].q); g.add(o); } return g; }
export const rotorMaterial = atlas => new THREE.MeshBasicMaterial({ map: atlas.canvasTex, vertexColors: true });
export const ROTOR_R = { shaft: .5, wheel: WHEEL_R, cog: .57, large_cog: 1.05, gearbox: .5, windmill: .5 };
export const TILT = .3;   // the four sides of a windmill without blocks stand a little askew: they are what turns
export function windmillModel(atlas) { const g = new THREE.Group(), m = rotorMaterial(atlas); for (const k of ['windmill', 'shaft', 'sails']) { const o = new THREE.Mesh(rotorGeometry(k, atlas), m); if (k === 'sails') o.rotation.y = TILT; g.add(o); } g.rotation.x = Math.PI / 2; const h = new THREE.Group(); h.add(g); return h; }
