// The list of all clips. A clip is one movement and nothing else: it does not know who plays it, what else is going on, or how it is seen.
//
//   clip('wave', { dur: 1.9, layer: ACT, group: 'greeting', pose(p, t, a) { p.R(-2.75, -.4, -.25); } })
//
//   dur     seconds (loop: true = one round, goes on until nobody asks for it any more)
//   layer   what it lies on (below). Clips of one layer share the body: the newest gets the arm both want
//   pose    (p, t, a): p = Pen (pose.js), t = seconds since it began, a = what it was told ({speed: 3}, ...). No memory, no random numbers: the same t gives the same pose, so
//           it can be stopped, slowed down and played backwards (the zoo does)
//   keys    instead of pose, or before it: key poses [[t, {R: [x, z, e], ...}], ...] joined by smooth curves (keyed(), below)
//   full    it needs the whole body: legs do not go on walking under it
//   in, out seconds the body takes to get into it and out again (inertia, animator.js)
//   soft    parts it uses only if nobody else wants them (the other arm swinging along while one draws a sword)
//   round   a loop whose end does not meet its beginning (a number that starts over);  hold: a loop that arrives somewhere and stays
//   cuts    seconds at which one part of a long act ends and the next begins somewhere else: [1.75, [20.8, .08]] (second, or [second, how long the body takes]). The body gets there by its own inertia
//   demo    a for the zoo and the tests: an object, or t => object
//   feel    what the face does: 'happy', or [[second, feeling], ...]
//   fp      the same movement for the eye of whoever does it (client/anim/fp.js)
import { sm, clamp, mix, Pen, newPose, clearPose, PARTS } from './pose.js';
/** what lies on what. MOVE: getting about; STATE: how one is (jumping, tired, crouching); CARRY: something in the hand; ACT: what one does; HANDS: quick things over it (draw, use, place); HIT: jolts; FULL: nothing else matters */
export const MOVE = 0, STATE = 1, CARRY = 2, ACT = 3, HANDS = 4, HIT = 5, FULL = 6, LAYERS = ['move', 'state', 'carry', 'act', 'hands', 'hit', 'full'];
export const CLIPS = new Map();
export function clip(name, c) {
  if (CLIPS.has(name)) throw new Error('two clips are called ' + name);
  c = { name, dur: 1, layer: ACT, group: 'other', loop: false, full: false, in: .16, out: .24, demo: {}, feel: null, soft: [], round: false, ...c }; if (c.keys) { const k = keyed(c.keys), more = c.pose; c.pose = more ? (p, t, a) => { k(p, t); more(p, t, a); } : k; }
  if (c.layer === FULL) c.full = true; CLIPS.set(name, c); return c;
}
/** several at once: clips({ nod: {...}, shrug: {...} }, { group: 'gestures' }) */
export const clips = (list, base = {}) => { for (const n in list) clip(n, { ...base, ...list[n] }); };
export const demoOf = (c, t) => typeof c.demo === 'function' ? c.demo(t) : c.demo;
/** the change of parts between second t0 and t1 of a clip: how long it takes, 0 = none */
export function cutAt(c, t0, t1) { if (!c.cuts || t1 <= t0 || t1 - t0 > .25) return 0; const s0 = c.start || 0, lap = c.loop ? c.dur - s0 : 0, at = t => lap && t > s0 ? s0 + (t - s0) % lap : t, a = at(t0), b = at(t1); let T = 0; for (const q of c.cuts) { const [s, d] = q.length ? q : [q, .2]; if (a <= b ? a < s && b >= s : a < s || b >= s) T = Math.max(T, d); } return T; }
const probe = new Pen(newPose());
/** which parts of the body a clip uses: found by playing it once */
export function partsOf(c) {
  if (c.parts) return c.parts; const seen = probe.seen = new Set(); for (let i = 0; i <= 24; i++) { clearPose(probe.p); probe.open(1); const t = i / 24 * c.dur * .999; c.pose(probe, t, demoOf(c, t)); } probe.seen = null; return c.parts = PARTS.filter(p => seen.has(p));
}

// ---- time. S-curves and bumps to build movements from (T = now)
export const S = Math.sin, C = Math.cos, abs = Math.abs, fr = x => x - Math.floor(x);
/** 0 before a, 1 from b on */
export const ramp = (T, a, b) => sm((T - a) / (b - a)), lin = (T, a, b) => clamp((T - a) / (b - a));
/** comes in from a to b, stays, goes from c to d */
export const on = (T, a, b, c, d) => ramp(T, a, b) * (1 - ramp(T, c, d));
/** in for a seconds, out for b, over a clip of d seconds */
export const env = (T, d, a = .2, b = .3) => Math.min(sm(T / a), sm((d - T) / b));
/** a bump: 0 outside a..b, 1 in the middle */
export const bump = (T, a, b) => { const u = (T - a) / (b - a); return u <= 0 || u >= 1 ? 0 : S(u * Math.PI) ** 2; };
/** a flash that dies away */
export const glow = (T, a, len = .5) => T < a ? 0 : Math.exp((a - T) / len);
/** fast there, past the end, and settles: what makes a move snap */
export const snap = (T, a, d = .16, over = .18) => { const u = (T - a) / d; if (u <= 0) return 0; if (u < 1) return 1 - (1 - u) ** 3; const v = u - 1; return 1 + over * S(Math.min(v * 2.6, Math.PI)) * Math.exp(-v * 1.4); };
/** a fall: slow, then fast, one small bounce */
export const drop = (T, a, d) => { const u = (T - a) / d; if (u <= 0) return 0; if (u < 1) return u * u; const v = (u - 1) * d; return v < .24 ? 1 - .07 * S(v / .24 * Math.PI) : 1; };
/** a closed smooth curve through [time 0..1, value] keys */
export function cyc(K, u) { u -= Math.floor(u); const n = K.length; let i = n - 1; while (i > 0 && K[i][0] > u) i--; const at = j => { const w = Math.floor(j / n), k = K[j - w * n]; return [k[0] + w, k[1]]; }, [t0, a] = at(i), [t1, b] = at(i + 1), [tp, p] = at(i - 1), [tn, q] = at(i + 2), h = t1 - t0, x = (u - t0) / h, ma = (b - p) / (t1 - tp) * h, mb = (q - a) / (tn - t0) * h, x2 = x * x, x3 = x2 * x; return a * (2 * x3 - 3 * x2 + 1) + ma * (x3 - 2 * x2 + x) + b * (3 * x2 - 2 * x3) + mb * (x3 - x2); }

// ---- key poses. What a key leaves out stays as in the key before it. The curve goes through every key without stopping there (cubic Hermite, never far past a key), so a wind-up rolls into
// the blow; two equal keys hold the pose.
const KEYS = { R: 3, L: 3, legs: 4, spread: 2, trunk: 3, look: 3, tilt: 2, pitch: 1, roll: 1, spin: 1, up: 1, fwd: 1, side: 1, item: 1, squash: 1, jaw: 1, shR: 3, shL: 3, air: 1 };
export function keyed(list) {
  const used = Object.keys(KEYS).filter(n => list.some(k => k[1][n] !== undefined)), at = [], ch = used.flatMap(n => Array.from({ length: KEYS[n] }, (_, i) => [n, i])); const last = ch.map(([n, i]) => { const k = list.find(q => q[1][n] !== undefined)[1][n]; return KEYS[n] > 1 ? k[i] : k; });
  for (const [t, k] of list) { ch.forEach(([n, i], j) => { if (k[n] !== undefined) last[j] = KEYS[n] > 1 ? k[n][i] : k[n]; }); at.push({ t, v: Float32Array.from(last) }); }
  const v = new Float32Array(ch.length), first = {}; ch.forEach(([n], j) => { first[n] ??= j; });
  return (p, T) => {
    let i = 0; while (i < at.length - 1 && T >= at[i + 1].t) i++; const a = at[i], b = at[Math.min(i + 1, at.length - 1)], z = at[Math.max(0, i - 1)], d = at[Math.min(i + 2, at.length - 1)], h = b.t - a.t, u = h > 0 ? clamp((T - a.t) / h) : 0, u2 = u * u, u3 = u2 * u;
    for (let c = 0; c < v.length; c++) { const s = h > 0 ? (b.v[c] - a.v[c]) / h : 0, lim = 3 * Math.abs(s) + .4; let ma = a !== z ? (b.v[c] - z.v[c]) / (b.t - z.t || 1) : 0, mb = d !== b ? (d.v[c] - a.v[c]) / (d.t - a.t || 1) : 0; if (s === 0) ma = mb = 0; ma = clamp(ma, -lim, lim); mb = clamp(mb, -lim, lim); v[c] = (2 * u3 - 3 * u2 + 1) * a.v[c] + (u3 - 2 * u2 + u) * h * ma + (3 * u2 - 2 * u3) * b.v[c] + (u3 - u2) * h * mb; }
    for (const n of used) { const j = first[n]; switch (n) {
      case 'R': p.R(v[j], v[j + 1], Math.min(0, v[j + 2])); break; case 'L': p.L(v[j], v[j + 1], Math.min(0, v[j + 2])); break; case 'legs': p.legs(v[j], Math.max(0, v[j + 1]), v[j + 2], Math.max(0, v[j + 3])); break; case 'spread': p.spread(v[j], v[j + 1]); break;
      case 'trunk': p.trunk(v[j], v[j + 1], v[j + 2]); break; case 'look': p.look(v[j], v[j + 1], v[j + 2]); break; case 'tilt': p.tilt(v[j], v[j + 1]); break; case 'shR': p.shrug(-1, v[j], v[j + 1], v[j + 2]); break; case 'shL': p.shrug(1, v[j], v[j + 1], v[j + 2]); break; case 'air': p.air(v[j]); break; default: p[n](v[j]); } }
  };
}
export { sm, mix, clamp };
