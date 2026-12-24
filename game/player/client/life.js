// What a player's body does on its own (every player on screen): swimming, flying, jumping, falling and landing, skidding to a halt, leaning on
// walls, catching the balance on an edge, flinching, and what one does while waiting: stretching, scratching, looking about, shivering in the
// cold, fanning in the heat, sprinting, being out of breath, covering the head in the rain, sitting down and dozing off. Poses blend into the walk cycle before the glider's
// and the sword's; the character system then lets every joint flow (character.js). Splashes and wind streaks belong to it too.
import { gesture, GESTURES, rig, sm, mix } from '../../../client/render/models/gestures.js';
import { sit as sitPose, ledge, bodyOf } from './sitting.js';
import { SIT } from './emote.js';
import { THREE } from '../../../client/lib/three.js';
import { cellId } from '../../../shared/world/coords.js';
import { cyc } from './character.js';
import { smooth, wrapAngle as wrap } from '../../../shared/util/math.js';
const S = Math.sin, C = Math.cos, TAU = 6.2832, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), pick = l => l[Math.floor(Math.random() * l.length)], R = (a, b) => a + Math.random() * (b - a);

// one breaststroke: arm forward/back, arm out, elbow; thigh, knee, legs apart
const PX_ = [[0, -3.02], [.16, -2.86], [.32, -2.1], [.46, -1.25], [.62, -1.7], [.8, -2.8]], PZ_ = [[0, -.05], [.16, -.62], [.32, -1.1], [.46, -.5], [.62, -.12], [.8, -.04]], PE_ = [[0, -.05], [.16, -.12], [.32, -.75], [.46, -1.85], [.62, -1.75], [.8, -.35]];
const KT_ = [[0, .1], [.3, .06], [.48, -.4], [.62, -.95], [.74, -.2], [.86, .14]], KK_ = [[0, .12], [.3, .3], [.48, 1.25], [.62, 1.9], [.74, .7], [.86, .1]], KZ_ = [[0, 0], [.3, .04], [.48, .26], [.62, .5], [.74, .42], [.86, .08]];

export default {
  name: 'life', order: 69.5, deps: ['ecs', 'player', 'events', 'flight', 'movement', 'physics', 'terrain', 'particles', 'splashes', 'decals', 'sound', 'renderer', 'wind', 'system:character', 'cellStates', 'world', 'registry', 'sky', 'lighting', 'system:weather'],
  create({ ecs, player, events, flight, movement, physics, terrain, particles: P, splashes, decals, sound, renderer, wind, 'system:character': character, cellStates, world, registry, sky, lighting, 'system:weather': weather }) {
    const c = ecs.c, cam = renderer.cam, all = new WeakMap(), air = { x: 0, y: 0, z: 0 };
    const of = m => { let s = all.get(m); if (!s) all.set(m, s = { swim: 0, fly: 0, pit: 0, stroke: 0, hs: 0, vs: 0, still: 0, next: R(2, 3.5), n: 0, seat: null, sitT: 0, g: null, gT: 0, sit: 0, doze: 0, skid: 0, wall: 0, edge: 0, edgeT: 0, fall: 0, hard: 0, hp: 10, flinch: 9, rx: 0, rz: 0, lx: 0, lean: 0, surf: 0, last: null, hand: 0, up: 0, down: 0, poi: null, poiT: 0, hy: 0 }); return s; };
    /** height of the water surface over somebody (or null) */
    function surface(p) { let y = Math.floor(p.y + .4), h = movement.waterHeight(Math.floor(p.x), y, Math.floor(p.z)); if (!h) { h = movement.waterHeight(Math.floor(p.x), --y, Math.floor(p.z)); if (!h) return null; } while (h >= 1 && y < p.y + 40) { const n = movement.waterHeight(Math.floor(p.x), y + 1, Math.floor(p.z)); if (!n) break; h = n; y++; } return y + h; }
    const HANDS = { sword: ['edge', 'twirl'], bow: ['pluck'], wrench: ['tinker'], apple: ['toss'], baked_apple: ['toss'], throw: ['toss'], block: ['toss'] }, FREE = new Set(['edge', 'toss', 'pluck', 'tinker', 'stretch', 'shakeoff']);
    // somebody waved at the player (goblins, trolls): one waves back a moment later
    events.on('waved', e => { const m = c.model.get(player), r = c.rpos.get(e); if (!m || !r) return; const s = of(m); if (s.still > .4 && !(s.backT > 0) && !s.hiT) { s.hiT = .55; s.hi = r; s.backT = 25; } });
    let act = 9; for (const ev of ['use', 'release', 'attack', 'dig', 'tool', 'jolt']) events.on(ev, () => { act = 0; });
    events.on('flash', (col, a) => { if (col[0] > .85 && col[1] < .2 && a > .2) { const m = c.model.get(player); if (m) of(m).flinch = 0; } });

    events.on('release', () => { const m = c.model.get(player); if (m) of(m).rel = .42; });
    events.on('placing', (it, at) => { const m = c.model.get(player); if (at && m) { const s = of(m); s.put = 1e-4; s.putY = clamp((at.y + .5 - c.transform.get(player).pos.y - 1.2) * .5, -.9, .9); m.swing = 0; const b = c.body.get(player), p = c.transform.get(player).pos; if (b.face == null && c.view.get(player).cur > .8 && Math.hypot(at.x + .5 - p.x, at.z + .5 - p.z) > .6) b.face = s.face = Math.atan2(at.x + .5 - p.x, at.z + .5 - p.z); } });
    // ---- in the water
    function swim(q, m, s, b, k, dt) {
      const P_ = m.P, go = smooth(.35, 1.5, s.hs), under = s.under, T = s.stroke, legs = q.legs, tread = 1 - go;
      // treading water: upright, arms scull in figures of eight, legs whisk, the body bobs
      if (tread > .01) { const w = k * tread, t = m.time, h = m.item ? 1 : 0; q.R(mix(-.62, -.3, h) + S(t * 3.1) * (.28 - .18 * h), mix(-.95, -.6, h) + C(t * 3.1) * (.28 - .16 * h), mix(-.75, -.4, h) + S(t * 3.1 + 1) * (.22 - .12 * h), w); q.L(-.62 + S(t * 3.1 + .5) * .28, .95 - C(t * 3.1 + .5) * .28, -.75 + S(t * 3.1 + 1.5) * .22, w); legs(-.35 + S(t * 4.2) * .5, .75 + C(t * 4.2) * .5, -.35 - S(t * 4.2) * .5, .75 - C(t * 4.2) * .5, w); m.hips.position.y += S(t * 1.9) * .045 * w; q.torso(.1 * w, S(t * 1.55) * .12 * w, S(t * 1.2) * .04 * w); q.head(-.12 * w); }
      if (go < .01) return; const w = k * go, crawl = w * (1 - under), frog = w * under;
      if (crawl > .01) {   // front crawl: arms take turns going round, the body rolls with them, quick small kicks, a breath every second stroke
        const arm = (ph, s1, put) => { const a = ((ph % TAU) + TAU) % TAU, rec = smooth(3.3, 4.3, a) * (1 - smooth(5.4, 6.2, a)); put(-3.05 + a, s1 * (.08 + .5 * rec), -.12 - .85 * rec - .45 * S(clamp(a, 0, 3.14)), crawl); };
        arm(T, -1, q.R); arm(T + 3.1416, 1, q.L); const roll = S(T + .7); q.torso(.04 * crawl, roll * .5 * crawl, 0); m.hips.rotation.y += roll * .22 * crawl; const f = S(T * 3); legs(.08 + f * .3, .18 + .16 * Math.max(0, -f), .08 - f * .3, .18 + .16 * Math.max(0, f), crawl); const br = smooth(.45, .95, S(T * .5 + .3)); P_.head.rotation.x = mix(P_.head.rotation.x, -.85 + .25 * br, crawl); P_.head.rotation.y = mix(P_.head.rotation.y, -roll * .5 + br * .95, crawl); m.hips.position.y += (.2 + S(T * 2) * .025) * crawl;
      }
      if (frog > .01) {
        // under water: a wide pull, a frog kick half a beat later and a glide, all on closed soft curves, with a wave running from the head through
        // the spine into the legs. Going steeply down or up it becomes a dolphin: arms ahead, the whole body one wave
        const t = m.time, u = T * .15, dol = smooth(1, 2.1, Math.abs(s.vs)) * frog, f = frog * (1 - dol), w = u * TAU, roll = S(t * .8) * .1 + s.lean * .4;
        q.both(cyc(PX_, u), cyc(PZ_, u), cyc(PE_, u), f); q.legs(cyc(KT_, u) + S(t * 5.2) * .05, cyc(KK_, u) + .06 * S(t * 5.2 - 1), cyc(KT_, u - .025) - S(t * 5.2) * .05, cyc(KK_, u - .025), f); const zo = cyc(KZ_, u) * f; P_.legR.rotation.z -= zo; P_.legL.rotation.z += zo;
        const D = t * (5.4 + s.hs * .5), amp = dol; q.both(-3.02 + S(D - .4) * .12, -.05, -.06 - .1 * Math.max(0, S(D)), dol); const l = -S(D - 1.5) * .52, kn = .22 + .75 * Math.max(0, S(D - 2.3)); q.legs(l, kn, l + .05, kn + .04, dol);
        m.hips.rotation.x += S(w - .5) * .1 * f + S(D) * .4 * amp; q.torso(-S(w - 1.5) * .17 * f - S(D - .8) * .36 * amp, roll * .7 * frog, S(t * .67) * .06 * frog); m.hips.rotation.z += roll * .5 * frog; m.hips.position.y += (S(w - 1) * .06 * f + S(D + .6) * .1 * amp); m.hips.position.z += S(w - 2.4) * .07 * f;
        P_.head.rotation.x = mix(P_.head.rotation.x, -.72 + S(w - .2) * .16 * f - S(D - .5) * .15 * amp, frog); P_.head.rotation.y += (S(t * .55) * .2 - roll * .5) * frog;
      }
    }
    // ---- in the air by magic: hovering, and the hero's flight with one fist ahead
    function fly(q, m, s, k) {
      const t = m.time, go = smooth(2, 9, s.hs), hov = (1 - go) * k, w = go * k, rise = clamp(s.vs / 9, -1, 1), up = Math.max(0, rise), dn = Math.max(0, -rise);
      if (hov > .01) { const f = S(t * 1.6); q.R(mix(-.12 + f * .06, -2.9, up) - .5 * dn, mix(-.42 - f * .06, -.12, up) - .5 * dn, mix(-.32, -.05, up), hov); q.L(mix(-.12 - f * .06, .15, up) - .5 * dn, mix(.42 + f * .06, .18, up) + .5 * dn, -.32, hov); q.legs(.12 + f * .05, .5 + f * .08, -.5 - .35 * dn + f * .05, .95 + .2 * f, hov); q.torso((-.05 - .1 * up + .16 * dn) * hov, S(t * .8) * .07 * hov); q.head((-.3 * up + .3 * dn) * hov); m.hips.position.y += S(t * 1.6) * .08 * hov; }
      if (w > .01) { const f = S(t * 9) * .02; q.R(-2.98 + f, .06, -.03, w); q.L(.18 - f, .16, -.18, w); q.legs(.1 + S(t * 3.1) * .05, .12 + .05 * f, -.18 - S(t * 3.1) * .05, .42, w); q.torso(.02 * w, .16 * w); m.P.head.rotation.x = mix(m.P.head.rotation.x, -1.0, w); m.hips.position.y += S(t * 2.3) * .04 * w; }
      q.pitch(s.pit * k, .95); m.hips.rotation.z += s.lean * k;
    }
    // ---- sitting and looking: the buttons fade, the camera settles behind the shoulder and drifts a little; more petals, more music
    // (sounds.js and drifting.js read view.calm). Dragging the view holds the drift for a while, moving ends it.
    /** where to look from: room for the camera behind, as far a view as possible ahead, not too far from where one faces */
    function vista(t) {
      const p = t.pos, y0 = p.y + 1.3; let best = null, bs = -1e9; const free = (dx, dy, dz, max, st) => { for (let d = .4; d < max; d += st) if (physics.pointSolid(p.x + dx * d, y0 + dy * d, p.z + dz * d)) return d; return max; };
      for (let i = 0; i < 16; i++) for (const pitch of [-.2, -.38, -.58]) {
        const yaw = t.yaw + Math.PI + i * .3927, cp = C(pitch), fx = -S(yaw) * cp, fz = -C(yaw) * cp, fy = S(pitch), back = free(-fx, -fy, -fz, 6, .2), side = Math.min(free(-fx + fz * .16, -fy, -fz - fx * .16, 5, .3), free(-fx - fz * .16, -fy, -fz + fx * .16, 5, .3)); let hidden = false; for (let d = .7; d < Math.min(back, 5.7); d += .2) { const u = d / Math.min(back, 5.7), y = p.y + .5 + (y0 - fy * Math.min(back, 5.7) - p.y - .5) * u; if (physics.pointSolid(p.x - fx * d, y, p.z - fz * d)) { hidden = true; break; } }
        let far = 0; for (const e of [-.06, .05]) far += free(-S(yaw), e, -C(yaw), 60, 1); let low = 0; for (const d of [14, 40, 90]) low += clamp((p.y - terrain.height(Math.floor(p.x - S(yaw) * d), Math.floor(p.z - C(yaw) * d))) / 12, -1.5, 1.5);
        const w = Math.min(back, side, 5.6) * 1.3 + far * .03 + low * .7 - Math.abs(wrap(yaw - t.yaw - Math.PI)) * .7 - (pitch < -.5 ? 1.7 : pitch < -.3 ? .7 : 0) - (hidden ? 6 : 0); if (w > bs) { bs = w; best = { yaw, pitch }; }
      }
      return best;
    }
    function calm(s, t, on, dt) {
      const v = c.view.get(player); v.calm = clamp((v.calm || 0) + (on ? dt * .4 : -dt * 3), 0, 1); document.body.classList.toggle('calm', v.calm > .2);
      if (on && v.first) { v.first = false; s.wasFirst = true; } if (!on && s.wasFirst) { s.wasFirst = false; v.first = true; } if (!v.calm) { s.vy = null; s.T = 0; return; }
      if (s.vy !== null && (Math.abs(wrap(v.yaw - s.vy)) > 1e-4 || Math.abs(v.pitch - s.vp2) > 1e-4)) s.held = 7; s.held = Math.max(0, (s.held || 0) - dt);
      if (on && !s.held) {
        s.T = (s.T || 0) + dt; if (!((s.lookT = (s.lookT || 0) - dt) > 0) || s.T === dt) { s.lookT = 6; s.vista = vista(t); } const k = v.calm * Math.min(1, dt * .45), V = s.vista;
        v.yaw += wrap(V.yaw + .3 * S(s.T * .07) - v.yaw) * k; v.pitch += (V.pitch + .03 * S(s.T * .05) - v.pitch) * k;
      } s.vy = v.yaw; s.vp2 = v.pitch;
    }
    let rising = null; const deathsRise = e => rising && rising.has(e);
    const CAMP = new Set(['magma', 'campfire'].map(n => registry.idOr(n, -1)));
    // ---- waiting
    const V0 = new THREE.Vector3(), fires = cellStates.layer('fire'), pickOf = l => { let r = Math.random() * l.reduce((a, x) => a + x[1], 0); for (const [n, w] of l) if ((r -= w) <= 0) return n; return 'look'; };
    /** the sun is low and shines into the face */
    function sunny(t) { const u = sky.sun; return u && u[1] > .04 && u[1] < .62 && lighting.dayLight > .45 && u[0] * S(t.yaw) + u[2] * C(t.yaw) > .55 && !movement.isWet(t.pos) && (weather.state.here?.fall || 0) < .1 && !(weather.state.here?.gloom > .4) && !hidden(t.pos); }
    const hidden = p => { for (let y = 2; y < 14; y++) if (physics.pointSolid(p.x, p.y + y, p.z)) return true; return false; };
    /** a fire to warm the hands at: burning blocks and camp fires within three blocks */
    function hearth(p) { let best = null, bd = 3.3; const X = Math.floor(p.x), Y = Math.floor(p.y + .1), Z = Math.floor(p.z); for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -1; k <= 1; k++) { const d = Math.hypot(X + i + .5 - p.x, Z + j + .5 - p.z); if (d < bd && d > .8 && (fires.get(X + i, Y + k, Z + j) || CAMP.has(cellId(world.cell(X + i, Y + k, Z + j))))) { bd = d; best = { x: X + i + .5, z: Z + j + .5 }; } } return best; }
    function choose(e, m, s, t, b) {
      const p = t.pos, z = terrain.zone ? terrain.zone(p.x, p.y + .5, p.z) : null, temp = e === player ? c.vitals.get(e)?.felt ?? 18 : z?.temp ?? 18, wet = (b.wetness || 0) > .25, held = !!m.item, sword = held && m.item.userData.sword, L = [];
      const add = (w, ...n) => { for (const x of n) L.push([x, w]); }; add(2, 'look', 'stretch', 'hips', 'kick', 'scratch', 'hum', 'bored', 'dust', 'yawn'); add(1, 'tap', 'shrug', 'itch', 'wipe', 'flex', 'nod'); if (temp < 6) add(9, 'rub'); if (temp > 31) add(6, 'fan', 'wipe'); if (wet) add(5, 'rub', 'sneeze'); if (s.still > 25) add(3, 'juggle', 'pushup', 'spinaround'); if (temp < 0) add(3, 'sneeze'); { const h = HANDS[m.heldKind]; if (h) add(9, ...h); }
      if (sunny(t)) add(12, 'shade'); if (m.item && m.heldKind !== 'sword') return pickOf(L.filter(([n]) => n !== s.last && !['stretch', 'juggle', 'pushup', 'tap', 'rub', 'flex'].includes(n)));
      const ok = L.filter(([n]) => n !== s.last && !(held && ['stretch', 'juggle', 'pushup', 'tap', 'rub', 'flex'].includes(n) && !sword) && !(sword && ['juggle', 'pushup', 'rub', 'tap', 'hips'].includes(n))); let r = Math.random() * ok.reduce((a, x) => a + x[1], 0); for (const [n, w] of ok) if ((r -= w) <= 0) return n; return 'look';
    }
    function fidget(e, q, m, s, t, b, dt) {
      if (s.g === 'toss' && s.gT > .3) for (const x of [.49, 1.06, 1.34, 1.91, 2.19, 2.76]) if (s.gT < x && s.gT + dt >= x) sound.play(x === 1.06 || x === 1.91 || x === 2.76 ? 'clapp' : 'dodge', { x: t.pos.x, y: t.pos.y + 1, z: t.pos.z, vol: .16, pitch: 1.3, gap: 60 }); if (s.g === 'pluck') [.7, 1.25, 1.8].forEach((x, i) => { if (s.gT < x && s.gT + dt >= x) sound.play('pluck', { x: t.pos.x, y: t.pos.y + 1, z: t.pos.z, vol: .5, pitch: [1, 1.26, 1.5][i], gap: 60 }); }); if (s.g === 'tinker' && s.gT < .5 && s.gT + dt >= .5) sound.play('ratchet', { x: t.pos.x, y: t.pos.y + 1, z: t.pos.z, vol: .4 }); if (s.g === 'edge' && s.gT < 2.5 && s.gT + dt >= 2.5) { sound.play('ready', { x: t.pos.x, y: t.pos.y + 1, z: t.pos.z, vol: .35, pitch: 1.4 }); const h = m.hand.getWorldPosition(V0); P.add({ x: h.x + S(t.yaw) * .45, y: h.y + .75, z: h.z + C(t.yaw) * .45, color: 0xffffff, size: .05, size2: .3, life: .3, kind: 1 }); }
      if (s.g === 'shakeoff' && s.gT > .12 && s.gT < 1.05 && Math.random() < dt * 60) { const a = R(0, TAU), r = .3; splashes.drops(2, { x: t.pos.x + C(a) * r, y: t.pos.y + R(.5, 1.7), z: t.pos.z + S(a) * r, vx: C(a) * 3, vz: S(a) * 3, vy: 1.5, size: .07, surface: t.pos.y }, { p: .1, v: .6 }); }
      if (s.g) { const G = GESTURES[s.g], d = G ? (G.loop ? 5 : G.dur) : 1.1; s.gT += dt; if (s.gT > d + .1) { s.last = s.g; s.g = null; s.n = (s.n || 0) + 1; s.next = s.n >= 3 ? 2 : R(3.6, 5.4); m.twirl = 0; } else if (s.g === 'twirl') { const u = sm(s.gT / .9), w = Math.max(0, S(Math.min(1, s.gT / 1.05) * 3.1416)) ** .6; q.R(-1.25, -.25, -.55, w); q.head(.12 * w, -.2 * w); m.twirl = TAU * 2 * u; if (s.gT > 1.05) m.twirl = 0; } else gesture(m, s.g, s.gT, G.loop ? Math.min(sm(s.gT / .4), sm((d - s.gT) / .5)) : 1, !!m.item && !FREE.has(s.g)); if (s.g === 'sneeze' && s.gT > .95 && s.gT - dt <= .95) { sound.play('sneeze', { x: t.pos.x, y: t.pos.y + 1.4, z: t.pos.z, f: 360, vol: .6 }); P.burst(8, { x: t.pos.x + S(t.yaw) * .4, y: t.pos.y + 1.4, z: t.pos.z + C(t.yaw) * .4, vx: S(t.yaw) * 4, vz: C(t.yaw) * 4, color: [0xffffff, 0xbfe9ff], size: .05, life: .4, g: 6 }, { p: .05, v: 1 }); } return; }
      if ((s.next -= dt) < 0 && s.sit < .01 && s.n < 3) { s.g = choose(e, m, s, t, b); s.gT = 0; }
    }
    // ---- sprinting: thrown forward, elbows bent and pumping, knees high, long steps; dust under every step and the air rushing by
    function sprint(q, m, s, b, p, t, dt, me) {
      const k = s.run; q.pitch(.13 * k, .5);
      const n = Math.floor(m.phase / 3.1416 + .1); if (n !== s.step) { s.step = n; if (b.ground && k > .5) for (let i = 0; i < 4; i++) P.add({ x: p.x - S(t.yaw) * .3 + R(-.15, .15), y: p.y + .06, z: p.z - C(t.yaw) * .3 + R(-.15, .15), vx: -b.vx * .14 + R(-.5, .5), vy: R(.5, 1.3), vz: -b.vz * .14 + R(-.5, .5), color: 0xd8ccb8, size: .12, size2: .42, life: .5, drag: 2, kind: 2, a: .45, lit: true }); }
      if (k > .7 && Math.random() < dt * 22) { const f = me && c.view.get(player).cur < .8 ? 3.2 : .3, o = R(.5, f > 1 ? 2.2 : 1) * (Math.random() < .5 ? -1 : 1), h = R(.3, 2.1); P.add({ x: p.x + C(t.yaw) * o + S(t.yaw) * f, y: p.y + h, z: p.z - S(t.yaw) * o + C(t.yaw) * f, vx: -b.vx * .25, vz: -b.vz * .25, color: 0xffffff, size: .06, size2: .02, life: .3, a: .55 }); }
    }
    // ---- out of breath: trips over its own feet, then stands bent over with the hands on the knees, the back heaving; or drags itself along
    function exhausted(q, m, s, b, p, t, sp, dt) {
      const k = s.tire, T = s.tiredT, go = smooth(.25, 1, sp), w = 3.4 + 1.6 * Math.max(0, 1 - T / 5), h = S(s.puff = (s.puff || 0) + dt * w), first = T < .7 ? S(T / .7 * 3.1416) : 0, st = k * (1 - go) * (1 - first * .6), wk = k * go;
      if (first > .01) { q.both(-1.1 + S(T * 16) * .5, -.75, -.5, first * k); q.torso(.5 * first * k, S(T * 9) * .18 * first * k); q.legs(-.7, .7, .45, .5, first * k * .7); q.down(.12 * first * k); q.head(-.3 * first * k); }
      if (st > .01) { const B = bodyOf(m, st), P_ = m.P, bz = h * .045; m.hips.position.z -= .16 * st; m.hips.position.y -= (.1 + bz * .4) * st; B.foot(P_.legR, -3, 0, .6); B.foot(P_.legL, 3, 0, -.4); B.trunk(.88 + bz * 1.7, S(T * .8) * .06, S(T * 1.1) * .03); B.head(-.18 - bz * 4 + .3 * Math.max(0, S(T * .9)), S(T * .6) * .16, 0); for (const [l, a, i] of [[P_.legR, P_.armR, -1], [P_.legL, P_.armL, 1]]) { const n = B.knee(l), x = n.x, y = n.y, z = n.z; if (a === P_.armR && m.item) continue; B.hand(a, x + i * .4, y + 1.4, z + 2.2); } }
      if (wk > .01) { q.torso((.34 + h * .05) * wk, 0, C(m.phase) * .1 * wk); q.head((.12 - h * .08) * wk, 0, C(m.phase) * .1 * wk); q.L(-.35 + .18 * C(m.phase), .06, -.12, wk * .85); if (!m.item) q.R(-.35 - .18 * C(m.phase), -.06, -.12, wk * .85); q.down(.05 * wk); }
      const beat = Math.floor((s.puff + 1.2) / TAU); if (beat !== s.beat) { s.beat = beat; const x = p.x + S(t.yaw) * .55, z = p.z + C(t.yaw) * .55, y = p.y + (go < .5 ? 1.15 : 1.45); sound.play('pant', { x, y, z, vol: .7, gap: 200 }); for (let i = 0; i < 3; i++) P.add({ x, y, z, vx: S(t.yaw) * R(.4, .9), vy: R(.05, .3), vz: C(t.yaw) * R(.4, .9), color: 0xffffff, size: .1, size2: .36, life: .7, kind: 2, a: .45, drag: 1.5 }); }
      if (Math.random() < dt * 7) P.add({ x: p.x + S(t.yaw) * .35 + R(-.25, .25), y: p.y + 1.5, z: p.z + C(t.yaw) * .35 + R(-.25, .25), vx: R(-.6, .6), vy: R(.6, 1.6), vz: R(-.6, .6), color: 0x8fd3ff, size: .08, size2: .05, life: .6, g: 9, floor: true });
    }
    character.addPose((e, m, t, b, dt) => {
      if (m.goblin || m.mime || c.studio.has(e) || !(e === player || c.player.has(e)) || c.climb.has(e) || m.dead || b.cling) return; const s = of(m), q = rig(m), me = e === player, p = t.pos, seat = c.emote.get(e)?.id === SIT, em = c.emote.has(e) && !seat, k5 = Math.min(1, dt * 5), sp = Math.hypot(m.wx ?? b.vx, m.wz ?? b.vz); q.mirror = false;
      if (me) { act += dt; b.fly = flight.isFlying; } else b.wet = movement.isWet(p); s.hs += (sp - s.hs) * Math.min(1, dt * 6); s.vs += (b.vy - s.vs) * Math.min(1, dt * 6); const ax = (b.vx - (s.px || 0)) / Math.max(dt, .001), az = (b.vz - (s.pz || 0)) / Math.max(dt, .001); s.px = b.vx; s.pz = b.vz; void ax; void az;
      const sf = b.wet ? surface(p) : null, depth = sf === null ? 0 : sf - p.y; s.surf = sf; const deep = b.wet && !b.fly && (depth > 1.05 && !b.ground || depth > 1.6); s.under = mix(s.under || 0, depth > 2.05 ? 1 : 0, k5); s.swim += ((deep ? 1 : 0) - s.swim) * Math.min(1, dt * 6); s.fly += ((b.fly ? 1 : 0) - s.fly) * Math.min(1, dt * 5);
      // body angle: along the way it moves; banking into turns
      const speed = Math.hypot(s.hs, s.vs), along = Math.atan2(s.hs, s.vs); const yr = wrap(t.yaw - (s.yaw ?? t.yaw)) / Math.max(dt, .001); s.yaw = t.yaw; s.lean += (clamp(-yr * (b.fly ? .28 : .16), -.75, .75) * smooth(1, 6, s.hs) - s.lean) * Math.min(1, dt * 4);
      const want = b.fly ? smooth(2, 9, s.hs) * clamp(along, .25, 2.5) * .93 : deep ? smooth(.35, 1.5, s.hs) * (s.under > .5 ? clamp(along, .1, 2.7) : 1.36) + .1 : 0; s.pit += (want - s.pit) * Math.min(1, dt * (b.fly ? 4.5 : 4));
      if (s.swim > .01) {
        const was = s.stroke; s.stroke += dt * (2.2 + s.hs * 1.55) * (s.under > .5 ? .9 : 1); swim(q, m, s, b, s.swim, dt); q.pitch(s.pit * s.swim, .95); m.hips.rotation.z += s.lean * s.swim;
        // a hand goes in: a splash; feet churn
        if (s.under < .4 && s.hs > .8 && sf !== null) { const n = Math.floor(s.stroke / 3.1416); if (n !== Math.floor(was / 3.1416)) { const sd = n & 1 ? 1 : -1, fx = S(t.yaw), fz = C(t.yaw), x = p.x + fx * 1.15 + fz * .3 * sd, z = p.z + fz * 1.15 - fx * .3 * sd; splashes.crown(x, sf, z, .1, .26, .24, .32); splashes.drops(6, { x, y: sf + .02, z, vx: b.vx * .4, vz: b.vz * .4, vy: 1.8, size: .07 }, { p: .1, v: .8 }); decals.add({ x, y: sf + .014, z, size: .2, size2: 1.1, life: .8, a: .55, kind: 1 }); sound.play('swim', { x, y: sf, z, vol: .5, pitch: R(.9, 1.2), gap: 120 }); } if (Math.random() < dt * 9) { const x = p.x - S(t.yaw) * .75 + R(-.2, .2), z = p.z - C(t.yaw) * .75 + R(-.2, .2); splashes.crown(x, sf, z, .08, .2, .16, .28); splashes.drops(3, { x, y: sf, z, vy: 1.9, size: .07 }, { p: .1, v: .6 }); } }
        else if (s.under > .6 && Math.random() < dt * (1 + s.hs)) P.add({ x: p.x + S(t.yaw) * .7, y: p.y + 1, z: p.z + C(t.yaw) * .7, vx: R(-.2, .2), vy: 1.2, vz: R(-.2, .2), color: 0xd8f6ff, size: .06, size2: .12, life: 1.4, sway: .3, kind: 2, a: .6 });
      }
      if (s.fly > .01) {
        fly(q, m, s, s.fly); const v = Math.hypot(b.vx, b.vy, b.vz); if (v > 7 && (me ? c.view.get(player).cur > .8 : true) && Math.random() < dt * v * 2.2) { const o = R(-.7, .7), h = R(.2, 1.8); P.add({ x: p.x + C(t.yaw) * o + b.vx * .08, y: p.y + h, z: p.z - S(t.yaw) * o + b.vz * .08, vx: -b.vx * .15, vy: -b.vy * .15, vz: -b.vz * .15, color: 0xffffff, size: .07, size2: .02, life: .35, a: .6 }); }
      }
      const land = s.swim < .3 && s.fly < .3 && !b.glide && !em, act0 = m.noFlow;
      // jumping up and coming down
      // the jump on the spot is small: knees up a little, one after the other, arms out for balance (the dip of the head and the shoulders at take-off: character.js).
      // From a run it is a leap with one knee ahead, the arms against the legs; which leg leads is settled at the take-off
      const airborne = land && !b.ground && !act0; if (!airborne) s.aT = 0; else if (!(s.aT > 0)) { s.jr = smooth(2.2, 4.4, m.sp); s.js = b.sprinting || s.run > .5 ? 1 : 0; s.jump = C(m.phase) > 0 ? 1 : -1; } if (airborne) s.aT += dt; s.airK = (s.airK || 0) + ((airborne ? 1 : 0) - (s.airK || 0)) * Math.min(1, dt * (airborne ? 16 : 14));
      if (s.airK > .02 && !act0) {
        const w = s.airK, r = s.jr || 0, st = (1 - r) * w, run = r * w, far = 1 + .14 * s.js, f = S(m.time * 7) * .03, ar = m.item ? .5 : 1, at = v => { const up = smooth(.6, 6, v), dn = smooth(-1, -7, v); return (a, b, c) => a * up + b * (1 - up - dn) + c * dn; }, M = at(b.vy), N = at(b.vy + 1.4);   // N: a moment later than M
        q.legs(M(.06, -.5, -.2), M(.12, .95, .34), N(.04, -.3, -.04), N(.2, .85, .26), st); q.R(M(-.3, -.42, -.5) + f, M(-.2, -.42, -.55), M(-.35, -.5, -.42), st * ar); q.L(M(-.3, -.42, -.5) - f, M(.2, .42, .55), M(-.35, -.5, -.42), st); q.torso(M(.02, .08, .05) * st); q.head(M(-.04, .02, .16) * st);
        q.mirror = s.jump < 0; q.legs(M(.72, .78, .34) * far, N(.35, .85, .6), M(-.9, -.86, -.62) * far, N(1.05, .85, .3), run); if (m.item && !q.mirror || !m.item) q.R(M(-1.05, -.95, -.7) * far, M(-.08, -.2, -.4), M(-.95, -.8, -.6), run * ar); q.L(M(.72, .6, .1), M(.12, .25, .5), M(-.75, -.65, -.5), run * (q.mirror ? ar : 1)); q.mirror = false;
        q.torso(run * M(.05, .12, .08), run * s.jump * M(.2, .14, .02), run * s.jump * -.05); q.head(run * M(.04, -.02, .12), run * s.jump * -.1, run * s.jump * M(.09, -.05, 0));
      }
      s.fall += ((land && !b.ground && b.vy < -11 ? smooth(-11, -17, b.vy) : 0) - s.fall) * Math.min(1, dt * 6); if (s.fall > .01 && !act0) { const T = m.time * 9.5, k = s.fall; q.R(-1.35 + S(T) * .5, -1.0, -.4 + C(T) * .22, k); q.L(-1.35 + S(T + 2.4) * .5, 1.0, -.4 + C(T + 2.4) * .22, k); q.legs(-.1 + S(T * .8) * .4, .7 + C(T * .8) * .28, -.1 - S(T * .8) * .4, .7 - C(T * .8) * .28, k); q.torso(-.12 * k, S(T * .5) * .12 * k); q.pitch(.22 * k, .9); if (Math.random() < dt * 26) P.add({ x: p.x + R(-.5, .5), y: p.y + R(1, 2.2), z: p.z + R(-.5, .5), vy: 3, color: 0xffffff, size: .05, size2: .16, life: .25, a: .5 }); }
      if (m.fallV < -10 && b.ground === false) s.hv = m.fallV; if (b.ground && s.hv) { s.hard = clamp((-s.hv - 9) / 9, 0, 1) * (land ? 1 : 0); s.hv = 0; } s.hard = Math.max(0, s.hard - dt * 1.7); if (s.hard > .01 && !act0) { const k = sm(s.hard * 1.4); q.crouch(.8 * k, k); q.torso(.45 * k, .08 * k); q.R(-.5, .08, -.1, k * .9); q.L(.4, .4, -.4, k * .9); q.head(-.3 * k); }
      s.run = (s.run || 0) + ((b.sprinting && land && sp > 3 ? 1 : 0) - (s.run || 0)) * Math.min(1, dt * 9); if (s.run > .02 && !act0) sprint(q, m, s, b, p, t, dt * s.run, me);
      if (b.tired && !s.wasTired) { s.tiredT = 0; sound.play('slide', { x: p.x, y: p.y, z: p.z, vol: .8, gap: 100 }); } if (!b.tired && s.wasTired && sp < .15 && !m.item) { s.g = 'wipe'; s.gT = 0; s.still = .6; } s.wasTired = b.tired; s.tiredT = (s.tiredT || 0) + dt;
      s.tire = (s.tire || 0) + ((b.tired && land && b.ground ? 1 : 0) - (s.tire || 0)) * Math.min(1, dt * (b.tired ? 8 : 4)); if (s.tire > .02 && !act0) exhausted(q, m, s, b, p, t, sp, dt);
      // stopping short: heels in, leaning back; dust
      const stop = land && b.ground && !act0 && m.sp - sp > 1.3 && m.sp > 3 ? 1 : 0; s.skid += (stop - s.skid) * Math.min(1, dt * (stop ? 16 : 5)); if (s.skid > .02) { const k = s.skid; q.legs(-.6, .16, -.06, .8, k); q.torso(-.18 * k, .14 * k); q.R(.2, -.4, -.6, k * (m.item ? .3 : .7)); q.L(-.6, .4, -.6, k * .7); q.down(.08 * k); q.fwd(-.06 * k); q.head(.12 * k, -.1 * k); if (stop && Math.random() < dt * 40) P.add({ x: p.x + S(t.yaw) * .3 + R(-.2, .2), y: p.y + .06, z: p.z + C(t.yaw) * .3 + R(-.2, .2), vx: S(t.yaw) * 1.5, vy: .6, vz: C(t.yaw) * 1.5, color: 0xd8ccb8, size: .14, size2: .45, life: .45, kind: 2, a: .4, lit: true }); }
      // turning round at speed: the outer foot is planted, the body drops into the turn and swings about it
      const vd = sp > 1.2 ? Math.abs(wrap(Math.atan2(m.wx ?? b.vx, m.wz ?? b.vz) - t.yaw)) : 0; if (land && b.ground && !act0 && vd > 1.7 && b.face == null && m.sp > 1.6 && !(s.pv > 0)) { s.pv = 1; s.pd = wrap(Math.atan2(m.wx ?? b.vx, m.wz ?? b.vz) - t.yaw) > 0 ? 1 : -1; for (let i = 0; i < 6; i++) P.add({ x: p.x + R(-.2, .2), y: p.y + .06, z: p.z + R(-.2, .2), vx: -b.vx * .3 + R(-.6, .6), vy: R(.3, 1), vz: -b.vz * .3 + R(-.6, .6), color: 0xd8ccb8, size: .12, size2: .4, life: .4, drag: 2, kind: 2, a: .4, lit: true }); }
      s.pv = Math.max(0, (s.pv || 0) - dt * 2.8); if (s.pv > .01 && !act0) { const k = S(Math.min(1, s.pv * 1.25) * 3.1416 * .62), d = s.pd; q.crouch(.42 * k, k * .9); q.torso(.2 * k, d * .34 * k, -d * .1 * k); q.R(-.25 - d * .5, -.5, -.6, k * (m.item ? .3 : .75)); q.L(-.25 + d * .5, .5, -.6, k * .75); q.tilt(0, d * .09 * k); q.head(-.1 * k, d * .3 * k); }
      if (me) {
        const i = c.intent.get(player), push = Math.hypot(i.mx, i.mz);
        // running into a wall: hands on it, feet keep trying
        const wall = land && b.ground && push > .55 && sp < .5 && !act0 && !(b.stun > 0) ? 1 : 0; s.wallT = wall ? (s.wallT || 0) + dt : 0; s.wall += ((s.wallT > .25 ? 1 : 0) - s.wall) * Math.min(1, dt * 8); if (s.wall > .02) { const k = s.wall, w = S(m.time * 7); q.R(-1.5, .1, -.5 - .08 * w, k); q.L(-1.5, -.1, -.5 + .08 * w, k); q.torso(.3 * k, w * .06 * k); q.head(-.2 * k); q.legs(.3 + w * .45, .3 + .3 * Math.max(0, -w), .3 - w * .45, .3 + .3 * Math.max(0, w), k); q.fwd(-.12 * k); }
        // toes over an edge
        const edge = land && b.ground && push < .1 && sp < .3 && ![.1, .3, .6, .9].some(h => physics.solidAt(p.x, p.y - h, p.z)); if (edge && !s.on) s.edgeT = 1.5; s.on = edge; s.edgeT = edge ? Math.max(0, s.edgeT - dt) : 0; s.edge += ((s.edgeT > 0 ? 1 : 0) - s.edge) * Math.min(1, dt * (s.on ? 9 : 34)); if (s.edge > .02) { const k = s.edge, T = m.time * 15; q.R(-1.5 + S(T) * 1.2, -.9, -.2, k); q.L(-1.5 + S(T + 3.1) * 1.2, .9, -.2, k); q.torso((S(m.time * 6) * .22) * k, 0, S(m.time * 4.3) * .12 * k); q.legs(-.12, .2, .1, .12, k); }
        if ((s.flinch += dt) < .5 && !act0) gesture(m, 'flinch', s.flinch, 1, !!m.item);
        const hp = c.vitals.get(player)?.hp ?? 10; if (hp <= 3 && land && b.ground && sp < 1 && !act0) { const u = S(m.time * 6.5); q.torso(.3 + u * .06); q.head(.12 - u * .05); q.L(-.75, -.05, -.35, .7); q.down(.05 + .015 * u); }   // out of breath
      }
      // aiming, as the others (and the camera on its way to the eye) see it. Bow: side on, the bow arm straight, the other hand draws to the cheek; throwing: wound up like a pitcher
      const dr = c.drawing.get(e), it = m.item && !m.item.userData.sword; s.aim = (s.aim || 0) + ((dr ? 1 : 0) - (s.aim || 0)) * Math.min(1, dt * (dr ? 12 : 7)); if (dr) { s.pull = clamp(dr.t / .9, 0, 1); s.bow = m.pose < -1.2; } else if (s.aim > .02) s.pull = Math.max(0, (s.pull || 0) - dt * 14);
      if (s.aim > .02 && it) { const k = s.aim, u = sm(s.pull || 0), sh = S(m.time * 34) * .012 * Math.max(0, (dr?.t || 0) - 1), pt = -(c.view.get(e)?.pitch || 0) * .8; if (s.bow) { q.tilt(-.62 * k); q.torso(0, -.5 * k); q.head(0, 1.05 * k); q.R(-1.5 - pt + sh, .5, -.02, k); q.L(mix(-1.35, -1.25, u) - pt, mix(-.75, .15, u), mix(-.5, -2.25, u), k); q.legs(-.32, .12, .3, .18, k); } else { q.tilt(-.4 * k * u); q.torso(-.22 * u * k, -.62 * u * k); q.head(.1 * k, .85 * u * k); q.R(mix(-.6, .75, u) + sh, mix(-.2, -1.15, u), mix(-.6, -1.35, u), k); q.L(mix(-.4, -1.55, u) - pt, .12, -.15, k); q.legs(.1 * u, .35 * u, -.75 * u, .55 * u, k); q.down(.1 * u * k); } }
      if (s.rel > 0) { s.rel -= dt; const u = 1 - s.rel / .42, h = sm(u / .22) * (1 - sm((u - .45) / .55)); if (s.bow) { q.torso(-.08 * h); q.L(.35, .85, -.8, h); q.R(-1.45, .4, -.1, h); } else { q.R(mix(-2.6, -.75, sm(u / .35)), mix(-.3, .55, sm(u / .35)), -.12, h); q.torso(.5 * h, .55 * h); q.legs(.55, .5, -.65, .7, h); q.down(.12 * h); q.head(-.35 * h); } }
      // putting a block down: the palm pushes it out, the shoulder follows, the block in the hand is new again a moment later
      if (s.put > 0) { s.put += dt; m.swing = 0; const u = s.put, e = u < .07 ? sm(u / .07) : 1 - sm((u - .1) / .22); q.R(-1.45 - s.putY, .05, -.06, e); q.L(.35, .25, -.5, e * .6); q.torso(.16 * e - s.putY * .1 * e, .32 * e); q.fwd(.05 * e); if (m.item) m.item.scale.setScalar(m.item.userData.s0 ?? (m.item.userData.s0 = m.item.scale.x)).multiplyScalar(u < .05 ? 1 : Math.max(.01, 1 - Math.pow(1 - clamp((u - .14) / .2, 0, 1), 3) + .18 * S(clamp((u - .14) / .2, 0, 1) * 3.1416))); if (u > .36) { s.put = 0; if (s.face != null && b.face === s.face) b.face = null; s.face = null; } }
      // ---- nothing to do
      const quiet = land && b.ground && !b.wet && sp < .15 && m.sp < .3 && !act0 && b.face == null && !(b.stun > 0) && !b.crouch && !b.tired && !m.shiver && !deathsRise(e) && (!me || (act > 1.5 && Math.hypot(c.intent.get(player).mx, c.intent.get(player).mz) < .1 && !c.mining.has(player) && !c.drawing.has(player))) && s.edge < .1; s.still = quiet ? s.still + dt : 0; if (!quiet) { if (s.g) s.g = null; m.twirl = 0; s.n = 0; s.next = Math.max(s.next, 2); }
      // reactions: shaking the water off like a dog, warming the hands at a fire, waving back
      s.backT = (s.backT || 0) - dt; if (b.wet) s.inW = (s.inW || 0) + dt; else if (s.inW > 0 && !b.wet && b.ground) { if (s.still > .55 && s.inW > 1.2 && !s.g) { s.g = 'shakeoff'; s.gT = 0; s.inW = 0; sound.play('shake', { x: p.x, y: p.y + 1, z: p.z, vol: .7 }); } else if (s.still > .6) s.inW = 0; }
      if (quiet && s.hiT > 0 && (s.hiT -= dt) <= 0) { s.g = 'wave'; s.gT = 0; s.hiT = 0; b.face = null; if (me) s.turnTo = Math.atan2(s.hi.x - p.x, s.hi.z - p.z); } if (!quiet) { s.hiT = 0; s.turnTo = null; } if (s.turnTo != null) { t.yaw += wrap(s.turnTo - t.yaw) * Math.min(1, dt * 7); if (s.g !== 'wave') s.turnTo = null; }
      if (quiet && (s.hotT = (s.hotT || 0) - dt) < 0) { s.hotT = 1.2; s.hot = hearth(p); } const warm = quiet && s.hot && s.still > 1.2 && !s.g && s.sit < .01 && (c.vitals.get(e)?.felt ?? 18) < 34 ? 1 : 0; s.warmK = (s.warmK || 0) + (warm - (s.warmK || 0)) * Math.min(1, dt * 4);
      if (s.warmK > .01) { s.n = 0; s.next = Math.max(s.next, 1); if (warm && s.hot) t.yaw += wrap(Math.atan2(s.hot.x - p.x, s.hot.z - p.z) - t.yaw) * Math.min(1, dt * 3); gesture(m, 'warm', m.time, s.warmK * (m.item ? .8 : 1), true); }
      const w = clamp(s.still * 1.5, 0, 1) * (1 - s.sit); if (w > .01) { const x = S(m.time * .9) + .4 * S(m.time * 2.1 + 1); m.hips.position.x += x * .016 * w; m.hips.rotation.z += x * .022 * w; m.upper.rotation.z -= x * .035 * w; m.P.head.rotation.z += S(m.time * .7) * .03 * w; if (!m.item) m.P.armR.rotation.z -= .04 * w; m.P.armL.rotation.z += .04 * w; }
      const down = quiet && (seat || s.n >= 3 && (s.next < 0 || s.sit > 0)) && !s.g; if (quiet && !down && s.sit < .01 && !(s.warmK > .5)) fidget(e, q, m, s, t, b, dt);
      // sitting down: after three fidgets, or when asked to (emote wheel). Near a ledge one turns to it and lets the legs dangle
      if (down && !s.seat) { s.seat = { on: ledge(physics, p, t.yaw), pose: null, old: null, t: 9, left: 0 }; s.sitT = 0; if (me && !s.seat.on) s.seat.face = vista(t).yaw - Math.PI; } if (!down && s.sit < .01) s.seat = null;
      s.sit = clamp(s.sit + (down ? dt * 1.25 : -dt * 3.2), 0, 1); if (down) s.sitT += dt; const doze = sm((s.sitT - (seat ? 75 : 45)) / 5) * (down ? 1 : 0);
      if (s.sit > .001 && s.seat) { const to = s.seat.on ? s.seat.on.yaw : s.seat.face; if (me && down && to !== undefined && s.sit < 1) t.yaw += wrap(to - t.yaw) * Math.min(1, dt * 6); sitPose(m, s.seat, sm(s.sit), dt, doze); if (doze > .8) { m.asleep = .1; if ((s.z = (s.z || 0) - dt) < 0) { s.z = 1.9; P.add({ x: p.x, y: p.y + 1.3, z: p.z, vx: .12, vy: .45, color: 0xffffff, size: .14, size2: .3, life: 1.8, sway: .3, kind: 5, a: .9, fade: .5 }); } } }
      if (me) calm(s, t, down && s.sit > .95 && s.sitT > 2.2, dt);
      // the eyes find animals and people near by
      if ((s.poiT -= dt) < 0) { s.poiT = R(.8, 2.6); s.poi = null; if (Math.random() < .7) { let bd = 9; for (const [o, r] of c.rpos) { if (!c.critter.has(o)) continue; const d = Math.hypot(r.x - p.x, r.z - p.z); if (d < bd && Math.abs(wrap(Math.atan2(r.x - p.x, r.z - p.z) - t.yaw)) < 1.4) { bd = d; s.poi = r; } } } }
      const hy = s.poi && s.still > .6 && !s.g && s.sit < .5 ? clamp(wrap(Math.atan2(s.poi.x - p.x, s.poi.z - p.z) - t.yaw), -1.1, 1.1) : 0; s.hy += (hy - s.hy) * Math.min(1, dt * 4); if (Math.abs(s.hy) > .01) { m.P.head.rotation.y = mix(m.P.head.rotation.y, s.hy * .85, .8); m.upper.rotation.y += s.hy * .15; }
    });
    void wind; void air; void cam;
    return { of, set rising(m) { rising = m; } };
  },
};
