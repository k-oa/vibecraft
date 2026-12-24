// Mimes (client): every mime animal gets what a player has (transform, body, model), so the character system walks it and its face blinks. This file adds the pantomime
// (client/acts.js), copying whoever it copies (your own joints, mirrored or a moment later), what the invisible things throw about, and the glass (client/glass.js: solid
// for you as for everybody else, shared.js; seen when touched). They never make a sound; the things that are not there do.
import { THREE } from '../../client/lib/three.js';
import { disposeCharacter } from '../../client/render/models/character.js';
import { gesture, GNAMES, GESTURES, rig, hold, sm, mix } from '../../client/render/models/gestures.js';
import { faceCode } from '../../client/render/models/face.js';
import { mimeModel } from './client/looks.js';
import { acts, snap, wear } from './client/acts.js';
import { BAL } from '../critters/models.js';
import { glassViews } from './client/glass.js';
import { propsOf, doorView } from './client/props.js';
import { NAMES, GEST, A, CATCH, THROW, LAST, BEAT, WALL, BOX, solidGlass, panes } from './shared.js';
const VIEW = 64, S = Math.sin, C = Math.cos, R = (a, b) => a + Math.random() * (b - a), PALE = [0xffffff, 0xeaf6ff, 0xcfe8ff], CONF = [0xffffff, 0x2e222f, 0xe83b3b, 0xf9c22b];
// what the face does in an act: a feeling, or [from second, feeling], ...
const FEEL = {
  wall: [[0, 'neutral'], [.5, 'neutral+shut'], [.9, 'sad'], [1.8, 'surprised'], [3.3, 'neutral'], [10, 'neutral+shut'], [11.05, 'surprised'], [12, 'neutral'], [12.6, 'neutral+shut'], [14.6, 'surprised'], [15.3, 'neutral+shut'], [16.7, 'tired'], [18, 'neutral+wink'], [18.6, 'neutral'], [19.4, 'angry'], [20.82, 'neutral+shut'], [23, 'tired'], [24.8, 'neutral']],
  box: [[0, 'neutral'], [4.7, 'surprised'], [7, 'neutral+shut'], [9.3, 'surprised'], [10.4, 'tired'], [11.8, 'neutral']], rope: [[0, 'neutral+shut'], [4, 'surprised'], [5.9, 'neutral+shut'], [8.8, 'surprised'], [9.4, 'tired']], ladder: [[0, 'neutral'], [3, 'happy'], [3.7, 'surprised'], [6, 'neutral+shut'], [6.4, 'happy']], wind: [[0, 'neutral+shut'], [3, 'surprised'], [4.3, 'neutral+shut']],
  flower: [[0, 'surprised'], [.9, 'neutral'], [2.1, 'neutral+shut'], [3.45, 'surprised'], [3.65, 'neutral+shut'], [4.2, 'neutral'], [4.8, 'happy']], balloon: [[0, 'neutral'], [2.9, 'surprised'], [6.9, 'sad']], dog: 'neutral', chair: [[0, 'neutral'], [4.6, 'neutral+shut'], [5.62, 'surprised'], [7.3, 'neutral'], [8.4, 'neutral+shut'], [10.2, 'happy'], [11.2, 'neutral']], lean: [[0, 'neutral'], [5.45, 'surprised'], [6.7, 'neutral']],
  umbrella: [[0, 'surprised'], [1.1, 'neutral'], [1.85, 'happy'], [2.7, 'neutral']], bow: 'neutral+shut', tug: [[0, 'neutral'], [1.2, 'neutral+shut'], [6.9, 'surprised'], [7.7, 'happy']], lose: [[0, 'neutral'], [1.2, 'neutral+shut'], [5, 'surprised'], [7.3, 'neutral+shut'], [9.9, 'sad']], catch: 'neutral', hush: 'neutral+wink', heart: [[0, 'neutral'], [1.5, 'neutral+shut'], [1.95, 'happy']], build: 'neutral+wink', boxin: 'angry', lasso: 'angry', hammer: 'angry', sob: 'sad', point: 'happy',
  gift: [[0, 'neutral'], [.8, 'neutral+wink'], [1.6, 'neutral'], [1.95, 'happy']], stairs: [[0, 'neutral'], [2.4, 'surprised'], [3.1, 'neutral']], lift: [[0, 'neutral'], [1.5, 'neutral+shut'], [3, 'surprised'], [4.5, 'tired'], [5.2, 'happy']], bump: [[0, 'neutral+shut'], [.6, 'sad']], clap: 'happy', die: [[0, 'surprised'], [.6, 'sad'], [2, 'neutral+shut']], door: 'surprised', twist: [[0, 'neutral'], [.2, 'neutral+shut'], [.98, 'neutral'], [2, 'neutral+wink']], jeer: [[0, 'neutral'], [.6, 'neutral+wink'], [1.1, 'happy']], fly: [[0, 'neutral'], [1.5, 'surprised'], [2.6, 'happy'], [5, 'neutral']],
  laugh: 'happy', wave: 'happy', joy: 'happy', yawn: [[0, 'tired'], [.45, 'tired+shut'], [1.9, 'tired']], stretch: [[.4, 'happy+shut'], [2.1, 'neutral']], sneeze: [[0, 'surprised+shut'], [.92, 'neutral+shut'], [1.25, 'neutral']], cower: 'sad', flinch: 'neutral+shut', shock: 'surprised', shrug: 'surprised',
};
const nameOf = a => a >= GEST ? GNAMES[a - GEST] : NAMES[a];

const mimeView = {
  name: 'mimeView', order: 67.2, deps: ['ecs', 'renderer', 'net', 'resources', 'sound', 'particles', 'player', 'physics', 'events', 'replica', 'options', 'system:character', 'system:critterView', 'system:weather', 'terrainRenderer', 'wind', 'system:grids'],
  create({ ecs, renderer, net, resources, sound, particles: P, player, physics, events, replica, 'system:character': character, 'system:critterView': crit, 'system:weather': weather, terrainRenderer, wind }) {
    const c = ecs.c, opts = resources.appearance, face = faceCode(Object.fromEntries(opts.expressions.map((x, i) => [x.id, i]))), view = new Map(), cam = renderer.cam, glass = glassViews(renderer.scene), air = { x: 0, y: 0, z: 0 }, at = e => c.pos.get(e);
    solidGlass(physics, c, at);
    ecs.onRemove('glass', e => glass.drop(e));
    const drop = e => { const g = view.get(e); if (!g) return; view.delete(e); if (c.model.get(e) === g.m) { c.model.delete(e); c.transform.delete(e); c.body.delete(e); c.expression.delete(e); } g.props.dispose(); if (g.m.baked) g.m.baked.tex.dispose(); disposeCharacter(g.m); };
    ecs.onRemove('mime', drop);
    const spark = (x, y, z, o = {}) => P.add({ x, y, z, color: PALE[Math.random() * 3 | 0], size: .07, size2: .03, life: .35, kind: 0, a: .9, ...o });
    function make(e, D, r) {
      const m = mimeModel(D.look, opts, renderer.scene), yaw = c.critter.get(e).yaw, g = { m, act: 0, at: 0, n: 0, tape: [], hx: 0, hy: 0, poiT: 0, poi: null, seat: null, who: null, xyz: r, props: propsOf(m) }; g.fx = effects(g); g.a = { m, q: rig(m), hand: (s, x, y, z, k, pole) => hold(m, s, 'body', x, y, z, k, pole), fx: g.fx, at: (t, loop) => g.near < 34 && g.live && crossed(g, t, loop) };
      c.transform.set(e, { pos: new THREE.Vector3(r.x, r.y, r.z), yaw }); c.body.set(e, { vx: 0, vy: 0, vz: 0, ground: true, wet: false, face: yaw }); m.mime = g; c.model.set(e, m); view.set(e, g); return g;
    }
    /** did the act pass second t since the last picture? loop: counts again every so many seconds */
    function crossed(g, t, loop) { const a = g.at0, b = g.at; if (!loop) return a < t && b >= t; return Math.floor((b - t) / loop) !== Math.floor((a - t) / loop) && b >= t; }
    // ---- what things that are not there do to the world. Points are in the space of the body, as in acts.js
    function effects(g) {
      const F = g.m.dims.size / 12, W = (x, y, z) => { const w = g.yaw, r = g.pos; return { x: r.x + x * C(w) + z * S(w), y: r.y + y * F, z: r.z - x * S(w) + z * C(w) }; }, play = (n, o = {}) => sound.play(n, { x: g.pos.x, y: g.pos.y + 1, z: g.pos.z, vol: .3, far: 18, ...o }), often = n => g.near < 34 && g.live && Math.random() < n * g.dt;
      const F_ = {
        W, touch(x, y, z, hard) { const p = W(x, y, z); if (!glass.touch(p.x, p.y, p.z, hard ? 1 : .8)) for (let i = 0; i < 8; i++) { const w = i / 8 * 6.283, dx = C(w), dy = S(w), v = 1.1; spark(p.x + dx * .06 * C(g.yaw), p.y + dy * .06, p.z - dx * .06 * S(g.yaw), { vx: dx * v * C(g.yaw), vy: dy * v, vz: -dx * v * S(g.yaw), life: .32, size: .06 }); } play('squeak', { vol: .1, pitch: R(.55, .8), gap: 60 }); },
        glint(x, y, z) { const p = W(x, y, z); for (let i = 0; i < 4; i++) spark(p.x, p.y, p.z, { vx: R(-.7, .7), vy: R(-.3, .8), vz: R(-.7, .7), life: .4 }); },
        prop(n, o) { if (g.near < 40) g.props.use(n, o); }, snd(n, o) { play(n, { gap: 40, ...o }); },
        stars(k, w) { if (k > .3 && often(16)) { const p = W(C(w * 1.3) * .34, 1.42, S(w * 1.3) * .34 - .1); P.add({ ...p, color: [0xfff0a0, 0xffffff][Math.random() * 2 | 0], size: .1, size2: .04, life: .4 }); } },
        tearsNow() { for (const s of [-1, 1]) P.burst(3, { ...W(s * .14, 1.4, .3), vy: 1.6, color: 0x8fd3ff, size: .08, life: .7, g: 8, floor: true }, { p: .03, v: .9 }); },
        dust(x, y, z, k = 1) { const p = W(x, y, z); P.burst(Math.round(8 * k), { ...p, y: p.y + .06, color: [0xe8e0d0, 0xb8a890], size: .16, size2: .42, life: .5, kind: 2, a: .4, lit: true }, { p: .16, v: 1.3, py: .04 }); play('thud', { vol: .22 * k, pitch: 1.5 }); },
        heavy(w, y) { for (const s of [-1, 1]) { const p = W(s * .55, .08, .4); P.burst(10, { ...p, color: [0xe8e0d0, 0xb8a890, 0x9a8a78], size: .2, size2: .55, life: .6, kind: 2, a: .45, lit: true }, { p: .2, v: 2, py: .05 }); } play('thud', { vol: .8, pitch: .7 }); void w; void y; },
        petals(x, y, z, n) { P.burst(n, { ...W(x, y, z), vy: .5, color: [0xe83b3b, 0xff8fb8, 0xffffff], size: .08, size2: .05, life: 1.2, g: .9, sway: .5, spin: 3, drag: 1.4, lit: true }, { p: .06, v: .8 }); },
        puff(x, y, z) { const p = W(x, y, z); P.burst(3, { ...p, vy: .25, color: 0xffffff, size: .08, size2: .26, life: .8, kind: 2, a: .28, lit: true }, { p: .03, v: .2 }); },
        balloon(x, y, z) { if (often(5)) { const p = W(x, y, z), w = R(0, 6.283), v = R(-1, 1), k = Math.sqrt(1 - v * v) * .3; spark(p.x + C(w) * k, p.y + v * .34, p.z + S(w) * k, { life: .3, size: .05 }); } },
        pop(x, y, z) { P.burst(14, { ...W(x, y, z), color: PALE, size: .08, size2: .03, life: .4, g: 4 }, { p: .12, v: 3 }); play('pop', { vol: .7, pitch: .8 }); },
        heart(x, y, z, size = .22) { P.add({ ...W(x, y, z), vx: S(g.yaw) * .7, vz: C(g.yaw) * .7, vy: .55, color: 0xe83b3b, size, size2: size * .8, life: 1.7, kind: 4, a: 1, fade: .4, sway: .2 }); },
        paws(z) { g.paw = (g.paw || 0) + g.dt * (.4 + g.m.sp) * 3; if (g.paw > 1 && g.m.sp > .5 && g.near < 24) { g.paw = 0; g.foot = -(g.foot || 1); const p = W(.1 * g.foot, .03, z + R(-.12, .12)); P.add({ ...p, color: 0xd8c8b0, size: .11, size2: .2, life: .5, kind: 2, a: .4, lit: true, vy: .15 }); } if (often(1.1)) { const p = W(0, .75, .95); spark(p.x, p.y, p.z, { size: .05 }); } },
        canopy(x, y, z, r) { if (g.wet && often(26)) { const w = R(0, 6.283), k = Math.sqrt(Math.random()), p = W(x + C(w) * r * k, y - k * k * .26, z + S(w) * r * k); P.add({ ...p, vx: C(w) * .8, vz: S(w) * .8, vy: .9, color: 0x9fd8ff, size: .06, life: .4, g: 9 }); } if (g.wet && often(9)) { const w = R(0, 6.283); P.add({ ...W(x + C(w) * r, y - .28, z + S(w) * r), vy: -.5, color: 0x9fd8ff, size: .06, life: .6, g: 9, floor: true }); } if (often(1.2)) { const w = R(0, 6.283), p = W(x + C(w) * r, y - .26, z + S(w) * r); spark(p.x, p.y, p.z); } },
        sleep(x, y, z) { if (often(.55)) P.add({ ...W(x, y + .2, z), vy: .35, vx: .1, color: 0xffffff, size: .12, size2: .22, life: 1.8, kind: 5, a: .8, sway: .3, fade: .4 }); },
        whistle() { if (g.at > .8 && often(.9)) P.add({ ...W(.06, 1.62, .3), vy: .45, color: 0xffffff, size: .13, size2: .09, life: 1.1, sway: .5, kind: 6, a: .8, fade: .4 }); },
        wind(k = 1) { if (often(16 * k)) { const p = W(R(-.7, .7), R(.3, 1.9), .9); P.add({ ...p, vx: -S(g.yaw) * 5 * k, vz: -C(g.yaw) * 5 * k, color: 0xffffff, size: .05, size2: .03, life: .34, a: .55 }); } },
        ball(T, high = 1.4) { const t = (T % CATCH) / CATCH, back = Math.floor(T / CATCH) & 1, q = g.mate; if (!q || t < .14 || g.near > 34) { if (t > .97 && g.live && g.dt && Math.random() < g.dt * 40) play('pop', { vol: .06, pitch: 1.4 }); return; } const u = (t - .14) / .86, p = W(0, 1.3, .4), o = { x: q.x - S(g.yaw) * .4, y: q.y + 1.3, z: q.z - C(g.yaw) * .4 }, a = back ? o : p, b = back ? p : o; if (g.live && (g.trail = (g.trail || 0) + g.dt) > .035) { g.trail = 0; spark(mix(a.x, b.x, u), mix(a.y, b.y, u) + S(u * 3.1416) * high, mix(a.z, b.z, u), { life: .3, size: .13, size2: .05 }); } },
        trail(x, y, z) { if (!g.live) return; for (const s of [-1, 1]) { const p = W(s * x, y, z); P.add({ ...p, color: [0xff8fb8, 0xffffff][Math.random() * 2 | 0], size: .075, size2: .06, life: 1.1, a: .95, fade: .5 }); } },
        line(x, y, z) { if (g.near > 34 || !g.live) return; for (const s of [-1, 1]) { const p = W(s * x, y, z); spark(p.x, p.y, p.z, { life: .28 }); } },
        loop(x, y, z, w) { if (g.near > 34 || !g.live) return; for (let i = 0; i < 2; i++) { const a = w - i * .5, p = W(x + S(a) * .55, y + C(a * .5) * .05, z + C(a) * .55); spark(p.x, p.y, p.z, { life: .22, size: .06 }); } },
        noose(x, y, z) { const q = g.mate; if (!q || g.near > 34 || !g.live || g.at > 1.15) return; const p = W(x, y, z); for (let i = 0; i < 5; i++) { const u = Math.random(); spark(mix(p.x, q.x, u), mix(p.y, q.y + 1, u) - S(u * 3.14) * .12, mix(p.z, q.z, u), { life: .14, size: .055 }); } for (let i = 0; i < 2; i++) { const w = R(0, 6.283); spark(q.x + C(w) * .42, q.y + 1, q.z + S(w) * .42, { life: .16, size: .06 }); } },
        smash(x, y, z) { const p = W(x, .08, z); P.burst(12, { ...p, color: [0xe8e0d0, 0xb8a890], size: .22, size2: .5, life: .45, kind: 2, a: .45, lit: true }, { p: .2, v: 2.4, py: .04 }); for (let i = 0; i < 12; i++) { const w = i / 12 * 6.283; spark(p.x + C(w) * .3, p.y + .1, p.z + S(w) * .3, { vx: C(w) * 3, vz: S(w) * 3, vy: .8, life: .3, size: .1 }); } play('bounce', { vol: .55, pitch: 1.3, gap: 0 }); play('thud', { vol: .75, gap: 0 }); },
        tears(k) { if (k > .3 && often(9)) { const s = Math.random() < .5 ? -1 : 1; P.add({ ...W(s * .14, 1.42, .28), vx: s * C(g.yaw) * .9, vz: -s * S(g.yaw) * .9, vy: 1.5, color: 0x8fd3ff, size: .08, life: .7, g: 8, floor: true }); } },
        ta(x, y, z) { P.burst(16, { ...W(x, y, z), vy: 1.4, color: CONF, size: .07, size2: .05, life: .9, g: 3.5, spin: 5 }, { p: .08, v: 1.8 }); play('pop', { vol: .4, pitch: 1.3 }); },
      };
      return F_;
    }
    // ---- glass: seen when something is at it
    net.on('mime_fx', m => {
      if (m.fx >= 10) {   // a balloon: bang, scraps of rubber, a ring of air
        const c0 = BAL[(m.fx - 10) % BAL.length], at = { x: m.x, y: m.y, z: m.z }; sound.play('pop', { ...at, vol: 1.2, pitch: .75, gap: 0 }); sound.play('clapp', { ...at, vol: .9, pitch: .8, gap: 0 }); P.burst(Math.round(26 * (.4 + .6 * P.O.particles)), { ...at, vy: 1.6, color: [c0, c0, c0, 0xffffff], size: .13, size2: .07, life: .9, g: 11, spin: 9, floor: true, drag: .8 }, { p: .22, v: 4.4 }); for (let i = 0; i < 18; i++) { const w = i / 18 * 6.283; P.add({ ...at, vx: C(w) * 6.5, vz: S(w) * 6.5, vy: .2, color: 0xffffff, size: .13, size2: .04, life: .32, drag: 4, a: .85 }); } P.add({ ...at, color: 0xffffff, size: .3, size2: 1.5, life: .14, kind: 1, a: .9 }); return; }
      if (m.fx === 4) { sound.play('slide', { x: m.x, y: m.y, z: m.z, vol: .6, pitch: 1.7, gap: 0 }); sound.play('squeak', { x: m.x, y: m.y, z: m.z, vol: .5, pitch: 1.6, gap: 0 }); return; }
      if (m.fx === 1) { glass.touch(m.x, m.y, m.z, 1, .6); sound.play('glass', { x: m.x, y: m.y, z: m.z, vol: .6, gap: 0 }); P.burst(5, { x: m.x, y: m.y, z: m.z, color: PALE, size: .07, life: .5, g: 10, vy: 1, floor: true }, { p: .08, v: 1.6 }); return; }
      let k = 0, q = 0; for (const [e, g] of c.glass) { const p = at(e); if (p && Math.hypot(p.x - m.x, p.z - m.z) < .2) { k = g.k; q = g.q; } } for (let i = 0; i < 4; i++) setTimeout(() => sound.play('glass', { x: m.x, y: m.y + 1, z: m.z, vol: .8 - i * .15, pitch: 1 - i * .12, gap: 0 }), i * 55);
      const shard = (x, z, n) => { for (let i = 0; i < n; i++) P.add({ x: x === null ? m.x + R(-1, 1) * WALL.w : x, y: m.y + R(.1, 2.4), z: z === null ? m.z + R(-1, 1) * WALL.w : z, vx: R(-1.6, 1.6), vy: R(-.5, 2.2), vz: R(-1.6, 1.6), color: PALE[Math.random() * 3 | 0], size: R(.06, .17), size2: .04, life: R(.5, 1.1), g: 12, spin: R(-9, 9), a: .85, floor: true, bounce: .3 }); }, n = Math.round(34 * (.3 + .7 * P.O.particles)); if (k === 0) q & 1 ? shard(m.x, null, n) : shard(null, m.z, n); else for (const s of [-1, 1]) { shard(m.x + s * BOX.r, null, n >> 1); shard(null, m.z + s * BOX.r, n >> 1); }
    });
    const press = new Map();
    /** is a body against a pane? Then the place where it touches lights up: with a bang if it came running */
    function against(e, p, w, h, vx, vz, dt, me) {
      let s = press.get(e), hit = null; if (!s) press.set(e, s = { on: false, t: 0, v: 0 }); for (const [o, g] of c.glass) { const q = at(o); if (!q || Math.abs(q.x - p.x) > 3 || Math.abs(q.z - p.z) > 3) continue; for (const b of panes(g, q, o)) { if (b[1] > p.y + h || b[4] < p.y + .2) continue; const dx = Math.max(b[0] - p.x - w, p.x - w - b[3]), dz = Math.max(b[2] - p.z - w, p.z - w - b[5]); if (Math.max(dx, dz) > .07 || Math.min(dx, dz) > -.02 && Math.max(dx, dz) > .02 && Math.min(dx, dz) > 0) continue; const alongX = dx > dz; if (Math.max(dx, dz) < -.3) continue; hit = alongX ? { x: p.x < b[0] ? b[0] : b[3], z: p.z, nx: Math.sign(b[0] - p.x), nz: 0 } : { x: p.x, z: p.z < b[2] ? b[2] : b[5], nx: 0, nz: Math.sign(b[2] - p.z) }; } }
      s.t -= dt; if (!hit) { s.on = false; s.v = Math.hypot(vx, vz); s.hit = null; return s; } if (!s.on) { s.on = true; const hard = s.v > 2; if (hard || s.v > .4) { glass.touch(hit.x, p.y + h * .72, hit.z, hard ? 1 : .7, .4); s.t = .8; if (hard) { sound.play('thud', { x: p.x, y: p.y + 1, z: p.z, vol: .55, pitch: 1.4, gap: 100 }); sound.play('glass', { x: p.x, y: p.y + 1, z: p.z, vol: .5, pitch: .7, gap: 100 }); if (me) { events.emit('face', 'neutral+shut', .45); events.emit('bonk'); } } } } s.hit = hit; return s;
    }
    // you put your hands on it when you stand in front of it
    character.addPose((e, m, t, b, dt) => {
      if (m.mime || m.goblin || !(e === player || c.player.has(e)) || !c.glass.size && !m.palm) return; const s = press.get(e), h = s && s.hit, a = h ? Math.atan2(S(Math.atan2(h.nx, h.nz) - t.yaw), C(Math.atan2(h.nx, h.nz) - t.yaw)) : 9, on = h && Math.abs(a) < .8 && !c.emote.has(e) && m.swing <= 0 && b.ground ? 1 : 0; m.palm = mix(m.palm || 0, on, Math.min(1, dt * 12)); if (m.palm < .02) { m.palm = 0; return; }
      const w = m.time * .9, d = .36; for (const s1 of m.item ? [1] : [1, -1]) hold(m, s1, 'body', s1 * .27 + S(w * 1.7 + s1) * .05, 1.24 + S(w * 2.3 + s1 * 2) * .1, d, sm(m.palm)); if (on && s.t < 0 && Math.random() < dt * 2.5) { s.t = .5; glass.touch(h.x + h.nz * R(-.3, .3), t.pos.y + 1.24, h.z + h.nx * R(-.3, .3), .8, .4); sound.play('squeak', { x: h.x, y: t.pos.y + 1, z: h.z, vol: .1, pitch: .7 }); }
    });

    // ---- the acting
    function mateOf(D) { const e = D.who ? replica.toLocal.get(D.who - 1) : undefined; return e === undefined ? null : { e, m: c.model.get(e), pos: c.transform.get(e)?.pos || c.rpos.get(e) }; }
    character.addPose((e, m, t, b, dt) => {
      const g = m.mime; if (!g) return; const cr = c.critter.get(e), D = c.mime.get(e), V = crit.of(e); if (!cr || !D) return; const q = g.a.q, tm = m.time + (D.look & 63), name = nameOf(g.act), P_ = m.P, H = P_.head.rotation, still = 1 - sm(m.sp / 1.6); q.mirror = false; g.live = dt > 0; g.dt = dt; g.yaw = t.yaw; g.pos = t.pos; g.a.T = g.at; g.a.tm = tm; g.a.n = g.n; g.a.look = D.look;
      const mate = mateOf(D); g.mate = mate && mate.pos;
      if ((name === 'mirror' || name === 'shadow') && mate && mate.m && mate.m !== m) {   // somebody else's body, a moment later behind the back, at once in the mirror
        const mt = c.transform.get(mate.e), mb = c.body.get(mate.e), up = mb && !mb.ground && !mb.wet && mt ? Math.max(0, Math.min(1.6, mt.pos.y - t.pos.y)) : 0, o = snap(mate.m, up); g.tape.push([m.time, o]); while (g.tape.length > 2 && g.tape[1][0] < m.time - .3) g.tape.shift(); const from = m.spin; wear(m, name === 'mirror' ? o : g.tape[0][1], name === 'mirror'); void from; g.poi = null; if (name === 'shadow') { q.crouch(.12); m.upper.rotation.x += .1; } return;
      } g.tape.length = 0;
      // light on the feet: the weight goes from one to the other, the fingers are never quite at rest, the head goes ahead
      if (!g.act) { const s = S(tm * 1.1); q.side(s * .035 * still); q.tilt(0, s * .035 * still); m.upper.rotation.z -= s * .06 * still; P_.armR.rotation.z -= .1 + .05 * S(tm * 1.9); P_.armL.rotation.z += .1 + .05 * S(tm * 2.1); P_.armR.lower.rotation.x -= .22; P_.armL.lower.rotation.x -= .22; H.z += S(tm * .7) * .09 * still; if (m.sp > .4) { const u = Math.abs(S(m.phase)) * Math.min(1, m.sp / 2.5); m.hips.position.y += u * .045; H.x -= u * .05; m.upper.rotation.z += S(m.phase) * .06; } }
      const watch = !g.act || ['bow', 'point', 'nono', 'shrug', 'umbrella', 'chair', 'lean', 'build', 'shield'].includes(name) ? 1 : 0; g.hy = mix(g.hy, watch && g.poi ? g.poi.yaw : 0, Math.min(1, dt * 6)); g.hx = mix(g.hx, watch && g.poi ? g.poi.pitch : 0, Math.min(1, dt * 6)); H.y += g.hy * .75; H.x += g.hx * .6;
      if (cr.state === 6 && !g.act) { const s = S(tm * 6) * .05; q.both(-1.05 + s, -.45, -1.5); q.crouch(.16); m.upper.rotation.x += .1; }   // cross: hands up, on its toes
      if (g.act >= GEST) gesture(m, name, g.at, GESTURES[name].loop ? sm(g.at / .3) : 1, false); else if (acts[name]) { const other = mate ? c.mime.get(mate.e)?.look ?? 0 : 0; g.a.first = mate ? D.look < other : true; g.a.wins = !!((D.look ^ other) >>> 5 & 1) !== g.a.first; g.a.mate = g.mate; acts[name](g.a); }
      if (!g.act && cr.state === 2) {   // running for its life: arms in the air, knees up, looking back over the shoulder
        const p = m.phase, k = sm(m.sp / 3), s = S(p); q.R(-2.5 + S(tm * 19) * .3, -.45, -.5 - .2 * s, k); q.L(-2.5 - S(tm * 19) * .3, .45, -.5 + .2 * s, k); m.upper.rotation.x += .16 * k; H.y += .75 * S(tm * 2.4) ** 3 * k; H.x -= .16 * k; m.hips.position.y += Math.abs(s) * .05 * k; P_.legR.rotation.x -= .25 * Math.max(0, s) * k; P_.legL.rotation.x -= .25 * Math.max(0, -s) * k; }
      if (V && V.dizzy > 0 && name !== 'sob') { m.upper.rotation.z += S(tm * 7) * .3; H.z += C(tm * 7) * .3; q.R(.1, -.3, -.1, .8); q.L(.1, .3, -.1, .8); q.legs(-.2, .4, .1, .3, .7); }
      if (c.burning.has(e) && cr.state !== 8) { q.R(-2.6 + S(tm * 21) * .45, -.4, -.3, .95); q.L(-2.6 - S(tm * 21) * .45, .4, -.3, .95); H.x -= .3; }
    });
    const mood = (g, name, cr, V, e, mate) => { if (name === 'bed') return 'neutral'; if (name !== 'die' && V && V.flash > .3) return 'neutral+shut'; if (c.burning.has(e) || V && V.zap > 0) return 'surprised'; if (V && V.dizzy > 0 && name !== 'sob') return 'tired'; const F = name === 'tug' && !g.a.wins ? FEEL.lose : FEEL[name]; if (F) return typeof F === 'string' ? F : F.reduce((f, x) => (g.at % (name !== 'tug' && LAST[name] || 1e9)) >= x[0] ? x[1] : f, 'neutral'); void mate; if (cr.state === 2) return 'surprised'; if (cr.state === 6 || cr.state === 7) return 'angry'; return 'neutral'; };
    /** players are worth a look, then the other mimes */
    function interest(e, r, yaw) { let best = null, bs = 1e9; const see = (p, w) => { const d = Math.hypot(p.x - r.x, p.z - r.z); if (d < .4 || d > 12) return; const a = Math.atan2(S(Math.atan2(p.x - r.x, p.z - r.z) - yaw), C(Math.atan2(p.x - r.x, p.z - r.z) - yaw)); if (Math.abs(a) > 1.5) return; const s = d * .35 + Math.abs(a) * 1.5 + w; if (s < bs) { bs = s; best = { yaw: Math.max(-1.05, Math.min(1.05, a)), pitch: Math.max(-.4, Math.min(.4, -Math.atan2(p.y - r.y, d))) }; } }; for (const [o, t] of c.transform) if (o !== e && (o === player || c.player.has(o))) see(t.pos, 0); for (const [o, g] of view) if (o !== e) see(g.xyz, 2.5); return Math.random() < .2 ? null : best; }
    let made = 0, rainT = 0;
    return {
      view, glass, make: mimeModel, appear: e => glass.show(e),
      update(dt) {
        made = 0; const eye = terrainRenderer.frozen || cam;
        for (const [e, g] of c.glass) { const p = at(e); if (!p) continue; let v = glass.view.get(e); if (!v && g.k === 2) { v = glass.add(e, { ...g, k: 0 }, p); v.door = doorView(v.o, g.q); v.shut = -1; sound.play('swing', { x: p.x, y: p.y + 1, z: p.z, vol: .3, pitch: 1.5 }); } if (v && v.door) { if (g.k === 0 && v.shut < 0) { v.shut = 0; glass.show(e, .99); glass.touch(p.x, p.y + 1.1, p.z, 1, .5); sound.play('thud', { x: p.x, y: p.y + 1, z: p.z, vol: .8, pitch: 1.3, gap: 0 }); sound.play('clapp', { x: p.x, y: p.y + 1, z: p.z, vol: .4, pitch: .6, gap: 0 }); } if (v.shut >= 0) v.shut += dt; v.door(v.t, v.shut); } if (!v) { v = glass.add(e, g, p); glass.show(e, g.k ? .95 : .5); sound.play('squeak', { x: p.x, y: p.y + 1, z: p.z, vol: .16, pitch: g.k ? .5 : .65 }); } if (g.hp !== v.hp) { v.hp = g.hp; let n = null, bd = 9; for (const m of v.panes) for (const h of m.material.uniforms.hit.value) if (h.w >= 1 && h.z < bd) { bd = h.z; n = m.localToWorld(new THREE.Vector3(h.x, h.y, 0)); } n ||= new THREE.Vector3(p.x, p.y + 1.2, p.z); glass.crack(e, n.x, n.y, n.z, Math.max(.6, 1.5 - g.hp * .45)); } }
        glass.update(dt); if (c.glass.size) {
          const t = c.transform.get(player), b = c.body.get(player); if (t && b) against(player, t.pos, .3, 1.8, b.vx, b.vz, dt, true); for (const [o, r] of c.rpos) { const cr = c.critter.get(o); if (!cr && !c.player.has(o) || o === player) continue; const k = cr && resources.critters.kinds[cr.kind]; against(o, r, cr ? k.w : .3, cr ? k.h : 1.8, r.vx || 0, r.vz || 0, dt, false); }
          if ((rainT -= dt) < 0) { rainT = .05; for (const [e, g] of c.glass) { const p = at(e); if (!p || Math.hypot(p.x - eye.position.x, p.z - eye.position.z) > 20) continue; const f = weather.state.fallAt(p.x, p.y + 2, p.z); if (f < .2 || Math.random() > f) continue; const B = panes(g, p, e), b = B[Math.random() * B.length | 0], x = R(b[0], b[3]), z = R(b[2], b[5]); P.add({ x, y: b[4] + .02, z, vy: g.k && b === B[4] ? .9 : -.7, vx: R(-.4, .4), vz: R(-.4, .4), color: 0x9fd8ff, size: .06, life: .5, g: 5 }); } }
        } else if (press.size) press.clear();
        for (const [e, D, r] of ecs.query('mime', 'rpos')) {
          const cr = c.critter.get(e); if (!cr) continue; const d = Math.hypot(r.x - eye.position.x, r.y - eye.position.y, r.z - eye.position.z); let g = view.get(e); if (!g) { if (d > VIEW || made) continue; made = 1; g = make(e, D, r); } else if (d > VIEW * 1.25) { drop(e); continue; } g.xyz = r; g.near = d; g.props.update(dt);
          const m = g.m, t = c.transform.get(e), b = c.body.get(e), V = crit.of(e), name = nameOf(D.act), k = V && V.freeze > 0 ? 0 : 1; if (!t || !b) continue; g.wet = weather.state.fallAt(r.x, r.y + 2, r.z) > .2;
          t.pos.x += (r.x - t.pos.x) * k; t.pos.y += (r.y - t.pos.y) * k; t.pos.z += (r.z - t.pos.z) * k; const run = cr.state === 8 ? 0 : 1; b.vx = r.vx * run * k; b.vz = r.vz * run * k; b.vy = r.vy; b.ground = Math.abs(r.vy) < 1.5 || name === 'fly'; if (name === 'fly') { b.vx = b.vz = 0; b.vy = 0; } b.face = cr.yaw; m.flash = V ? V.flash : 0;
          if (D.n !== g.n || D.act !== g.act) { if (nameOf(g.act) === 'fly' && g.at > BEAT.fly) g.fx.pop(-.12, 3.05, .06); g.act = D.act; g.n = D.n; g.at = g.at0 = 0; g.poiT = 0; } else { g.at0 = g.at; g.at += dt * k; }
          if ((g.poiT -= dt) < 0) { g.poiT = R(.5, 1.6); g.poi = interest(e, r, cr.yaw); m.lookAt = name === 'freeze' ? null : g.poi; } if (name === 'freeze') m.glance = { x: g.n % 3 ? .9 : -.9, y: .7, t: .2 };
          const mate = mateOf(D); let id = face(mood(g, name, cr, V, e)); if ((name === 'mirror' || name === 'shadow') && mate) { const f = c.expression.get(mate.e)?.id ?? c.avatar.get(mate.e)?.face ?? 0; id = f; } const E = c.expression.get(e); if (id) { if (E) { E.id = id; E.t = .5; } else c.expression.set(e, { id, t: .5 }); } else if (E) c.expression.delete(e);
          if (name === 'wave' && g.at === 0 && d < 12) events.emit('waved', e); if (name === 'die' && g.at0 < 2.75 && g.at >= 2.75) P.burst(26, { x: r.x - S(cr.yaw) * .8, y: r.y + .4, z: r.z - C(cr.yaw) * .8, vy: 2.6, color: CONF, size: .09, size2: .06, life: 1.1, g: 4, spin: 6, drag: .6 }, { p: .35, v: 2.4 });
        }
        void THROW; void A; void wind; void air;
      },
    };
  },
};
export default { systems: [mimeView] };
