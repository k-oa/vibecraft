// Gestures: small pieces of acting that any character model can play (players: game/player/client/life.js, goblins: game/goblins). A gesture is
// a function of time that blends itself over whatever the body does. Curves are sines and eased ramps, the parts of the body follow each
// other with a little delay, and the character system filters every joint afterwards (flow), so nothing snaps.
//   GESTURES[name] = { dur (seconds; loop: goes on), pose(q, T, k) }   k = weight 0..1, q = rig(m)
// Angles: arm x forward (-) up to straight up (-3.1), z out (-, right arm) or across (+), l = elbow; mirrored gestures swap the arms.
const PX = 1.8 / 32;   // = character.js PX (not imported: the server reads the names from this file too)
export const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, mix = (a, b, k) => a + (b - a) * k;
const S = Math.sin, C = Math.cos, abs = Math.abs, TAU = 6.2832;
const clamp01 = x => Math.max(0, Math.min(1, x));
/** 0 -> 1 -> 0 over a gesture: in for `a` seconds, out for `b` */
export const env = (T, d, a = .28, b = .35) => Math.min(sm(T / a), sm((d - T) / b));
/** a bump: 0 outside t0..t1, 1 in the middle */
const bump = (T, t0, t1) => { const u = (T - t0) / (t1 - t0); return u <= 0 || u >= 1 ? 0 : S(u * 3.1416) ** 2; };

// ---- hands that have a place to be: on the head, on a pane of glass, round a rope. The pose only says where; the arm is bent there once all poses are done (arms.js, which
// also keeps arms out of the head). side 1 = left, -1 = right; space 'head' | 'top' (pixels, x out to that side) or 'body' (metres, x left); pole = where the elbow points: [out, up, ahead]
const DOWN = [.75, -1, -.2], SIDE = [1, .15, .1], UP_ = [1, .55, -.15];
export function hold(m, s, space, x, y, z, k = 1, pole = DOWN) { if (k > .004) (m.holds || (m.holds = [])).push({ s, head: space !== 'body', top: space === 'top', x, y, z, k: Math.min(1, k), pole }); }

const rigs = new WeakMap();
/** handles for posing a model: every call blends towards its angles by k */
export function rig(m) {
  let q = rigs.get(m); if (q) return q; const P = m.P, F = m.dims.size / 12;
  const arm = (a, s, x, z, l, k) => { a.rotation.x = mix(a.rotation.x, x, k); a.rotation.z = mix(a.rotation.z, z * s, k); a.lower.rotation.x = mix(a.lower.rotation.x, l, k); };
  q = {
    m, F, mirror: false,
    R: (x, z, l, k = 1) => q.mirror ? arm(P.armL, -1, x, z, l, k) : arm(P.armR, 1, x, z, l, k),
    L: (x, z, l, k = 1) => q.mirror ? arm(P.armR, 1, x, -z, l, k) : arm(P.armL, 1, x, z, l, k),
    /** both arms alike (z as for the right one) */
    both: (x, z, l, k = 1) => { arm(P.armR, 1, x, z, l, k); arm(P.armL, -1, x, z, l, k); },
    legs(rx, rl, lx, ll, k = 1) { const a = q.mirror ? P.legL : P.legR, b = q.mirror ? P.legR : P.legL; a.rotation.x = mix(a.rotation.x, rx, k); a.lower.rotation.x = mix(a.lower.rotation.x, rl, k); b.rotation.x = mix(b.rotation.x, lx, k); b.lower.rotation.x = mix(b.lower.rotation.x, ll, k); },
    /** a hand on the own head (pixels: out to its side, up from the chin, ahead: 4 is the face), or over the hat (rt, lt) */
    rh: (x, y, z, k = 1, pole) => hold(m, q.mirror ? 1 : -1, 'head', x, y, z, k, pole), lh: (x, y, z, k = 1, pole) => hold(m, q.mirror ? -1 : 1, 'head', x, y, z, k, pole),
    rt: (x, y, z, k = 1, pole) => hold(m, q.mirror ? 1 : -1, 'top', x, y, z, k, pole), lt: (x, y, z, k = 1, pole) => hold(m, q.mirror ? -1 : 1, 'top', x, y, z, k, pole),
    /** added to what is there */
    torso(x, y = 0, z = 0) { const s = q.mirror ? -1 : 1; m.upper.rotation.x += x; m.upper.rotation.y += y * s; m.upper.rotation.z += z * s; },
    head(x, y = 0, z = 0) { const s = q.mirror ? -1 : 1; P.head.rotation.x += x; P.head.rotation.y += y * s; P.head.rotation.z += z * s; },
    down(h) { m.hips.position.y -= h * F; }, fwd(d) { m.hips.position.z += d; }, side(d) { m.hips.position.x += d * (q.mirror ? -1 : 1); },
    tilt(y = 0, z = 0) { const s = q.mirror ? -1 : 1; m.hips.rotation.y += y * s; m.hips.rotation.z += z * s; },
    /** knees bent by b (0..1), feet stay on the floor */
    crouch(b, k = 1) { const a = 1.05 * b; q.legs(-a, a * 1.9, -a * .92, a * 1.85, k); q.down((1 - C(a)) * .62 * k + .06 * b * k); },
    /** turn the whole body around a point c above the feet */
    pitch(a, c = .85) { c *= F; m.hips.rotation.x += a; m.hips.position.y += c - c * C(a); m.hips.position.z -= c * S(a); },
    roll(a, c = .8) { c *= F; m.hips.rotation.z += a; m.hips.position.y += c - c * C(a); m.hips.position.x += c * S(a); },
    /** sitting on the ground, legs out */
    sit(k, lean = .05) { m.hips.position.y -= (m.dims.size - 2.2) * PX * k; q.legs(-1.42, .22, -1.5, .34, k); P.legR.rotation.z = -.2 * k; P.legL.rotation.z = .2 * k; m.upper.rotation.x = mix(m.upper.rotation.x, lean, k); },
  };
  rigs.set(m, q); return q;
}

export const GESTURES = {
  stretch: { dur: 2.9, pose(q, T, k) { const u = sm(T / 1.1) * (1 - sm((T - 1.9) / .7)), w = S(T * 5) * .05 * u; q.R(-2.95 * u, -.28 + w, -.35 * (1 - u) - .1, k); q.L(-2.8 * u, .34 + w, -.5 * (1 - u) - .15, k); q.torso(-.26 * u * k, w * k, .12 * S(T * 1.7) * u * k); q.head(-.4 * u * k, 0, w * k); q.down(-.05 * u * k); } },
  yawn: { dur: 2.7, pose(q, T, k) { const u = bump(T, .15, 2.5), o = sm(T / .55) * (1 - sm((T - 1.7) / .7)), p = S(T * 9) * .25 * u; q.rh(.4 + .3 * p, 1.4, 5.1 + .5 * u, k * o, [.8, -.75, .15]); q.L(-.15 * u, .14 + .3 * u, -.25 - .3 * u, k * .8); q.torso(-.2 * u * k, 0, .07 * u * k); q.head(-.42 * u * k, .06 * u * k, .12 * u * k); q.down(-.03 * u * k); } },
  scratch: { dur: 2.3, pose(q, T, k) { const u = env(T, 2.3, .34, .4), f = S(T * 22) * u; q.rh(3.4 + .3 * f, 4.6 + .9 * f, -4.7, k * u, [1, .5, -.25]); q.L(.05, .12, -.2, k * u * .5); q.torso(.05 * k * u, .06 * k * u, -.07 * k * u); q.head(.2 * k * u, .16 * k * u, .2 * k * u + f * .02); q.down(.01 * f * k); } },
  itch: { dur: 1.9, pose(q, T, k) { const u = env(T, 1.9), f = S(T * 19) * u; q.R(.62 + f * .07, .3, -1.0 + f * .22, k * u); q.torso(.1 * k * u, -.22 * k * u, .1 * k * u); q.head(-.06 * k, .35 * k * u); q.tilt(0, .07 * k * u); } },
  look: { dur: 3.4, pose(q, T, k) { const u = env(T, 3.4, .35, .45), y = S(T * 1.75) * .62; q.rh(.2, 7.2, 5.5, k * u, SIDE); q.L(.15, .35, -1.3, k * u * .8); q.torso(.16 * k * u, y * .55 * k * u); q.head(-.05 * k * u, y * .75 * k * u); q.side(-S(T * 1.75) * .03 * k); } },
  hips: { dur: 4.2, pose(q, T, k) { const u = env(T, 4.2, .4, .5), s = S(T * 1.3); q.both(.3, -.62, -1.42, k * u); q.tilt(0, s * .05 * k * u); q.side(s * .035 * k * u); q.torso(-.05 * k * u, s * .1 * k * u, -s * .07 * k * u); q.head(-.03, s * .22 * k * u, s * .05 * k * u); } },
  tap: { dur: 3, pose(q, T, k) { const u = env(T, 3, .35, .4), f = Math.max(0, S(T * 9)); q.R(-.78, .62, -1.5, k * u); q.L(-.7, -.6, -1.62, k * u); q.legs(-.22 - f * .1, .1 + f * .26, .04, 0, k * u); q.tilt(0, .05 * k * u); q.torso(-.04 * k * u); q.head(.06 * k * u, S(T * .9) * .3 * k * u, .08 * k * u); } },
  laugh: { dur: 2, pose(q, T, k) { const u = env(T, 2, .2, .4), b = abs(S(T * 11)) * u; q.R(-.72, .62, -1.35, k * u); q.L(-.62, -.55, -1.3, k * u); q.torso((-.2 + .13 * b) * k * u, 0, S(T * 3) * .07 * k * u); q.head((-.34 + .12 * b) * k * u, 0, S(T * 5.5) * .08 * k * u); q.down(.06 * b * k); } },
  cry: { dur: 2.8, pose(q, T, k) { const u = env(T, 2.8), s = S(T * 8.5), r = S(T * 11) * .55; q.rh(2 + r, 2.6 + .3 * s, 5.2, k * u, [.8, -.8, .3]); q.lh(2 - r, 2.6 - .3 * s, 5.2, k * u, [.8, -.8, .3]); q.torso((.3 + s * .045) * k * u); q.head(.26 * k * u, S(T * 2.2) * .12 * k * u); q.down(.045 * (1 + s) * k * u); } },
  clap: { dur: 2.2, pose(q, T, k) { const u = env(T, 2.2), s = .5 + .5 * S(T * 15); q.both(-1.35, .02 + .3 * s, -.62, k * u); q.torso(.04 * k * u, 0, S(T * 3.7) * .06 * k * u); q.down(.03 * s * k * u); q.head(-.08 * k * u, 0, S(T * 3.7) * .1 * k * u); } },
  wave: { dur: 1.9, pose(q, T, k) { const u = env(T, 1.9, .22, .35), s = S(T * 11); q.R(-2.75, -.42 + s * .3, -.25 + s * .1, k * u); q.L(.1, .2, -.25, k * u); q.torso(-.05 * k * u, 0, .1 * k * u); q.head(-.1 * k * u, 0, -.12 * k * u + s * .03 * u); q.down(-.02 * abs(s) * k * u); } },
  point: { dur: 1.5, pose(q, T, k) { const u = sm(T / .16) * sm((1.5 - T) / .4); q.R(-1.58 - .08 * S(T * 14) * (1 - T / 1.5), -.05, -.03, k * u); q.L(-.2, .35, -.6, k * u); q.torso(.14 * k * u, .3 * k * u); q.head(0, -.25 * k * u); q.legs(.25, .15, -.4, .45, k * u); q.down(.05 * k * u); } },
  flex: { dur: 2.4, pose(q, T, k) { const u = env(T, 2.4, .25, .4), p = .5 + .5 * S(T * 6.3); q.both(-1.45 - .12 * p, -.95, -2.05 - .2 * p, k * u); q.torso(-.12 * k * u, S(T * 3.1) * .22 * k * u); q.head(-.05 * k, S(T * 3.1) * .4 * k * u); q.crouch(.16 * u, k * u); } },
  sneeze: { dur: 1.7, pose(q, T, k) { const a = sm(T / .85) * (1 - sm((T - .92) / .07)), b = sm((T - .92) / .07) * (1 - sm((T - 1.1) / .5)), j = S(T * 17) * .04 * a; q.rh(.2, mix(1, 2.2, b), mix(8.4, 5.3, b), k * Math.max(sm(a * 1.4) * .85, sm(b * 2.5)), [.85, -.7, .2]); q.L(-.35 * b, .12, -.5 * b, k * .8); q.torso((-.24 * a + .62 * b) * k, j * k); q.head((-.42 * a + .34 * b) * k, 0, j * k); q.crouch(.3 * b, k * b); } },
  rub: { dur: 2.8, pose(q, T, k) { const u = env(T, 2.8), s = S(T * 12) * .18, j = S(T * 41) * .02; q.R(-.92 + s * .3, .78, -1.55 + s, k * u); q.L(-.92 - s * .3, -.78, -1.55 - s, k * u); q.torso((.14 + j) * k * u, j * 2 * k); q.head(.16 * k * u, S(T * 2) * .12 * k * u); q.down(.05 * k * u); } },
  wipe: { dur: 1.8, pose(q, T, k) { const u = env(T, 1.8), s = sm((T - .38) / .75); q.rh(mix(-1, 4.4, s), 6.3, mix(5.1, 4.2, s), k * u, [1, .05, .35]); q.torso(-.08 * k * u, mix(.16, -.12, s) * k * u); q.head(-.12 * k * u, mix(.12, -.18, s) * k * u, .06 * k * u); } },
  fan: { dur: 2.6, pose(q, T, k) { const u = env(T, 2.6), s = S(T * 15); q.rh(1.4 + 1.5 * s, 2.6, 8.6 - .5 * s, k * u, [.7, -.9, .1]); q.L(.15, .3, -.2, k * u * .7); q.torso(-.1 * k * u, 0, -.05 * k * u); q.head(-.24 * k * u, S(T * 1.4) * .15 * k * u); } },
  kick: { dur: 1.2, pose(q, T, k) { const a = bump(T, 0, .55), b = bump(T, .38, 1.1); q.legs(.7 * a - .95 * b, .9 * a + .1 * b, 0, .1, k * Math.max(a, b)); q.torso((.1 * a - .16 * b) * k, (-.25 * a + .25 * b) * k); q.R(-.5 * a + .6 * b, -.35, -.4, k * Math.max(a, b)); q.L(.5 * a - .6 * b, .35, -.4, k * Math.max(a, b)); q.head(.25 * k * Math.max(a, b)); } },
  dust: { dur: 2, pose(q, T, k) { const u = env(T, 2), s = S(T * 13); q.R(-.35 + s * .22, .12, -.35, k * u); q.L(-.35 - s * .22, -.12, -.35, k * u); q.torso(.34 * k * u, s * .05 * k * u); q.head(.3 * k * u, s * .06 * k * u); q.crouch(.12, k * u); } },
  joy: { dur: 1.7, pose(q, T, k) { const u = env(T, 1.7, .12, .35), h = abs(S(T * 7.4)); q.both(-2.7 - .3 * h, -.45 - .2 * h, -.25 * (1 - h), k * u); q.down((-.26 * h + .08 * (1 - h)) * k * u); q.legs(-.25 * h, .7 * h, -.1 * h, .45 * h, k * u); q.head(-.3 * h * k * u); q.torso(-.1 * h * k * u, S(T * 7.4) * .1 * k * u); } },
  nod: { dur: 1.3, pose(q, T, k) { const u = env(T, 1.3, .15, .25); q.head(.2 * S(T * 13) * k * u); q.torso(.03 * S(T * 13 - .5) * k * u); } },
  shrug: { dur: 1.5, pose(q, T, k) { const u = bump(T, 0, 1.5) ** .6; q.both(-.55, -.5, -1.25, k * u); q.head(.04 * k * u, 0, .22 * k * u); q.down(-.02 * k * u); q.torso(-.04 * k * u); } },
  salute: { dur: 1.5, pose(q, T, k) { const u = sm(T / .14) * sm((1.5 - T) / .22); q.rh(3.4, 6.2, 4.9, k * u, [1, -.12, -.05]); q.L(.02, .03, -.02, k * u); q.torso(-.07 * k * u); q.head(-.08 * k * u); q.down(-.015 * k * u); } },
  hum: { dur: 5, pose(q, T, k) { const u = env(T, 5, .6, .7), s = S(T * 2.9); q.tilt(0, s * .05 * k * u); q.side(s * .03 * k * u); q.torso(0, s * .13 * k * u, -s * .08 * k * u); q.head(-.04 * k * u, -s * .1 * k * u, s * .17 * k * u); q.R(s * .12, -.1, -.3, k * u * .7); q.L(-s * .12, .1, -.3, k * u * .7); q.down(.012 * (1 + C(T * 5.8)) * k * u); } },
  bored: { dur: 4, pose(q, T, k) { const u = env(T, 4, .5, .5); q.R(-.05 + S(T * 2.2) * .28, 0, -.05, k * u); q.L(-.05 + S(T * 2.2 + .4) * .28, 0, -.05, k * u); q.torso(.2 * k * u); q.head((.1 + bump(T, 1.4, 3) * -.5) * k * u, S(T * 1.1) * .25 * k * u); q.down(.03 * k * u); } },
  // bigger tricks
  pushup: { dur: 6, pose(q, T, k) { const u = env(T, 6, .6, .7), p = .5 + .5 * S(T * 4.6 - 1.5); q.m.hips.rotation.x += (1.18 + .2 * p) * k * u; q.m.hips.position.z -= .62 * q.F * k * u; q.down(-.04 * k * u); q.legs(-.04, .06, -.04, .06, k * u); q.both(-1.42 + .55 * p, -.2 - .35 * p, -1.35 * p, k * u); q.head(-.62 * k * u); } },
  headstand: { dur: 5, pose(q, T, k) { const u = env(T, 5, .7, .7), w = S(T * 3.2) * .08 * u; q.pitch(3.14 * u * k, .82); q.down(.06 * u * k); q.both(-2.5, -.75, -.9, k * u); q.legs(S(T * 2.4) * .5, .5 + .4 * S(T * 2.4), -S(T * 2.4) * .5, .5 - .4 * S(T * 2.4), k * u); q.tilt(0, w); } },
  cartwheel: { dur: 1.25, pose(q, T, k) { const u = sm((T - .12) / .95); q.roll(-TAU * u * k, .78); const w = bump(T, 0, 1.25) ** .5; q.both(-3.0, -.35, -.05, k * w); q.legs(-.35, .1, .35, .1, k * w); q.down(-.12 * S(u * 3.14) * k); } },
  spinaround: { dur: 1.1, pose(q, T, k) { const u = sm(T / 1); q.m.spin = (q.m.spin || 0) + TAU * u * k; const w = bump(T, 0, 1.1) ** .6; q.both(-.35, -1.25, -.15, k * w); q.down(-.05 * w * k); q.legs(-.2, .9, 0, .05, k * w); } },
  // things that go on until somebody says stop
  drum: { dur: 9, loop: true, pose(q, T, k) { const a = S(T * 9.6), b = S(T * 9.6 + 3.14) * (S(T * 1.2) > .4 ? 1 : .55); q.R(-.95 - .45 * Math.max(0, a), .12, -.75 + .3 * a, k); q.L(-.95 - .45 * Math.max(0, b), -.12, -.75 + .3 * b, k); q.torso((.18 + .05 * a) * k, a * .06 * k); q.head((.1 + .1 * abs(S(T * 4.8))) * k, 0, S(T * 2.4) * .14 * k); } },
  warm: { dur: 9, loop: true, pose(q, T, k) { const r = sm(S(T * .8) * 3), s = S(T * 14) * r * .16; q.R(-1.25 + s, .12 * (1 - r) + .32 * r, -.45, k); q.L(-1.25 - s, -.12 * (1 - r) - .32 * r, -.45, k); q.torso(.16 * k, S(T * .7) * .06 * k); q.head(.08 * k, S(T * .9) * .2 * k); q.crouch(.14, k); } },
  whittle: { dur: 9, loop: true, pose(q, T, k) { const s = S(T * 5.5); q.L(-1.0, -.12, -.72, k); q.R(-1.0 - .25 * s, .3, -1.0 + .45 * s, k); q.torso(.2 * k, s * .05 * k); q.head(.32 * k, .1 * k, .08 * k); } },
  juggle: { dur: 9, loop: true, pose(q, T, k) { const a = S(T * 9), b = -a; q.R(-.72 - .32 * Math.max(0, a), -.1, -.95 - .2 * a, k); q.L(-.72 - .32 * Math.max(0, b), .1, -.95 - .2 * b, k); q.torso(-.06 * k, a * .05 * k); q.head(-.36 * k, S(T * 4.5) * .16 * k); q.down(.02 * abs(a) * k); } },
  wrestle: { dur: 9, loop: true, pose(q, T, k) { const p = S(T * 1.9) * .35 + S(T * 5.3) * .1, j = S(T * 37) * .015; q.R(-1.12, .25 + p + j, -1.15, k); q.L(-.75, -.35, -1.15, k); q.torso(.32 * k, .16 * k, (p * .35 + j) * k); q.head((-.1 + j) * k, 0, p * .5 * k); q.crouch(.5, k); } },
  stir: { dur: 9, loop: true, pose(q, T, k) { const a = T * 3.4; q.R(-1.12 + S(a) * .16, .1 + C(a) * .2, -.42 + S(a) * .16, k); q.L(.2, .4, -1.3, k); q.torso((.18 + S(a) * .03) * k, C(a) * .1 * k); q.head(.22 * k, C(a) * .06 * k, (S(T * .8) > .7 ? .2 : 0) * k); } },
  cower: { dur: 9, loop: true, pose(q, T, k) { const j = S(T * 34) * .3; q.rt(2.2, .3, -.6 + j, k, [1, .1, .75]); q.lt(2.2, .3, -.6 - j, k, [1, .1, .75]); q.crouch(.72, k); q.torso((.5 + j * .08) * k); q.head(.3 * k, j * .16); } },
  shelter: { dur: 9, loop: true, pose(q, T, k) { const s = S(T * 9) * .2; q.rt(1.9, .4, 1.5 + s, k, UP_); q.lt(1.9, .4, 1.5 - s, k, UP_); q.torso(.14 * k); q.head(.14 * k); } },
  taunt: { dur: 2.2, pose(q, T, k) { const u = env(T, 2.2, .2, .3), s = S(T * 12); q.R(-2.55 + s * .3, -.5, -.5, k * u); q.L(.35, .7, -1.45, k * u); q.tilt(S(T * 6) * .4 * k * u, s * .1 * k * u); q.legs(-.45 * Math.max(0, s), .8 * Math.max(0, s), -.45 * Math.max(0, -s), .8 * Math.max(0, -s), k * u); q.down(-.05 * abs(s) * k * u); q.head(-.12 * k * u, -S(T * 6) * .3 * k * u, s * .16 * k * u); } },
  shock: { dur: 1.2, pose(q, T, k) { const u = env(T, 1.2, .04, .3), j = S(T * 74) * .09, i = S(T * 61 + 1) * .09; q.both(-.35 + j, -1.35 + i, -.12 + j, k * u); q.torso((-.22 + j * .6) * k * u, i * .7 * k * u, j * .5 * k * u); q.head((-.4 + i) * k * u, j * 1.3 * k * u); q.legs(-.3 + j, .3 + i, .25 - j, .25 - i, k * u); q.down(-.07 * abs(S(T * 24)) * k * u); } },
  trip: { dur: 1.9, pose(q, T, k) { const f = sm(T / .3) * (1 - sm((T - 1.15) / .6)), land = sm((T - .24) / .08) * (1 - sm((T - .5) / .3)); q.m.hips.rotation.x += 1.42 * f * k; q.down((-.12 + .05 * land) * f * k); q.fwd(-.15 * f * k); q.both(-2.75, -.5, -.15 - .9 * sm((T - 1) / .3) * f, k * f); q.legs(.05 + S(T * 9) * .28 * f * (T < 1 ? 1 : 0), .5 * f, -.05 - S(T * 9) * .28 * f * (T < 1 ? 1 : 0), .5 * f, k * f); q.head(-.35 * f * k); } },
  flinch: { dur: .5, pose(q, T, k) { const u = sm(T / .05) * (1 - sm((T - .1) / .38)); q.torso(-.3 * k * u, .22 * k * u); q.head(-.3 * k * u, -.2 * k * u); q.both(-.8, -.55, -1.3, k * u * .8); q.down(.05 * k * u); } },
  // with something in the hand (never mirrored). m.toss: how high the held thing flies (character.js moves and turns it)
  toss: { dur: 3.3, pose(q, T, k) { const u = env(T, 3.3, .3, .4), n = Math.min(2, Math.floor((T - .35) / .85)), a = clamp01((T - .35 - n * .85) / .85), on = T > .35 && T < 2.9, h = on && a > .16 && a < .84 ? S((a - .16) / .68 * 3.1416) : 0, dip = on ? S(clamp01(a / .24) * 3.1416) + .8 * S(clamp01((a - .78) / .22) * 3.1416) : 0; q.R(-1.02 + .34 * dip - .3 * (on && a > .16 && a < .4 ? 1 : 0), .06, -.72, k * u); q.L(.12, .3, -1.0, k * u * .8); q.m.toss = h * (n === 1 ? 1.15 : .8) * k; q.m.tossT = T; q.head((-.42 * h + .14 * (1 - h)) * k * u, .12 * k * u); q.down(.035 * dip * k * u); q.side(.03 * k * u); } },
  edge: { dur: 3.6, pose(q, T, k) { const u = env(T, 3.6, .45, .5), s = sm((T - .8) / 1.7); q.R(-1.0, .5, -.42, k * u); q.L(-1.15 - .3 * s, mix(-.55, -.3, s), mix(-1.1, -1.0, s), k * u); q.torso(.04 * k * u, -.16 * k * u); q.head(.1 * k * u, mix(-.32, .22, s) * k * u, .16 * k * u); q.legs(-.08, .14, .06, .06, k * u); q.tilt(0, .04 * k * u); } },
  pluck: { dur: 3.2, pose(q, T, k) { const u = env(T, 3.2, .35, .4), n = [.7, 1.25, 1.8], p = n.reduce((a, x) => a + bump(T, x - .2, x + .16), 0), r = n.reduce((a, x) => a + (T > x ? Math.exp(-(T - x) * 9) * S((T - x) * 60) : 0), 0); q.R(-1.12, -.05, -.55 + r * .05, k * u); q.L(-1.02 + .1 * p, -.42 + .3 * p, -1.0 - .55 * p, k * u); q.head(.16 * k * u, .1 * k * u, -.22 * k * u); q.torso(0, .12 * k * u); } },
  tinker: { dur: 2.6, pose(q, T, k) { const u = env(T, 2.6, .25, .35), a = T % .62 / .62, t = a < .7 ? sm(a / .7) : 1 - sm((a - .7) / .3); q.R(-1.0, .3 - .1 * t, -1.0, k * u); q.L(-1.0, -.4, -1.1, k * u); q.head(.3 * k * u, .05 * k * u, .1 * k * u); q.torso(.1 * k * u); if (T > .5 && T < 2.1) q.m.twirl = (T - .5) / 1.6 * TAU * 3 * k; } },
  // reactions
  shakeoff: { dur: 1.35, pose(q, T, k) { const u = env(T, 1.35, .16, .4), f = S(T * 46), g = S(T * 46 - 1); q.crouch(.34 * u, k * u); q.torso(.38 * k * u, f * .5 * k * u, g * .1 * k * u); q.head(.2 * k * u, S(T * 46 + .9) * .85 * k * u, f * .22 * k * u); q.R(-.35 + f * .5, -.75 - g * .2, -.4, k * u); q.L(-.35 - f * .5, .75 - g * .2, -.4, k * u); q.tilt(f * .16 * k * u); } },
  shade: { dur: 3.8, pose(q, T, k) { const u = env(T, 3.8, .35, .5), y = S(T * 1.3) * .22; q.rh(0, 7.3, 5.7, k * u, [1, .3, .15]); q.L(.1, .3, -1.25, k * u); q.torso(-.07 * k * u, y * .3 * k * u); q.head(.1 * k * u, y * k * u); q.legs(-.06, .05, .1, .08, k * u); } },
  fish: { dur: 9, loop: true, pose(q, T, k) { const c = T < 1.1 ? 1 - T / 1.1 : 0, w = sm(c * 2.4) * (1 - sm(c * 2.4 - 1.4)); q.R(mix(-1.05, -2.7, w) + S(T * 1.6) * .03, .12, mix(-.62, -1.2, w), k); q.L(mix(-1.0, -2.5, w), -.3, mix(-.85, -1.4, w), k); q.torso(mix(.06, -.2, w) * k); q.head(.12 * k, S(T * .5) * .16 * k); } },
};
export const GNAMES = Object.keys(GESTURES), GI = Object.fromEntries(GNAMES.map((n, i) => [n, i]));
/** play gesture `name` at time T with weight k */
export function gesture(m, name, T, k = 1, mirror = false) { const g = GESTURES[name]; if (!g || k <= 0) return; const q = rig(m); q.mirror = mirror; g.pose(q, T, k); q.mirror = false; }
