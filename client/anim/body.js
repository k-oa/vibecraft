// Puts a pose (pose.js) on a body. A body is described by a few places and lengths, and that is all that differs between a player, a goblin, a mime and a troll:
//
//   humanoid(m)          the players' rig (client/render/models/character.js) in every size
//   describe({...})      any other body with two arms, two legs, a trunk and a head (trolls: vanilla/trolls/client/model.js)
//
//   { root, hips, upper, head, armR, armL, legR, legL   the joints (three.js groups); an arm or leg has .lower, its second half
//     H         height of the hip joints over the feet; lift: how far the origin of `hips` is above them;  hipsAtFeet: the group `hips` has its origin on the floor (people) instead of at the hip joints
//     arm: [upper, lower], leg: [upper, lower], trunk      lengths, metres;  half: half the thickness of trunk and limbs;  skull: half a head;  px: a head pixel
//     rest      what is added to every pose: how this body stands when it does nothing (a troll stoops)
//     clear     keep forearms out of the head and the chest (client/render/models/arms.js) }
import { THREE } from '../lib/three.js';
import { to as armTo, clear, crown } from '../render/models/arms.js';
import { PX, mix } from './pose.js';
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), REF = { H: 12 * PX, arm: 12 * PX, trunk: 12 * PX }, S = Math.sin, C = Math.cos;
const E = new THREE.Euler(), A = V(), B = V(), D = V(), K = V(), W = V(), qa = Q(), qb = Q(), qh = Q(), qu = Q(), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), ONE = V().set(1, 1, 1);

export function describe(d) {
  const at = o => o.userData.p0 || (o.userData.p0 = o.position.clone()), b = { half: 2 * PX, skull: 4 * PX, px: PX, rest: {}, clear: false, hipsAtFeet: false, ...d };
  for (const k of ['upper', 'head', 'armR', 'armL', 'legR', 'legL']) at(b[k]); b.kL = b.H / REF.H; b.kA = (b.arm[0] + b.arm[1]) / REF.arm; b.kT = b.trunk / REF.trunk; b.u0 = b.upper.userData.p0.y - (b.hipsAtFeet ? b.H : -(b.lift || 0)); return b;   // u0: how far the waist is over the hip joints
}
export function humanoid(m) {
  if (m.body_) return m.body_; const s = m.dims.seg, P = m.P; return m.body_ = describe({ root: m.root, hips: m.hips, upper: m.upper, head: P.head, armR: P.armR, armL: P.armL, legR: P.legR, legL: P.legL, H: m.dims.hip, hipsAtFeet: true, arm: [s, s], leg: [s, s], trunk: m.dims.shoulder, clear: true, m });
}

/** where the body rests: how high the hip joints are when its lowest point touches the floor. Feet, knees, seat, back, head: whatever a pose puts down */
function rest(b, p, q) {
  let low = 1e9; const h = b.half, touch = (v, r) => { v.applyQuaternion(q); if (v.y - r < low) low = v.y - r; };
  for (const [t, o, k, s] of [[p.rt, p.ro, p.rk, -1], [p.lt, p.lo, p.lk, 1]]) {   // the knee, then the foot (its sole has a front and a back: a leg lying down is as high as it is thick)
    const [L1, L2] = b.leg, st = S(t), ct = C(t), so = S(o) * s, co = C(o), ck = C(k), sk = S(k); A.set((s < 0 ? b.legR : b.legL).userData.p0.x + L1 * so, -L1 * co * ct, -L1 * co * st); B.set(L2 * ck * so, -L2 * (ck * co * ct - sk * st), -L2 * (ck * co * st + sk * ct)).add(A); const up = 1 - Math.max(0, C(t + k)) * co; touch(A, h * (1 - Math.max(0, ct) * .6)); touch(B, h * up); }
  touch(A.set(0, 0, 0), h * 1.1); E.set(p.ux + (b.rest.ux || 0), p.uy, p.uz); qu.setFromEuler(E); const h0 = b.head.userData.p0; touch(A.set(0, b.trunk, 0).applyQuaternion(qu).add(K.set(0, b.u0, 0)), h * 1.05);
  E.set(p.nx + (b.rest.nx || 0), p.ny, p.nz, 'YXZ'); qa.setFromEuler(E); touch(A.set(0, b.skull, 0).applyQuaternion(qa).add(h0).applyQuaternion(qu).add(K), b.skull); E.order = 'XYZ'; return -low;
}

const reach = (x, y, z, L1, L2, knee) => { const d0 = Math.hypot(x, y, z) || .01, d = Math.max(Math.abs(L1 - L2) + .02, Math.min(L1 + L2 - .002, d0)), f = d / d0, u = Math.acos(Math.max(-1, Math.min(1, (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2)))), hy = -L1 - L2 * C(u), hz = -knee * L2 * S(u), sz = Math.asin(Math.max(-1, Math.min(1, x * f / Math.max(.01, -hy)))); return [Math.atan2(z * f, y * f) - Math.atan2(hz, hy * C(sz)), sz, knee * u]; };
const wrap = a => Math.atan2(S(a), C(a));

/** pose -> joints. at: {x, y, z, yaw, scale}: where the body stands in the world (for grips) */
export function wear(b, p, at) { joints(b, p, at); if (b.m && b.m.extra) b.m.extra(p); }   // extra: wings, a long tail, a fish tail: parts not everybody has (vanilla/avatar/client/parts.js, vanilla/mermaids/client/looks.js)
function joints(b, p, at) {
  const r = b.rest, sp = p.spin, F = b.kL;
  // ---- the whole body
  E.set(p.rx, p.ry, p.rz); qh.setFromEuler(E); const down = p.air < 1 ? rest(b, p, qh) : 0, y = mix(mix(down, b.H, p.air), p.seat * PX * F, p.seatK) + p.y * F;
  b.hipY = y; const hx = p.x * F, hz = p.z * F; b.hips.quaternion.copy(qh); if (b.hipsAtFeet) { A.set(0, b.H, 0).applyQuaternion(qh); b.hips.position.set(hx - A.x, y - A.y, hz - A.z); } else { A.set(0, b.lift || 0, 0).applyQuaternion(qh); b.hips.position.set(hx + A.x, y + A.y, hz + A.z); }
  b.upper.rotation.set(p.ux + (r.ux || 0), p.uy, p.uz); b.head.rotation.set(p.nx + (r.nx || 0), p.ny, p.nz); b.head.position.copy(b.head.userData.p0); b.head.position.y += p.ns * b.px;
  for (const [o, x, yy, z, sx, sy, sz, k] of [[b.armR, p.Rx, p.Ry, p.Rz - (r.out || 0), p.Rsx, p.Rsy, p.Rsz, 1], [b.armL, p.Lx, p.Ly, p.Lz + (r.out || 0), p.Lsx, p.Lsy, p.Lsz, 1]]) { o.rotation.set(x + (r.arm || 0), yy, z); o.position.copy(o.userData.p0); o.position.x += sx * PX * b.kA; o.position.y += sy * PX * b.kA; o.position.z += sz * PX * b.kA; void k; }
  b.armR.lower.rotation.set(Math.min(0, p.Re + (r.elbow || 0)), 0, p.Rf); b.armL.lower.rotation.set(Math.min(0, p.Le + (r.elbow || 0)), 0, p.Lf);
  b.legR.rotation.set(p.rt, 0, -p.ro); b.legR.lower.rotation.set(p.rk, 0, -p.rf); b.legL.rotation.set(p.lt, 0, p.lo); b.legL.lower.rotation.set(p.lk, 0, p.lf); const q = p.sq; b.root.scale.set(1 + q * .55, 1 - q, 1 + q * .55); if (at && at.scale) b.root.scale.multiplyScalar(at.scale); b.root.rotation.y = (at ? at.yaw : 0) + sp; if (at && at.place !== false) b.root.position.set(at.x, at.y, at.z);
  // ---- feet and hands that have a place to be. From here on in the space of the root
  if (!p.feet.length && !p.holds.length) { if (b.clear && !p.free) clear(b.m); return; }
  const inv = at ? 1 / (at.scale || 1) : 1, cs = C(-((at ? at.yaw : 0) + sp)), sn = S(-((at ? at.yaw : 0) + sp)), world = (h, o) => { const x = h.x - at.x, yy = h.y - at.y, z = h.z - at.z; return o.set((x * cs + z * sn) * inv, yy * inv, (-x * sn + z * cs) * inv); };
  M.compose(b.hips.position, b.hips.quaternion, ONE); const Mi = M2.copy(M).invert();
  for (const f of p.feet) { const l = f.s < 0 ? b.legR : b.legL; if (f.world) { if (!at) continue; world(f, W); } else W.set(f.x * PX * F, f.y * PX * F, f.z * PX * F); W.applyMatrix4(Mi).sub(l.position); const [x, z, k] = reach(W.x, W.y, W.z, b.leg[0], b.leg[1], 1), R = l.rotation; R.x += wrap(x - R.x) * f.k; R.z += wrap(z - R.z) * f.k; l.lower.rotation.x = mix(l.lower.rotation.x, k, f.k); l.lower.rotation.z *= 1 - f.k; }
  if (p.holds.length) {
    const U = new THREE.Matrix4().compose(b.upper.position, b.upper.quaternion, ONE).premultiply(M), Ui = U.clone().invert();
    for (const h of p.holds) {
      if (h.k < .004) continue; const arm = h.s > 0 ? b.armL : b.armR; let pole = h.pole, L2 = b.arm[1];
      if (h.space === 'head' || h.space === 'top') W.set(h.x * h.s * b.px, (h.space === 'top' ? (b.m ? crown(b.m) : 8.5) + h.y : h.y) * b.px, h.z * b.px).applyQuaternion(b.head.quaternion).add(b.head.position);
      else { if (h.space === 'world') { if (!at) continue; world(h, W); } else if (h.space === 'knee') { const l = h.of < 0 ? b.legR : b.legL; W.set(0, -b.leg[0], 0).applyQuaternion(l.quaternion).add(l.position).applyMatrix4(M); W.x += h.x * PX * F; W.y += h.y * PX * F; W.z += h.z * PX * F; L2 -= PX * b.kA; } else { const a = b.kA, sy = b.H + b.u0 + arm.userData.p0.y, sx = arm.userData.p0.x; W.set(sx + (h.x - h.s * 6 * PX) * a, sy + (h.y - 24 * PX) * a, h.z * a); } W.applyMatrix4(Ui); }
      if (h.k < .999) {   // on the way there: hand and elbow go through space, not by angles (which would swing the arm through the body)
        const L = b.arm[0], a = arm.lower.rotation.x; A.set(0, -L, 0).applyQuaternion(arm.quaternion); B.set(0, -b.arm[1] * C(a), -b.arm[1] * S(a)).applyQuaternion(arm.quaternion).add(A); W.sub(arm.position); W.lerpVectors(B, W, h.k); const n = B.lengthSq() || 1; A.addScaledVector(B, -A.dot(B) / n); if (A.length() < L * .08) A.set(.15 * h.s, 0, -1); A.normalize(); const l = Math.hypot(...pole); W.add(arm.position); pole = [mix(A.x * h.s, pole[0] / l, h.k), mix(A.y, pole[1] / l, h.k), mix(A.z, pole[2] / l, h.k)]; }
      armTo(arm, h.s, W, pole, 1, b.arm[0], L2);
    }
  }
  if (b.clear && !p.free) clear(b.m); void D; void K; void qb;
}
