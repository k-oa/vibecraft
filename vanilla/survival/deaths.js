// How a player goes down, one way (or a few) for every cause: frozen stiff in a block of ice, reeling and collapsing in the heat, floating
// limp under water, a hand reaching out of the quicksand, knocked flat, rigid and smoking after lightning, flailing in flames.
// plight.d (module.js) starts it: cause + 16 * a die, so that everybody sees the same fall. How a body falls: the clips `down.*` and `get.up`
// (client/anim/clips/camp.js). Here: which one (T = seconds since the end), particles, sounds, light, and the camera of the one it happened to. The server wakes you after 3.5 s.
// Then comes the waking up (rise): lying on the back, blinking, sitting up with a hand at the head, getting to the feet. A push on the stick hurries it.
import { sm } from '../../client/anim/pose.js';
import { THREE } from '../../client/lib/three.js';
const S = Math.sin, C = Math.cos, R = (a, b) => a + Math.random() * (b - a);
const up = (T, a, b) => sm((T - a) / (b - a));                                             // softly from 0 to 1 between a and b
const FIRE = [0xfff2b0, 0xffd34d, 0xff9a2e, 0xf0531f], SMOKE = [0x4a4650, 0x6b6672, 0x8b8792];

const CLIP = ['', 'down.cold', 'down.heat', 'down.drown', 'down.sand', 'down.blow', 'down.bolt', 'down.fire', 'gone', 'down.drained', 'down.blow'];
// what is heard and seen of it. (m, T, die, w): w = world of effects {puff(rate, opts), at(second), sound, land, stars, ...}
const FX = {
  2(m, T, die, w) { if (die % 2) { if (w.at(2.0)) w.land(-1); } else { if (w.at(1.5)) w.sound('thud', { vol: .5 }); if (w.at(2.17)) w.land(1); } if (T < 2.6) w.puff(12, { y: 1.75, r: .3, color: 0x8fd3ff, size: .07, life: .6, g: 9, vy: 1.4 }); if (T > .9) w.stars(T); },
  3(m, T, die, w) { w.puff(T < 1.3 ? 26 : 5, { y: 1.45, r: .18, color: [0xd8f6ff, 0xffffff], size: .07, size2: .15, life: 1.3, vy: 1.7, kind: 2, a: .7, sway: .4 }); if (w.at(.05) || w.at(.45) || w.at(.85)) w.sound('swim', { pitch: .7, vol: .7 }); if (w.at(1.25)) w.sound('bubble', { vol: .9 }); },
  4(m, T, die, w) { if (T < 2.8) w.puff(18 * (1 - up(T, .9, 1.7)) + 4, { y: .1, r: .6, color: [0xd8b878, 0xc49f5c, 0xe8cf96], size: .12, size2: .05, life: .5, g: 9, vy: 2.2, lit: true }); if (w.at(.1) || w.at(.6) || w.at(1.1) || w.at(1.7)) w.sound('dig', { mat: 'sand', vol: .8, pitch: .7 }); if (w.at(2.6)) w.sound('bubble', { vol: .8, pitch: .6 }); },
  5(m, T, die, w) { const v = die % 3; if (v === 0 && w.at(.58)) w.land(-1); if (v === 1 && w.at(1.17)) w.land(1); if (v === 2) { if (w.at(.6)) w.sound('thud', { vol: .5 }); if (w.at(1.7)) w.land(0); } if (T > (v ? 1.2 : .6)) w.stars(T); },
  6(m, T, die, w) { const on = T < .95, z = on && S(T * 60) > 0; m.soot = z ? 0 : up(T, 0, .3); m.flash = z ? .7 : 0; if (on) w.sparks(); else w.puff(T < 2.4 ? 22 : 9, { y: 1.5, r: .3, color: SMOKE, size: .16, size2: .55, life: 1.5, vy: 1.1, kind: 2, a: .55, wind: .4, sway: .2 }); if (w.at(1.65)) w.land(die % 2 ? 1 : -1); },
  9(m, T, die, w) { m.grey = 1; if (w.at(.6)) w.sound('thud', { vol: .5 }); if (w.at(1.25)) w.land(1); if (T < 1.4) w.puff(10, { y: 1.4, r: .3, color: [0xff5fae, 0xc7285a, 0x9a97a0], size: .1, size2: .04, life: 1, vy: .9, kind: 1, sway: .4 }); },
  7(m, T, die, w) { m.soot = up(T, .4, 1.6); if (T < 1.9) w.flames(1 - up(T, 1.2, 1.9) * .6); if (T > 1) w.puff(20, { y: 1, r: .45, color: SMOKE, size: .16, size2: .6, life: 1.4, vy: 1.2, kind: 2, a: .5, wind: .4, sway: .2 }); if (w.at(1.68)) w.land(1); if (w.at(2)) w.sound('fizz', { vol: .7 }); },
};

export default {
  name: 'deaths', order: 73.5, deps: ['ecs', 'player', 'events', 'renderer', 'particles', 'arcs', 'sound', 'system:lighting', 'system:character', 'system:life', 'system:glider'],
  create({ ecs, player, events, renderer, particles: P, arcs, sound, 'system:lighting': light, 'system:character': character, 'system:life': life }) {
    const c = ecs.c, cam = renderer.cam, now = new Map(), V = new THREE.Vector3();
    /** a point of the lying or standing body in the world: h = up the body in blocks */
    const at = (s, m, p, h) => { m.root.updateMatrixWorld(true); V.set(0, h, 0); m.hips.localToWorld(V); return [V.x, V.y, V.z]; };
    const up2 = new Map();
    function rise(e, m, t, b, dt, w, an) {
      const me = e === player, i = me ? c.intent.get(e) : null, hurry = me && (Math.hypot(i.mx, i.mz) > .2 || i.jump) && w.T > .5; w.T += dt * (hurry ? 2.2 : 1); const T = w.T, p = t.pos;
      if (T >= w.len || b.wet || !b.ground && T > 1) { up2.delete(e); if (me && w.first) c.view.get(e).first = true; return; } b.face = null; if (me) { b.stun = Math.max(b.stun || 0, T < w.len - .5 ? .06 : 0); const v = c.view.get(e); v.first = false; v.outside = .3; }
      an.add('get.up', T);
      const open = T > .62 && T < .76 || T > .95 && T < 1.02 || T > 1.12; if (!open) m.asleep = .1; if (me && T < w.len - .3) events.emit('face', T < 2.1 ? 'tired' : 'neutral', .15);
      if (w.at !== 1 && T > 1.2) { w.at = 1; sound.play('voice', { v: 'hm', f: 200, x: p.x, y: p.y + 1, z: p.z, vol: .4 }); for (let n = 0; n < 5; n++) P.add({ x: p.x + R(-.4, .4), y: p.y + .1, z: p.z + R(-.4, .4), vy: R(.3, .8), color: 0xd8ccb8, size: .1, size2: .35, life: .6, kind: 2, a: .4, lit: true }); }
    }
    character.direct((e, m, t, b, dt, an) => {
      const pl = c.plight.get(e), d = pl ? pl.d : 0; let s = now.get(e);
      if (!d) { if (s) { now.delete(e); m.dead = false; m.hips.scale.setScalar(1); m.soot = 0; m.grey = 0; up2.set(e, { T: 0, first: s.first, len: 3 }); if (e === player) { const v = c.view.get(e); v.pull = 0; v.pitch = -.35; } } const w = up2.get(e); if (w) rise(e, m, t, b, dt, w, an); return; }
      up2.delete(e);
      if (!s) { now.set(e, s = { T: 0, last: -1, d }); if (e === player) { const v = c.view.get(e); s.first = v.first; v.first = false; } }
      s.last = s.T; s.T += dt; m.dead = true; const T = s.T, p = t.pos, kind = d & 15, far = Math.hypot(p.x - cam.position.x, p.z - cam.position.z) > 60; b.face = null;
      const w = s.w || (s.w = {
        at: x => s.last < x && s.T >= x, sound: (n, o) => sound.play(n, { x: p.x, y: p.y + .5, z: p.z, gap: 0, ...o }),
        puff(rate, o) { if (far) return; let n = rate * s.dt; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); for (; n > 0; n--) { const [x, y, z] = at(s, m, p, o.y * Math.random() ** (o.y > 1.3 && !o.all ? .15 : 1)), r = o.r; P.add({ ...o, color: Array.isArray(o.color) ? o.color[Math.random() * o.color.length | 0] : o.color, x: x + R(-r, r), y: y + R(0, r), z: z + R(-r, r), vx: R(-.4, .4), vy: o.vy * R(.6, 1.2), vz: R(-.4, .4) }); } },
        land(f) { this.sound('thud', { gap: 0 }); const y = m.root.rotation.y, a = f || .001; for (let i = 0; i < 16; i++) { const h = R(.1, 1.8) * Math.sign(a), o = R(-.45, .45); P.add({ x: p.x + S(y) * h + C(y) * o, y: p.y + .06, z: p.z + C(y) * h - S(y) * o, vx: R(-1.4, 1.4), vy: R(.2, .9), vz: R(-1.4, 1.4), color: 0xd8ccb8, size: .14, size2: .45, life: .6, drag: 2, kind: 2, a: .5, lit: true }); } },
        stars(T) { if (far) return; const [x, y, z] = at(s, m, p, 1.75); s.st = (s.st || 0) - s.dt; if (s.st > 0) return; s.st = .045; for (let i = 0; i < 3; i++) { const a = T * 5.5 + i * 2.094; P.add({ x: x + C(a) * .42, y: y + .32 + S(a * 2) * .05, z: z + S(a) * .42, color: i & 1 ? 0xffffff : 0xffd34d, size: .11, size2: .05, life: .13, fade: .01 }); } },
        sparks() { light.addSource(p.x, p.y + 1, p.z, S(s.T * 60) > 0 ? [15, 15, 15] : [5, 9, 12]); if (Math.random() < s.dt * 45) { const a = at(s, m, p, R(.2, 1.8)), z = at(s, m, p, R(.2, 1.8)); arcs.add({ a: [a[0] + R(-.7, .7), a[1], a[2] + R(-.7, .7)], b: [z[0] + R(-.6, .6), z[1], z[2] + R(-.6, .6)], w: .045, life: .12, jag: .3, color: Math.random() < .3 ? 0xfff2a0 : 0x8ff8ff }); } this.puff(40, { y: 1.8, r: .5, color: [0xffffff, 0x8ff8ff, 0xfff2a0], size: .09, size2: .02, life: .3, vy: 1, kind: 1 }); if (Math.random() < s.dt * 12) this.sound('zap', { gap: 60, vol: .7 }); },
        flames(k) { light.addSource(p.x, p.y + 1, p.z, [14 * k, 8 * k, 2 * k]); this.puff(80 * k, { all: true, y: 1.8, r: .3, color: FIRE, size: .2, size2: .04, life: .5, vy: 2.2, a: .95 }); if (Math.random() < s.dt * 8) this.sound('fizz', { vol: .25, gap: 100 }); },
      }); s.dt = dt; an.add(CLIP[kind] || CLIP[5], T, { id: 'down', a: { die: d >> 4 } }); m.busy = 0; if (kind === 8) m.hips.scale.setScalar(.001); (FX[kind] || (() => {}))(m, T, d >> 4, w);
      if (!(kind === 6 && T < 1)) m.asleep = .1;   // eyes shut
      if (e === player) {   // the camera backs off and drifts round, then it gets dark until one wakes up
        const v = c.view.get(e); v.first = false; v.outside = .3; v.calm = 0; v.pull = Math.min(1.2, (v.pull || 0) + dt); v.yaw += dt * .16; if (kind !== 3) v.pitch += (-.42 - v.pitch) * Math.min(1, dt * .9); if (T > 2.6) events.emit('flash', [.04, .03, .08], Math.min(1, (T - 2.6) / .75), 1.1); }
    });
    life.rising = up2; return { clips: CLIP, now, rising: up2 };
  },
};
