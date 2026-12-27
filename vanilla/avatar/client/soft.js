// Soft bodies: what is not held by a muscle trails behind. A little weight hangs on a spring at a point of the body IN THE WORLD, so whatever moves that point moves the weight: steps, but also a bend, a twist, a leap,
// a blow, the claws. No clip has to know. Used by models with `m.soft` (0..1, how much; vanilla/succubi/client/looks.js); the others keep the simple spring in models.js, which only feels the hips go up and down.
//   weight(o, x, y, z, k, c)   hangs one on the group o, at a point in o's own space (metres)
//   follow(w, dt)              moves it; w.d = how far it is from its place, in o's own directions (x left, y up, z ahead), w.g = which way is down for o
import { THREE } from '../../../client/lib/three.js';
const P = new THREE.Vector3(), A = new THREE.Vector3(), Q = new THREE.Quaternion(), STEP = 1 / 90;
export const weight = (o, x, y, z, k, c) => ({ o, at: new THREE.Vector3(x, y, z), k, c, p: null, q: new THREE.Vector3(), v: new THREE.Vector3(), d: new THREE.Vector3(), g: new THREE.Vector3(0, -1, 0) });
export function follow(w, dt) {
  w.o.updateWorldMatrix(true, false); P.copy(w.at).applyMatrix4(w.o.matrixWorld);
  if (!w.p || w.p.distanceToSquared(P) > .64) { w.p = (w.p || new THREE.Vector3()).copy(P); w.q.copy(P); w.v.set(0, 0, 0); }   // new here, or stepped out of smoke somewhere else: no whiplash
  const n = Math.min(12, Math.max(1, Math.ceil(dt / STEP))), h = Math.min(dt, 12 * STEP) / n, V = A.copy(P).sub(w.p).divideScalar(n * h);   // small steps along the way: the same on a slow phone
  for (let i = 1; i <= n; i++) for (const a of ['x', 'y', 'z']) { const to = w.p[a] + V[a] * h * i; w.v[a] += (w.k * (to - w.q[a]) + w.c * (V[a] - w.v[a])) * h; w.q[a] += w.v[a] * h; }
  w.p.copy(P); w.o.getWorldQuaternion(Q).invert(); w.d.copy(w.q).sub(P).applyQuaternion(Q); w.g.set(0, -1, 0).applyQuaternion(Q); return w;
}
/** soft limit: like x near 0, never more than m */
export const lim = (x, m) => m * Math.tanh(x / m);
/** the chest: o = {obj, baseX, side, bounce, floppy} (parts.js). It turns round its upper edge and gets longer or shorter, so it is always part of the body */
export function chest(m, o, dt) {
  const f = 17.5 - 5 * o.floppy, w = o.w ||= weight(m.attach.body, o.side * .11, -.25, .2, f * f * (o.side < 0 ? 1 : .88), f * (.58 - .25 * o.floppy)), { d, g } = follow(w, dt), K = m.soft * (.5 + o.bounce);   // the two never swing quite together
  o.obj.rotation.x = o.baseX - lim(K * (3.6 * d.y + 1.9 * d.z), .24) - .15 * Math.max(-.4, g.z); o.obj.rotation.z = lim(K * 3 * d.x, .17) + .08 * g.x; o.obj.scale.y = 1 - lim(K * 1.5 * d.y, .12);
}
/** the hair: more to add to the target of its spring, [backwards, sideways]. It never goes into the head */
export function hair(m, dt) { const { d } = follow(m.hairW ||= weight(m.attach.head, 0, .1, -.3, 90, 7), dt); return [Math.max(-.06, lim(-d.z * 3.5 * m.soft, .5)), lim(d.x * 3 * m.soft, .32)]; }
