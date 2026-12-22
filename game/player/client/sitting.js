// Ways to sit. On level ground: one knee up with an arm laid over it, leaning back on both hands, cross-legged, hugging the knees. On a ledge:
// legs dangling over it, leaning back, bent forward with the hands on the rim, or hands on the thighs. Hands and feet are not posed by angles:
// `reach` bends elbow and knee so that they really arrive at a point (the ground, a knee, the rim). Lengths are in texture pixels (PX) of a
// 12-pixel body. Used by life.js for every player on screen; the pose changes now and then while somebody stays seated.
import { THREE } from '../../../client/lib/three.js';
import { PX } from '../../../client/render/models/character.js';
import { sm, mix } from '../../../client/render/models/gestures.js';
const S = Math.sin, V = new THREE.Vector3(), H = new THREE.Matrix4(), U = new THREE.Matrix4(), E = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), Q = new THREE.Quaternion(), wrap = a => Math.atan2(S(a), Math.cos(a));
/** limb (arm: elbow = -1, leg: elbow = 1) towards `t`, a point in the space it hangs in; k = how much of the way from its present angles */
function reach(l, t, L2, elbow, k) {
  const L1 = l.userData.seg, x = t.x - l.position.x, y = t.y - l.position.y, z = t.z - l.position.z, d = Math.max(Math.abs(L1 - L2) + .02, Math.min(L1 + L2 - .002, Math.hypot(x, y, z) || .01)), f = d / (Math.hypot(x, y, z) || .01), b = Math.acos(Math.max(-1, Math.min(1, (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2))));
  const hy = -L1 - L2 * Math.cos(b), hz = -elbow * L2 * S(b), sz = Math.asin(Math.max(-1, Math.min(1, x * f / Math.max(.01, -hy)))), rx = Math.atan2(z * f, y * f) - Math.atan2(hz, hy * Math.cos(sz));
  l.rotation.x += wrap(rx - l.rotation.x) * k; l.rotation.z += wrap(sz - l.rotation.z) * k; l.lower.rotation.x = mix(l.lower.rotation.x, elbow * b, k);
}
/** the joints of a model as points: everything below is in the model's own space (feet at 0, y up, z ahead) */
export function bodyOf(m, k) {
  const P = m.P, F = m.dims.size / 12 * PX, seg = m.dims.seg, hipsM = () => H.compose(m.hips.position, Q.setFromEuler(m.hips.rotation), one), upperM = () => { hipsM(); return U.compose(m.upper.position, Q.setFromEuler(m.upper.rotation), one).premultiply(H); };
  return {
    F, foot(l, x, y, z) { hipsM(); reach(l, V.set(x * F, y * F, z * F).applyMatrix4(H.invert()), seg, 1, k); l.lower.rotation.z = mix(l.lower.rotation.z, 0, k); },
    hand(a, x, y, z) { upperM(); reach(a, V.set(x * F, y * F, z * F).applyMatrix4(U.invert()), seg - F, -1, k); },
    /** where a knee is, in pixels */
    knee(l) { hipsM(); E.set(0, -seg, 0).applyEuler(l.rotation).add(l.position).applyMatrix4(H).divideScalar(F); return E; },
    trunk(x, y, z) { const r = m.upper.rotation; r.x = mix(r.x, x, k); r.y = mix(r.y, y, k); r.z = mix(r.z, z, k); }, head(x, y = 0, z = 0) { const r = P.head.rotation; r.x = mix(r.x, x, k); r.y = mix(r.y, y, k); r.z = mix(r.z, z, k); },
    seat(z, y = 2.2) { m.hips.position.y = mix(m.hips.position.y, (y - 12) * F, k); m.hips.position.z = mix(m.hips.position.z, z * F, k); m.hips.position.x *= 1 - k; m.hips.rotation.z *= 1 - k; m.hips.rotation.x *= 1 - k; },
    /** a leg lying flat, turned out by a, the shin folded in by b */
    flat(l, s, a, b, up = 0) { l.rotation.x = mix(l.rotation.x, -1.5708 - up, k); l.rotation.z = mix(l.rotation.z, a * s, k); l.lower.rotation.x = mix(l.lower.rotation.x, 0, k); l.lower.rotation.z = mix(l.lower.rotation.z, -b * s, k); },
  };
}
// right = -x, left = +x; t = time, b = breath
const LEVEL = {
  hero(m, B, t, b) { const P = m.P; B.seat(-4); B.trunk(-.5 + b * .025, .16, -.3); B.head(.42 + b * .02, S(t * .37) * .3, .22); B.foot(P.legR, -2.6, 0, 4.6); B.foot(P.legL, 4 + S(t * .5) * .2, 1.6, 7.6); const n = B.knee(P.legR), x = n.x, y = n.y, z = n.z; B.hand(P.armR, x + .6, y + 1.2 + b * .2, z + 3.2); B.hand(P.armL, 8.4, .9, -10.4); },
  lean(m, B, t, b) { const P = m.P, w = Math.max(0, S(t * .45)) * S(t * 3.4) * .7; B.seat(-3); B.trunk(-.76 + b * .02, 0, 0); B.head(.42 + b * .03, S(t * .31) * .35, S(t * .23) * .08); B.foot(P.legR, -2.4 + w * .5, 0, 5.2); B.foot(P.legL, 2.8, 1.9 + Math.max(0, w), 8.8); B.hand(P.armR, -6.8, .9, -14.2); B.hand(P.armL, 6.8, .9, -14.2); },
  cross(m, B, t, b) { const P = m.P; B.seat(-3, 2.3); B.trunk(.1 + b * .03, S(t * .27) * .08, 0); B.head(-.06 - b * .02, S(t * .4) * .22, S(t * .33) * .06); B.flat(P.legR, -1, .95, 2.15, .06); B.flat(P.legL, 1, .95, 2.15, -.02); for (const [l, a, s] of [[P.legR, P.armR, -1], [P.legL, P.armL, 1]]) { const n = B.knee(l), x = n.x, y = n.y, z = n.z; B.hand(a, x - s * .5, y + 2.5, z - .4); } },
  hug(m, B, t, b, doze) { const P = m.P; B.seat(-4.5); B.trunk(.36 + b * .03 + .1 * doze, 0, S(t * .5) * .03); B.head(mix(-.16 + S(t * .29) * .08, .5 + b * .04, doze), S(t * .37) * .3 * (1 - doze), .16 * doze); B.foot(P.legR, -2, 0, 3.4); B.foot(P.legL, 2, 0, 3.4); const n = B.knee(P.legR), y = n.y, z = n.z; B.hand(P.armR, 1.2, y - 2.2, z + 2.2); B.hand(P.armL, -1.2, y - 3, z + 2.4); },
};
const swing = (m, B, t, z, amp) => { const P = m.P, a = S(t * 2.1) * amp, c = S(t * 2.1 + 2.5) * amp; B.foot(P.legR, -2.3, -3.6 + Math.abs(a) * .5, z + 7 + a * 3.4); B.foot(P.legL, 2.3, -3.6 + Math.abs(c) * .5, z + 7 + c * 3.4); };
const LEDGE = {
  back(m, B, t, b, z) { const P = m.P; B.seat(z); B.trunk(-.74 + b * .02, 0, 0); B.head(.2 + S(t * .21) * .16, S(t * .31) * .4, S(t * .23) * .08); swing(m, B, t, z, .9); B.hand(P.armR, -6.6, .9, z - 11.2); B.hand(P.armL, 6.6, .9, z - 11.2); },
  rim(m, B, t, b, z) { const P = m.P; B.seat(z); B.trunk(.62 + b * .03, S(t * .33) * .06, 0); B.head(-.42 + S(t * .27) * .12, S(t * .4) * .4); swing(m, B, t, z, .55); B.hand(P.armR, -6.4, .9, z + 1.6); B.hand(P.armL, 6.4, .9, z + 1.6); },
  thighs(m, B, t, b, z) { const P = m.P, r = S(t * 1.05) * .07; B.seat(z); B.trunk(.12 + b * .03, 0, r); B.head(-.1, S(t * .3) * .35, -r * 1.3); swing(m, B, t, z, 1); B.hand(P.armR, -2.6, 4.9, z + 5); B.hand(P.armL, 2.6, 4.9, z + 5); },
};
const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** the nearest ledge around somebody: {yaw, d} (blocks from the middle of the body to the rim) or null */
export function ledge(physics, p, yaw) {
  let best = null, bs = 9; const solid = (x, y, z) => physics.pointSolid(x, y, z);
  for (const [x, z] of DIRS) for (let d = 0; d <= .95; d += .05) {
    const X = p.x + x * d, Z = p.z + z * d; if (solid(X, p.y + .3, Z)) break; if (solid(X, p.y - .2, Z) || solid(X, p.y - .9, Z)) continue; if (solid(X + x * .45, p.y - .4, Z + z * .45) || solid(X + x * .5, p.y + .3, Z + z * .5) || !solid(X - x * .3, p.y - .2, Z - z * .3)) break;
    const a = Math.atan2(x, z), w = d + Math.abs(wrap(a - yaw)) * .12; if (w < bs) { bs = w; best = { yaw: a, d }; } break;
  }
  return best;
}
/** poses a seated body. s: {on: ledge or null, pose, old, t}; k = how far it has sat down; doze 0..1 */
export function sit(m, s, k, dt, doze) {
  const L = s.on ? LEDGE : LEVEL, names = Object.keys(L), z = s.on ? s.on.d / (m.dims.size / 12 * PX) - 2.6 : 0, t = m.time, b = S(t * 1.5); if (!L[s.pose]) { s.pose = names[Math.random() * names.length | 0]; s.old = null; s.t = 9; s.left = 14 + Math.random() * 12; }
  s.t += dt; if ((s.left -= dt) < 0 || doze > .5 && !s.on && s.pose !== 'hug') { s.old = s.pose; s.pose = doze > .5 && !s.on ? 'hug' : names.filter(n => n !== s.pose)[Math.random() * (names.length - 1) | 0]; s.t = 0; s.left = doze > .5 ? 1e9 : 16 + Math.random() * 14; }
  const u = sm(s.t / 1.1); if (s.old && u < 1) L[s.old](m, bodyOf(m, k), t, b, s.on ? z : doze, doze); else s.old = null; L[s.pose](m, bodyOf(m, k * u), t, b, s.on ? z : doze, doze);
  if (doze > 0 && s.on) m.P.head.rotation.x = mix(m.P.head.rotation.x, .45 + b * .04, doze * k);
}
