// Getting about: standing, walking, running, crouching, jumping, falling, landing, stopping, swimming, flying, climbing, hanging on a glider. They are told how fast one is (a), not who one is.
import { clip, clips, cyc, MOVE, STATE, CARRY, HIT, FULL, S, C, abs, sm, mix, clamp, ramp, on, bump } from '../clip.js';
import { TAU } from '../pose.js';
const D = Math.PI / 180, max = Math.max, min = Math.min;

// ---- on foot. One round u (0..1) is two steps. Thigh and knee follow closed curves through key poses (contact, down, passing, push-off, the heel swings up, the knee comes through);
// walk, run and sprint are three sets of keys mixed by speed. The hips follow from the legs (body.js), so feet never float or sink. Trunk and head do most of the acting: the hips turn first,
// the shoulders against them, the head nods a moment before the body has risen.
const TH = { walk: [[0, -25], [.14, -17], [.32, 3], [.5, 25], [.6, 24], [.74, -6], [.88, -31]], run: [[0, -36], [.1, -27], [.24, 8], [.37, 38], [.47, 36], [.62, -8], [.78, -53], [.9, -49]], sprint: [[0, -40], [.09, -30], [.22, 10], [.34, 45], [.45, 47], [.6, -5], [.76, -66], [.89, -58]] };
const KN = { walk: [[0, 4], [.14, 15], [.32, 5], [.5, 12], [.6, 38], [.74, 60], [.88, 18]], run: [[0, 16], [.1, 34], [.24, 24], [.37, 10], [.47, 54], [.62, 98], [.78, 78], [.9, 32]], sprint: [[0, 20], [.09, 38], [.22, 26], [.34, 8], [.45, 58], [.6, 108], [.76, 90], [.89, 40]] };
/** Everybody on two legs of about this shape walks and runs the same way; what makes a goblin's walk a goblin's is a handful of numbers (m.gait). A new character needs a line here and no clip.
 *    stride   how far the legs swing        swing    how far the arms swing          lean     how far the trunk leans into it
 *    bounce   a hop in every step (metres)  roll     the shoulders rock from side to side       bob      the head ducks with every step
 *    out      the arms are held off the body    hang    the elbows are bent this much more
 *  (a troll weighs a ton and has a walk of its own: `lumber`) */
export const GAITS = { player: {}, goblin: { bounce: .055, roll: .07, bob: .05, out: .14 }, mime: { bounce: .045, roll: .06, bob: .05 } };
const speedDemo = (v, gait) => ({ gait, sp: v, run: sm((v - 2.6) / 1.8), fast: v > 6 ? 1 : 0, move: sm((v - .1) / .8), strafe: 0, stride: 1 });
/** a: move 0..1, run 0..1, fast 0..1 (sprint), sp (metres a second), strafe (radians the way is off the front), T (seconds alive, for the breath), gait (GAITS). t = steps taken, in rounds */
clip('move', {
  layer: MOVE, loop: true, dur: 1, group: 'moving', demo: speedDemo(4.4), in: .12, note: 'walk, run and sprint are one clip that is told the speed and whose walk it is',
  pose(p, u, a) {
    const { move, run, fast } = a, Y = a.gait || GAITS.player, G = (w, r, s = r) => mix(mix(w, r, run), s, fast * run), s1 = S(TAU * u), c = C(TAU * u), c2 = C(2 * TAU * (u - .08)), T = a.T || 0, idle = 1 - move, br = S(T * 2.1), ls = (a.stride ?? 1) * (Y.stride ?? 1), sw = Y.swing ?? 1, leg = o => [G(cyc(TH.walk, u + o), cyc(TH.run, u + o), cyc(TH.sprint, u + o)) * D * ls * move, max(.02, G(cyc(KN.walk, u + o), cyc(KN.run, u + o), cyc(KN.sprint, u + o)) * D * (.35 + .65 * ls)) * move];
    const [lt, lk] = leg(0), [rt, rk] = leg(.5); p.legs(rt + .05 * idle, rk + .01 * idle, lt - .11 * idle, lk + .17 * idle); p.spread(.055 * idle + .02 * move);
    p.up(max(0, -C(2 * TAU * (u - .2))) * G(0, .045, .075) * move); p.side(-s1 * G(.022, .012) * move + .02 * idle); p.tilt(-c * G(6, 11, 14) * D * move + (a.strafe || 0) * .85, s1 * G(3.1, 4) * D * move - .02 * idle);
    const late = TAU * (u - .05), nod = C(2 * TAU * (u - G(.2, .33))); for (const [s, x] of [[-1, -C(late) * move * sw], [1, C(late) * move * sw]]) {   // x: -1 in front .. 1 behind. The elbow closes in front, the shoulder goes with the arm
      const X = x * G(29, 47, 60) * D + G(1, -7, -4) * D * move + .04 * idle, Z = .075 * idle + G(.05, .1, .08) * move + br * .014 * idle - max(0, -x) * G(.04, .2, .16) * move, e = -(G(.24, 1.32, 1.5) - x * G(.16, .3, .34)) * move - .14 * idle - br * .02 * idle; if (s < 0) p.R(X, -Z, e); else p.L(X, Z, e); p.shrug(s, 0, .38 * C(2 * TAU * (u - G(.3, .42))) * G(.7, 1) * move + br * .12 * idle, -x * G(.55, .8)); }
    const ux = G(2.5, 9, 16) * D * move * (Y.lean ?? 1) + c2 * G(1.1, 2.2) * D * move + (.015 + br * .014) * idle, uy = C(late) * G(9.5, 17, 19) * D * move + .05 * idle; p.torso(ux, uy - (a.strafe || 0) * .75, -s1 * G(3.2, 4.4) * D * move + .03 * idle);
    p.head(-ux * .75 + nod * G(3, 3.8, 4.2) * D * move - br * .016 * idle, -(uy - c * G(6, 11, 14) * D * move) * .72, S(TAU * (u - .06)) * G(3.4, 4) * D * move - .02 * idle);   // the nod comes before the body has risen
    if (Y.bounce) { const sp = a.sp || 0, go = min(1, sp / 2.5) * sm((sp - .2) / .4) * (1 - (a.air || 0)), h = abs(s1) * go; p.up(h * Y.bounce); p.torso(0, 0, s1 * (Y.roll || 0) * go); p.head(-h * (Y.bob || 0)); if (Y.out) for (const s of [-1, 1]) p.sway(s, 0, s * Y.out * go); }
  },
});
/** the walk of something that weighs a lot: rolls over the standing leg, arms swing long and late */
clip('lumber', {
  layer: MOVE, loop: true, dur: 1, group: 'moving', demo: { move: 1, run: 0 },
  pose(p, u, a) {
    const { move: w, run } = a, s = S(TAU * u), q = C(TAU * u), amp = mix(.41, .56, run), kn = mix(.53, .82, run), T = a.T || 0, br = S(T * 1.25), z = q * .05 * w * (1 + (a.play || 0)); p.legs(s * amp * w, max(0, q) * kn * w, -s * amp * w, max(0, -q) * kn * w); p.spread(.06 + z, .06 - z);
    p.side(q * .05 * w + S(T * .5) * .02 * (1 - w)); p.tilt(s * .09 * w, z - S(T * .5) * .016 * (1 - w)); const x = br * .035 + .12 * run + abs(s) * .04 * w; p.torso(x, S(T * .41) * .05 - s * .18 * w, -q * .09 * w); p.head(S(T * 1.25 + 1) * .03 - .1 * run - abs(s) * .05 * w, s * .09 * w, q * .07 * w); p.up(abs(s) * .045 * (a.play || 0) * w);
    const arm = mix(.38, .62, run) * w, e = -(.12 + .3 * run) * w; p.R(S(T * 1.25 + .6) * .03 - s * arm - .7 * x, 0, e); p.L(S(T * 1.25 + .9) * .03 + s * arm - .7 * x, 0, e); p.tail(q * .25 * w);
  },
});
clip('idle.weight', { layer: STATE, loop: true, dur: 7, group: 'moving', note: 'the weight goes from one foot to the other', pose(p, t) { const x = S(t * TAU / 7) + .35 * S(t * TAU / 3.5 + 1); p.side(x * .018); p.tilt(0, x * .024); p.torso(0, 0, -x * .038); p.head(0, S(t * TAU / 7) * .05, S(t * TAU / 7 + .6) * .035); p.sway(-1, 0, -.03); p.sway(1, 0, .03); } });
clip('turn.lean', { layer: STATE, loop: true, dur: 2, group: 'moving', demo: t => ({ bank: S(t * TAU / 2) * .22 }), pose(p, t, a) { p.tilt(0, a.bank); p.torso(0, 0, -a.bank * .35); p.head(0, 0, -a.bank * .4); } });
clip('shuffle', { layer: STATE, loop: true, dur: 1, group: 'moving', demo: { dir: 1 }, note: 'small steps while turning on the spot', pose(p, u, a) { const c = C(TAU * u), s = S(TAU * u), d = a.dir ?? 1; p.legs(-max(0, c) * .3, max(0, c) * .6, -max(0, -c) * .3, max(0, -c) * .6); p.tilt(0, s * .05); p.torso(0, d * .12); p.head(0, d * .3); } });
clip('crouch', { layer: STATE, loop: true, dur: 3, group: 'moving', demo: { stick: .55 }, pose(p) { const q = p.p, rx = q.rt, lx = q.lt; p.legs(-.7 + rx * .55, 1.65, -1.15 + lx * .55, 1.75); p.torso(.5); p.head(-.42); p.fwd(-.05); p.sway(1, -.45, 0, -.5); p.sway(-1, -.3, 0, -.3); } });
clip('sprint', { layer: STATE, loop: true, dur: 1, group: 'moving', note: 'thrown forward; lies over the run', pose(p) { p.pitch(.13); p.fwd(.023); } });
clip('skid', { layer: STATE, loop: true, dur: 1, group: 'moving', full: true, pose(p) { p.legs(-.6, .16, -.06, .8); p.torso(-.18, .14); p.R(.2, -.4, -.6, .7); p.L(-.6, .4, -.6, .7); p.fwd(-.06); p.head(.12, -.1); } });
clip('halt', { layer: HIT, dur: .85, group: 'moving', demo: { k: 1 }, note: 'coming to a stop: the body goes on, swings back and settles', pose(p, t, a) { const k = a.k ?? 1, h = (x, y, z, w) => on(t, x, y, z, w); p.torso((8 * h(0, .14, .18, .4) - 2.2 * h(.3, .42, .46, .7)) * D * k); p.head((-3 * h(0, .06, .08, .18) + 10 * h(.12, .27, .32, .5) - 3 * h(.42, .54, .58, .8)) * D * k); p.down(.028 * h(0, .1, .14, .3) * k); for (const s of [-1, 1]) p.sway(s, (10 * h(0, .1, .12, .24) - 15 * h(.14, .29, .33, .52) + 4 * h(.44, .58, .62, .85)) * D * k); } });
clip('pivot', { layer: STATE, dur: .36, group: 'moving', demo: { d: 1 }, note: 'turning round at speed: the outer foot is planted', pose(p, t, a) { const k = S(min(1, (1 - clamp(t / .36)) * 1.25) * 1.95) * ramp(t, 0, .05), d = a.d; p.crouch(.42 * k, k * .9); p.torso(.2 * k, d * .34 * k, -d * .1 * k); p.R(-.25 - d * .5, -.5, -.6, k * .75); p.L(-.25 + d * .5, .5, -.6, k * .75); p.tilt(0, d * .09 * k); p.head(-.1 * k, d * .3 * k); } });

// ---- jumping. The take-off is over in a tenth of a second (a button was pressed): the dip is in the head and the shoulders, the legs are off at once
clip('jump.off', { layer: HIT, dur: .56, group: 'air', pose(p, t) { const d = on(t, 0, .09, .13, .34), u = on(t, .09, .2, .34, .56); p.head((15 * d - 5 * u) * D); p.torso((5 * d - 2 * u) * D); for (const s of [-1, 1]) p.shrug(s, 0, -.7 * on(t, 0, .07, .09, .17) + .9 * u, 0); p.squash(.05 * on(t, 0, .04, .05, .13) - .035 * on(t, .07, .16, .2, .36)); } });
/** a: vy (speed up), run 0..1 (a leap out of a run), lead 1 | -1 (which knee is ahead), far 0..1 (out of a sprint), item */
clip('jump', {
  layer: STATE, dur: 1.1, group: 'air', demo: t => ({ vy: 7.5 - 15 * t / 1.1, run: 0, lead: 1, t }),
  pose(p, t, a) {
    const v = a.vy, r = a.run || 0, st = 1 - r, far = 1 + .14 * (a.far || 0), ar = a.item ? .5 : 1, at = x => { const u = sm((x - .6) / 5.4), d = sm((-1 - x) / 6); return (i, j, k) => i * u + j * (1 - u - d) + k * d; }, M = at(v), N = at(v + 1.4), f = S(t * 7) * .03; p.air();
    p.legs(M(.06, -.5, -.2), M(.12, .95, .34), N(.04, -.3, -.04), N(.2, .85, .26), st); p.R(M(-.3, -.42, -.5) + f, M(-.2, -.42, -.55), M(-.35, -.5, -.42), st * ar); p.L(M(-.3, -.42, -.5) - f, M(.2, .42, .55), M(-.35, -.5, -.42), st); p.torso(M(.02, .08, .05) * st); p.head(M(-.04, .02, .16) * st);
    if (r > .01) { p.mirror = p.mirror !== a.lead < 0; p.legs(M(.72, .78, .34) * far, N(.35, .85, .6), M(-.9, -.86, -.62) * far, N(1.05, .85, .3), r); p.R(M(-1.05, -.95, -.7) * far, M(-.08, -.2, -.4), M(-.95, -.8, -.6), r * (p.mirror ? 1 : ar)); p.L(M(.72, .6, .1), M(.12, .25, .5), M(-.75, -.65, -.5), r * (p.mirror ? ar : 1)); p.torso(r * M(.05, .12, .08), r * M(.2, .14, .02), r * -.05); p.head(r * M(.04, -.02, .12), r * -.1, r * M(.09, -.05, 0)); }
  },
});
clip('jump.run', { layer: STATE, dur: 1.1, group: 'air', demo: t => ({ vy: 7.5 - 15 * t / 1.1, run: 1, lead: 1 }), note: 'the same clip out of a run', pose(p, t, a) { JUMP(p, t, { ...a, run: 1 }); } });
import { CLIPS } from '../clip.js';
const JUMP = CLIPS.get('jump').pose;
clip('fall', { layer: STATE, loop: true, dur: 6.614, group: 'air', note: 'a long way down: rowing with the arms', pose(p, t) { const T = t * TAU / .6614; p.air(); p.R(-1.35 + S(T) * .5, -1, -.4 + C(T) * .22); p.L(-1.35 + S(T + 2.4) * .5, 1, -.4 + C(T + 2.4) * .22); p.legs(-.1 + S(T * .8) * .4, .7 + C(T * .8) * .28, -.1 - S(T * .8) * .4, .7 - C(T * .8) * .28); p.torso(-.12, S(T * .5) * .12); p.pitch(.22); } });
/** a: k how hard (1 = a jump on the spot), move: walking on, only knees and head tell */
clip('land', {
  layer: HIT, dur: .8, group: 'air', demo: { k: 1, move: 0 },
  pose(p, t, a) {
    const k = a.k ?? 1, w = 1 - .45 * (a.move || 0), h = on(t, 0, .1, .22, .48), out = on(t, 0, .09, .13, .3) * k * w, fw = on(t, .13, .29, .42, .72) * k * w, d = min(.31, .163 * k * w * h); p.down(d); p.torso(9 * D * k * w * on(t, .02, .15, .33, .6));
    p.head((-5 * on(t, 0, .08, .1, .2) + 13 * on(t, .13, .27, .38, .62) * (.6 + .4 * w)) * D * min(1.3, k) - Math.acos(1 - d / .675) * .15); p.nod(-.6 * h * k); for (const s of [-1, 1]) { p.sway(s, -15 * D * fw, s * (11 * out - 3 * fw) * D); p.shrug(s, 0, -.6 * h * k, .5 * fw); } p.squash(.04 * on(t, 0, .07, .1, .26) * min(1.2, k));
  },
});
clip('land.hard', { layer: STATE, dur: .9, group: 'air', full: true, note: 'k dies away from outside', pose(p, t) { const k = ramp(t, 0, .12); p.crouch(.7, k); p.torso(.45 * k, .08 * k); p.R(-.5, .08, -.1, k * .9); p.L(.4, .4, -.4, k * .9); p.head(-.3 * k); } });
clip('teeter', { layer: STATE, loop: true, dur: 1.4, group: 'moving', note: 'toes over an edge', pose(p, t) { const T = t * TAU / .47; p.R(-1.5 + S(T) * 1.3, -1, -.2); p.L(-1.5 + S(T + 3.1) * 1.3, 1, -.2); p.torso(S(t * TAU / 1.4) * .26, 0, S(t * TAU / .7) * .13); p.legs(-.14, .25, .12, .14); p.head(.1); } });
clip('push.wall', { layer: STATE, loop: true, dur: .8976, group: 'moving', full: true, note: 'running against something', pose(p, t) { const w = S(t * 7); p.R(-1.5, .1, -.5 - .08 * w); p.L(-1.5, -.1, -.5 + .08 * w); p.torso(.3, w * .06); p.head(-.2); p.legs(.3 + w * .45, .3 + .3 * max(0, -w), .3 - w * .45, .3 + .3 * max(0, w)); p.fwd(-.12); } });

// ---- worn out
clip('tired.stand', { layer: STATE, loop: true, dur: 1.6, group: 'states', full: true, note: 'hands on the knees, the back heaving', pose(p, t) { const h = S(t * TAU / 1.6); p.legs(-.5, .62, -.42, .56); p.spread(.14); p.fwd(-.14); p.trunk(.9 + h * .1, 0, 0); p.look(-.2 - h * .2, S(t * TAU / 1.6 + 2) * .06, 0); p.knee(-1, -1, -.4, 1.4, 2.2); p.knee(1, 1, .4, 1.4, 2.2); p.squash(-h * .012); } });
clip('tired.walk', { layer: STATE, loop: true, dur: 1.6, group: 'states', pose(p, t) { const h = S(t * TAU / 1.6), c = C(t * TAU / 1.6); p.torso(.34 + h * .05, 0, .1 * c); p.head(.12 - h * .08, 0, .1 * c); p.L(-.35 + .18 * c, .06, -.12, .85); p.R(-.35 - .18 * c, -.06, -.12, .85); } });
clip('tired.trip', { layer: STATE, dur: .7, group: 'states', pose(p, t) { const k = S(clamp(t / .7) * Math.PI); p.both(-1.1 + S(t * 16) * .5, -.75, -.5, k); p.trunk(.62, S(t * 9) * .18, 0, k); p.legs(-.7, .7, .45, .5, k * .7); p.look(-.3, 0, 0, k); } });
clip('hurt.weak', { layer: STATE, loop: true, dur: .97, group: 'states', note: 'hardly any health left', pose(p, t) { const u = S(t * TAU / .97); p.torso(.34 + u * .06); p.head(.14 - u * .06); p.L(-.75, -.1, -.45, .8); p.step(-.16, .32, -.14, .3); } });
clip('shiver', { layer: STATE, loop: true, dur: .5464, group: 'states', note: 'so cold: hugging itself', pose(p, t) { const j = S(t * TAU / .1366) * .035; p.R(-.7, .33 - j, -.2, .7); p.L(-.7, -.33 + j, -.2, .7); p.torso(0, 0, j); p.head(0, 0, -j * 1.4); } });
clip('dizzy', { layer: 4, loop: true, dur: 1.8, group: 'states', full: true, pose(p, t) { const T = t * TAU / .9; p.torso(.05, 0, S(T) * .34); p.head(.1, 0, C(T) * .36); p.R(.12, -.35, -.1); p.L(.12, .35, -.1); p.legs(-.24, .45, .12, .34); p.side(S(T / 2) * .07); } });
clip('on.fire', { layer: 4, loop: true, dur: .6, group: 'states', pose(p, t) { const a = t * TAU / .3; p.R(-2.6 + S(a) * .5, -.45, -.35); p.L(-2.6 - S(a) * .5, .45, -.35); p.head(-.35, S(t * TAU / .6) * .3, S(a) * .15); p.torso(0, S(t * TAU / .6) * .2); } });

// ---- water. a: go 0..1 (swimming against treading), under 0..1, dive (how steeply up or down), stroke (t of the arms), lean
const PX_ = [[0, -3.02], [.16, -2.86], [.32, -2.1], [.46, -1.25], [.62, -1.7], [.8, -2.8]], PZ_ = [[0, -.05], [.16, -.62], [.32, -1.1], [.46, -.5], [.62, -.12], [.8, -.04]], PE_ = [[0, -.05], [.16, -.12], [.32, -.75], [.46, -1.85], [.62, -1.75], [.8, -.35]], KT_ = [[0, .1], [.3, .06], [.48, -.4], [.62, -.95], [.74, -.2], [.86, .14]], KK_ = [[0, .12], [.3, .3], [.48, 1.25], [.62, 1.9], [.74, .7], [.86, .1]], KZ_ = [[0, 0], [.3, .04], [.48, .26], [.62, .5], [.74, .42], [.86, .08]];
clip('swim.tread', { layer: STATE, loop: true, dur: 2.03, group: 'water', full: true, note: 'upright: arms scull in eights, legs whisk', pose(p, t, a) { const w = t * TAU / 2.03, l = 2 * w; p.air(); const h = a.item ? 1 : 0; p.R(mix(-.65, -.3, h) + S(w) * (.32 - .2 * h), mix(-1, -.6, h) + C(w) * (.32 - .18 * h), mix(-.75, -.4, h) + S(w + 1) * (.25 - .14 * h)); p.L(-.65 + S(w + .5) * .32, 1 - C(w + .5) * .32, -.75 + S(w + 1.5) * .25); p.legs(-.38 + S(l) * .55, .8 + C(l) * .55, -.38 - S(l) * .55, .8 - C(l) * .55); p.up(S(w) * .05); p.torso(.12, S(w) * .13, S(w + .7) * .05); p.head(-.14); } });
clip('swim.crawl', { layer: STATE, loop: true, dur: 2, group: 'water', full: true, demo: { pitch: 1.36 }, note: 'arms take turns, the body rolls with them, a breath every second stroke', pose(p, t, a) { const T = t * Math.PI, arm = ph => { const x = ((ph % TAU) + TAU) % TAU, rec = sm((x - 3.3) / 1) * (1 - sm((x - 5.4) / .8)); return [-3.05 + x, .08 + .55 * rec, -.12 - .95 * rec - .5 * S(clamp(x, 0, 3.14))]; }, r = arm(T), l = arm(T + Math.PI), roll = S(T + .7), f = S(T * 3), br = sm((S(T * .5 + .3) - .45) / .5); p.air(); p.R(r[0], -r[1], r[2]); p.L(l[0], l[1], l[2]); p.legs(.08 + f * .36, .18 + .2 * max(0, -f), .08 - f * .36, .18 + .2 * max(0, f)); p.trunk(.04, roll * .55, 0); p.look(-.85 + .25 * br, -roll * .55 + br, 0); p.pitch(a.pitch ?? 1.36); p.tilt(roll * .24, a.lean || 0); p.up(.28 + S(T * 2) * .03); } });
clip('swim.under', { layer: STATE, loop: true, dur: 6.67, group: 'water', full: true, demo: { pitch: 1.5, dive: 0 }, note: 'a wide pull, a frog kick half a beat later, a glide; steeply up or down it becomes a dolphin', pose(p, t, a) {
  const u = t * .15 * 2, dol = a.dive || 0, f = 1 - dol, w = u * TAU, roll = S(w * .5) * .1 + (a.lean || 0) * .4, Dd = t * 5.65; p.air(); p.both(cyc(PX_, u), cyc(PZ_, u), cyc(PE_, u)); p.legs(cyc(KT_, u) + S(w * 3) * .05, cyc(KK_, u) + .06 * S(w * 3 - 1), cyc(KT_, u - .025) - S(w * 3) * .05, cyc(KK_, u - .025)); p.spread(cyc(KZ_, u) * f);
  if (dol > .01) { const l = -S(Dd - 1.5) * .58, kn = .22 + .85 * max(0, S(Dd - 2.3)); p.both(-3.02 + S(Dd - .4) * .14, -.05, -.06 - .1 * max(0, S(Dd)), dol); p.legs(l, kn, l + .05, kn + .04, dol); } p.pitch((a.pitch ?? 1.5) + S(w - .5) * .12 * f + S(Dd) * .4 * dol); p.trunk(-S(w - 1.5) * .2 * f - S(Dd - .8) * .38 * dol, roll * .7, S(w * .5) * .06); p.tilt(0, roll * .5 + (a.lean || 0)); p.up(S(w - 1) * .07 * f + S(Dd + .6) * .1 * dol); p.fwd(S(w - 2.4) * .08 * f); p.look(-.72 + S(w - .2) * .18 * f - S(Dd - .5) * .16 * dol, S(w * .5) * .2 - roll * .5, 0); } });

// ---- in the air by magic. a: rise -1..1
clip('fly.hover', { layer: STATE, loop: true, dur: 3.93, group: 'air', full: true, demo: { rise: 0 }, pose(p, t, a) { const f = S(t * TAU / 3.93), up = max(0, a.rise || 0), dn = max(0, -(a.rise || 0)); p.air(); p.R(mix(-.12 + f * .08, -2.95, up) - .5 * dn, mix(-.5 - f * .08, -.12, up) - .5 * dn, mix(-.32, -.05, up)); p.L(mix(-.12 - f * .08, .15, up) - .5 * dn, mix(.5 + f * .08, .18, up) + .5 * dn, -.32); p.legs(.14 + f * .06, .5 + f * .1, -.62 - .35 * dn + f * .06, 1.1 + .25 * f); p.torso(-.05 - .1 * up + .16 * dn, S(t * TAU / 3.93 + 1) * .08); p.head(-.3 * up + .3 * dn); p.up(f * .1); p.pitch(a.pitch || 0); p.tilt(0, a.lean || 0); } });
clip('fly.fast', { layer: STATE, loop: true, dur: 2.1, group: 'air', full: true, demo: { pitch: 1.3 }, note: 'one fist ahead', pose(p, t, a) { const f = S(t * TAU / .7) * .02, l = S(t * TAU / 2.1); p.level(); p.air(); p.R(-2.98 + f, .06, -.03); p.L(.2 - f, .18, -.18); p.legs(.1 + l * .06, .12, -.2 - l * .06, .45); p.trunk(.02, .2, 0); p.look(-1, 0, 0); p.up(l * .05); p.pitch(a.pitch ?? 1.3); p.tilt(0, a.lean || 0); } });

// ---- under the glider: hangs from two hands. a: pit, roll (swinging), fast 0..1, sink 0..1, tuck 0..1 (just opened)
clip('glide', {
  layer: STATE, loop: true, dur: 3.31, group: 'air', full: true, demo: { pit: 0, roll: 0, fast: .6, sink: 0, tuck: 0 },
  pose(p, t, a) {
    const w = t * TAU / 3.31, d = S(w), e = S(w - 1.3), { pit, roll, fast, sink, tuck } = a, calm = 1 - fast; p.air(); p.level(); p.R(-2.92 + pit * .3, -.2 + roll * .16, -.2 - .3 * tuck); p.L(-2.92 + pit * .3, .2 + roll * .16, -.2 - .3 * tuck); p.shrug(-1, 0, 1.2, 0); p.shrug(1, 0, 1.2, 0);
    p.legs(mix(.12 + d * .18, .4 + d * .05, fast) - 1.1 * tuck + pit * .5, mix(.32 + max(0, e) * .45, .22, fast) + 1.4 * tuck, mix(-.18 - d * .18, .24 - d * .05, fast) - .9 * tuck + pit * .5, mix(.5 - min(0, e) * .45, .5, fast) + 1.25 * tuck); p.trunk(.1 + .14 * fast, roll * .35 + d * .05 * calm, 0); p.look(-.2 - .42 * fast + .3 * sink, roll * -.5 + S(w * .5) * .18 * calm, 0);
    const an = pit + .16 + .56 * fast, c = 1.15; p.pitch(an); p.up(c - c * C(an)); p.fwd(-c * S(an)); p.tilt(0, roll); p.side(c * S(roll));
  },
});

// ---- hands and feet that hold on to the world. a: hR, hL, fR, fL = points of the world (or nothing), pitch, tw ...
clip('mantle', { layer: FULL, dur: 2.1, group: 'climbing', in: .08, out: .16, demo: t => MANTLE_DEMO(t), note: 'up a ledge: the way comes from vanilla/player/client/climb.js', pose(p, t, a) { p.air(); p.level(); p.trunk(a.th, 0, 0); p.look(a.head, 0, 0); p.legs(-.3, .6, -.3, .6); if (a.hR) { p.grip(-1, a.hR, 1, [.5, -.6, -.9]); p.grip(1, a.hL, 1, [.5, -.6, -.9]); p.footGrip(-1, a.fR); p.footGrip(1, a.fL); } else { p.R(-2.7, -.05, -.4); p.L(-2.7, .05, -.4); } } });
const MANTLE_DEMO = t => ({ th: .3 * S(t * 1.5), head: -.2 });
/** hanging on something that climbs, walks and shakes (a troll). a: lean, swing, peel, tired 0..1, leap 0..1, dir (sideways), shake 0..1, dh (how much higher the right hand is), hold: [right hand, left hand, right foot, left foot], rest: -1..1 (which arm hangs loose, how much), look: [x, y] */
clip('cling', {
  layer: FULL, loop: true, dur: 2.62, group: 'climbing', in: .1, demo: { lean: 0, swing: 0, peel: 0, tired: 0, leap: 0, dir: 0, shake: 0, dh: 0, rest: 0, look: [-.3, 0], hold: [] },
  pose(p, t, a) {
    const br = S(t * TAU / 2.62 * (1 + 2 * a.tired)) * (.02 + .03 * a.tired), sw = a.kick || 0, dh = a.dh, f = t * 13; p.air(); p.level(); p.trunk(.1 + br, dh * .4, dh * .22); p.pitch(a.lean + a.peel); p.roll(a.swing); p.side(-dh * .07 + S(a.swing) * -.55 * 0); p.tilt(0, -dh * .1); p.legs(-.7, 1.2, -.7, 1.2); p.R(-2.5, -.1, -.6); p.L(-2.5, .1, -.6);
    if (a.leap > .05) { p.R(-2.95, -.1 - a.dir * .45, -.08, a.leap); p.L(-2.95, .1 - a.dir * .45, -.08, a.leap); p.legs(.4 * a.leap, .5, -.6, 1.3 * (1 - a.leap * .4), a.leap); } if (sw > .02) p.legs(.15 + S(f) * .45 * sw, .35 + S(f + .8) * .3, .05 - S(f) * .45 * sw, .4 - S(f + .8) * .3, sw);
    const one = abs(a.rest), right = a.rest < 0; if (one > .02) { const q = S(t * 15) * .18 * one; if (right) p.R(.12 + q, -.3, -.25 + q, one); else p.L(.12 + q, .3, -.25 + q, one); p.torso(-.1 * one, (right ? .35 : -.35) * one, (right ? -.1 : .1) * one); p.tilt(0, (right ? -.07 : .07) * one); }
    a.hold.forEach((h, i) => { if (!h || h.k < .02) return; if (i < 2) p.grip(i ? 1 : -1, h, h.k); else p.footGrip(i === 2 ? -1 : 1, h, h.k); }); p.look(a.shake ? .35 : a.look[0], a.shake ? .2 : a.look[1], S(t * 38) * .05 * a.shake);
  },
});
clip('cling.stab', { ...CLIPS.get('cling'), name: 'cling.stab', layer: 3, full: true, soft: ['armR'], parts: undefined, note: 'the same with the right hand free for the sword' });
clip('in.fist', { layer: FULL, loop: true, dur: .7, group: 'climbing', demo: { k: .5 }, note: 'held by something huge: hands on its thumb, legs kicking', pose(p, t, a) { const k = a.k, f = t * TAU / .7; p.air(); p.R(-.95 - .35 * k * S(f), .5, -1.1); p.L(-.95 + .35 * k * S(f), -.5, -1.1); p.legs(-.35 + S(f) * (.4 + .55 * k), .8 + S(f + 1) * .55, -.35 - S(f) * (.4 + .55 * k), .8 - S(f + 1) * .55); p.trunk(-.12 + .24 * k * S(f * 2), S(f) * (.12 + .45 * k), S(f + 1) * .12); p.look(-.3, S(f) * .28, 0); } });
clip('ride.neck', { layer: FULL, loop: true, dur: 2.86, group: 'climbing', demo: { bump: 0 }, note: 'on somebody\'s shoulders, hands in its hair', pose(p, t, a) { const w = S(t * TAU / 2.86) * .03 + (a.bump || 0) * .05; p.air(); p.legs(-1.15, 1.1, -1.15, 1.1); p.spread(.55); p.R(-.95 + w, .12, -.55); p.L(-.95 - w, -.12, -.55); p.trunk(.16 + w, S(t * TAU / 2.86 + 1) * .08, 0); p.look(-.1, S(t * TAU / 2.86 + 2) * .25, 0); } });
clip('sway', { layer: STATE, loop: true, dur: 2, group: 'climbing', demo: t => ({ a: S(t * Math.PI) * .4, k: 1 }), note: 'standing on something that moves', pose(p, t, a) { const x = a.a; p.crouch(.32, .8 * (a.legs ?? 1)); p.R(-.3 - x * .9, -1 + x * .75, -.35, .85); p.L(-.3 + x * .9, 1 + x * .75, -.35, .85); p.torso(.1, 0, -x * .6); p.head(0, 0, x * .34); } });
clip('all.fours', { layer: 4, loop: true, dur: 1, group: 'climbing', full: true, demo: {}, note: 'down and holding on while the ground shakes', pose(p, t, a) { p.crouch(.98); p.trunk(.75); p.look(-.5); if (a.hR) { p.grip(-1, a.hR); p.grip(1, a.hL); } else { p.hand(-1, -.24, .06, .5); p.hand(1, .24, .06, .5); } } });
void clips; void bump; void ramp;
clip('gaze', { layer: HIT, loop: true, dur: 1, group: 'moving', demo: { x: 0, y: .6, body: .15 }, note: 'the head follows what the eyes are on', pose(p, t, a) { p.head(a.x || 0, a.y || 0); p.torso(0, (a.y || 0) * (a.body || 0)); } });
clip('palms', { layer: CARRY, loop: true, dur: 3.7, group: 'moving', demo: { z: .36, one: false }, note: 'hands on something that is in the way', pose(p, t, a) { for (const s of a.one ? [1] : [1, -1]) p.hand(s, s * .27 + S(t * TAU / 3.7 + s) * .05, 1.24 + S(t * TAU / 1.85 + s * 2) * .1, a.z); p.torso(.06); } });
