// Arms in space, for client/anim/body.js: to() bends an arm so that its hand is at a point, the elbow towards a side one chooses; clear() keeps forearms and elbows out of the head and the chest,
// whatever a pose asked for; crown() is how high a head is with its hat on. Everything is worked out in the space of the trunk (m.upper).
import { THREE } from '../../lib/three.js';

const PX = 1.8 / 32, V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), ONE = V().set(1, 1, 1);
const mix = (a, b, k) => a + (b - a) * k, A0 = V(), B0 = V(), E = V(), H = V(), U = V(), F = V(), N = V(), Xa = V(), Ya = V(), Za = V(), T = V(), W = V(), qa = Q(), qb = Q(), qh = Q(), qi = Q(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), HANDS = [['armL', 1], ['armR', -1]];

/** shoulder to E to H (space of the trunk): sets the turn of the upper arm and the bend of the elbow; k = how much of it */
function bend(arm, E, H, k) {
  U.subVectors(E, arm.position).normalize(); F.subVectors(H, E).normalize(); const dot = Math.max(-1, Math.min(1, U.dot(F))), th = -Math.acos(dot);
  Ya.copy(U).negate(); Za.copy(F).addScaledVector(U, -dot); if (Za.lengthSq() < 1e-4) { Za.set(0, 0, 1).applyQuaternion(arm.quaternion); Za.addScaledVector(U, -Za.dot(U)); if (Za.lengthSq() < 1e-6) Za.set(0, 0, 1); } Za.normalize(); Xa.crossVectors(Ya, Za);
  M1.makeBasis(Xa, Ya, Za); qa.setFromRotationMatrix(M1); if (k < 1) { qb.copy(qa); qa.copy(arm.quaternion).slerp(qb, k); arm.lower.rotation.x += (th - arm.lower.rotation.x) * k; arm.lower.rotation.z *= 1 - k; } else { arm.lower.rotation.x = th; arm.lower.rotation.z = 0; } arm.quaternion.copy(qa);
}
/** the hand of an arm to a point of the trunk's space, the elbow towards pole. L, L2: how long upper arm and forearm are (arm.lower turns round x) */
export function to(arm, s, P, pole, k, L = arm.userData.seg, L2 = L) {
  const S = arm.position; U.subVectors(P, S); let d = U.length() || 1e-3; U.divideScalar(d); d = Math.max(Math.abs(L - L2) + L * .32, Math.min((L + L2) * .998, d)); H.copy(S).addScaledVector(U, d); const a = (d * d + L * L - L2 * L2) / (2 * d);
  N.set(pole[0] * s, pole[1], pole[2]); N.addScaledVector(U, -N.dot(U)); if (N.lengthSq() < 1e-5) N.set(0, -1, .01).addScaledVector(U, U.y); N.normalize(); E.copy(S).addScaledVector(U, a).addScaledVector(N, Math.sqrt(Math.max(0, L * L - a * a))); bend(arm, E, H, k);
}
/** how high the head is with what is on it, over the place where a hand would lie (pixels) */
export function crown(m) {
  if (m.crownY !== undefined) return m.crownY; let top = 8.5; const b = new THREE.Box3(), inv = new THREE.Matrix4(); m.root.updateMatrixWorld(true); inv.copy(m.P.head.matrixWorld).invert();
  m.attach.head.traverse(o => { if (!o.isMesh || o.userData.face) return; o.geometry.computeBoundingBox(); b.copy(o.geometry.boundingBox).applyMatrix4(M1.multiplyMatrices(inv, o.matrixWorld)); if (b.min.x < 2.2 * PX && b.max.x > 1.6 * PX && b.min.z < .5 * PX && b.max.z > -.5 * PX) top = Math.max(top, b.max.y / PX); }); return m.crownY = Math.min(13.5, top);
}

// ---- keeping out. Head and chest are boxes with round edges; an arm is a row of balls. A ball inside is pushed out the short way, the elbow and the hand follow, then the lengths are put right again
const R = 1.78 * PX, HB = [4.25 * PX, 4.25 * PX, 4.25 * PX], BB = [4.2 * PX, 0, 2.3 * PX];
/** pushes T (in the space of the box, middle at 0) out of a box with half sizes b; returns the length and leaves the way in T */
function out(b, r) {
  const x = Math.abs(T.x) - b[0], y = Math.abs(T.y) - b[1], z = Math.abs(T.z) - b[2], sx = Math.sign(T.x) || 1, sy = Math.sign(T.y) || 1, sz = Math.sign(T.z) || 1; if (x > r || y > r || z > r) return 0;
  if (x <= 0 && y <= 0 && z <= 0) { const n = Math.max(x, y, z); if (n === x) T.set(sx, 0, 0); else if (n === z) T.set(0, 0, sz); else T.set(0, sy, 0); return r - n; }
  const a = Math.max(0, x), c = Math.max(0, y), d = Math.max(0, z), n = Math.sqrt(a * a + c * c + d * d); if (n >= r) return 0; T.set(a * sx, c * sy, d * sz).divideScalar(n || 1); return r - n;
}
export function clear(m) {
  const P = m.P, hd = P.head, top = m.dims.size * PX, L = m.dims.seg; if (!L) return; BB[1] = top / 2; qh.copy(hd.quaternion); qi.copy(qh).invert();
  for (const [n, s] of HANDS) {
    const arm = P[n], S = arm.position; U.set(0, -L, 0).applyQuaternion(arm.quaternion); E.copy(S).add(U); H.set(0, -L * Math.cos(arm.lower.rotation.x), -L * Math.sin(arm.lower.rotation.x)); if (arm.lower.rotation.z) H.x = L * Math.sin(arm.lower.rotation.z); H.applyQuaternion(arm.quaternion).add(E);
    let hit = false; const tip = 1 - 1.78 * PX / L;
    for (let i = 0; i < 9; i++) {
      let any = false;
      for (let j = 0; j < 5; j++) {
        const low = j < 3, t = low ? [tip, .62, .3][j] : [1, .62][j - 3]; if (low) W.lerpVectors(E, H, t); else W.lerpVectors(S, E, t); let way = 0;
        if (W.y > top - 2 * PX) { T.copy(W).sub(hd.position).applyQuaternion(qi); T.y -= 4 * PX; way = out(HB, R); if (way) T.applyQuaternion(qh); }
        if (!way && low && W.y < top) { T.copy(W); T.y -= top / 2; way = out(BB, R * .98); if (way && T.y) way = 0; }
        if (way < 1e-4) continue; any = hit = true; if (low) { const a = 1 - t, w = way / (a * a + t * t); E.addScaledVector(T, w * a); H.addScaledVector(T, w * t); } else E.addScaledVector(T, way / t);
      }
      if (!any) break; U.subVectors(E, S).setLength(L); E.copy(S).add(U); F.subVectors(H, E).setLength(L); H.copy(E).add(F);
    }
    const o = pushed[s > 0 ? 1 : 0].set(0, 0, 0); if (hit) { qb.copy(arm.quaternion); bend(arm, E, H, 1); turnOf(arm.quaternion, qb, o); }
  }
}
/** how far clear() has pushed each arm out of the way this time [right, left], as turns (axis * angle): client/anim/animator.js softens it when that changes at once */
export const pushed = [new THREE.Vector3(), new THREE.Vector3()];
/** the way a turn has changed, as a vector (axis * angle) */
export function turnOf(a, b, out) { qa.copy(b).invert().premultiply(a); if (qa.w < 0) qa.set(-qa.x, -qa.y, -qa.z, -qa.w); const n = Math.hypot(qa.x, qa.y, qa.z), f = n < 1e-6 ? 2 : 2 * Math.atan2(n, qa.w) / n; return out.set(qa.x * f, qa.y * f, qa.z * f); }
export function turnBy(q, v, k) { const n = v.length() * k; if (n > 1e-6) { const h = Math.sin(n / 2) / n * k; qa.set(v.x * h, v.y * h, v.z * h, Math.cos(n / 2)); q.premultiply(qa); } return q; }
