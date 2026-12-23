// How a player goes down, one way (or a few) for every cause: frozen stiff in a block of ice, reeling and collapsing in the heat, floating
// limp under water, a hand reaching out of the quicksand, knocked flat, rigid and smoking after lightning, flailing in flames.
// plight.d (module.js) starts it: cause + 16 * a die, so that everybody sees the same fall. Only the look is made here: poses on top of
// every other one (T = seconds since the end), particles, sounds, light, and the camera of the one it happened to. The server wakes you after 3.5 s.
// Then comes the waking up (rise): lying on the back, blinking, sitting up with a hand at the head, getting to the feet. A push on the stick hurries it.
import { rig, sm, mix } from '../../client/render/models/gestures.js';
import { bodyOf } from '../player/client/sitting.js';
const S = Math.sin, C = Math.cos, R = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), HALF = Math.PI / 2;
const up = (T, a, b) => sm((T - a) / (b - a));                                             // softly from 0 to 1 between a and b
const drop = (T, a, d) => { const u = (T - a) / d; if (u <= 0) return 0; if (u < 1) return u * u; const v = (u - 1) * d; return v < .24 ? 1 - .07 * S(v / .24 * 3.1416) : 1; };   // topples: slow, then fast, one small bounce
const LIE = .13;   // half of a body's thickness: how high it lies
const FIRE = [0xfff2b0, 0xffd34d, 0xff9a2e, 0xf0531f], SMOKE = [0x4a4650, 0x6b6672, 0x8b8792];

/** flat on the ground, limbs loose. k = how much; face = 1 face down, -1 on the back */
function limp(q, k, face, a = 0) { if (face > 0) { q.R(-2.55, -.45, -.5, k); q.L(-.35, .5, -.25, k); q.legs(.05, .12, -.12, .5 + a, k); } else { q.R(-.25, -.95, -.35, k); q.L(-2.35, .7, -.45, k); q.legs(-.08, .1, -.3, .75 + a, k); } const h = q.m.P.head.rotation; h.x = mix(h.x, face > 0 ? .1 : .12, k); h.y = mix(h.y, face * .75, k); const u = q.m.upper.rotation; u.x *= 1 - k; u.y *= 1 - k; u.z *= 1 - k; }
const lift = (m, q, h, k) => { m.hips.position.y += h * q.F * k; };

// (q, m, T, die, w): w = world of effects {puff(color, n, opts), at(event time), sound, light}
const WAYS = {
  // cold: arms round itself, stiff inside a block of ice until one wakes up (the block: client.js)
  1(q, m, T) {
    const k = up(T, 0, .16); m.noFlow = T > .3; m.hips.position.set(0, 0, 0); m.hips.rotation.set(0, 0, 0);
    q.R(-.95, .62, -1.75, k); q.L(-.85, -.62, -1.7, k); q.legs(-.12, .24, -.05, .2, k); m.upper.rotation.set(mix(m.upper.rotation.x, .2, k), 0, 0); m.P.head.rotation.set(mix(m.P.head.rotation.x, .18, k), 0, 0);
  },
  // heat: the hand at the forehead, reeling in a circle, knees give in, down on the face (or a slow turn and over backwards)
  2(q, m, T, die, w) {
    const back = die % 2, reel = up(T, 0, .35) * (1 - up(T, 1.2, 1.55)), a = T * 5.2; q.R(-2.2, .5, -1.9, reel); q.L(.25, .5, -.3, reel); q.torso((.16 + .2 * S(a)) * reel, S(a * .5) * .25 * reel, C(a) * .22 * reel); q.head(-.25 * reel, S(a) * .3 * reel, C(a) * .2 * reel); q.side(C(a) * .09 * reel); q.fwd(S(a) * .09 * reel); q.legs(S(a) * .22, .3 + .25 * C(a), -S(a) * .22, .3 - .25 * C(a), reel);
    if (back) { m.spin = up(T, .7, 1.7) * 4.2; const f = drop(T, 1.5, .55); limp(q, up(T, 1.55, 2), -1); q.pitch(-f * HALF, 0); lift(m, q, LIE, f); if (w.at(2.05)) w.land(-1); }
    else { const kn = up(T, 1.2, 1.6), f = drop(T, 1.75, .5), n = kn * (1 - f); q.legs(-.1, 1.55, .02, 1.6, n); q.down(.38 * n); q.both(-.1, -.25, -.1, n); q.torso(.18 * n); q.head(.3 * n); limp(q, up(T, 1.8, 2.15), 1); q.pitch(f * HALF, 0); lift(m, q, LIE, f); if (w.at(1.55)) w.sound('thud', { vol: .5 }); if (w.at(2.25)) w.land(1); }
    if (T < 2.6) w.puff(12, { y: 1.75, r: .3, color: 0x8fd3ff, size: .07, life: .6, g: 9, vy: 1.4 }); if (T > .9) w.stars(T);
  },
  // drowned: hands at the throat and kicking, then nothing: the body turns over slowly and hangs in the water, the last bubbles leave
  3(q, m, T, die, w) {
    const fight = up(T, 0, .2) * (1 - up(T, .9, 1.4)), k = up(T, 1, 1.9), t = m.time, s = die % 2 ? 1 : -1; q.R(-1.75, .55, -2.05, fight); q.L(-1.7, -.55, -2.1, fight); const f = S(T * 15); q.legs(-.35 + f * .6, .7 + f * .4, -.35 - f * .6, .7 - f * .4, fight); q.torso(S(T * 11) * .1 * fight, S(T * 8) * .25 * fight); q.head(-.35 * fight);
    q.R(-1.25 + S(t * .9) * .15, -.7 + S(t * .7) * .1, -.5, k); q.L(-1.1 + S(t * .8 + 1) * .15, .75 + S(t * .75) * .1, -.65, k); q.legs(-.45 + S(t * .8) * .08, .5, -.2 - S(t * .8) * .08, .75, k); q.torso((s > 0 ? .3 : -.22) * k, .1 * k); q.head(-.1 * k * s, .25 * k, .2 * k);
    q.pitch(s * k * 1.3 + S(t * .9) * .06 * k, .95); m.hips.rotation.z += (S(t * .7) * .1 + .18) * k; lift(m, q, .1 + .35 * up(T, 1.2, 3.5) + S(t * 1.2) * .04, k);
    w.puff(T < 1.3 ? 26 : 5, { y: 1.45, r: .18, color: [0xd8f6ff, 0xffffff], size: .07, size2: .15, life: 1.3, vy: 1.7, kind: 2, a: .7, sway: .4 }); if (w.at(.05) || w.at(.45) || w.at(.85)) w.sound('swim', { pitch: .7, vol: .7 }); if (w.at(1.25)) w.sound('bubble', { vol: .9 });
  },
  // quicksand: arms beat on the surface, it goes under; one hand stays, grasps, and follows
  4(q, m, T, die, w) {
    const go = up(T, 0, 2.7), wild = 1 - up(T, .9, 1.7), h = up(T, .8, 1.5), a = T * 13; q.mirror = die % 2 > 0; q.R(mix(-1.9 + S(a) * .7, -3.05, h), mix(-.6, .05, h) + S(T * 5) * .1 * h, mix(-.7, -.12 - .35 * Math.max(0, S(T * 6)), h)); q.L(mix(-1.9 + S(a + 3) * .7, -2.4, h), .7, -.6); q.torso(S(T * 7) * .16 * wild, S(T * 6) * .3 * wild, S(T * 5) * .1 * wild + .12 * h); q.head(-.6); q.legs(S(T * 6) * .3 * wild, .3, -S(T * 6) * .3 * wild, .3); q.mirror = false; q.down(1.95 * go * go * .4 + 1.95 * go * .6);
    if (T < 2.8) w.puff(18 * wild + 4, { y: .1, r: .6, color: [0xd8b878, 0xc49f5c, 0xe8cf96], size: .12, size2: .05, life: .5, g: 9, vy: 2.2, lit: true }); if (w.at(.1) || w.at(.6) || w.at(1.1) || w.at(1.7)) w.sound('dig', { mat: 'sand', vol: .8, pitch: .7 }); if (w.at(2.6)) w.sound('bubble', { vol: .8, pitch: .6 });
  },
  // a blow: thrown back head over heels / one turn on the spot and flat on the face / knees, a wobble, and over sideways
  5(q, m, T, die, w) {
    const v = die % 3;
    if (v === 0) { const u = clamp(T / .62, 0, 1), f = up(T, 0, .5), b = drop(T, .05, .57); q.both(-1.7, -.7, -.3, f * (1 - up(T, .6, .8))); q.legs(-1.1, .5, -.8, .7, f * (1 - up(T, .6, .85))); limp(q, up(T, .6, .9), -1); const kick = S(clamp((T - .62) / .3, 0, 1) * 3.1416); q.legs(-1.0, .4, -.85, .8, kick * .7); q.pitch(-b * HALF, 0); lift(m, q, LIE, b); m.hips.position.y += S(u * 3.1416) * .75 + kick * .1; m.hips.position.z -= u * .9 - 0; if (w.at(.62)) w.land(-1); }
    else if (v === 1) { m.spin = up(T, 0, .75) * 6.2832; const d = up(T, 0, .2) * (1 - up(T, .7, 1)); q.both(-.9, -1.1, -.3, d); q.torso(0, 0, S(T * 12) * .12 * d); q.head(-.2 * d, .4 * d); q.legs(.2, .1, -.3, .5, d); const f = drop(T, .75, .5), bum = up(T, 1.2, 1.35) * (1 - up(T, 2, 2.5)); limp(q, up(T, .85, 1.25), 1); q.pitch(f * HALF, 0); lift(m, q, LIE, f); q.legs(-1.15, 1.2, -1.1, 1.25, bum); m.hips.position.y += .3 * q.F * bum; m.upper.rotation.x += .62 * bum; if (w.at(1.25)) w.land(1); }
    else { const h = up(T, 0, .12) * (1 - up(T, .3, .6)), n = up(T, .35, .7), f = drop(T, 1.25, .5), k = n * (1 - f); q.torso(.55 * h); q.head(.3 * h); q.both(-.8, .5, -1.3, h); q.legs(-.1, 1.55, .02, 1.6, n * (1 - .45 * f)); q.down(.38 * k); q.torso(.12 * k + S(T * 6) * .08 * k, 0, S(T * 4.5) * .16 * k); q.head(.2 * k + S(T * 6) * .1 * k); q.both(-.05, -.2, -.1, k); const s = up(T, 1.4, 1.8); q.R(-1.2, .2, -.6, s); q.L(-.9, -.3, -.7, s); q.head(0, 0, .25 * s); q.roll(f * HALF, 0); lift(m, q, .26, f); if (w.at(.65)) w.sound('thud', { vol: .5 }); if (w.at(1.75)) w.land(0); }
    if (T > (v ? 1.2 : .6)) w.stars(T);
  },
  // lightning: stretched out in a star, shaking, light running over it; then stiff as a plank to the ground, black and smoking, one leg twitches
  6(q, m, T, die, w) {
    const on = T < .95, e = on ? 1 : 0, j = S(T * 95) * .07, f = drop(T, 1.15, .6), s = die % 2 ? 1 : -1, stiff = 1 - up(T, 1.9, 2.4); m.noFlow = T < 1.9; q.R(-.12 + j, -1.95 + j, -.05, stiff); q.L(-.12 - j, 1.95 + j, -.05, stiff); m.P.legR.rotation.z = -.42 * stiff + j * e; m.P.legL.rotation.z = .42 * stiff + j * e; q.legs(j * e, .04, -j * e, .04, stiff); m.upper.rotation.x *= 1 - stiff; m.upper.rotation.z = j * .8 * e; m.P.head.rotation.x = mix(m.P.head.rotation.x, -.3 + j * 2 * e, stiff); m.hips.position.y += (on ? .16 + Math.abs(j) : 0) * q.F * (1 - up(T, .9, 1));
    m.upper.rotation.x += .001; limp(q, 1 - stiff, s, 0); if (T > 2.3) { const tw = Math.max(0, S((T - 2.3) * 9)) * Math.max(0, S((T - 2.3) * 2.6)); m.P.legL.lower.rotation.x += .5 * tw; }
    q.pitch(s * f * HALF, 0); lift(m, q, LIE, f); m.soot = on && S(T * 60) > 0 ? 0 : up(T, 0, .3); m.flash = on && S(T * 60) > 0 ? .7 : 0; if (on) w.sparks(); else w.puff(T < 2.4 ? 22 : 9, { y: 1.5, r: .3, color: SMOKE, size: .16, size2: .55, life: 1.5, vy: 1.1, kind: 2, a: .55, wind: .4, sway: .2 }); if (w.at(1.75)) w.land(s);
  },
  // fire: runs on the spot beating at the flames, drops, rolls once or falls to its knees, and lies there smoking
  7(q, m, T, die, w) {
    const mad = up(T, 0, .12) * (1 - up(T, 1.15, 1.4)), a = T * 19; q.R(-2.5 + S(a) * .55, -.5 + C(a * .7) * .35, -.7, mad); q.L(-2.5 - S(a) * .55, .5 - C(a * .7) * .35, -.7, mad); q.legs(-.45 + S(a) * .75, .9 + S(a) * .7, -.45 - S(a) * .75, .9 - S(a) * .7, mad); q.torso(.12 * S(a * .5) * mad, S(a * .5) * .35 * mad); q.head(-.35 * mad, S(a * .6) * .5 * mad); m.hips.position.y += Math.abs(S(a)) * .07 * mad; if (T < 1.4) m.spin = S(T * 4.2) * 1.3;
    const f = drop(T, 1.3, .42); limp(q, up(T, 1.4, 1.8), 1); m.soot = up(T, .4, 1.6);
    if (die % 2) { const r = up(T, 1.75, 2.5) * 6.2832; q.pitch(f * HALF, 0); lift(m, q, LIE + .15 * Math.abs(S(r)), f); m.hips.rotation.y += r; m.hips.position.x -= S(r / 2) * .5; } else { q.pitch(f * HALF, 0); lift(m, q, LIE, f); }
    if (T < 1.9) w.flames(1 - up(T, 1.2, 1.9) * .6); if (T > 1) w.puff(20, { y: 1, r: .45, color: SMOKE, size: .16, size2: .6, life: 1.4, vy: 1.2, kind: 2, a: .5, wind: .4, sway: .2 }); if (w.at(1.72)) w.land(1); if (w.at(2)) w.sound('fizz', { vol: .7 });
  },
  // eaten: nobody to be seen any more (game/trolls plays the rest)
  8(q, m) { m.hips.scale.setScalar(.001); },
};

export default {
  name: 'deaths', order: 73.5, deps: ['ecs', 'player', 'events', 'renderer', 'particles', 'arcs', 'sound', 'system:lighting', 'system:character', 'system:life', 'system:glider'],
  create({ ecs, player, events, renderer, particles: P, arcs, sound, 'system:lighting': light, 'system:character': character, 'system:life': life }) {
    const c = ecs.c, cam = renderer.cam, now = new Map();
    /** a point of the lying or standing body in the world: h = up the body in blocks */
    const at = (s, m, p, h) => { const a = m.hips.rotation.x, b = m.hips.rotation.z, y = m.root.rotation.y, up1 = C(a) * C(b) * h, f = S(a) * h + m.hips.position.z, x = -S(b) * h; return [p.x + S(y) * f + C(y) * x, p.y + up1 + m.hips.position.y, p.z + C(y) * f - S(y) * x]; };
    const up2 = new Map();
    function rise(e, m, t, b, dt, w) {
      const me = e === player, i = me ? c.intent.get(e) : null, hurry = me && (Math.hypot(i.mx, i.mz) > .2 || i.jump) && w.T > .5; w.T += dt * (hurry ? 2.2 : 1); const T = w.T, q = rig(m), p = t.pos; q.mirror = false;
      if (T >= w.len || b.wet || !b.ground && T > 1) { up2.delete(e); if (me && w.first) c.view.get(e).first = true; m.noFlow = false; return; } b.face = null; if (me) { b.stun = Math.max(b.stun || 0, T < w.len - .5 ? .06 : 0); const v = c.view.get(e); v.first = false; v.outside = .3; }
      // flat -> sitting -> squatting -> standing; the head comes up late, a hand goes to it while one sits
      const sit1 = up(T, 1.15, 1.75), get = up(T, 2.1, 2.45), stand = up(T, 2.35, 2.9), lie = 1 - sit1; q.pitch(-HALF * lie, 0); lift(m, q, LIE, lie); if (lie > .001) limp(q, lie, -1);
      const s = sit1 * (1 - get), k = get * (1 - stand); if (s > .001) { q.sit(s, .16 - .2 * up(T, 1.7, 2)); q.L(.55, .35, -.12, s); const h = up(T, 1.5, 1.75) * (1 - up(T, 2.05, 2.2)); q.R(mix(.5, -2.35, h), mix(-.35, .3, h), mix(-.15, -1.95, h), s); q.head(.22 * s, S((T - 1.6) * 17) * .3 * h, .1 * h); }
      if (k > .001) { q.crouch(1.15 * k, k); q.torso(.7 * k); q.both(-.5, -.1, -.75, k); q.head(-.35 * k); } q.torso(.12 * S(stand * 3.1416) * -1);
      const open = T > .62 && T < .76 || T > .95 && T < 1.02 || T > 1.12; if (!open) m.blinkT = -.01; if (me && T < w.len - .3) events.emit('face', T < 1.2 ? 'sleepy' : T < 2.1 ? 'dizzy' : 'calm', .15);
      if (w.at !== 1 && T > 1.2) { w.at = 1; sound.play('voice', { v: 'hm', f: 200, x: p.x, y: p.y + 1, z: p.z, vol: .4 }); for (let n = 0; n < 5; n++) P.add({ x: p.x + R(-.4, .4), y: p.y + .1, z: p.z + R(-.4, .4), vy: R(.3, .8), color: 0xd8ccb8, size: .1, size2: .35, life: .6, kind: 2, a: .4, lit: true }); }
    }
    character.addPose((e, m, t, b, dt) => {
      const pl = c.plight.get(e), d = pl ? pl.d : 0; let s = now.get(e);
      if (!d) { if (s) { now.delete(e); m.dead = false; m.hips.scale.setScalar(1); m.spin = 0; m.noFlow = false; m.soot = 0; m.hips.rotation.order = 'XYZ'; up2.set(e, { T: 0, first: s.first, len: 3 }); if (e === player) { const v = c.view.get(e); v.pull = 0; v.pitch = -.35; } } const w = up2.get(e); if (w) rise(e, m, t, b, dt, w); return; }
      up2.delete(e);
      if (!s) { now.set(e, s = { T: 0, last: -1, d }); if (e === player) { const v = c.view.get(e); s.first = v.first; v.first = false; } }
      s.last = s.T; s.T += dt; m.dead = true; m.noFlow = false; m.spin = 0; m.twirl = 0; const T = s.T, p = t.pos, q = rig(m), kind = d & 15, far = Math.hypot(p.x - cam.position.x, p.z - cam.position.z) > 60; q.mirror = false; b.face = null;
      const w = s.w || (s.w = {
        at: x => s.last < x && s.T >= x, sound: (n, o) => sound.play(n, { x: p.x, y: p.y + .5, z: p.z, gap: 0, ...o }),
        puff(rate, o) { if (far) return; let n = rate * s.dt; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); for (; n > 0; n--) { const [x, y, z] = at(s, m, p, o.y * Math.random() ** (o.y > 1.3 && !o.all ? .15 : 1)), r = o.r; P.add({ ...o, color: Array.isArray(o.color) ? o.color[Math.random() * o.color.length | 0] : o.color, x: x + R(-r, r), y: y + R(0, r), z: z + R(-r, r), vx: R(-.4, .4), vy: o.vy * R(.6, 1.2), vz: R(-.4, .4) }); } },
        land(f) { this.sound('thud', { gap: 0 }); const y = m.root.rotation.y, a = f || .001; for (let i = 0; i < 16; i++) { const h = R(.1, 1.8) * Math.sign(a), o = R(-.45, .45); P.add({ x: p.x + S(y) * h + C(y) * o, y: p.y + .06, z: p.z + C(y) * h - S(y) * o, vx: R(-1.4, 1.4), vy: R(.2, .9), vz: R(-1.4, 1.4), color: 0xd8ccb8, size: .14, size2: .45, life: .6, drag: 2, kind: 2, a: .5, lit: true }); } },
        stars(T) { if (far) return; const [x, y, z] = at(s, m, p, 1.75); s.st = (s.st || 0) - s.dt; if (s.st > 0) return; s.st = .045; for (let i = 0; i < 3; i++) { const a = T * 5.5 + i * 2.094; P.add({ x: x + C(a) * .42, y: y + .32 + S(a * 2) * .05, z: z + S(a) * .42, color: i & 1 ? 0xffffff : 0xffd34d, size: .11, size2: .05, life: .13, fade: .01 }); } },
        sparks() { light.addSource(p.x, p.y + 1, p.z, S(s.T * 60) > 0 ? [15, 15, 15] : [5, 9, 12]); if (Math.random() < s.dt * 45) { const a = at(s, m, p, R(.2, 1.8)), z = at(s, m, p, R(.2, 1.8)); arcs.add({ a: [a[0] + R(-.7, .7), a[1], a[2] + R(-.7, .7)], b: [z[0] + R(-.6, .6), z[1], z[2] + R(-.6, .6)], w: .045, life: .12, jag: .3, color: Math.random() < .3 ? 0xfff2a0 : 0x8ff8ff }); } this.puff(40, { y: 1.8, r: .5, color: [0xffffff, 0x8ff8ff, 0xfff2a0], size: .09, size2: .02, life: .3, vy: 1, kind: 1 }); if (Math.random() < s.dt * 12) this.sound('zap', { gap: 60, vol: .7 }); },
        flames(k) { light.addSource(p.x, p.y + 1, p.z, [14 * k, 8 * k, 2 * k]); this.puff(80 * k, { all: true, y: 1.8, r: .3, color: FIRE, size: .2, size2: .04, life: .5, vy: 2.2, a: .95 }); if (Math.random() < s.dt * 8) this.sound('fizz', { vol: .25, gap: 100 }); },
      }); s.dt = dt; (WAYS[kind] || WAYS[5])(q, m, T, d >> 4, w);
      m.blinkT = kind === 6 && T < 1 ? m.blinkT : -.01;   // eyes shut
      if (e === player) {   // the camera backs off and drifts round, then it gets dark until one wakes up
        const v = c.view.get(e); v.first = false; v.outside = .3; v.calm = 0; v.pull = Math.min(1.2, (v.pull || 0) + dt); v.yaw += dt * .16; if (kind !== 3) v.pitch += (-.42 - v.pitch) * Math.min(1, dt * .9); if (T > 2.6) events.emit('flash', [.04, .03, .08], Math.min(1, (T - 2.6) / .75), 1.1); }
    });
    life.rising = up2; return { ways: WAYS, now, rising: up2 };
  },
};
