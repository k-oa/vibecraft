// Emotes (Project 2): radial menu opened by holding a finger at the screen centre (input), slide to a slot, release.
// An emote = {icon, label, dur, pose(m, t, dur)}; pose() runs inside the character system AFTER the base animation.
// m = model {P:{head,body,armL,armR,legL,legR}, upper, hand, ...}. The player keeps facing and the camera goes 3rd
// person while an emote plays. Moving or jumping cancels it.
// Other modules add wheel entries with addRadial({icon, label, run()}) (actions only: no faces). The wheel
// shows emotes first, then the added entries, in a circle.

import { rig, sm, mix, env } from '../../../client/render/models/gestures.js';
const S = Math.sin, C = Math.cos, hump = (t, a, b, c, d) => sm((t - a) / (b - a)) * (1 - sm((t - c) / (d - c)));
export const EMOTES = [
  // a dip, then the whole arm comes up and waves from the shoulder; one heel lifts, the head tips to the side
  { icon: 'wave', label: 'Hi', dur: 2.4, pose(m, t, d) {
    const q = rig(m), dip = hump(t, 0, .12, .14, .32), k = env(t, d, .34, .4), w = S(t * 10.5), u = S(t * 5.2); q.mirror = false; q.crouch(.32 * dip, 1); q.torso(.16 * dip, .25 * dip);
    q.R(-2.95 + w * .06, -.42 + w * .42, -.3 - w * .22, k); q.L(.12, .32 + u * .04, -.55, k); q.torso(-.07 * k, -.12 * k, .13 * k + w * .02 * k); q.head(-.12 * k, .1 * k, -.2 * k + u * .05 * k); q.legs(.02, .02, .3, .75, k * .9); q.side(-.045 * k); q.tilt(0, .06 * k); q.down(-.02 * Math.abs(w) * k);
  } },
  // winds up low, two jumps with fists in the air and heels to the back, lands in a star
  { icon: 'cheer', label: 'Cheer', dur: 2.5, pose(m, t, d) {
    const q = rig(m), k = env(t, d, .12, .35), h = a => { const x = (t - a) / .56; return x > 0 && x < 1 ? 4 * x * (1 - x) : 0; }, wind = hump(t, 0, .16, .2, .34) + hump(t, .84, .92, .95, 1.06), j1 = h(.28), j2 = h(1), j = j1 + j2, star = hump(t, 1.56, 1.72, 2.1, 2.5); q.mirror = false;
    q.crouch(.75 * wind + .35 * hump(t, 1.54, 1.6, 1.64, 1.8), 1); q.torso(.3 * wind - .16 * j); m.hips.position.y += .42 * j; q.both(mix(.5, -3.0, sm((j + star) * 2.4)), mix(-.3, -.32 - .1 * S(t * 20), 1), mix(-1.2, -.12, sm((j + star) * 2)), k); q.legs(j1 > j2 ? .55 * j : -.75 * j, 1.5 * j, j1 > j2 ? -.75 * j : .55 * j, 1.5 * j, Math.min(1, j * 2)); q.head((-.3 * (j + star) + .15 * wind) * k, .2 * S(t * 7) * star);
    if (star > 0) { const a = .34 * star; m.P.legR.rotation.z -= a; m.P.legL.rotation.z += a; q.down(.04 * star); q.torso(-.1 * star, 0, S(t * 12) * .05 * star); }
  } },
  // one foot slides back, a hand sweeps round to the heart, the other rests on the back; a deep bow, held, and up again with a look
  { icon: 'curtsy', label: 'Bow', dur: 2.8, pose(m, t, d) {
    const q = rig(m), a = hump(t, 0, .45, 2.35, 2.8), b = hump(t, .45, 1.0, 1.65, 2.2), o = hump(t, .05, .4, .5, .95); q.mirror = false; q.R(mix(-1.5, -.95, b), mix(-1.15 * o, .52, sm((t - .4) / .5)), mix(-.25, -1.75, sm((t - .4) / .5)), a); q.L(.62, .28, -1.35, a);
    q.legs(.42 * a, .5 * a, -.32 * a - .1 * b, .28 * b + .1 * a, a); q.torso(.86 * b - .06 * a, .1 * o); q.head(.34 * b - .12 * hump(t, 2.0, 2.3, 2.5, 2.8)); q.down(.07 * a + .04 * b); q.fwd(-.12 * b);
  } },
  // four bars at 124 beats a minute: side steps with claps, rolling arms with the hips going, a turn on the spot, and a finger to the sky
  { icon: 'dance', label: 'Dance', dur: 7.75, pose(m, t, d) {
    const q = rig(m), k = env(t, d, .25, .4), b = t * 124 / 60, bar = Math.floor(b / 4), p = b * Math.PI, s = S(p), h = Math.abs(S(p)), half = S(p / 2), w = n => hump(b, n * 4 - .3, n * 4 + .2, n * 4 + 3.8, n * 4 + 4.3), A = b < 4 ? hump(b, -1, 0, 3.7, 4.2) : 0, B = w(1), T = hump(b, 7.8, 8.1, 9.8, 10.2), F = hump(b, 9.9, 10.3, 15.6, 16); q.mirror = false; void bar;
    m.hips.position.y += (h * .07 - .035) * k; if (A > 0) { const x = half; m.hips.position.x += x * .2 * A * k; const cl = Math.max(0, S(p - .6)); q.both(-1.3 - .15 * cl, mix(-.7, .08, cl), -.75, A * k); q.legs(-.55 * Math.max(0, x), 1.0 * Math.max(0, x), -.55 * Math.max(0, -x), 1.0 * Math.max(0, -x), A * k); q.tilt(x * .15 * A * k, x * .09 * A * k); q.torso(.04, x * .25 * A * k, -x * .14 * A * k); q.head(-.05, 0, x * .16 * A * k); }
    if (B > 0) { const r = p * 1; q.R(-1.35 + S(r) * .3, .45, -1.5 + C(r) * .3, B * k); q.L(-1.35 + S(r + 3.14) * .3, -.45, -1.5 + C(r + 3.14) * .3, B * k); m.hips.rotation.y += half * .45 * B * k; q.tilt(0, S(p) * .13 * B * k); q.torso(.12 * B * k, -half * .4 * B * k, -S(p) * .16 * B * k); q.crouch(.32 + .14 * S(p * 2), B * k); q.head(-.08 * B * k, half * .15 * B * k, S(p) * .12 * B * k); }
    m.spin = 6.2832 * sm((b - 7.9) / 1.9); if (T > 0) { q.both(-1.9, .5, -1.7, T * k); q.legs(.05, .1, -.4, 1.2, T * k); q.torso(-.08 * T * k); }
    if (F > 0) { const u = Math.floor(b) & 1, e = sm((b % 1) * 3); q.mirror = false; const hi = mix(u ? 0 : 1, u ? 1 : 0, e); q.R(mix(-.35, -2.95, hi), mix(-.75, -.45, hi), mix(-1.4, -.03, hi), F * k); q.L(-.35, .72, -1.5, F * k); q.torso(-.1 * hi * F * k, mix(.35, -.2, hi) * F * k, mix(-.12, .14, hi) * F * k); q.tilt(0, mix(.1, -.12, hi) * F * k); q.legs(-.12, .2, -.35, .6 + .25 * h, F * k); q.head(-.28 * hi * F * k, .1, mix(.12, -.14, hi) * F * k); }
  } },
  { icon: 'sit', label: 'Sit', dur: 1e9, pose() {} },   // the pose is part of the body's own life (life.js, sitting.js); lasts until one moves
];
export const SIT = EMOTES.length - 1;

export default {
  name: 'emote', order: 66, deps: ['ecs', 'player', 'ui', 'net', 'replica'],
  create({ ecs, player, ui, net, replica }) {
    const c = ecs.c; let rsel = -1;
    const radial = EMOTES.map((e, i) => ({ icon: e.icon, label: e.label, on: true, run: () => play(i) }));
    ui.set('emotes', radial);   // the social panel lists the same entries (client/ui/Hud.js)
    net.on('emote_play', m => { const e = replica.local(m.entity); if (e !== undefined && c.model.has(e)) play(m.id, e); });
    function play(i, who = player) {
      const e = EMOTES[i]; if (!e) return;
      if (c.climb.has(who)) return;
      const v = c.view.get(who);
      c.emote.set(who, { id: i, t: 0, dur: e.dur, wasFirst: v ? v.first : false });
      if (v) v.first = false;
      if (who === player) net.send('emote', { id: i });
    }
    return {
      list: EMOTES, play,
      addRadial(entry) { radial.push({ on: true, ...entry }); },
      isOpen: () => !!ui.get('radial'),
      open() { rsel = -1; ui.set('radial', { items: radial, sel: -1 }); },
      aim(dx, dy) {
        const n = radial.length;   // slot 0 at the top, clockwise
        rsel = Math.hypot(dx, dy) < 30 ? -1 : Math.round((Math.atan2(dy, dx) + Math.PI / 2) / (2 * Math.PI / n) + n) % n;
        ui.set('radial', { items: radial, sel: rsel });
      },
      close(ok) { ui.set('radial', null); if (ok && rsel >= 0) radial[rsel].run(); },
      update(dt) {
        for (const [e, em] of c.emote) {
          em.t += dt;
          const i = c.intent.get(e), v = c.view.get(e);
          if (em.t >= em.dur || (i && (Math.hypot(i.mx, i.mz) > .25 || i.jump))) { c.emote.delete(e); if (v && em.wasFirst) v.first = true; }
        }
      },
    };
  },
};
