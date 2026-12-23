// The body of a sword fighter. Every move is a handful of key poses; between them the joints follow one smooth curve (cubic Hermite
// through the keys), so nothing stops at a key: the wind-up rolls into the blow, the blow overshoots, sinks and comes to rest. A move
// starts from whatever pose the body is in, so the end of one blow is the wind-up of the next; when it is over or cut short the pose melts
// back into walking. Other touches: whole-body turns, flips around the middle of the body, a twirl of the blade after the finisher.
import { MOVES, M, DODGE, turned } from './shared.js';
// a = right arm (sword), b = left arm: x forward (-) / back, z out (-) / across, l = elbow; u = torso x lean, y turn, z tilt; h = hips: y height,
// z forward (blocks), r turn, t tilt; r / l + x, l = legs: hip and knee; bd = the blade against the forearm
const CH = ['ax', 'az', 'al', 'bx', 'bz', 'bl', 'ux', 'uy', 'uz', 'hy', 'hz', 'hr', 'ht', 'rx', 'rl', 'lx', 'll', 'bd'], N = CH.length, REST = -1.95, TAU = 6.2832;
const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, mix = (a, b, k) => a + (b - a) * k;
const P = {   // [time, what changes against the key before]
  slash: [
    [.075, { ax: -1.15, az: -1.2, al: -1.05, bx: -1.0, bz: .2, bl: -.9, ux: .04, uy: -.85, uz: .1, hy: -.08, hz: -.06, hr: -.5, ht: 0, rx: .3, rl: .35, lx: -.5, ll: .6, bd: -.75 }],
    [.13, { ax: -1.5, az: -.25, al: -.12, bx: -.3, bz: .7, bl: -.7, ux: .2, uy: .15, uz: 0, hy: -.12, hz: .08, hr: .05, rx: .55, rl: .2, lx: -.8, ll: .8, bd: -.08 }],
    [.2, { ax: -1.45, az: .8, al: -.08, bx: .45, bz: .9, bl: -.5, ux: .26, uy: .85, uz: -.1, hy: -.14, hz: .14, hr: .42, rx: .7, lx: -.9, ll: .9, bd: .06 }],
    [.36, { ax: -1.3, az: 1.15, al: -.5, bx: .6, bz: .7, ux: .22, uy: 1.0, uz: -.13, hy: -.13, hr: .52, bd: -.35 }],
    [.62, { ax: -1.0, az: .75, al: -.8, bx: .1, bz: .4, ux: .1, uy: .5, uz: -.03, hy: -.05, hz: .06, hr: .22, rx: .3, lx: -.4, ll: .4, bd: -1.3 }],
  ],
  back: [
    [.07, { ax: -1.3, az: 1.3, al: -1.15, bx: .3, bz: .4, bl: -.9, ux: .06, uy: .95, uz: -.1, hy: -.08, hz: 0, hr: .5, ht: 0, rx: -.45, rl: .6, lx: .35, ll: .3, bd: -.8 }],
    [.13, { ax: -1.45, az: .3, al: -.12, bx: -.2, bz: .7, ux: .18, uy: 0, uz: 0, hy: -.12, hz: .1, hr: 0, rx: -.8, rl: .8, lx: .6, ll: .2, bd: -.08 }],
    [.2, { ax: -1.4, az: -.85, al: -.05, bx: -.85, bz: .55, bl: -1.0, ux: .22, uy: -.72, uz: .1, hy: -.14, hz: .15, hr: -.4, rx: -.9, rl: .9, lx: .72, bd: .06 }],
    [.36, { ax: -1.05, az: -1.25, al: -.3, bx: -1.0, ux: .16, uy: -.92, uz: .13, hy: -.12, hr: -.5, bd: -.3 }],
    [.62, { ax: -.5, az: -.7, al: -.7, bx: -.5, bz: .3, bl: -.6, ux: .08, uy: -.4, uz: .03, hy: -.05, hz: .06, hr: -.2, rx: -.4, rl: .4, lx: .3, bd: -1.4 }],
  ],
  chop: [
    [.12, { ax: -2.95, az: -.25, al: -1.15, bx: -2.5, bz: -.25, bl: -1.1, ux: -.36, uy: -.32, uz: .06, hy: .16, hz: -.02, hr: -.2, ht: 0, rx: .25, rl: .5, lx: -.9, ll: 1.25, bd: -1.2 }],
    [.185, { ax: -2.1, az: -.05, al: -.25, bx: -1.7, bz: .1, bl: -.5, ux: .08, uy: .05, hy: .04, hz: .1, hr: 0, rx: .5, rl: .4, lx: -1.0, ll: 1.0, bd: -.2 }],
    [.26, { ax: -1.55, az: .18, al: -.04, bx: -.3, bz: .5, bl: -.6, ux: .72, uy: .32, uz: -.04, hy: -.24, hz: .2, hr: .2, rx: .85, rl: .35, lx: -1.05, ll: 1.2, bd: -.3 }],
    [.46, { ax: -1.45, az: .28, al: -.12, bx: .1, bz: .65, ux: .76, uy: .4, hy: -.28, hz: .22, bd: -.38 }],
    [.74, { ax: -.9, az: 0, al: -.7, bx: -.2, bz: .3, ux: .25, uy: .1, uz: 0, hy: -.08, hz: .08, hr: .05, rx: .4, rl: .2, lx: -.45, ll: .5, bd: -1.3 }],
  ],
  finish: [   // coil, leap with a full turn, cut through everything around, slide out low
    [.12, { ax: -.35, az: -1.15, al: -1.0, bx: -1.1, bz: .1, bl: -1.0, ux: .36, uy: -.95, uz: .12, hy: -.3, hz: -.06, hr: -.45, ht: 0, rx: -.35, rl: 1.0, lx: -.75, ll: 1.3, bd: -.6 }],
    [.24, { ax: -1.5, az: -1.0, al: -.12, bx: -.6, bz: 1.35, bl: -.3, ux: .05, uy: -.35, uz: .1, hy: .34, hz: .08, hr: -.1, ht: .16, rx: .45, rl: 1.35, lx: -.75, ll: 1.15, bd: -.05 }],
    [.36, { ax: -1.55, az: -.35, al: -.05, bx: .3, bz: 1.4, ux: .12, uy: .4, uz: 0, hy: .26, hz: .14, hr: .1, ht: -.1, rx: .7, rl: .9, lx: -.7, ll: .8, bd: .05 }],
    [.5, { ax: -1.3, az: .95, al: -.08, bx: .85, bz: .8, bl: -.5, ux: .5, uy: .8, uz: -.14, hy: -.34, hz: .22, hr: .45, ht: 0, rx: 1.0, rl: .5, lx: -1.2, ll: 1.45, bd: .1 }],
    [.74, { ax: -1.2, az: 1.1, al: -.25, bx: .95, ux: .52, uy: .9, hy: -.36, hz: .24, hr: .5, bd: 0 }],
    [1.12, { ax: -.35, az: -.45, al: -.5, bx: -.1, bz: .25, bl: -.4, ux: .05, uy: -.1, uz: 0, hy: -.02, hz: .06, hr: 0, rx: .2, rl: .1, lx: -.2, ll: .2, bd: REST }],
  ],
  spin: [
    [.1, { ax: -1.3, az: -1.15, al: -.2, bx: -.5, bz: 1.2, bl: -.3, ux: .3, uy: -.5, uz: .1, hy: -.2, hz: 0, hr: 0, ht: .08, rx: .35, rl: .7, lx: -.6, ll: .9, bd: -.1 }],
    [.3, { ax: -1.55, az: -.8, al: -.04, bx: -.1, bz: 1.5, ux: .16, uy: -.15, hy: -.06, hz: .1, ht: -.08, rx: .2, rl: 1.2, lx: -.3, ll: .5, bd: .05 }],
    [.52, { ax: -1.45, az: .1, al: -.05, bx: .5, bz: 1.1, ux: .3, uy: .5, uz: -.1, hy: -.22, hz: .16, hr: .3, ht: 0, rx: .8, rl: .5, lx: -.95, ll: 1.1, bd: .05 }],
    [.75, { ax: -1.3, az: .85, al: -.3, bx: .75, bz: .8, uy: .85, hy: -.2, bd: -.2 }],
    [1.05, { ax: -.8, az: .3, al: -.7, bx: .1, bz: .4, ux: .1, uy: .3, uz: 0, hy: -.04, hz: .06, hr: .1, rx: .3, rl: .2, lx: -.3, ll: .3, bd: -1.4 }],
  ],
  flurry: [
    [.045, { ax: -1.55, az: .35, al: -.05, bx: .2, bz: .5, bl: -.7, ux: .32, uy: .5, uz: 0, hy: -.14, hz: .12, hr: .2, ht: 0, rx: .7, rl: .2, lx: -.85, ll: .9, bd: 0 }],
    [.12, { ax: -1.35, az: -.7, al: -.9, bx: -.5, uy: -.35, hr: -.15, hz: .05, bd: -.4 }],
    [.19, { ax: -1.2, az: -.8, al: -1.1, uy: -.45 }],
  ],
  slam: [   // from the moment it lands
    [.05, { ax: -1.7, az: .05, al: -.04, bx: -.6, bz: .5, bl: -.4, ux: .95, uy: .15, uz: 0, hy: -.42, hz: .1, hr: .1, ht: 0, rx: .95, rl: 1.0, lx: -1.35, ll: 1.75, bd: -.6 }],
    [.34, { ax: -1.6, bx: .5, bz: .9, ux: .82, hy: -.38, bd: -.6 }],
    [.56, { ax: -1.0, az: -.5, al: -.4, bx: .2, bz: .5, ux: .4, uy: -.2, hy: -.2, rx: .5, rl: .6, lx: -.8, ll: .9, bd: -.8 }],
    [.82, { ax: -.5, az: -.35, al: -.6, bx: -.1, bz: .2, ux: .06, uy: -.1, hy: 0, hz: 0, hr: 0, rx: .15, rl: .1, lx: -.15, ll: .2, bd: REST }],
  ],
  whirlwind: [
    [.22, { ax: -.9, az: -1.3, al: -.5, bx: -.9, bz: .6, bl: -.8, ux: .42, uy: -.8, uz: .1, hy: -.32, hz: 0, hr: -.3, ht: 0, rx: .3, rl: .9, lx: -.7, ll: 1.3, bd: -.3 }],
    [.55, { ax: -1.55, az: -.85, al: -.03, bx: -.3, bz: 1.5, bl: -.1, ux: .24, uy: -.2, uz: .06, hy: -.1, hr: 0, ht: .12, rx: .15, rl: 1.2, lx: -.35, ll: .6, bd: .05 }],
    [1.6, { ax: -1.6, bz: 1.6, ux: .14, hy: .12, ht: -.1, rx: .1, rl: 1.35, lx: -.2, ll: .4 }],
    [2.7, { ax: -1.62, ux: .1, uz: .1, hy: .34, ht: .1, rx: .2, rl: 1.4, lx: -.35, ll: .7 }],
    [3.05, { ax: -2.2, az: -.8, al: -.5, bx: -1.2, bz: 1.0, ux: -.2, uy: -.7, hy: .5, ht: 0, rx: .3, rl: 1.5, lx: -.8, ll: 1.4, bd: -.5 }],
    [3.24, { ax: -1.0, az: .8, al: -.03, bx: .9, bz: 1.0, bl: -.4, ux: .66, uy: .85, uz: -.12, hy: -.42, hz: .25, hr: .4, rx: 1.05, rl: .7, lx: -1.35, ll: 1.65, bd: .1 }],
    [3.5, { ax: -.9, az: .95, ux: .6, uy: .9, hy: -.4 }],
    [3.75, { ax: -.6, az: .3, al: -.5, bx: .2, bz: .5, ux: .2, uy: .3, uz: 0, hy: -.14, hz: .1, hr: .1, rx: .4, rl: .3, lx: -.45, ll: .5, bd: -1.4 }],
  ],
  thrust: [   // the body lies in the water (life.js): arms along it are ahead at -3. Coiled, then one long line from the toes to the tip
    [.14, { ax: -.9, az: -.55, al: -2.0, bx: -2.6, bz: .1, bl: -.2, ux: .22, uy: -.6, uz: 0, rx: -.75, rl: 1.5, lx: -.95, ll: 1.7, bd: .1 }],
    [.26, { ax: -2.85, az: .05, al: -.04, bx: .25, bz: .3, bl: -.15, ux: -.16, uy: .55, rx: .3, rl: .1, lx: .22, ll: .16, bd: .12 }],
    [.48, { ax: -2.8, az: .08, al: -.06, bx: .35, bz: .35, uy: .6, rx: .12, rl: .2, lx: .3, ll: .1, bd: .1 }],
    [.86, { ax: -1.5, az: -.35, al: -.8, bx: -1.2, bz: .6, bl: -.7, ux: 0, uy: 0, rx: -.2, rl: .6, lx: .1, ll: .3, bd: -1.0 }],
  ],
  draw: [
    [.16, { ax: -2.3, az: 1.0, al: -1.1, bx: -.6, bz: .9, bl: -.5, ux: .1, uy: .95, uz: -.1, rx: .4, rl: .5, lx: -.7, ll: 1.1, bd: -.4 }],
    [.32, { ax: -2.0, az: -.2, al: -.1, bx: -1.6, bz: .6, uy: -.1, rx: -.3, rl: .7, lx: .2, ll: .5, bd: .05 }],
    [.46, { ax: -1.6, az: -1.35, al: -.05, bx: -2.3, bz: .1, bl: -.5, ux: -.05, uy: -.95, uz: .14, rx: -.7, rl: .9, lx: .45, ll: .3, bd: .1 }],
    [.95, { ax: -1.3, az: -.5, al: -.7, bx: -1.3, bz: .5, bl: -.7, ux: 0, uy: 0, uz: 0, rx: 0, rl: .4, lx: 0, ll: .5, bd: -1.0 }],
  ],
};
// the keys as arrays, holes filled from the key before
const KEYS = MOVES.map(mv => { let last = {}; return P[mv.name].map(([t, k]) => { last = { ...last, ...k }; return { t, v: Float32Array.from(CH, n => last[n] ?? 0) }; }); });
/** pose of a move at time T, coming from pose `from`; out = Float32Array(N) */
function sample(keys, T, from, out) {
  let i = 0; while (i < keys.length && T >= keys[i].t) i++; if (i === keys.length) { out.set(keys[i - 1].v); return; }
  const b = keys[i], a = i ? keys[i - 1] : { t: 0, v: from }, z = i > 1 ? keys[i - 2] : i ? { t: 0, v: from } : null, d = keys[i + 1], h = b.t - a.t, u = Math.max(0, (T - a.t) / h), u2 = u * u, u3 = u2 * u;
  for (let c = 0; c < N; c++) {
    let ma = z ? (b.v[c] - z.v[c]) / (b.t - z.t) : 0, mb = d ? (d.v[c] - a.v[c]) / (d.t - a.t) : 0; const s = (b.v[c] - a.v[c]) / h, lim = 3 * Math.abs(s) + .4;
    ma = Math.max(-lim, Math.min(lim, ma)); mb = Math.max(-lim, Math.min(lim, mb));
    out[c] = (2 * u3 - 3 * u2 + 1) * a.v[c] + (u3 - 2 * u2 + u) * h * ma + (3 * u2 - 2 * u3) * b.v[c] + (u3 - u2) * h * mb;
  }
}
/** turn the whole body around its middle (height c) */
export function flip(m, ang, c = .85) { m.hips.rotation.x = ang; m.hips.position.y += c - c * Math.cos(ang); m.hips.position.z -= c * Math.sin(ang); }

export const combatPoses = {
  name: 'combatPoses', order: 71, deps: ['system:character', 'system:combat', 'player', 'ecs'],
  create({ 'system:character': character, 'system:combat': combat, player, ecs }) {
    void ecs; const state = new WeakMap(), now = new Float32Array(N), set = (o, k) => { for (const n in k) o[CH.indexOf(n)] = k[n]; };
    const read = (m, o) => { const p = m.P; set(o, { ax: p.armR.rotation.x, az: p.armR.rotation.z, al: p.armR.lower.rotation.x, bx: p.armL.rotation.x, bz: p.armL.rotation.z, bl: p.armL.lower.rotation.x, ux: m.upper.rotation.x, uy: m.upper.rotation.y, uz: m.upper.rotation.z, hy: m.hips.position.y, hz: 0, hr: 0, ht: m.hips.rotation.z, rx: p.legR.rotation.x, rl: p.legR.lower.rotation.x, lx: p.legL.rotation.x, ll: p.legL.lower.rotation.x, bd: REST }); return o; };
    /** swim: the body's own angle in the water is left alone */
    function write(m, o, w, legs, swim = false) {
      const p = m.P, R = (r, k, v) => { r[k] = mix(r[k], v, w); }, L = (r, k, v) => { r[k] = mix(r[k], v, w * legs); };
      R(p.armR.rotation, 'x', o[0]); R(p.armR.rotation, 'z', o[1]); R(p.armR.lower.rotation, 'x', Math.min(0, o[2])); R(p.armL.rotation, 'x', o[3]); R(p.armL.rotation, 'z', o[4]); R(p.armL.lower.rotation, 'x', Math.min(0, o[5]));
      R(m.upper.rotation, 'x', o[6]); R(m.upper.rotation, 'y', o[7]); R(m.upper.rotation, 'z', o[8]); if (!swim) { m.hips.position.y = mix(m.hips.position.y, o[9], w); m.hips.position.z = o[10] * w; m.hips.rotation.y = o[11] * w; R(m.hips.rotation, 'z', o[12]); }
      L(p.legR.rotation, 'x', o[13]); L(p.legR.lower.rotation, 'x', Math.max(0, o[14])); L(p.legL.rotation, 'x', o[15]); L(p.legL.lower.rotation, 'x', Math.max(0, o[16]));
      const turn = Math.max(-1.1, Math.min(1.1, -(o[7] + o[11]) * .85)); R(p.head.rotation, 'y', turn); R(p.head.rotation, 'x', -o[6] * .75);   // the eyes stay on the enemy
    }
    character.addPose((e, m, t, b, dt) => {
      if (m.dead) return;   // game/survival/deaths.js
      const a = combat.acts.get(e), me = e === player, S = combat.S, A = m.P.armR.rotation, AL = m.P.armR.lower.rotation, L = m.P.armL.rotation, U = m.upper.rotation, it = m.item && m.item.userData.sword ? m.item : null; m.spin = 0; let blade = REST;
      let q = state.get(m); if (!q) { if (!a && !(me && S.held)) return; state.set(m, q = { act: null, from: new Float32Array(N), last: new Float32Array(N), w: 0, legs: 1 }); }
      m.noFlow = !!a || q.w > .3;   // these curves are smooth already: no filter over them
      if (a && a.mv && (a.t >= 0 || a.i !== M.slam)) {
        if (q.act !== a) { if (q.w > .03) q.from.set(q.last); else read(m, q.from); q.act = a; q.twirl = 0; }
        sample(KEYS[a.i], a.t, q.from, now); q.last.set(now); q.w = 1; q.legs = a.i === M.whirlwind || a.i === M.finish || a.i === M.slam ? 1 : 1 - .5 * sm(m.sp / 5) * (a.t > a.mv.next ? 1 : 0);
        q.swim = !!a.mv.water; write(m, now, 1, q.legs, q.swim); blade = now[17]; m.spin = turned(a.mv.name, a.t); if (a.i === M.finish) blade -= TAU * sm((a.t - .72) / .34);   // the twirl
        if (a.i === M.whirlwind) { const k = Math.min(1, a.t * 2) * sm((3.1 - a.t) * 4); m.hips.rotation.x = .1 * Math.sin(m.spin * .33) * k; m.hips.position.y += .05 * Math.sin(a.t * 9) * k; }
      } else {
        q.act = null; if (q.w > .01) { q.w = a && a.dodge ? 0 : q.w * Math.exp(-dt * 9); write(m, q.last, sm(q.w), q.legs, q.swim); blade = mix(REST, q.last[17], sm(q.w)); }
        if (a && a.dodge) {   // back flip, side hop or roll, stretched and rounded
          const d = a.dodge, k = Math.min(1, d.t / DODGE.dur), arc = Math.sin(k * 3.1416), tuck = Math.sin(Math.min(1, k * 1.15) * 3.1416);
          if (d.kind === 0) { flip(m, -TAU * sm(k * 1.06), .95); m.hips.position.y += arc * .3; A.x = mix(A.x, -2.7, arc); L.x = mix(L.x, -2.7, arc); U.x = -.35 * arc; } else if (d.kind === 2) { flip(m, TAU * sm(k * 1.04), .55); m.hips.position.y -= arc * .12; A.x = mix(A.x, -1.2, arc); L.x = mix(L.x, -1.2, arc); U.x = .7 * tuck; }
          else { m.hips.rotation.z = -d.s * arc * .55; m.hips.rotation.y = d.s * .3 * arc; A.z = -.9 * arc; L.z = .9 * arc; U.x = .25 * arc; }
          for (const [g, s] of [[m.P.legL, 1], [m.P.legR, -1]]) { g.rotation.x = -(d.kind === 1 ? .5 + .5 * s * d.s : 1.5) * tuck; g.lower.rotation.x = (d.kind === 1 ? 1 : 2) * tuck; } if (d.kind) { A.z = mix(A.z, -.7, tuck); L.z = mix(L.z, .7, tuck); }
          read(m, q.last); q.last[9] = 0; q.last[12] = 0; q.w = .6;
        } else if (a && a.i === M.slam) {   // in the air: a front flip on the way up, then all the weight behind the blade
          const T = a.air = (a.air || 0) + dt, f = sm(T / .34), k = sm((T - .2) / .16), up = 1 - k; if (f < 1) flip(m, TAU * f, .9);
          A.x = mix(-2.2, -2.95, k); A.z = -.12; AL.x = mix(-1.3, -.5, k); L.x = mix(-1.6, -2.6, k); L.z = -.2; m.P.armL.lower.rotation.x = -.8; U.x = mix(.6, -.42, k); U.y = 0; U.z = 0; blade = mix(-1.2, -.75, k); m.P.head.rotation.x = .45 * k;
          m.P.legL.rotation.x = mix(-1.5, -1.05, k); m.P.legL.lower.rotation.x = mix(2, 1.5, k); m.P.legR.rotation.x = mix(-1.5, .35, k); m.P.legR.lower.rotation.x = mix(2, 1.25, k); void up; read(m, q.last); q.last[17] = blade; q.w = .9;
        } else if (me && S.held) {
          const ch = sm(S.charge / combat.CHARGE), g = S.lock !== null ? 1 : 0; m.guard = mix(m.guard || 0, g, Math.min(1, dt * 8)); const w = m.guard, bob = Math.sin(m.time * 3.1);
          if (w > .02) { A.x = mix(A.x, -1.05 + .05 * bob, w); A.z = mix(A.z, -.28, w); AL.x = mix(AL.x, -.75, w); U.y = mix(U.y, -.38, w * .8); U.x += .1 * w; blade = mix(blade, -1.35 + .05 * bob, w); L.x = mix(L.x, -.5, w); L.z = mix(L.z, .25, w); m.P.armL.lower.rotation.x = mix(m.P.armL.lower.rotation.x, -1, w); m.hips.position.y -= (.05 + .012 * bob) * w * (1 - sm(m.sp / 3)); m.P.head.rotation.y = mix(m.P.head.rotation.y, .3, w * .8); }
          if (ch > 0) { const j = ch >= 1 ? Math.sin(m.time * 50) * .014 : 0, still = ch * (1 - sm(m.sp / 3)); A.x = mix(A.x, .85, ch); A.z = mix(A.z, -1.0, ch); AL.x = mix(AL.x, -.15, ch); U.y = mix(U.y, -1.0, ch); U.x = mix(U.x, .4, ch); L.x = mix(L.x, -1.1, ch); L.z = mix(L.z, .1, ch); m.P.armL.lower.rotation.x = mix(m.P.armL.lower.rotation.x, -.6, ch); m.hips.position.y -= .2 * ch; m.P.head.rotation.y += .85 * ch; m.P.legL.rotation.x = mix(m.P.legL.rotation.x, -.75, still); m.P.legL.lower.rotation.x = mix(m.P.legL.lower.rotation.x, .95, still); m.P.legR.rotation.x = mix(m.P.legR.rotation.x, .45, still); m.P.legR.lower.rotation.x = mix(m.P.legR.lower.rotation.x, .75, still); blade = mix(blade, -.4, ch); U.z += j; }
        }
      }
      if (it) { it.rotation.x = blade - (a ? 0 : m.twirl || 0); if (me && it.userData.glow) it.userData.glow(S.rage > 0 || (a && a.i === M.whirlwind) ? 1 : S.energy >= 100 ? .75 + .25 * Math.sin(m.time * 7) : S.energy / 260 + (S.charge > 0 ? Math.min(1, S.charge / combat.CHARGE) * .6 : 0), (S.energy >= 100 || (a && a.i === M.whirlwind)) && S.rage <= 0); }
    });
    return {};
  },
};

// ---- after-images: for a blink the fighter leaves flat, bright copies of the body behind (only the ten boxes of the body, no hair or cloth)
export function ghosts({ scene }, THREE) {
  const list = [], colours = [0x8ff8e2, 0x8fd3ff, 0xc8a8ff];
  return {
    add(m, k = 0) {
      let g = list.find(x => x.t <= 0); if (!g) { if (list.length >= 6) return; g = { t: 0, o: new THREE.Group(), mat: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: .4 }), box: [] }; g.o.userData.noTint = true; g.o.renderOrder = 35; scene.add(g.o); list.push(g); }
      const src = [m.P.head, m.P.body, ...['armL', 'armR', 'legL', 'legR'].flatMap(n => [m.P[n], m.P[n].lower])]; m.root.updateMatrixWorld(true);
      src.forEach((s, i) => { let b = g.box[i]; if (!b) { b = g.box[i] = new THREE.Mesh(s.geometry, g.mat); b.matrixAutoUpdate = false; b.frustumCulled = false; g.o.add(b); } b.geometry = s.geometry; b.matrix.copy(s.matrixWorld); b.matrixWorldNeedsUpdate = true; });
      g.mat.color.setHex(colours[k % 3]); g.t = g.d = .26; g.o.visible = true;
    },
    update(dt) { let any = false; for (const g of list) { if (g.t <= 0) continue; g.t -= dt; any = true; g.mat.opacity = .42 * Math.max(0, g.t / g.d); if (g.t <= 0) g.o.visible = false; } return any; },
  };
}
