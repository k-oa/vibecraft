// What a player's body does on its own (every player on screen): swimming, flying, jumping, falling and landing, skidding to a halt, leaning on
// walls, catching the balance on an edge, flinching, and what one does while waiting: stretching, scratching, looking about, shivering in the
// cold, fanning in the heat, sprinting, being out of breath, covering the head in the rain, sitting down and dozing off. This file decides WHEN; how it looks is a clip each
// (client/anim/clips): a.add(name, seconds, { k: how much }). Splashes and wind streaks belong to it too.
import { GESTURES, SIT_LEVEL, SIT_LEDGE } from '../../../client/anim/clips/gestures.js';
import { sm, mix } from '../../../client/anim/pose.js';
import { ledge } from './sitting.js';
import { SIT } from './emote.js';
import { THREE } from '../../../client/lib/three.js';
import { cellId } from '../../../shared/world/coords.js';
import { smooth, wrapAngle as wrap } from '../../../shared/util/math.js';
const S = Math.sin, C = Math.cos, TAU = 6.2832, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), pick = l => l[Math.floor(Math.random() * l.length)], R = (a, b) => a + Math.random() * (b - a);

export default {
  name: 'life', order: 69.5, deps: ['ecs', 'player', 'events', 'flight', 'movement', 'physics', 'terrain', 'particles', 'splashes', 'decals', 'sound', 'renderer', 'wind', 'system:character', 'cellStates', 'world', 'registry', 'sky', 'lighting', 'system:weather'],
  create({ ecs, player, events, flight, movement, physics, terrain, particles: P, splashes, decals, sound, renderer, wind, 'system:character': character, cellStates, world, registry, sky, lighting, 'system:weather': weather }) {
    const c = ecs.c, cam = renderer.cam, all = new WeakMap(), air = { x: 0, y: 0, z: 0 };
    const of = m => { let s = all.get(m); if (!s) all.set(m, s = { swim: 0, fly: 0, pit: 0, stroke: 0, hs: 0, vs: 0, still: 0, next: R(2, 3.5), n: 0, seat: null, sitT: 0, g: null, gT: 0, sit: 0, doze: 0, skid: 0, wall: 0, edge: 0, edgeT: 0, fall: 0, hard: 0, hp: 10, flinch: 9, rx: 0, rz: 0, lx: 0, lean: 0, surf: 0, last: null, hand: 0, up: 0, down: 0, poi: null, poiT: 0, hy: 0 }); return s; };
    /** height of the water surface over somebody (or null) */
    function surface(p) { let y = Math.floor(p.y + .4), h = movement.waterHeight(Math.floor(p.x), y, Math.floor(p.z)); if (!h) { h = movement.waterHeight(Math.floor(p.x), --y, Math.floor(p.z)); if (!h) return null; } while (h >= 1 && y < p.y + 40) { const n = movement.waterHeight(Math.floor(p.x), y + 1, Math.floor(p.z)); if (!n) break; h = n; y++; } return y + h; }
    const HANDS = { sword: ['edge', 'twirl'], bow: ['pluck'], wrench: ['tinker'], apple: ['toss'], baked_apple: ['toss'], throw: ['toss'], block: ['toss'] }, FREE = new Set(['edge', 'toss', 'pluck', 'tinker', 'twirl', 'stretch', 'shakeoff']);
    // somebody waved at the player (goblins, trolls): one waves back a moment later
    events.on('waved', e => { const m = c.model.get(player), r = c.rpos.get(e); if (!m || !r) return; const s = of(m); if (s.still > .4 && !(s.backT > 0) && !s.hiT) { s.hiT = .55; s.hi = r; s.backT = 25; } });
    let act = 9; for (const ev of ['use', 'release', 'attack', 'dig', 'tool', 'jolt']) events.on(ev, () => { act = 0; });
    events.on('flash', (col, a) => { if (col[0] > .85 && col[1] < .2 && a > .2) { const m = c.model.get(player); if (m) of(m).flinch = 0; } });

    events.on('release', () => { const m = c.model.get(player); if (m) of(m).rel = .42; });
    events.on('placing', (it, at) => { const m = c.model.get(player); if (at && m) { const s = of(m); s.put = 1e-4; s.putY = clamp((at.y + .5 - c.transform.get(player).pos.y - 1.2) * .5, -.9, .9); m.swing = 0; const b = c.body.get(player), p = c.transform.get(player).pos; if (b.face == null && c.view.get(player).cur > .8 && Math.hypot(at.x + .5 - p.x, at.z + .5 - p.z) > .6) b.face = s.face = Math.atan2(at.x + .5 - p.x, at.z + .5 - p.z); } });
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
      if (on && !s.calmOn && v.first && c.emote.get(player)?.id !== SIT) { v.first = false; s.wasFirst = true; } s.calmOn = on; if (!on && s.wasFirst) { s.wasFirst = false; v.first = true; } if (!v.calm) { s.vy = null; s.T = 0; return; }
      if (s.vy !== null && (Math.abs(wrap(v.yaw - s.vy)) > 1e-4 || Math.abs(v.pitch - s.vp2) > 1e-4)) s.held = 7; s.held = Math.max(0, (s.held || 0) - dt);
      if (on && !s.held && !v.first) {   // (never while one looks through the eyes: a view that moves by itself makes people sick)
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
    function fidget(e, a, m, s, t, b, dt) {
      if (s.g === 'toss' && s.gT > .3) for (const x of [.49, 1.06, 1.34, 1.91, 2.19, 2.76]) if (s.gT < x && s.gT + dt >= x) sound.play(x === 1.06 || x === 1.91 || x === 2.76 ? 'clapp' : 'dodge', { x: t.pos.x, y: t.pos.y + 1, z: t.pos.z, vol: .16, pitch: 1.3, gap: 60 }); if (s.g === 'pluck') [.7, 1.25, 1.8].forEach((x, i) => { if (s.gT < x && s.gT + dt >= x) sound.play('pluck', { x: t.pos.x, y: t.pos.y + 1, z: t.pos.z, vol: .5, pitch: [1, 1.26, 1.5][i], gap: 60 }); }); if (s.g === 'tinker' && s.gT < .5 && s.gT + dt >= .5) sound.play('ratchet', { x: t.pos.x, y: t.pos.y + 1, z: t.pos.z, vol: .4 }); if (s.g === 'edge' && s.gT < 2.5 && s.gT + dt >= 2.5) { sound.play('ready', { x: t.pos.x, y: t.pos.y + 1, z: t.pos.z, vol: .35, pitch: 1.4 }); const h = m.hand.getWorldPosition(V0); P.add({ x: h.x + S(t.yaw) * .45, y: h.y + .75, z: h.z + C(t.yaw) * .45, color: 0xffffff, size: .05, size2: .3, life: .3, kind: 1 }); }
      if (s.g === 'shakeoff' && s.gT > .12 && s.gT < 1.05 && Math.random() < dt * 60) { const w = R(0, TAU), r = .3; splashes.drops(2, { x: t.pos.x + C(w) * r, y: t.pos.y + R(.5, 1.7), z: t.pos.z + S(w) * r, vx: C(w) * 3, vz: S(w) * 3, vy: 1.5, size: .07, surface: t.pos.y }, { p: .1, v: .6 }); }
      if (s.g) { const G = GESTURES[s.g], d = G.loop ? 5 : G.dur; s.gT += dt; if (s.gT > d + .1) { s.last = s.g; s.g = null; s.n = (s.n || 0) + 1; s.next = s.n >= 3 ? 2 : R(3.6, 5.4); } else a.add(s.g, G.loop ? s.gT % G.dur : s.gT, { id: 'fidget', mirror: !!m.item && !FREE.has(s.g) }); if (s.g === 'sneeze' && s.gT > .95 && s.gT - dt <= .95) { sound.play('sneeze', { x: t.pos.x, y: t.pos.y + 1.4, z: t.pos.z, f: 360, vol: .6 }); P.burst(8, { x: t.pos.x + S(t.yaw) * .4, y: t.pos.y + 1.4, z: t.pos.z + C(t.yaw) * .4, vx: S(t.yaw) * 4, vz: C(t.yaw) * 4, color: [0xffffff, 0xbfe9ff], size: .05, life: .4, g: 6 }, { p: .05, v: 1 }); } return; }
      if ((s.next -= dt) < 0 && s.sit < .01 && s.n < 3) { s.g = choose(e, m, s, t, b); s.gT = 0; }
    }
    // ---- sprinting: dust under every step and the air rushing by
    function sprint(m, s, b, p, t, dt, me) {
      const n = Math.floor(m.phase / 3.1416 + .1); if (n !== s.step) { s.step = n; if (b.ground && s.run > .5) for (let i = 0; i < 4; i++) P.add({ x: p.x - S(t.yaw) * .3 + R(-.15, .15), y: p.y + .06, z: p.z - C(t.yaw) * .3 + R(-.15, .15), vx: -b.vx * .14 + R(-.5, .5), vy: R(.5, 1.3), vz: -b.vz * .14 + R(-.5, .5), color: 0xd8ccb8, size: .12, size2: .42, life: .5, drag: 2, kind: 2, a: .45, lit: true }); }
      if (s.run > .7 && Math.random() < dt * 22) { const f = me && c.view.get(player).cur < .8 ? 3.2 : .3, o = R(.5, f > 1 ? 2.2 : 1) * (Math.random() < .5 ? -1 : 1), h = R(.3, 2.1); P.add({ x: p.x + C(t.yaw) * o + S(t.yaw) * f, y: p.y + h, z: p.z - S(t.yaw) * o + C(t.yaw) * f, vx: -b.vx * .25, vz: -b.vz * .25, color: 0xffffff, size: .06, size2: .02, life: .3, a: .55 }); }
    }
    // ---- out of breath: trips over its own feet, then stands bent over with the hands on the knees, the back heaving; or drags itself along
    function exhausted(a, s, p, t, sp, dt) {
      const T = s.tiredT, go = smooth(.25, 1, sp); s.puff = (s.puff || 0) + dt * (3.4 + 1.6 * Math.max(0, 1 - T / 5)); const u = s.puff / TAU * 1.6; a.add('tired.stand', u, { k: s.tire * (1 - go) }).add('tired.walk', u, { k: s.tire * go }); if (T < .7) a.add('tired.trip', T, { k: s.tire });
      const beat = Math.floor((s.puff + 1.2) / TAU); if (beat !== s.beat) { s.beat = beat; const x = p.x + S(t.yaw) * .55, z = p.z + C(t.yaw) * .55, y = p.y + (go < .5 ? 1.15 : 1.45); sound.play('pant', { x, y, z, vol: .7, gap: 200 }); for (let i = 0; i < 3; i++) P.add({ x, y, z, vx: S(t.yaw) * R(.4, .9), vy: R(.05, .3), vz: C(t.yaw) * R(.4, .9), color: 0xffffff, size: .1, size2: .36, life: .7, kind: 2, a: .45, drag: 1.5 }); }
      if (Math.random() < dt * 7) P.add({ x: p.x + S(t.yaw) * .35 + R(-.25, .25), y: p.y + 1.5, z: p.z + C(t.yaw) * .35 + R(-.25, .25), vx: R(-.6, .6), vy: R(.6, 1.6), vz: R(-.6, .6), color: 0x8fd3ff, size: .08, size2: .05, life: .6, g: 9, floor: true });
    }
    character.direct((e, m, t, b, dt, a) => {
      if (m.goblin || m.mime || c.studio.has(e) || !(e === player || c.player.has(e)) || c.climb.has(e) || m.dead || b.cling) return;
      const s = of(m), me = e === player, p = t.pos, seat = c.emote.get(e)?.id === SIT, em = c.emote.has(e) && !seat, sp = Math.hypot(m.wx ?? b.vx, m.wz ?? b.vz), to = (n, v, r) => { s[n] = (s[n] || 0) + (v - (s[n] || 0)) * Math.min(1, dt * r); return s[n]; }, T = m.time, item = !!m.item;
      if (me) { act += dt; b.fly = flight.isFlying; } else b.wet = movement.isWet(p); to('hs', sp, 6); to('vs', b.vy, 6);
      const sf = b.wet ? surface(p) : null, depth = sf === null ? 0 : sf - p.y; s.surf = sf; const deep = b.wet && !b.fly && (depth > 1.05 && !b.ground || depth > 1.6); to('under', depth > 2.05 ? 1 : 0, 5); to('swim', deep ? 1 : 0, 6); to('fly', b.fly ? 1 : 0, 5);
      // body angle: along the way it moves; banking into turns
      const speed = Math.hypot(s.hs, s.vs), along = Math.atan2(s.hs, s.vs), yr = wrap(t.yaw - (s.yaw ?? t.yaw)) / Math.max(dt, .001); s.yaw = t.yaw; to('lean', clamp(-yr * (b.fly ? .28 : .16), -.75, .75) * smooth(1, 6, s.hs), 4);
      to('pit', b.fly ? smooth(2, 9, s.hs) * clamp(along, .25, 2.5) * .93 : deep ? smooth(.35, 1.5, s.hs) * (s.under > .5 ? clamp(along, .1, 2.7) : 1.36) + .1 : 0, b.fly ? 4.5 : 4);
      if (s.swim > .01) {
        const was = s.stroke, go = smooth(.35, 1.5, s.hs), k = s.swim, A = { pitch: s.pit, lean: s.lean, item }; s.stroke += dt * (2.2 + s.hs * 1.55) * (s.under > .5 ? .9 : 1); m.busy = Math.max(m.busy, k);
        a.add('swim.tread', T, { k, a: A }); if (go > .01) { a.add('swim.crawl', s.stroke / Math.PI, { k: k * go * (1 - s.under), a: A }); a.add('swim.under', s.stroke / TAU / .3 * .55, { k: k * go * s.under, a: { ...A, dive: smooth(1, 2.1, Math.abs(s.vs)) } }); }
        // a hand goes in: a splash; feet churn
        if (s.under < .4 && s.hs > .8 && sf !== null) { const n = Math.floor(s.stroke / 3.1416); if (n !== Math.floor(was / 3.1416)) { const sd = n & 1 ? 1 : -1, fx = S(t.yaw), fz = C(t.yaw), x = p.x + fx * 1.15 + fz * .3 * sd, z = p.z + fz * 1.15 - fx * .3 * sd; splashes.crown(x, sf, z, .1, .26, .24, .32); splashes.drops(6, { x, y: sf + .02, z, vx: b.vx * .4, vz: b.vz * .4, vy: 1.8, size: .07 }, { p: .1, v: .8 }); decals.add({ x, y: sf + .014, z, size: .2, size2: 1.1, life: .8, a: .55, kind: 1 }); sound.play('swim', { x, y: sf, z, vol: .5, pitch: R(.9, 1.2), gap: 120 }); } if (Math.random() < dt * 9) { const x = p.x - S(t.yaw) * .75 + R(-.2, .2), z = p.z - C(t.yaw) * .75 + R(-.2, .2); splashes.crown(x, sf, z, .08, .2, .16, .28); splashes.drops(3, { x, y: sf, z, vy: 1.9, size: .07 }, { p: .1, v: .6 }); } }
        else if (s.under > .6 && Math.random() < dt * (1 + s.hs)) P.add({ x: p.x + S(t.yaw) * .7, y: p.y + 1, z: p.z + C(t.yaw) * .7, vx: R(-.2, .2), vy: 1.2, vz: R(-.2, .2), color: 0xd8f6ff, size: .06, size2: .12, life: 1.4, sway: .3, kind: 2, a: .6 });
      }
      if (s.fly > .01) {
        const go = smooth(2, 9, s.hs), A = { pitch: s.pit, lean: s.lean, rise: clamp(s.vs / 9, -1, 1) }; m.busy = Math.max(m.busy, s.fly); a.add('fly.hover', T, { k: s.fly, a: A }).add('fly.fast', T, { k: s.fly * go, a: A });
        const v = Math.hypot(b.vx, b.vy, b.vz); if (v > 7 && (me ? c.view.get(player).cur > .8 : true) && Math.random() < dt * v * 2.2) { const o = R(-.7, .7), h = R(.2, 1.8); P.add({ x: p.x + C(t.yaw) * o + b.vx * .08, y: p.y + h, z: p.z - S(t.yaw) * o + b.vz * .08, vx: -b.vx * .15, vy: -b.vy * .15, vz: -b.vz * .15, color: 0xffffff, size: .07, size2: .02, life: .35, a: .6 }); }
      }
      const land = s.swim < .3 && s.fly < .3 && !b.glide && !em;
      // jumping up and coming down. On the spot the knees come up; out of a run it is a leap, and which leg leads is settled at the take-off
      const up = land && !b.ground; if (!up) s.aT = 0; else if (!(s.aT > 0)) { s.jr = smooth(2.2, 4.4, m.sp); s.js = b.sprinting || s.run > .5 ? 1 : 0; s.jump = C(m.phase) > 0 ? 1 : -1; } if (up) s.aT += dt; to('airK', up ? 1 : 0, up ? 16 : 14); if (s.airK > .02) a.add('jump', T % TAU, { k: s.airK, a: { vy: b.vy, run: s.jr || 0, lead: s.jump || 1, far: s.js, item } });
      to('fall', land && !b.ground && b.vy < -11 ? smooth(-11, -17, b.vy) : 0, 6); if (s.fall > .01) { a.add('fall', T, { k: s.fall }); if (Math.random() < dt * 26 * s.fall) P.add({ x: p.x + R(-.5, .5), y: p.y + R(1, 2.2), z: p.z + R(-.5, .5), vy: 3, color: 0xffffff, size: .05, size2: .16, life: .25, a: .5 }); }
      if (m.fallV < -10 && b.ground === false) s.hv = m.fallV; if (b.ground && s.hv) { s.hard = clamp((-s.hv - 9) / 9, 0, 1) * (land ? 1 : 0); s.hv = 0; s.hardT = 0; } s.hard = Math.max(0, s.hard - dt * 1.7); if ((s.hardT = (s.hardT ?? 9) + dt) < .9 && s.hard > .01) a.add('land.hard', s.hardT, { k: sm(s.hard * 1.4) });
      to('run', b.sprinting && land && sp > 3 ? 1 : 0, 9); if (s.run > .02) { a.add('sprint', 0, { k: s.run }); sprint(m, s, b, p, t, dt * s.run, me); }
      if (b.tired && !s.wasTired) { s.tiredT = 0; sound.play('slide', { x: p.x, y: p.y, z: p.z, vol: .8, gap: 100 }); } if (!b.tired && s.wasTired && sp < .15 && !item) { s.g = 'wipe'; s.gT = 0; s.still = .6; } s.wasTired = b.tired; s.tiredT = (s.tiredT || 0) + dt;
      to('tire', b.tired && land && b.ground ? 1 : 0, b.tired ? 8 : 4); if (s.tire > .02) exhausted(a, s, p, t, sp, dt);
      // stopping short: heels in, leaning back; dust
      const stop = land && b.ground && m.sp - sp > 1.3 && m.sp > 3 ? 1 : 0; to('skid', stop, stop ? 16 : 5); if (s.skid > .02) { a.add('skid', 0, { k: s.skid }); if (stop && Math.random() < dt * 40) P.add({ x: p.x + S(t.yaw) * .3 + R(-.2, .2), y: p.y + .06, z: p.z + C(t.yaw) * .3 + R(-.2, .2), vx: S(t.yaw) * 1.5, vy: .6, vz: C(t.yaw) * 1.5, color: 0xd8ccb8, size: .14, size2: .45, life: .45, kind: 2, a: .4, lit: true }); }
      // turning round at speed: the outer foot is planted, the body drops into the turn
      const way = Math.atan2(m.wx ?? b.vx, m.wz ?? b.vz), vd = sp > 1.2 ? Math.abs(wrap(way - t.yaw)) : 0; if (land && b.ground && vd > 1.7 && b.face == null && m.sp > 1.6 && !(s.pv > 0) && !item) { s.pv = 1; s.pd = wrap(way - t.yaw) > 0 ? 1 : -1; for (let i = 0; i < 6; i++) P.add({ x: p.x + R(-.2, .2), y: p.y + .06, z: p.z + R(-.2, .2), vx: -b.vx * .3 + R(-.6, .6), vy: R(.3, 1), vz: -b.vz * .3 + R(-.6, .6), color: 0xd8ccb8, size: .12, size2: .4, life: .4, drag: 2, kind: 2, a: .4, lit: true }); }
      if (s.pv > 0) { a.add('pivot', (1 - s.pv) * .36, { a: { d: s.pd } }); s.pv = Math.max(0, s.pv - dt * 2.8); }
      if (me) {
        const i = c.intent.get(player), push = Math.hypot(i.mx, i.mz);
        const wall = land && b.ground && push > .55 && sp < .5 && !(b.stun > 0) && !m.swing ? 1 : 0; s.wallT = wall ? (s.wallT || 0) + dt : 0; to('wall', s.wallT > .25 ? 1 : 0, 8); if (s.wall > .02) a.add('push.wall', T, { k: s.wall });   // running into a wall: hands on it, feet keep trying
        const edge = land && b.ground && push < .1 && sp < .3 && ![.1, .3, .6, .9].some(h => physics.solidAt(p.x, p.y - h, p.z)); if (edge && !s.on) s.edgeT = 1.5; s.on = edge; s.edgeT = edge ? Math.max(0, s.edgeT - dt) : 0; to('edge', s.edgeT > 0 ? 1 : 0, s.on ? 9 : 34); if (s.edge > .02) a.add('teeter', T, { k: s.edge });   // toes over an edge
        if ((s.flinch += dt) < .5) a.add('flinch', s.flinch, { mirror: item }); const hp = c.vitals.get(player)?.hp ?? 10; if (hp <= 3 && land && b.ground && sp < 1) a.add('hurt.weak', T);
      }
      // aiming, as the others (and the camera on its way to the eye) see it; letting go; putting a block down
      const dr = c.drawing.get(e), it = item && !m.item.userData.sword; to('aim', dr ? 1 : 0, dr ? 12 : 7); if (dr) { s.pull = clamp(dr.t / .9, 0, 1); s.bow = m.pose < -1.2; if (it) a.add(s.bow ? 'aim.bow' : 'aim.throw', dr.t, { id: 'aim', a: { pull: s.pull, pitch: c.view.get(e)?.pitch || 0, hold: dr.t } }); }
      if (s.rel > 0) { a.add(s.bow ? 'loose.bow' : 'loose.throw', .42 - s.rel); s.rel -= dt; }
      if (s.put > 0) { a.add('place', s.put, { a: { y: s.putY } }); s.put += dt; m.swing = 0; a.stop('use'); const u = s.put; if (m.item) m.item.scale.setScalar(m.item.userData.s0 ?? (m.item.userData.s0 = m.item.scale.x)).multiplyScalar(u < .05 ? 1 : Math.max(.01, 1 - Math.pow(1 - clamp((u - .14) / .2, 0, 1), 3) + .18 * S(clamp((u - .14) / .2, 0, 1) * 3.1416))); if (u > .36) { s.put = 0; if (s.face != null && b.face === s.face) b.face = null; s.face = null; } }
      // ---- nothing to do
      const fight = m.swing > 0 || a.on.has('blow'), quiet = land && b.ground && !b.wet && sp < .15 && m.sp < .3 && !fight && b.face == null && !(b.stun > 0) && !b.crouch && !b.tired && !m.shiver && !deathsRise(e) && (!me || (act > 1.5 && Math.hypot(c.intent.get(player).mx, c.intent.get(player).mz) < .1 && !c.mining.has(player) && !c.drawing.has(player))) && s.edge < .1; s.still = quiet ? s.still + dt : 0; if (!quiet) { s.g = null; s.n = 0; s.next = Math.max(s.next, 2); }
      // reactions: shaking the water off like a dog, warming the hands at a fire, waving back
      s.backT = (s.backT || 0) - dt; if (b.wet) s.inW = (s.inW || 0) + dt; else if (s.inW > 0 && b.ground) { if (s.still > .55 && s.inW > 1.2 && !s.g) { s.g = 'shakeoff'; s.gT = 0; s.inW = 0; sound.play('shake', { x: p.x, y: p.y + 1, z: p.z, vol: .7 }); } else if (s.still > .6) s.inW = 0; }
      if (quiet && s.hiT > 0 && (s.hiT -= dt) <= 0) { s.g = 'wave'; s.gT = 0; s.hiT = 0; b.face = null; if (me) s.turnTo = Math.atan2(s.hi.x - p.x, s.hi.z - p.z); } if (!quiet) { s.hiT = 0; s.turnTo = null; } if (s.turnTo != null) { t.yaw += wrap(s.turnTo - t.yaw) * Math.min(1, dt * 7); if (s.g !== 'wave') s.turnTo = null; }
      if (quiet && (s.hotT = (s.hotT || 0) - dt) < 0) { s.hotT = 1.2; s.hot = hearth(p); } const warm = quiet && s.hot && s.still > 1.2 && !s.g && s.sit < .01 && (c.vitals.get(e)?.felt ?? 18) < 34;
      if (warm) { s.n = 0; s.next = Math.max(s.next, 1); t.yaw += wrap(Math.atan2(s.hot.x - p.x, s.hot.z - p.z) - t.yaw) * Math.min(1, dt * 3); a.add('warm', T, { mirror: true }); }
      const w = clamp(s.still * 1.5, 0, 1) * (1 - s.sit); if (w > .01) a.add('idle.weight', T, { k: w });
      const down = quiet && (seat || s.n >= 3 && (s.next < 0 || s.sit > 0)) && !s.g; if (quiet && !down && s.sit < .01 && !warm) fidget(e, a, m, s, t, b, dt);
      // sitting down: after three fidgets, or when asked to (emote wheel). Near a ledge one turns to it and lets the legs dangle. The way of sitting changes now and then
      if (down && !s.seat) { s.seat = { on: ledge(physics, p, t.yaw), clip: null, left: 0 }; s.sitT = 0; if (me && !s.seat.on) s.seat.face = vista(t).yaw - Math.PI; } if (!down && s.sit < .01) s.seat = null;
      s.sit = clamp(s.sit + (down ? dt * 1.25 : -dt * 3.2), 0, 1); if (down) s.sitT += dt; const doze = sm((s.sitT - (seat ? 75 : 45)) / 5) * (down ? 1 : 0);
      if (down) {
        const q = s.seat, L = q.on ? SIT_LEDGE : SIT_LEVEL, face = q.on ? q.on.yaw : q.face; if ((q.left -= dt) < 0) { q.clip = pick(L.filter(n => n !== q.clip)); q.left = R(15, 28); } if (doze > .5 && !q.on) q.clip = 'sit.hug'; if (me && face !== undefined && s.sit < 1) t.yaw += wrap(face - t.yaw) * Math.min(1, dt * 6);
        a.add(q.clip, T, { id: q.clip, a: { doze, rim: q.on ? q.on.d / (m.dims.size / 12 * 1.8 / 32) : 0 } }); if (doze > .8) { m.asleep = .1; if ((s.z = (s.z || 0) - dt) < 0) { s.z = 1.9; P.add({ x: p.x, y: p.y + 1.3, z: p.z, vx: .12, vy: .45, color: 0xffffff, size: .14, size2: .3, life: 1.8, sway: .3, kind: 5, a: .9, fade: .5 }); } }
      }
      if (me) c.view.get(player).low = sm(s.sit) * m.dims.eye * .34;
      if (me) calm(s, t, down && s.sit > .95 && s.sitT > 2.2, dt);
      // the eyes find animals and people near by
      if ((s.poiT -= dt) < 0) { s.poiT = R(.8, 2.6); s.poi = null; if (Math.random() < .7) { let bd = 9; for (const [o, r] of c.rpos) { if (!c.critter.has(o)) continue; const d = Math.hypot(r.x - p.x, r.z - p.z); if (d < bd && Math.abs(wrap(Math.atan2(r.x - p.x, r.z - p.z) - t.yaw)) < 1.4) { bd = d; s.poi = r; } } } }
      to('hy', s.poi && s.still > .6 && !s.g && s.sit < .5 ? clamp(wrap(Math.atan2(s.poi.x - p.x, s.poi.z - p.z) - t.yaw), -1.1, 1.1) : 0, 4); if (Math.abs(s.hy) > .01) a.add('gaze', 0, { id: 'poi', a: { y: s.hy * .7, body: .2 } });
    });
    void wind; void air; void cam;
    return { of, set rising(m) { rising = m; } };
  },
};
