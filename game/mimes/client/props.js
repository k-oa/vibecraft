// The things that are not there. A mime's props are thin outlines of light, like the frame of its glass: they flash up at the moment something happens to them (the umbrella opens, the
// door slams) and otherwise there is hardly anything to see. The clips (client/anim/clips/mime.js) say what is in play: p.prop(name, {x, y, z, rx, ry, rz, s, a, ...}); a = how bright.
//   Stage   where an act takes place, with its things
import { THREE } from '../../../client/lib/three.js';
import { BED, SEAT } from '../../../client/anim/clips/mime.js';
import { rig as shape, BAL } from '../../critters/models.js';
import { PETS, FLOOR, PROP } from '../shared.js';
const geos = {}, COL = 0xeaf6ff, T = .026, V3 = THREE.Vector3, Y = new V3(0, 0, 1), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), A = new V3(), B = new V3(), one = new V3(1, 1, 1);
const S = Math.sin, C = Math.cos;
/** coloured boxes [x, y, z, w, h, d, colour] in pixels, see-through like the animals (critters/client.js `rubber`): these things are real. One mesh a box, so that three.js draws the far ones first */
const CUBE = new THREE.BoxGeometry(1, 1, 1), RUBBER = new Map(), rubber = c => { let m = RUBBER.get(c); if (!m) RUBBER.set(c, m = new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: .72, depthWrite: false })); return m; };
function solid(list) { const g = new THREE.Group(); for (const b of list) { const m = new THREE.Mesh(CUBE, rubber(b[6])); m.position.set(b[0] / 16, b[1] / 16, b[2] / 16); m.scale.set(b[3] / 16, b[4] / 16, b[5] / 16); m.renderOrder = 66; m.userData.noTint = true; m.frustumCulled = false; g.add(m); } return g; }
/** bars [x0, y0, z0, x1, y1, z1] as one geometry of thin square rods */
function rods(name, list, t = T) {
  if (geos[name]) return geos[name]; const pos = [], idx = []; for (const l of list) { A.set(l[0], l[1], l[2]); B.set(l[3], l[4], l[5]); const g = new THREE.BoxGeometry(t, t, A.distanceTo(B) + t); Q.setFromUnitVectors(Y, B.clone().sub(A).normalize()); g.applyMatrix4(M.compose(A.clone().add(B).multiplyScalar(.5), Q, one)); const b = pos.length / 3; pos.push(...g.attributes.position.array); for (const i of g.index.array) idx.push(i + b); g.dispose(); }
  const G = geos[name] = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setIndex(idx); return G;
}
/** the twelve edges of a box: middle, size */
const crate = (x, y, z, w, h, d) => { const L = []; for (const a of [-.5, .5]) for (const b of [-.5, .5]) L.push([x - w / 2, y + a * h, z + b * d, x + w / 2, y + a * h, z + b * d], [x + a * w, y - h / 2, z + b * d, x + a * w, y + h / 2, z + b * d], [x + a * w, y + b * h, z - d / 2, x + a * w, y + b * h, z + d / 2]); return L; };
const ring = (r, n, f) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832; return [...f(C(a) * r, S(a) * r), ...f(C(b) * r, S(b) * r)]; });
const flat = y => (a, b) => [a, y, b];
const MAKE = {
  // the two that are really there: a long balloon (from the mouth along +z) and the animal it becomes
  sausage() { const g = new THREE.Group(), all = []; g.solid = true; g.set = o => { let m = all[o.colour]; if (!m) { const c = BAL[o.colour]; m = all[o.colour] = solid([[0, 0, 8, 2.4, 2.4, 16, c], [.6, 1.25, 8, .5, .12, 9, 0xffffff]]); g.add(m); } for (const x of all) if (x) x.visible = x === m; m.scale.set(o.fat, o.fat, o.len); }; return g; },
  pet() { const g = new THREE.Group(), all = new Map(); g.solid = true; g.set = o => { const k = o.kind * 8 + o.colour; let m = all.get(k); if (!m) { m = solid(shape(PETS[o.kind], o.colour).flatMap(p => p.b.map(b => [b[0] + p.at[0], b[1] + p.at[1], b[2] + p.at[2], ...b.slice(3)]))); all.set(k, m); g.add(m); } for (const x of all.values()) x.visible = x === m; }; return g; },
  // origin: the grip. open: 0 rolled up .. 1; flip: turned inside out by the wind
  umbrella(mat) { const g = new THREE.Group(), top = new THREE.Mesh(rods('dome', [...ring(.8, 8, flat(-.34)), ...ring(.46, 8, flat(-.1)), ...ring(1, 8, (a, b) => [0, 0, 0]).flatMap((_, i) => { const a = i / 8 * 6.2832; return [[0, 0, 0, C(a) * .46, -.1, S(a) * .46], [C(a) * .46, -.1, S(a) * .46, C(a) * .8, -.34, S(a) * .8]]; })]), mat); top.position.y = 1.02; g.add(new THREE.Mesh(rods('stick', [[0, -.2, 0, 0, 1.12, 0], [0, -.2, 0, 0, -.26, .06], [0, -.26, .06, 0, -.2, .12]]), mat), top); g.set = o => { const k = o.open ?? 1, r = .1 + .9 * k; top.scale.set(r, (1 + (1 - k) * 1.5) * (o.flip ? 1 - 1.9 * o.flip : 1), r); top.rotation.y = o.turn || 0; }; return g; },
  balloon(mat) { const g = new THREE.Group(), b = new THREE.Mesh(rods('ball', [...ring(1, 12, flat(0)), ...ring(1, 12, (a, b) => [a, b, 0]), ...ring(1, 12, (a, b) => [0, a, b]), [0, -1, 0, .12, -1.2, 0], [0, -1, 0, -.12, -1.2, 0]], .06), mat); g.add(b); g.set = o => b.scale.set(o.r, o.r * 1.12, o.r); return g; },
  // from a to b (points), a little slack
  rope(mat) { const g = new THREE.Group(), n = 10, L = Array.from({ length: n }, () => { const m = new THREE.Mesh(rods('bit', [[0, 0, -.44, 0, 0, .44]], .034), mat); g.add(m); return m; }); g.set = o => { const [a, b] = [o.from, o.to], sag = o.sag || 0; L.forEach((m, i) => { const p = u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - S(u * 3.1416) * sag + (o.wave ? S(u * 9 + o.wave) * .05 : 0), a[2] + (b[2] - a[2]) * u]; A.set(...p(i / n)); B.set(...p((i + 1) / n)); m.position.copy(A).add(B).multiplyScalar(.5); m.scale.set(1, 1, Math.max(.01, A.distanceTo(B))); m.quaternion.setFromUnitVectors(Y, B.sub(A).normalize()); }); }; return g; },
  ladder: mat => new THREE.Mesh(rods('ladder', [[-.22, 0, 0, -.22, 3.5, 0], [.22, 0, 0, .22, 3.5, 0], ...Array.from({ length: 9 }, (_, i) => [-.22, .3 + i * .38, 0, .22, .3 + i * .38, 0])]), mat),
  // origin: on the floor in the middle of the doorway. open: radians the leaf has turned away (+z)
  door(mat) { const g = new THREE.Group(), leaf = new THREE.Group(); leaf.position.x = .55; leaf.add(new THREE.Mesh(rods('leaf', [...crate(-.55, 1.05, 0, 1.06, 2.06, .07), ...crate(-.55, 1.52, 0, .7, .7, .03), ...crate(-.55, .55, 0, .7, .7, .03), ...crate(-.98, 1.02, 0, .09, .09, .2)]), mat)); g.add(new THREE.Mesh(rods('frame', [[-.62, 0, 0, -.62, 2.2, 0], [.62, 0, 0, .62, 2.2, 0], [-.62, 2.2, 0, .62, 2.2, 0]], .05), mat), leaf); g.set = o => { leaf.rotation.y = -(o.open || 0); }; return g; },
  bar: mat => new THREE.Mesh(rods('barbell', [[-.85, 0, 0, .85, 0, 0], ...[-.72, -.64, .64, .72].flatMap(x => ring(Math.abs(x) > .7 ? .24 : .32, 10, (a, b) => [x, a, b]))], .034), mat),
  chair: mat => new THREE.Mesh(rods('chair', [...crate(0, SEAT - .03, 0, .5, .06, .46), [-.23, SEAT, -.22, -.23, .95, -.27], [.23, SEAT, -.22, .23, .95, -.27], [-.23, .95, -.27, .23, .95, -.27], [-.23, .7, -.25, .23, .7, -.25], ...[[-.22, -.2], [.22, -.2], [-.22, .2], [.22, .2]].map(([x, z]) => [x, 0, z, x, SEAT - .06, z])]), mat),
  cup: mat => new THREE.Mesh(rods('cup', [...crate(0, .04, 0, .1, .09, .1), [.05, .06, 0, .09, .06, 0], [.09, .06, 0, .09, .02, 0], [.09, .02, 0, .05, .02, 0]], .018), mat),
  saucer: mat => new THREE.Mesh(rods('saucer', ring(.11, 8, flat(0)), .018), mat),
  pot: mat => new THREE.Mesh(rods('pot', [...crate(0, 0, 0, .2, .18, .18), [0, 0, .09, 0, .1, .22], [0, .06, -.09, 0, .06, -.18], [0, .06, -.18, 0, -.05, -.18], [0, -.05, -.18, 0, -.05, -.09]], .02), mat),
  mallet: mat => new THREE.Mesh(rods('mallet', [[0, -.1, 0, 0, .95, 0], ...crate(0, 1.08, 0, .34, .34, .62), ...crate(0, 1.08, 0, .38, .38, .1)]), mat),
  counter: mat => new THREE.Mesh(rods('counter', [...crate(0, 1.04, 0, .5, .08, 1.1), ...crate(0, .49, 0, .4, .98, 1)]), mat),
  bed: mat => new THREE.Mesh(rods('bed', [...crate(0, BED.top - .13, 0, .95, .26, BED.long), ...crate(0, BED.top + .06, BED.pillow, .6, .12, .4), ...[-1, 1].flatMap(s => [[s * .47, 0, -BED.long / 2, s * .47, .9, -BED.long / 2], [s * .47, 0, BED.long / 2, s * .47, .5, BED.long / 2]]), [-.47, .9, -BED.long / 2, .47, .9, -BED.long / 2]]), mat),
  flower: mat => new THREE.Mesh(rods('flower', [[0, -.3, 0, 0, .02, 0], [0, -.16, 0, .08, -.1, 0], ...ring(.075, 6, (a, b) => [a, .1 + b, 0]), ...ring(.03, 4, (a, b) => [a, .1 + b, .02])], .02), mat),
  crank: mat => new THREE.Mesh(rods('crank', [[0, 0, 0, 0, .3, 0], [0, .3, 0, .16, .3, 0]], .03), mat),
  // steps up, a way across, steps down, along +z. Seen from the edge: only the front of every tread and the two sides of the way
  floor: mat => { const L = [], { steps: n, rise: h, run: r, flat: f, wide: w } = FLOOR, x = w / 2; for (let i = 0; i < n; i++) for (const [z, e] of [[i * r, 1], [FLOOR.long - i * r, -1]]) L.push([-x, (i + 1) * h, z, x, (i + 1) * h, z], [-x, i * h, z, -x, (i + 1) * h, z], [x, i * h, z, x, (i + 1) * h, z], [-x, (i + 1) * h, z, -x, (i + 1) * h, z + r * e], [x, (i + 1) * h, z, x, (i + 1) * h, z + r * e]); for (const s of [-x, x]) L.push([s, FLOOR.top, n * r, s, FLOOR.top, n * r + f]); for (let i = 1; i < 5; i++) L.push([-x, FLOOR.top, n * r + f * i / 5, x, FLOOR.top, n * r + f * i / 5]); return new THREE.Mesh(rods('floor', L, .02), mat); },
  // nose along +z, origin on the floor under the middle
  dog(mat) { const g = new THREE.Group(), head = new THREE.Group(), tail = new THREE.Mesh(rods('tail', [[0, 0, 0, 0, .2, -.12]]), mat), legs = [[-.09, .18], [.09, .18], [-.09, -.18], [.09, -.18]].map(([x, z]) => { const l = new THREE.Mesh(rods('paw', [[0, 0, 0, 0, -.22, 0], [0, -.22, 0, 0, -.22, .05]]), mat); l.position.set(x, .24, z); g.add(l); return l; }); head.position.set(0, .5, .27); head.add(new THREE.Mesh(rods('dogs', [...crate(0, .06, .06, .22, .2, .2), ...crate(0, .02, .2, .12, .1, .1), [-.11, .16, 0, -.17, .02, 0], [.11, .16, 0, .17, .02, 0]]), mat)); tail.position.set(0, .42, -.24); g.add(new THREE.Mesh(rods('dogb', crate(0, .35, 0, .22, .2, .5)), mat), head, tail); g.set = o => { const p = o.run || 0; legs.forEach((l, i) => { l.rotation.x = S(p + (i === 0 || i === 3 ? 0 : 3.14)) * (o.stride ?? .7); }); tail.rotation.z = S((o.t || 0) * 17) * .6; head.rotation.x = o.nod || 0; }; return g; },
};
export const PROPS = Object.keys(MAKE);
/** how long a thing of one mime alone stays where it was after he has let go of it, and how long it takes to fade (seconds) */
export const LINGER = 5, FADE = 1.2;
const outline = () => new THREE.MeshBasicMaterial({ color: COL, transparent: true, opacity: 0, depthWrite: false }), mark = g => { g.traverse(q => { q.renderOrder = 66; q.userData.noTint = true; q.frustumCulled = false; }); if (g.solid) g.userData.noTint = true; return g; };
/** one thing in the world, on its own */
export function thing(name) { const mat = outline(), g = mark(MAKE[name](mat)); return { g, mat, light(a) { mat.opacity = Math.min(.92, Math.round(a * 1.4 * 12) / 12); g.visible = g.solid ? a > .5 : mat.opacity > .03; }, dispose() { g.removeFromParent(); mat.dispose(); } }; }
/** a shared prop as it stands there when nobody plays with it, seen from the place where one does `act` (for figures that have no world around them: the zoo, the sheets) */
export function stillFor(act) { for (const p of PROP) { const i = p.slots.findIndex(x => x[3] === act); if (i < 0) continue; const [x, z, a] = p.slots[i], q = -a, s = Math.sin(q), k = Math.cos(q); return p.still.filter(([, o]) => !o.from).map(([n, o]) => [n, { ...o, x: (o.x || 0) - x * k - z * s, z: (o.z || 0) + x * s - z * k, ry: q }]); } return []; }
/**
 * The stage of an act: a spot in the world with a direction, and the things that stand or fly on it. The things are children of the scene, never of the mime: he may turn, lean, walk off or fall over,
 * and they stay where they are. When the act is over they linger where they were left, then fade.
 *   place(x, y, z)   a point of the stage -> the world (what a hand holds: clips/mime.js, at)
 *   show([[name, {x, y, z, rx, ry, rz, s, a, ...}], ...])   what is in play now.  update(dt): true as long as there is something to see
 */
export class Stage {
  constructor(scene, x, y, z, yaw) { this.o = new THREE.Group(); this.o.rotation.order = 'YXZ'; scene.add(this.o); this.all = new Map(); this.left = LINGER; this.set(x, y, z, yaw); this.place = (a, b, c) => { const s = S(this.yaw), k = C(this.yaw); return { x: this.x + a * k + c * s, y: this.y + b, z: this.z - a * s + c * k }; }; }
  set(x, y, z, yaw) { if (![x, y, z, yaw].every(Number.isFinite)) throw new Error('a stage needs a place and a direction'); this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.o.position.set(x, y, z); this.o.rotation.y = yaw; }
  show(list, skip) {
    for (const [n, o] of list) {
      if (skip && skip.has(n)) continue; const key = o.id || n, kind = n === 'string' ? 'rope' : n; let p = this.all.get(key); if (!p) { this.all.set(key, p = { t: thing(kind), a: 0, want: 0 }); this.o.add(p.t.g); } const g = p.t.g; p.want = o.a ?? .34; p.on = 2;
      if (!o.from) { g.position.set(o.x || 0, o.y || 0, o.z || 0); g.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ'); g.scale.setScalar(o.s ?? 1); } if (g.set) g.set(o); }
  }
  /** nobody plays here any more: what is there stays for a while. gone: these vanish at once (a balloon that went pop) */
  release(...gone) { this.over = true; for (const n of gone) { const p = this.all.get(n); if (p) { p.t.dispose(); this.all.delete(n); } } }
  update(dt) {
    if (this.over) this.left -= dt; let any = false; for (const [n, p] of this.all) { p.on--; const stay = this.over ? Math.max(0, Math.min(1, this.left / FADE)) * .3 : 0, to = p.t.g.solid ? (p.on > 0 ? 1 : 0) : p.on > 0 ? p.want : this.over ? stay : 0; p.a = p.t.g.solid ? to : p.a + (to - p.a) * Math.min(1, dt * (to > p.a ? 26 : 7)); p.t.light(p.a); if (p.a > .02) any = true; else if (this.over && this.left < 0) { p.t.dispose(); this.all.delete(n); } }
    return !this.over || any || this.left > 0;
  }
  dispose() { for (const p of this.all.values()) p.t.dispose(); this.all.clear(); this.o.removeFromParent(); }
}
/** the door as it stands in the world, on the group of its pane. Returns (t since it came, shut = seconds since it was slammed or -1) */
export function doorView(o, q) {
  const mat = new THREE.MeshBasicMaterial({ color: COL, transparent: true, opacity: 0, depthWrite: false }), g = MAKE.door(mat); g.rotation.y = q * Math.PI / 2; g.traverse(x => { x.renderOrder = 66; x.userData.noTint = true; }); g.userData.door = true; o.add(g);
  return (t, shut) => { const open = t < .06 ? 0 : 1 - (1 - Math.min(1, (t - .06) / .2)) ** 2, k = shut < 0 ? 0 : Math.min(1, shut / .1), rattle = shut > .1 && shut < .5 ? S(shut * 60) * .05 * (1 - shut * 2) : 0; g.set({ open: 1.75 * open * (1 - k * k) + rattle }); const a = shut < 0 ? .8 : Math.max(0, .95 - Math.max(0, shut - .5) * .55); mat.opacity = Math.round(a * 12) / 12; g.visible = mat.opacity > .03; };
}
