// Mimes (client): every mime animal gets what a player has (transform, body, model), so the character system walks it and its face blinks. This file adds the pantomime
// (clips: client/anim/clips/mime.js), copying whoever it copies (the same clips, mirrored or a moment later), the stage each act takes place on with its things (client/stage: props.js), what they throw about,
// and the glass (client/glass.js: solid for you as for everybody else, shared.js; seen when touched). They never make a sound; the things that are not there do.
import { THREE } from '../../client/lib/three.js';
import { disposeCharacter } from '../../client/render/models/character.js';
import { GNAMES, GESTURES } from '../../client/anim/clips/gestures.js';
import { CLIP_OF } from '../../client/anim/clips/mime.js';
import { CLIPS, feelAt } from '../../client/anim/index.js';
import { sm, mix } from '../../client/anim/pose.js';
import { GAITS } from '../../client/anim/clips/move.js';
import { faceCode } from '../../client/render/models/face.js';
import { mimeModel } from './client/looks.js';
import { BAL } from '../critters/models.js';
import { glassViews } from './client/glass.js';
import { Stage, doorView } from './client/props.js';
import { NAMES, GEST, CATCH, BEAT, WALL, BOX, PROP, slotAt, petOf, solidGlass, panes } from './shared.js';
const VIEW = 64, S = Math.sin, C = Math.cos, R = (a, b) => a + Math.random() * (b - a), PALE = [0xffffff, 0xeaf6ff, 0xcfe8ff], CONF = [0xffffff, 0x2e222f, 0xe83b3b, 0xf9c22b];
const nameOf = a => a >= GEST ? GNAMES[a - GEST] : NAMES[a], clipOf = n => CLIPS.get(CLIP_OF[n] || n);

const mimeView = {
  name: 'mimeView', order: 67.2, deps: ['ecs', 'renderer', 'net', 'resources', 'sound', 'particles', 'player', 'physics', 'events', 'replica', 'options', 'system:character', 'system:critterView', 'system:weather', 'terrainRenderer', 'wind', 'system:grids'],
  create({ ecs, renderer, net, resources, sound, particles: P, player, physics, events, replica, 'system:character': character, 'system:critterView': crit, 'system:weather': weather, terrainRenderer, wind }) {
    const c = ecs.c, opts = resources.appearance, face = faceCode(Object.fromEntries(opts.expressions.map((x, i) => [x.id, i]))), view = new Map(), cam = renderer.cam, glass = glassViews(renderer.scene), air = { x: 0, y: 0, z: 0 }, at = e => c.pos.get(e);
    solidGlass(physics, c, at);
    ecs.onRemove('glass', e => glass.drop(e));
    const drop = e => { const g = view.get(e); if (!g) return; view.delete(e); if (c.model.get(e) === g.m) { c.model.delete(e); c.transform.delete(e); c.body.delete(e); c.expression.delete(e); } leave(g); if (g.m.baked) g.m.baked.tex.dispose(); disposeCharacter(g.m); };
    ecs.onRemove('mime', drop);
    const spark = (x, y, z, o = {}) => P.add({ x, y, z, color: PALE[Math.random() * 3 | 0], size: .07, size2: .03, life: .35, kind: 0, a: .9, ...o });
    function make(e, D, r) {
      const m = mimeModel(D.look, opts, renderer.scene), yaw = c.critter.get(e).yaw, g = { m, act: 0, at: 0, n: 0, tape: [], hx: 0, hy: 0, poiT: 0, poi: null, seat: null, who: null, xyz: r, stage: null }; g.fx = effects(g);
      c.transform.set(e, { pos: new THREE.Vector3(r.x, r.y, r.z), yaw }); c.body.set(e, { vx: 0, vy: 0, vz: 0, ground: true, wet: false, face: yaw }); m.mime = g; m.gait = GAITS.mime; c.model.set(e, m); view.set(e, g); return g;
    }
    // ---- stages: where an act takes place. One of its own (a flower, a balloon), or the place of a prop in the world that others may use at the same time (rope, ladder, bed ...: component `mimeprop`)
    const old = [], homes = new Map(); let hush = 0;
    /** the act is over: what was in play stays where it is for some seconds */
    function leave(g, ...gone) { if (g.stage && !g.stage.shared) { g.stage.release(...gone); old.push(g.stage); } g.stage = null; g.home = null; }
    function stageFor(e, g, D, name, p, yaw) {
      const h = D.prop ? replica.toLocal.get(D.prop - 1) : undefined, q = h !== undefined && c.mimeprop.get(h), at0 = q && at(h); if (q && at0) { const s = slotAt(q, at0, D.slot); g.home = h; const st = new Stage(renderer.scene, s.x, s.y, s.z, s.yaw); st.keep = true; return st; }
      return new Stage(renderer.scene, p.x, p.y, p.z, yaw);
    }
    /** a prop everybody can use is drawn once, from its entity; while somebody plays with it, his clip says how it moves (a ladder wobbles), else it stands there and fades */
    function shared(dt) {
      for (const [h, q] of c.mimeprop) { const p = at(h); if (!p) continue; let v = homes.get(h); if (!v) homes.set(h, v = { st: new Stage(renderer.scene, p.x, p.y, p.z, q.q), lit: 0 }); const k = PROP[q.k]; if (!v.played) v.st.show(k.still.map(([n, o]) => [n, { ...o, a: (o.a ?? .3) * (q.left > 0 ? .35 + .65 * Math.min(1, q.left / 2) : 1) }])); v.played = false; v.st.update(dt); }
    }
    ecs.onRemove('mimeprop', h => { const v = homes.get(h); if (v) { homes.delete(h); v.st.release(); v.st.left = 1.2; old.push(v.st); } });
    // ---- what things that are not there do to the world. Points are on the stage, as in the clips
    function effects(g) {
      const F = 1, W = (x, y, z) => g.stage ? g.stage.place(x, y, z) : { x: g.pos.x, y: g.pos.y + y, z: g.pos.z }, dt0 = () => g.dt, play = (n, o = {}) => sound.play(n, { x: g.pos.x, y: g.pos.y + 1, z: g.pos.z, vol: .3, far: 18, ...o }), often = n => g.near < 34 && g.live && Math.random() < n * dt0(); void F;
      const F_ = {
        W, touch(x, y, z, hard) { const p = W(x, y, z); if (!glass.touch(p.x, p.y, p.z, hard ? 1 : .8)) for (let i = 0; i < 8; i++) { const w = i / 8 * 6.283, dx = C(w), dy = S(w), v = 1.1; spark(p.x + dx * .06 * C(g.yaw), p.y + dy * .06, p.z - dx * .06 * S(g.yaw), { vx: dx * v * C(g.yaw), vy: dy * v, vz: -dx * v * S(g.yaw), life: .32, size: .06 }); } play('squeak', { vol: .1, pitch: R(.55, .8), gap: 60 }); },
        glint(x, y, z) { const p = W(x, y, z); for (let i = 0; i < 4; i++) spark(p.x, p.y, p.z, { vx: R(-.7, .7), vy: R(-.3, .8), vz: R(-.7, .7), life: .4 }); },
        snd(n, o) { play(n, { gap: 40, ...o }); },
        stars(w) { if (often(16)) { const p = W(C(w * 1.3) * .34, 1.42, S(w * 1.3) * .34 - .1); P.add({ ...p, color: [0xfff0a0, 0xffffff][Math.random() * 2 | 0], size: .1, size2: .04, life: .4 }); } },
        tearsOnce() { for (const s of [-1, 1]) P.burst(3, { ...W(s * .14, 1.4, .3), vy: 1.6, color: 0x8fd3ff, size: .08, life: .7, g: 8, floor: true }, { p: .03, v: .9 }); },
        dust(x, y, z, k = 1) { const p = W(x, y, z); P.burst(Math.round(8 * k), { ...p, y: p.y + .06, color: [0xe8e0d0, 0xb8a890], size: .16, size2: .42, life: .5, kind: 2, a: .4, lit: true }, { p: .16, v: 1.3, py: .04 }); play('thud', { vol: .22 * k, pitch: 1.5 }); },
        heavy(w, y) { for (const s of [-1, 1]) { const p = W(s * .55, .08, .4); P.burst(10, { ...p, color: [0xe8e0d0, 0xb8a890, 0x9a8a78], size: .2, size2: .55, life: .6, kind: 2, a: .45, lit: true }, { p: .2, v: 2, py: .05 }); } play('thud', { vol: .8, pitch: .7 }); void w; void y; },
        petals(x, y, z, n) { P.burst(n, { ...W(x, y, z), vy: .5, color: [0xe83b3b, 0xff8fb8, 0xffffff], size: .08, size2: .05, life: 1.2, g: .9, sway: .5, spin: 3, drag: 1.4, lit: true }, { p: .06, v: .8 }); },
        puff(x, y, z) { const p = W(x, y, z); P.burst(3, { ...p, vy: .25, color: 0xffffff, size: .08, size2: .26, life: .8, kind: 2, a: .28, lit: true }, { p: .03, v: .2 }); },
        glimmer(x, y, z) { if (often(5)) { const p = W(x, y, z), w = R(0, 6.283), v = R(-1, 1), k = Math.sqrt(1 - v * v) * .3; spark(p.x + C(w) * k, p.y + v * .34, p.z + S(w) * k, { life: .3, size: .05 }); } },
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
    character.direct((e, m, t, b, dt, an) => {
      if (m.mime || m.goblin || !(e === player || c.player.has(e)) || !c.glass.size && !m.palm) return; const s = press.get(e), h = s && s.hit, a = h ? Math.atan2(S(Math.atan2(h.nx, h.nz) - t.yaw), C(Math.atan2(h.nx, h.nz) - t.yaw)) : 9, on = h && Math.abs(a) < .8 && !c.emote.has(e) && m.swing <= 0 && b.ground ? 1 : 0; m.palm = mix(m.palm || 0, on, Math.min(1, dt * 12)); if (m.palm < .02) { m.palm = 0; return; }
      an.add('palms', m.time, { k: sm(m.palm), a: { z: .36, one: !!m.item } }); if (on && s.t < 0 && Math.random() < dt * 2.5) { s.t = .5; glass.touch(h.x + h.nz * R(-.3, .3), t.pos.y + 1.24, h.z + h.nx * R(-.3, .3), .8, .4); sound.play('squeak', { x: h.x, y: t.pos.y + 1, z: h.z, vol: .1, pitch: .7 }); }
    });

    // ---- the acting
    function mateOf(D) { const e = D.who ? replica.toLocal.get(D.who - 1) : undefined; return e === undefined ? null : { e, m: c.model.get(e), pos: c.transform.get(e)?.pos || c.rpos.get(e) }; }
    const FX_ONCE = { tears: 'tearsOnce' };
    character.direct((e, m, t, b, dt, an) => {
      const g = m.mime; if (!g) return; const cr = c.critter.get(e), D = c.mime.get(e), V = crit.of(e); if (!cr || !D) return; const tm = m.time + (D.look & 63), name = nameOf(g.act), mate = mateOf(D); g.live = dt > 0; g.dt = dt; g.yaw = t.yaw; g.pos = t.pos; g.mate = mate && mate.pos;
      // somebody else's body, a moment later behind the back, at once in the mirror: it plays the same clips
      if ((name === 'mirror' || name === 'shadow') && mate && mate.m && mate.m !== m && mate.m.anim) {
        const mt = c.transform.get(mate.e), mb = c.body.get(mate.e), mirror = name === 'mirror', up = mb && !mb.ground && !mb.wet && mt ? Math.max(0, Math.min(1.6, mt.pos.y - t.pos.y)) : 0; g.tape.push([m.time, mate.m.anim.list.filter(s => s.c.layer > 0 && s.c.group !== 'climbing' && s.c.group !== 'going down').map(s => ({ n: s.c.name, t: s.t, k: s.k, a: s.a, id: 'copy.' + s.id, mirror: s.mirror !== mirror })), up]);
        while (g.tape.length > 2 && g.tape[1][0] < m.time - .3) g.tape.shift(); const now = mirror ? g.tape[g.tape.length - 1] : g.tape[0]; for (const q of now[1]) an.add(q.n, q.t, q); if (now[2] > 0) an.add('lifted', 0, { a: { h: now[2] } }); if (!mirror) an.add('sneak', tm); g.poi = null; return;
      } g.tape.length = 0;
      const still = 1 - sm(m.sp / 1.6); if (!g.act) an.add('mime.idle', tm, { a: { still } });   // light on the feet, the head goes ahead
      const watch = !g.act || ['bow', 'point', 'nono', 'shrug', 'umbrella', 'chair', 'lean', 'build', 'shield'].includes(name) ? 1 : 0; g.hy = mix(g.hy, watch && g.poi ? g.poi.yaw : 0, Math.min(1, dt * 6)); g.hx = mix(g.hx, watch && g.poi ? g.poi.pitch : 0, Math.min(1, dt * 6)); an.add('gaze', 0, { a: { x: g.hx * .6, y: g.hy * .75 } });
      const C1 = g.act ? clipOf(name) : null; if (C1) {
        const T = C1.loop ? g.at : Math.min(g.at, C1.dur - .001); if (g.stage && C1.moves) g.stage.set(t.pos.x, t.pos.y, t.pos.z, t.yaw); const other = mate ? c.mime.get(mate.e)?.look ?? 0 : 0, first = mate ? D.look < other : true, pet = petOf(D.look, D.n); g.wins = !!((D.look ^ other) >>> 5 & 1) !== first;
        an.add(C1.name, T, { id: 'act', a: { place: g.stage && g.stage.place, speed: m.sp, n: g.n, first, wins: g.wins, kind: pet.kind, colour: pet.colour } }); if (name === 'fly') m.busy = 1; else if (!C1.moves && !C1.uses) m.busy *= 1; if (name === 'bed' && g.at > 2.6) m.asleep = .1;
        // what happens once in the act
        if (g.near < 34 && g.live) for (const [s, fx, ...o] of C1.events || []) { const lap = C1.loop ? C1.dur - (C1.start || 0) : 0, hit = !lap || s < (C1.start || 0) ? g.at0 < s && g.at >= s : Math.floor((g.at - s) / lap) !== Math.floor((g.at0 - s) / lap) && g.at >= s; if (hit && !(name === 'tug' && !g.wins && fx === 'dust' && s > 6.8)) g.fx[FX_ONCE[fx] || fx](...o); }
      }
      if (cr.state === 6 && !g.act) an.add('on.guard', tm); if (!g.act && cr.state === 2) an.add('panic', m.phase / 6.2832, { k: sm(m.sp / 3), a: { T: tm } }); if (V && V.dizzy > 0 && name !== 'sob') an.add('dizzy', tm); if (c.burning.has(e) && cr.state !== 8) an.add('on.fire', tm);
    });
    /** after the bodies are posed: the things of each act go to their places */
    function play(g, dt) {
      const P_ = g.m.anim && g.m.anim.pose; if (!P_ || !g.stage) return; const v = g.home !== null && g.home !== undefined ? homes.get(g.home) : null, big = v ? PROP[c.mimeprop.get(g.home)?.k]?.still.map(x => x[0]) : null; if (g.near < 48) { if (v && big) { const mine = P_.props.filter(([n]) => big.includes(n)); if (mine.length) { v.st.show(mine.map(([n, o]) => [n, inHome(v.st, g.stage, o, n, g)])); v.played = true; } } g.stage.show(P_.props, big ? new Set(big) : null); }
      if (g.near < 34 && g.live) for (const [n, ...o] of P_.fx) if (g.fx[n]) g.fx[n](...o); g.stage.update(dt);
    }
    /** a thing as the clip has it (on the stage of a slot) -> in the space of the prop it is */
    const L0 = new THREE.Vector3(); function inHome(home, st, o, n, g) { const f = (x, y, z) => { const w = st.place(x, y, z); L0.set(w.x, w.y, w.z); home.o.worldToLocal(L0); return [L0.x, L0.y, L0.z]; }; if (o.from) return { ...o, id: n + (g.m.look & 255), from: f(...o.from), to: f(...o.to) }; const [x, y, z] = f(o.x || 0, o.y || 0, o.z || 0); return { ...o, x, y, z, ry: (o.ry || 0) + st.yaw - home.yaw }; }
    const mood = (g, name, cr, V, e, mate) => { if (name === 'bed') return 'neutral'; if (name !== 'die' && V && V.flash > .3) return 'neutral+shut'; if (c.burning.has(e) || V && V.zap > 0) return 'surprised'; if (V && V.dizzy > 0 && name !== 'sob') return 'tired'; const C1 = g.act ? clipOf(name) : null, F = C1 && (name === 'tug' && g.wins === false ? C1.lose : C1.feel); if (F) return feelAt(F, C1.loop && !C1.start ? g.at % C1.dur : g.at) || 'neutral'; void mate; if (cr.state === 2) return 'surprised'; if (cr.state === 6 || cr.state === 7) return 'angry'; return 'neutral'; };
    /** players are worth a look, then the other mimes */
    function interest(e, r, yaw) { let best = null, bs = 1e9; const see = (p, w) => { const d = Math.hypot(p.x - r.x, p.z - r.z); if (d < .4 || d > 12) return; const a = Math.atan2(S(Math.atan2(p.x - r.x, p.z - r.z) - yaw), C(Math.atan2(p.x - r.x, p.z - r.z) - yaw)); if (Math.abs(a) > 1.5) return; const s = d * .35 + Math.abs(a) * 1.5 + w; if (s < bs) { bs = s; best = { yaw: Math.max(-1.05, Math.min(1.05, a)), pitch: Math.max(-.4, Math.min(.4, -Math.atan2(p.y - r.y, d))) }; } }; for (const [o, t] of c.transform) if (o !== e && (o === player || c.player.has(o))) see(t.pos, 0); for (const [o, g] of view) if (o !== e) see(g.xyz, 2.5); return Math.random() < .2 ? null : best; }
    let made = 0, rainT = 0;
    return {
      view, glass, make: mimeModel, appear: e => glass.show(e),
      update(dt) {
        made = 0; const eye = terrainRenderer.frozen || cam; shared(dt); for (let i = old.length; i--;) if (!old[i].update(dt)) { old[i].dispose(); old.splice(i, 1); }
        for (const [e, g] of c.glass) { const p = at(e); if (!p) continue; let v = glass.view.get(e); if (!v && g.k === 2) { v = glass.add(e, { ...g, k: 0 }, p); v.door = doorView(v.o, g.q); v.shut = -1; sound.play('swing', { x: p.x, y: p.y + 1, z: p.z, vol: .3, pitch: 1.5 }); } if (v && v.door) { if (g.k === 0 && v.shut < 0) { v.shut = 0; glass.show(e, .99); glass.touch(p.x, p.y + 1.1, p.z, 1, .5); sound.play('thud', { x: p.x, y: p.y + 1, z: p.z, vol: .8, pitch: 1.3, gap: 0 }); sound.play('clapp', { x: p.x, y: p.y + 1, z: p.z, vol: .4, pitch: .6, gap: 0 }); } if (v.shut >= 0) v.shut += dt; v.door(v.t, v.shut); } if (!v) { v = glass.add(e, g, p); glass.show(e, g.k ? .95 : .5); sound.play('squeak', { x: p.x, y: p.y + 1, z: p.z, vol: .16, pitch: g.k ? .5 : .65 }); } if (g.hp !== v.hp) { v.hp = g.hp; let n = null, bd = 9; for (const m of v.panes) for (const h of m.material.uniforms.hit.value) if (h.w >= 1 && h.z < bd) { bd = h.z; n = m.localToWorld(new THREE.Vector3(h.x, h.y, 0)); } n ||= new THREE.Vector3(p.x, p.y + 1.2, p.z); glass.crack(e, n.x, n.y, n.z, Math.max(.6, 1.5 - g.hp * .45)); } }
        glass.update(dt); if (c.glass.size) {
          const t = c.transform.get(player), b = c.body.get(player); if (t && b) against(player, t.pos, .3, 1.8, b.vx, b.vz, dt, true); for (const [o, r] of c.rpos) { const cr = c.critter.get(o); if (!cr && !c.player.has(o) || o === player) continue; const k = cr && resources.critters.kinds[cr.kind]; against(o, r, cr ? k.w : .3, cr ? k.h : 1.8, r.vx || 0, r.vz || 0, dt, false); }
          if ((rainT -= dt) < 0) { rainT = .05; for (const [e, g] of c.glass) { const p = at(e); if (!p || Math.hypot(p.x - eye.position.x, p.z - eye.position.z) > 20) continue; const f = weather.state.fallAt(p.x, p.y + 2, p.z); if (f < .2 || Math.random() > f) continue; const B = panes(g, p, e), b = B[Math.random() * B.length | 0], x = R(b[0], b[3]), z = R(b[2], b[5]); P.add({ x, y: b[4] + .02, z, vy: g.k && b === B[4] ? .9 : -.7, vx: R(-.4, .4), vz: R(-.4, .4), color: 0x9fd8ff, size: .06, life: .5, g: 5 }); } }
        } else if (press.size) press.clear();
        for (const [e, D, r] of ecs.query('mime', 'rpos')) {
          const cr = c.critter.get(e); if (!cr) continue; const d = Math.hypot(r.x - eye.position.x, r.y - eye.position.y, r.z - eye.position.z); let g = view.get(e); if (!g) { if (d > VIEW || made) continue; made = 1; g = make(e, D, r); } else if (d > VIEW * 1.25) { drop(e); continue; } g.xyz = r; g.near = d; play(g, dt);
          const m = g.m, t = c.transform.get(e), b = c.body.get(e), V = crit.of(e), name = nameOf(D.act), k = V && V.freeze > 0 ? 0 : 1; if (!t || !b) continue; g.wet = weather.state.fallAt(r.x, r.y + 2, r.z) > .2;
          t.pos.x += (r.x - t.pos.x) * k; t.pos.y += (r.y - t.pos.y) * k; t.pos.z += (r.z - t.pos.z) * k; const run = cr.state === 8 ? 0 : 1; b.vx = r.vx * run * k; b.vz = r.vz * run * k; b.vy = r.vy; b.ground = Math.abs(r.vy) < 1.5 || name === 'fly'; if (name === 'fly') { b.vx = b.vz = 0; b.vy = 0; } b.face = cr.yaw; m.flash = V ? V.flash : 0;
          if (D.n !== g.n || D.act !== g.act) { const popped = ['plop', 'float'].includes(name); leave(g, ...(popped ? ['balloon', 'string'] : [])); g.act = D.act; g.n = D.n; g.at = g.at0 = 0; g.poiT = 0; if (clipOf(name)) g.stage = stageFor(e, g, D, name, t.pos, cr.yaw); } else { g.at0 = g.at; g.at += dt * k; }
          if ((g.poiT -= dt) < 0) { g.poiT = R(.5, 1.6); g.poi = interest(e, r, cr.yaw); m.lookAt = name === 'freeze' ? null : g.poi; } if (name === 'freeze') m.glance = { x: g.n % 3 ? .9 : -.9, y: .7, t: .2 };
          const mate = mateOf(D); let id = face(mood(g, name, cr, V, e)); if ((name === 'mirror' || name === 'shadow') && mate) { const f = c.expression.get(mate.e)?.id ?? c.avatar.get(mate.e)?.face ?? 0; id = f; } const E = c.expression.get(e); if (id) { if (E) { E.id = id; E.t = .5; } else c.expression.set(e, { id, t: .5 }); } else if (E) c.expression.delete(e);
          if (name === 'wave' && g.at === 0 && d < 12) events.emit('waved', e); if (name === 'die' && g.at0 < 2.75 && g.at >= 2.75) P.burst(26, { x: r.x - S(cr.yaw) * .8, y: r.y + .4, z: r.z - C(cr.yaw) * .8, vy: 2.6, color: CONF, size: .09, size2: .06, life: 1.1, g: 4, spin: 6, drag: .6 }, { p: .35, v: 2.4 });
        }
        void wind; void air; void hush;
      },
    };
  },
};
export default { systems: [mimeView] };
