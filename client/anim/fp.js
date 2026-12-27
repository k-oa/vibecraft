// The same movements for the eye of whoever does them. A first-person clip has the name of the clip it belongs to and gets the same seconds, so a blow that lands at .115 lands at .115 in both; but it
// is made for the screen: only hands and what they hold, seen from 60 cm away. (What the body does down there is seen when one looks down: vanilla/player/client/body.js.)
//
// Rules (tested in tools/tests/fp.test.mjs):
//   - The camera never moves with a clip. No bobbing, no rolling, no shaking view: that is what makes people sick.
//   - The middle of the screen is for the world: hands rest in the lower corners. Only a strike crosses the middle, low, and for less than a fifth of a second.
//   - Walking moves the hand by a finger's breadth. Weight is told by the hand being late: it lags behind the view, dips when one lands and comes up by itself (viewmodel.js).
//   - A use is pull back, strike, hold a blink, home. A new thing comes up from below, swings a little too far and settles.
//
// Camera space, metres: x right, y up, z towards the eye (-z = ahead). r, l: where a hand is; turn: the thing in it, added to how it lies there. k = how much.
import { CLIPS, ACT, S, C, sm, mix, clamp, ramp, lin, on, snap, bump } from './clip.js';
import { TAU, Pen, newPose, clearPose } from './pose.js';
import { Fade } from './fade.js';
export const REST_R = [.27, -.215, -.5], AWAY = [-.3, -.8, -.45], FPS = new Map(); const max = Math.max, min = Math.min;
const NUM = ['Rx', 'Ry', 'Rz', 'Lx', 'Ly', 'Lz', 'Ix', 'Iy', 'Iz', 'Bx', 'By', 'Bz', 'nock', 'shake'];
export class FpPen {
  constructor() { for (const n of NUM) this[n] = 0; this.w = 1; }
  start(kind) { for (const n of NUM) this[n] = 0; [this.Rx, this.Ry, this.Rz] = REST_R; [this.Lx, this.Ly, this.Lz] = kind === 'bow' ? [-.26, -.23, -.6] : AWAY; if (kind === 'bow') { this.Bx = -.15; this.By = 1; this.Bz = .4; } this.arrow = false; this.shake = 0; this.kind = kind; this.w = 1; this.size = 1; return this; }
  r(x, y, z, k = 1) { const w = this.w * clamp(k); this.Rx = mix(this.Rx, x, w); this.Ry = mix(this.Ry, y, w); this.Rz = mix(this.Rz, z, w); }
  l(x, y, z, k = 1) { const w = this.w * clamp(k); this.Lx = mix(this.Lx, x, w); this.Ly = mix(this.Ly, y, w); this.Lz = mix(this.Lz, z, w); }
  /** both hands alike */
  both(x, y, z, k = 1) { this.r(x, y, z, k); this.l(-x, y, z, k); }
  mr(x, y, z) { const w = this.w; this.Rx += x * w; this.Ry += y * w; this.Rz += z * w; } ml(x, y, z) { const w = this.w; this.Lx += x * w; this.Ly += y * w; this.Lz += z * w; }
  turn(x, y, z) { const w = this.w; this.Ix += x * w; this.Iy += y * w; this.Iz += z * w; }
  bow(x, y, z, k = 1) { const w = this.w * clamp(k); this.Bx = mix(this.Bx, x, w); this.By = mix(this.By, y, w); this.Bz = mix(this.Bz, z, w); }
}
export const FP_KEYS = NUM;
/** fp(name, (f, t, a) => {...}): name = one clip or several */
const fp = (names, pose) => { for (const n of [].concat(names)) { if (!CLIPS.has(n)) throw new Error('first person: no clip ' + n); FPS.set(n, pose); } }, P = Math.PI;

// ---- on foot
fp('move', (f, u, a) => { const w = u * TAU, m = a.move * (1 + .45 * a.run), T = a.T || 0; f.mr(.0075 * S(w) * m, (.006 * C(2 * w) - .003) * m + .004 * S(T * 2), .004 * C(w) * m); f.turn(.018 * C(2 * w) * m, -.035 * S(w) * m, .02 * S(w) * m + .008 * S(T * 1.3)); f.step = w; });
fp('sprint', f => { const s = S(f.step || 0); if (f.kind === 'hand' && !f.item) { f.r(.3, -.27 + .05 * s, -.46 - .07 * s); f.l(-.3, -.27 - .05 * s, -.46 + .07 * s); } else f.mr(.015, -.03 + .012 * s, .03 - .02 * s); });
fp('jump', (f, t, a) => { const v = clamp(a.vy / 8, -1, 1); f.mr(.01, -.02 * v, .01); f.turn(.08 * v, 0, 0); });
fp('fall', (f, t) => { const w = t * TAU / .66; f.both(.34, -.2 + .03 * S(w), -.5); f.ml(0, .05 * S(w + 2), 0); });
fp('teeter', (f, t) => { const w = t * TAU / .47; f.r(.34, -.2 + .06 * S(w), -.5); f.l(-.34, -.2 + .06 * S(w + 3.1), -.5); });
fp('push.wall', (f, t) => { const w = S(t * TAU / .9); f.r(.2, -.2 + .012 * w, -.56); f.l(-.2, -.2 - .012 * w, -.56); });
fp('palms', (f, t) => { f.l(-.22 + .02 * S(t * 1.7), -.2 + .025 * S(t * 3.4), -.56); if (!f.item) f.r(.22 + .02 * S(t * 1.7 + 1), -.2 + .025 * S(t * 3.4 + 2), -.56); });
fp('pivot', (f, t, a) => { const k = S(clamp(t / .36) * P); f.mr(-a.d * .03 * k, -.02 * k, 0); });
fp('flinch', (f, t) => { const u = ramp(t, 0, .045) * (1 - ramp(t, .1, .46)); f.mr(.03 * u, -.05 * u, .05 * u); f.turn(-.2 * u, 0, .15 * u); });
fp('tired.stand', (f, t) => { const h = S(t * TAU / 1.6); f.both(.24, -.33 + .008 * h, -.42); });
// ---- water and air: the arms work at the edges of the view
fp('swim.tread', (f, t) => { const w = t * TAU / 2.03; f.r(.3 + .05 * C(w), -.27 + .025 * S(w), -.48, f.item ? .4 : 1); f.l(-.3 - .05 * C(w + .5), -.27 + .025 * S(w + .5), -.48); });
const crawl = (ph, s) => { const x = ((ph % TAU) + TAU) % TAU, u = x / TAU; return u < .5 ? [s * mix(.16, .34, u * 2), mix(-.17, -.4, sm(u * 2)), mix(-.68, -.3, u * 2)] : [s * (.34 - .18 * sm(u * 2 - 1)), mix(-.4, -.17, sm(u * 2 - 1)), mix(-.3, -.68, sm(u * 2 - 1))]; };
fp('swim.crawl', (f, t) => { f.r(...crawl(t * P, 1)); f.l(...crawl(t * P + P, -1)); });
fp('swim.under', (f, t) => { const u = t * .3 % 1, o = u < .16 ? sm(u / .16) * .15 : u < .5 ? .15 + .85 * sm((u - .16) / .34) : 1 - sm((u - .5) / .3); f.both(mix(.1, .42, o), mix(-.17, -.26, o), mix(-.66, -.4, o)); });
fp('fly.hover', (f, t) => { f.l(-.32, -.27 + .008 * S(t * 1.6), -.5); f.mr(.02, -.02, 0); });
fp('fly.fast', (f, t) => { f.r(.17, -.17 + .005 * S(t * 9), -.72); f.l(...AWAY); });
fp('glide', (f, t, a) => { f.bar = true; const w = S(t * TAU / 3.31); f.r(.36 - a.roll * .05, .3 + .01 * w - .04 * a.tuck, -.52); f.l(-.36 - a.roll * .05, .3 + .01 * w - .04 * a.tuck, -.52); f.hideItem = true; });
// ---- climbing: hands take turns in the lower half
fp('mantle', (f, t) => { const u = clamp(t / 1.75), p = ramp(u, .5, .75); f.both(.25, mix(mix(-.05, -.2, ramp(u, .1, .5)), -.34, p), mix(-.55, -.42, p)); f.hideItem = true; });
fp(['cling', 'cling.stab'], (f, t, a) => { const d = a.dh || 0; f.r(.24, -.17 + .1 * -d + .08 * (a.leap || 0), -.52, 1 - max(0, a.rest || 0)); f.l(-.24, -.17 + .1 * d + .08 * (a.leap || 0), -.52, 1 - max(0, -(a.rest || 0))); f.shake = .004 * (a.shake || 0); f.hideItem = true; });
fp('in.fist', (f, t, a) => { const w = S(t * TAU / .7) * .03 * (.4 + a.k); f.r(.18, -.24 + w, -.44); f.l(-.18, -.24 - w, -.44); f.hideItem = true; });
fp('ride.neck', (f, t, a) => { const w = .01 * S(t * TAU / 2.86) + .02 * (a.bump || 0); f.both(.2, -.3 + w, -.5); f.hideItem = true; });
fp('sway', (f, t, a) => { f.l(-.32, -.26 - a.a * .1, -.48); f.mr(.02, a.a * .06, 0); });
fp('all.fours', f => { f.both(.22, -.32, -.52); });

// ---- things
fp(['draw', 'draw.bow'], (f, t) => { const u = snap(t, .1, .16, .32), d = 1 - min(1, u); f.mr(.03 * d, -.36 * d - .02 * (u > 1 ? (u - 1) * 3 : 0), .06 * d); f.turn(.4 * d - (u > 1 ? (u - 1) * 1.2 : 0), -.8 * d + (u > 1 ? (u - 1) * 1.5 : 0), .3 * d); });
fp('draw.sword', (f, t) => { const u = snap(t, .1, .15, .26), v = min(1, u), d = 1 - v; f.mr(.1 * d - .05 * bump(t, .12, .36), -.3 * d + .04 * bump(t, .12, .36), .1 * d); f.turn(-1.5 * d + (u > 1 ? (u - 1) * 1.6 : 0), .5 * d, -.9 * d + (u > 1 ? (u - 1) * 1.2 : 0)); });
fp('use', (f, t) => { const w = on(t, 0, .05, .06, .12), h = on(t, .05, .115, .22, .4), o = on(t, .34, .4, .42, .52), h2 = on(t, .06, .14, .24, .43); f.mr(.045 * w - .13 * h + .012 * o, .06 * w - .045 * h + .018 * o, .05 * w - .18 * h + .012 * o); f.turn(.35 * w - 1.15 * h2 + .14 * o, -.2 * w + .35 * h2 - .06 * o, -.15 * w + .3 * h2 - .05 * o); });
fp('place', (f, t) => { const q = t < .07 ? sm(t / .07) : 1 - sm((t - .07) / .2), u = clamp((t - .13) / .22); f.mr(-.08 * q, .05 * q, -.2 * q); f.size = t < .05 ? 1 : u <= 0 ? .001 : 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2; });
fp('aim.bow', (f, t, a) => { const u = 1 - (1 - clamp((a.hold - .1) / .9)) ** 2; f.l(-.25, -.19, -.8); f.bow(0, .2, .3); f.nock = -(.04 + .27 * u) * min(1, a.hold / .15); f.arrow = a.hold > .12; f.string = min(1, a.hold / .14); f.shake = .0015 + .006 * clamp((a.hold - 1) / 1.2); });
fp('loose.bow', (f, t) => { f.l(-.25, -.19, -.8, 1 - ramp(t, .3, .42)); f.bow(0, .2, .3, 1 - ramp(t, .3, .42)); f.r(.24, -.17, -.4, on(t, 0, .06, .14, .4)); f.Bx += .24 * Math.exp(-t * 9); f.Bz += .08 * Math.exp(-t * 9) * S(t * 40); f.nock = t < .03 ? 0 : -.025 * Math.exp(-t * 16) * S(t * 75); });
fp('aim.throw', (f, t, a) => { const w = 1 - (1 - clamp(a.hold / .6)) ** 2; f.r(.33, -.13, -.42, w); f.l(-.24, -.2, -.58, w); f.shake = .001 + .005 * clamp((a.hold - .8) / 1.2); });
fp('loose.throw', (f, t) => { const a = lin(t, 0, .09), b = ramp(t, .1, .26), k = 1 - ramp(t, .3, .46); f.r(mix(mix(.35, .06, a * a), -.12, b), mix(mix(-.02, -.13, a * a), -.55, b), mix(mix(-.36, -.72, a * a), -.46, b), k); });
fp('toss', (f, t) => { const n = min(2, Math.floor((t - .35) / .85)), a = clamp((t - .35 - n * .85) / .85), go = t > .35 && t < 2.9; f.mr(-.02, go ? -.03 * S(clamp(a / .24) * P) : 0, 0); f.fly = go && a > .16 && a < .84 ? S((a - .16) / .68 * P) * .13 : 0; });
fp('edge', (f, t) => { const u = on(t, 0, .3, 3, 3.4); f.mr(-.02 * u, -.06 * u, .02 * u); f.turn(.1 * u, .25 * u, 1.5 * u); f.l(-.02 - .16 * ramp(t, .7, 2.4), -.24, -.46, u); });
fp('tinker', (f, t) => { const u = on(t, 0, .2, 2.3, 2.6); f.mr(-.05 * u, .02 * u, .02 * u); f.l(-.06, -.24 + .02 * S(t * 10), -.46, u); f.turn(t > .5 && t < 2.1 ? (t - .5) / 1.6 * TAU * 3 : 0, 0, 0); });
fp('twirl', (f, t) => { f.turn(TAU * 2 * sm(t / .9), 0, 0); });
fp('warm', (f, t) => { const r = sm(S(t * .8) * 3), s = S(t * 14.4) * r * .015; f.r(mix(.2, .1, r), -.24 + s, -.52); f.l(-mix(.2, .1, r), -.24 - s, -.52); });

// ---- the sword. It comes from outside the view, crosses low, and rests outside again: what one strikes stays visible
const cut = (name, a, b, t0, t1, end) => fp(name, (f, t) => { const w = ramp(t, 0, t0), u = lin(t, t0, t1), e = 1 - (1 - u) ** 2, k = 1 - ramp(t, end * .55, end), m = 4 * u * (1 - u); f.r(mix(a[0], b[0], e), mix(a[1], b[1], e) + (a[6] || 0) * m, mix(a[2], b[2], e) - .16 * m, max(w * k, u > 0 ? k : 0)); f.turn(mix(a[3], b[3], e) * w * k, mix(a[4], b[4], e) * w * k, mix(a[5], b[5], e) * w * k); });
cut('slash', [.44, -.16, -.4, -.5, -.9, -.4], [-.34, -.3, -.42, -1.2, 1.2, .9], .075, .19, .62); cut('back', [-.32, -.24, -.4, -.7, 1.2, .7], [.46, -.22, -.4, -1.1, -1.0, -.7], .07, .19, .62);
cut('chop', [.3, .3, -.36, .7, -.1, -.1], [.12, -.36, -.52, -1.6, .1, .1], .12, .24, .74); cut('flurry', [.34, -.2, -.42, -.4, -.4, -.3], [-.1, -.28, -.6, -1.3, .5, .3], .01, .055, .19); cut('slam', [.16, .26, -.4, .5, 0, 0], [.1, -.38, -.5, -1.7, 0, 0], .005, .05, .82);
cut('finish', [.46, -.3, -.34, -.6, -1.2, -.9], [-.36, -.26, -.4, -1.2, 1.4, .8], .2, .42, 1.12); cut('thrust', [.34, -.24, -.28, -.9, 0, 0], [.13, -.18, -.74, -1.45, 0, 0], .14, .26, .86); cut('draw.cut', [-.32, -.24, -.4, -.7, 1.2, .7], [.46, -.22, -.4, -1.1, -1, -.7], .2, .44, .95);
fp('spin', (f, t, a) => { const w = a.turn || 0, k = on(t, 0, .1, .7, 1.05), front = max(0, C(w)); f.r(-.44 * S(w), mix(-.62, -.3, front), -.46, k); f.turn(-1.25 * k, -1.3 * S(w) * k, 0); });
fp('whirlwind', (f, t, a) => { const w = a.turn || 0, k = ramp(t, 0, .1); f.r(.4, -.26 + .02 * S(w), -.46, k); f.turn(-1.2 * k, -1.1 * k, -.9 * k); });
fp('slam.air', (f, t) => { const k = ramp(t, .1, .36); f.r(.24, .27, -.4, k); f.turn(.6 * k, 0, 0); });
fp('sword.charge', (f, t, a) => { const u = clamp((a.k ?? 1) * 2.4), j = u >= 1 ? S(t * 50) * .003 : 0; f.r(.42 + j, -.25, -.3, u); f.turn(-.7 * u, -1.3 * u, -.5 * u); });
fp('guard', (f, t) => { f.mr(-.03, .02 + .003 * S(t * 2.6), 0); f.turn(.15, .2, .1); });
fp(['dodge.back', 'dodge.side', 'dodge.roll'], (f, t) => { const u = S(clamp(t / .56) * P); f.mr(.03 * u, -.12 * u, .06 * u); });
fp('stab.raise', (f, t, a) => { f.hideItem = false; f.r(.2, mix(-.2, .28, a.u), -.42); f.turn(1.2 * a.u, 0, 0); });
fp('stab.down', (f, t) => { f.hideItem = false; const d = lin(t, 0, .08) ** 2, k = 1 - ramp(t, .28, .42); f.r(.12, mix(.28, -.36, d), mix(-.42, -.56, d), k); f.turn(mix(1.2, -2.2, d) * k, 0, 0); });
fp('stab.quick', (f, t, a) => { f.hideItem = false; const u = snap(t, .01, .11, .12), z = 1 - ramp(t, .17, .27), d = a.n === 1 ? u : 1 - u; if (a.n === 3) { f.mr(-.1 * u * z, .02, -.24 * u * z); f.turn(-1.2 * z, 0, 0); } else { f.r(mix(.4, -.28, d), -.27, -.48, z); f.turn(-1.1 * z, mix(-1, 1.1, d) * z, 0); } });

// ---- with the hands in one's own view while the body plays: greeting, dancing, sitting
for (const [name, end] of [['emote.hi', 2.4], ['wave', 1.9]]) fp(name, (f, t) => { const k = snap(t, .1, .22, .1) * (1 - ramp(t, end - .4, end)), w = S(t * 10.5); f.r(.32 + .035 * w, .1, -.5, min(1, k)); });
fp('clap', (f, t) => { const u = on(t, 0, .14, 1.9, 2.2), s = .5 + .5 * S(t * 16); f.both(.05 + .1 * s, -.24, -.46, u); });
fp('joy', (f, t) => { const u = on(t, 0, .08, 1.4, 1.7), h = max(0, S((t / .425 % 1) * P)); f.both(.34, -.24 + .4 * h, -.5, u); });
fp('point', (f, t) => { const u = snap(t, .08, .1, .1) * (1 - ramp(t, 1.15, 1.5)); f.r(.17, -.17, -.74, min(1, u)); });
const beat = t => { const b = t * 124 / 60; return [b, b * P]; };
fp('dance.disco', (f, t) => { const [b, p] = beat(t), k = on(t, 0, .16, 7.4, 7.74), A = 1 - ramp(b, 3.8, 4.1), B = on(b, 3.8, 4.1, 7.8, 8), T = on(b, 7.8, 8, 9.8, 10.1), F = ramp(b, 9.9, 10.2), c = max(0, S(p - .5)); f.both(.34 - .28 * c, -.26, -.48, A * k); f.r(.17 + .05 * C(p), -.25 + .05 * S(p), -.46, B * k); f.l(-.17 + .05 * C(p + P), -.25 + .05 * S(p + P), -.46, B * k); f.both(.12, -.3, -.4, T * k); const u = Math.floor(b) & 1, e = snap(b % 1, 0, .28, .14), hi = mix(u ? 0 : 1, u ? 1 : 0, e); f.r(.36, mix(-.28, .2, hi), -.5, F * k); f.l(-.3, -.32, -.42, F * k); });
fp(['dance.hop', 'dance.stomp'], (f, t) => { const s = S(t * TAU / .9); f.r(.36, .1 + .06 * s, -.5); f.l(-.36, .1 - .06 * s, -.5); });
fp('sit.hero', (f, t) => { f.r(.24, -.27 + .004 * S(t * 1.5), -.5); f.l(...AWAY); }); fp('sit.cross', (f, t) => { f.both(.29, -.3 + .004 * S(t * 1.5), -.5); }); fp('sit.hug', (f, t) => { f.r(.05, -.31 + .004 * S(t * 1.5), -.5); f.l(-.05, -.33 + .004 * S(t * 1.5), -.48); }); fp('sit.ledge.thighs', (f, t) => { f.both(.16, -.33 + .004 * S(t * 1.5), -.44); }); fp(['sit.lean', 'sit.ledge.back', 'sit.ledge.rim', 'sit.ground'], f => { f.both(.34, -.62, -.36); });
// passing the time
fp('shiver', (f, t) => { const j = S(t * TAU / .137) * .004; f.mr(j, -.02, .02); f.l(-.2 + j, -.29, -.42, .9); });
fp('rub', (f, t) => { const u = ramp(t, 0, .25), s = S(t * 15) * .016; f.r(.09, -.25 + s, -.44, u); f.l(-.09, -.25 - s, -.44, u); });
fp('wipe', (f, t) => { const u = on(t, .1, .35, 1.1, 1.4); f.r(mix(.3, .1, ramp(t, .4, 1)), .23, -.36, u); });
fp('shade', (f, t) => { f.r(.2, .25, -.36, on(t, .1, .4, 2.6, 3)); });
fp('fan', (f, t) => { f.r(.3 + .025 * S(t * 18), -.1, -.42, ramp(t, 0, .25)); });
fp('flex', (f, t) => { f.both(.36, -.02 + .015 * S(t * 9), -.42, ramp(t, 0, .3)); });
fp('pluck', (f, t) => { let k = 0; for (const x of [.7, 1.25, 1.8]) k = max(k, bump(t, x - .22, x + .06)); f.nock = -.06 * k; f.string = on(t, .2, .45, 2, 2.3); f.bow(0, .5, .35, f.string); });
fp('shakeoff', (f, t) => { const u = on(t, .05, .15, .95, 1.15), w = S(t * 34) * .03; f.both(.33 + w, -.22, -.48, u); });
/**
 * Every other act (the next dance, too) gets this until it has a clip of its own above. It asks the third-person clip only one thing: is this hand up or down? The hand then goes up and down at ITS edge
 * of the screen, so the middle stays free whatever the clip does.
 */
const probe = new Pen(newPose()), upOf = (s, x) => { for (const h of probe.p.holds) if (h.s === s && h.k > .5) return h.space === 'head' || h.space === 'top' ? .9 : h.space === 'body' ? clamp((h.y - .5) / 1.4) : .3; return (1 - C(clamp(-x, 0, Math.PI))) / 2; };
export const edges = (f, t, a, c) => {
  const u = c.loop ? 1 : min(ramp(t, 0, .15), 1 - ramp(t, c.dur - .25, c.dur)); clearPose(probe.p); probe.open(1); probe.seen = null; c.pose(probe, t, a); const p = probe.p, r = sm(upOf(-1, p.Rx)), l = sm(upOf(1, p.Lx));
  f.r(.3 + .08 * r, mix(-.36, .17, r), -.5, u); f.l(-.3 - .08 * l, mix(-.36, .17, l), -.5, u);
};
export const fpOf = c => FPS.get(c.name) || (c.layer === ACT ? edges : null);
/** what the Animator plays (its `list`) -> the pen. kind: 'hand' or 'bow' (whose left hand holds the bow) */
export function fpPose(f, list, kind = 'hand', item = false) { f.start(kind); f.item = item; f.hideItem = f.bar = false; f.fly = f.string = f.step = 0; for (const s of list) { const q = fpOf(s.c); if (q) { f.w = s.k; q(f, s.t, s.a, s.c); } } return f; }

/**
 * The hands of one pair of eyes. Changes between clips are not cross-faded but die away, as on the body (animator.js, Fade): eye.update(dt, animator.list, 'hand', item) -> the pen with the numbers to show.
 */
export class Eye {
  constructor() { this.pen = new FpPen(); this.on = new Map(); this.f = {}; for (const n of NUM) if (n !== 'nock' && n !== 'shake') this.f[n] = { f: new Fade(), y: 0, v: 0 }; this.first = true; }
  /** from now on nothing is remembered: the next pose counts at once */
  cut() { this.first = true; }
  /** the hand was put somewhere else after the pose (the string of the bow): transitions begin there */
  at(x, y, z) { this.f.Rx.y = x; this.f.Ry.y = y; this.f.Rz.y = z; }
  update(dt, list, kind, item) {
    const p = fpPose(this.pen, list, kind, item), seen = new Set(); let T = 0; if (kind !== this.kind) { this.kind = kind; this.first = true; }
    for (const s of list) { if (s.c.layer < ACT || !fpOf(s.c)) continue; const o = this.on.get(s.id); seen.add(s.id); if (!o || o.c !== s.c || !s.c.loop && s.t < o.t - .02) T = max(T, .04, s.c.in); this.on.set(s.id, { c: s.c, t: s.t }); }
    for (const [id, o] of this.on) if (!seen.has(id)) { this.on.delete(id); T = max(T, o.c.out); }
    for (const n in this.f) { const j = this.f[n]; let y = p[n]; if (this.first) { j.f.T = 0; j.v = 0; } else { if (T) j.f.start(j.y - y, j.v, T); y += j.f.step(dt); if (dt > 0) j.v = (y - j.y) / dt; } j.y = p[n] = y; }
    this.first = false; return p;
  }
}
