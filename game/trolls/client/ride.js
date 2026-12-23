// Climbing on a troll. Its solid boxes (model.js) are one smooth surface: `field` is the distance to it, its gradient points away from it. The climber is
// a point on that surface, remembered in the space of the part it belongs to, so whatever the troll does carries it along. What makes it feel like holding
// on to something alive (looked up in Shadow of the Colossus and Breath of the Wild):
//   hands and feet   every one has hold of a real spot on the hide and stays there while the body moves on; when it is left too far behind it lets go and
//                    reaches for the next, right hand with left foot, then the others. The body is pulled up a little with every grip
//   weight           the body hangs from its hands like a pendulum: when the troll turns, stomps or shakes, it is flung about and the feet lose their hold
//   the camera       turns along with the troll, follows softly, and comes round to the side one is climbing on
// Two ways to be there. hanging: the stick moves along the surface, jump leaps that way (stick back or released: away from it). standing on shoulders,
// back and head: walk about, jump off, push on at the edge to climb down. Getting on: jump at it, or just walk against it. While it shakes: hold still.
// With the sword: hold the attack button to raise it, let go to drive it in (deep, where the hide glows). In its hand: press anything to wriggle free.
// The player's own movement is off meanwhile (b.ride, game/player/client/movement.js); others see it by avatar.cling and find the holds themselves.
import { THREE } from '../../../client/lib/three.js';
import { rig } from '../../../client/render/models/gestures.js';
import { bodyOf } from '../../player/client/sitting.js';
import { ACT, STAB, WRIGGLE } from '../shared.js';
const HANG = .29, CHEST = .95, GRIP = 1.55, S = Math.sin, C = Math.cos, mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, wrap = a => Math.atan2(S(a), C(a)), V3 = () => new THREE.Vector3();
// the four limbs: side (-1 right, 1 left), height over the chest, distance from the middle; the diagonal ones move together
const LIMBS = [[-1, .66, .29, true], [1, .66, .29, true], [-1, -.6, .15, false], [1, -.6, .15, false]], PAIRS = [[0, 3], [1, 2]];

export default {
  name: 'trollRide', order: 69, deps: ['ecs', 'player', 'net', 'events', 'physics', 'movement', 'rules', 'flight', 'ui', 'sound', 'particles', 'hotbar', 'replica', 'system:trollView', 'system:character', 'system:movement', 'system:combat', 'system:critterView'],
  create({ ecs, player, net, events, physics, movement, rules, flight, ui, sound, particles: P, hotbar, replica, 'system:trollView': trolls, 'system:character': character, 'system:combat': combat, 'system:critterView': crit }) {
    const c = ecs.c, R = rules.player, inv = new THREE.Matrix4(), V = V3(), N = V3(), A = V3(), Q = V3(), UP = new THREE.Vector3(0, 1, 0), t1 = V3(), t2 = V3(), t3 = V3(), go = V3(), at = V3(), others = new Map(); let r = null, wait = 0, push = 0, last = null, first = false; const said = new Set();
    const spend = (b, n) => movement.spend(b, n, .35), hint = (k, text) => { if (!said.has(k)) { said.add(k); ui.say(text); } }, armed = () => hotbar.current()?.kind === 'sword';

    // ---- the surface
    /** boxes of a troll with their inverse matrices for this frame */
    function boxes(v) { if (v.mt === v.T && v.mx === v.x && v.my === v.t && v.mz === v.y && v.mb) return v.mb; v.mt = v.T; v.mx = v.x; v.my = v.t; v.mz = v.y; const seen = new Map(); v.mb = v.b.solids.map(s => { let m = seen.get(s.g); if (!m) seen.set(s.g, m = s.g.matrixWorld.clone().invert()); return { s, m }; }); return v.mb; }
    let part = null;
    /** distance to the troll (negative inside). Corners are rounded and parts flow into each other */
    function field(v, p) {
      const L = boxes(v), k = v.b.size, RD = .14, SM = .16; let d = 9, bd = 9; for (const { s, m } of L) { V.copy(p).applyMatrix4(m); const x = Math.abs(V.x - s.x) - s.w + RD, y = Math.abs(V.y - s.y) - s.h + RD, z = Math.abs(V.z - s.z) - s.d + RD; const o = Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - RD, q = o * k; if (q < bd) { bd = q; part = s.g; } if (d === 9) d = q; else { const h = Math.max(SM - Math.abs(d - q), 0) / SM; d = Math.min(d, q) - h * h * SM * .25; } } return d;
    }
    function normal(v, p, out) { const e = .05, f = (x, y, z) => field(v, A.set(p.x + x, p.y + y, p.z + z)); out.set(f(e, 0, 0) - f(-e, 0, 0), f(0, e, 0) - f(0, -e, 0), f(0, 0, e) - f(0, 0, -e)); if (out.lengthSq() < 1e-9) out.set(0, 1, 0); return out.normalize(); }
    /** onto the surface; leaves N = its normal there */
    function settle(v, p, n = 4) { for (let i = 0; i < n; i++) { const d = field(v, p); normal(v, p, N); if (Math.abs(d) < .004) break; p.addScaledVector(N, -d); } field(v, p); return p; }
    const local = (g, p, out) => out.copy(p).applyMatrix4(inv.copy(g.matrixWorld).invert()), idOf = e => c.net.get(e)?.id ?? 0, body = () => c.body.get(player), hits = p => movement.hits(p);

    // ---- hands and feet. W = who climbs: {v, p: the chest's point on the surface, n: normal there, vel: velocity along it, limbs}
    const climber = v => ({ v, p: V3(), n: new THREE.Vector3(0, 0, 1), vel: V3(), up: V3(), left: V3(), pair: 0, pull: 0, idle: 0, limbs: LIMBS.map(() => ({ g: null, l: V3(), g0: null, l0: V3(), w: V3(), u: 1, d: .2, wait: 0 })) });
    function axes(W) { W.up.copy(UP).addScaledVector(W.n, -W.n.y); if (W.up.lengthSq() < .03) W.up.set(-W.n.x, 0, -W.n.z); if (W.up.lengthSq() < 1e-4) W.up.set(0, 0, 1); W.up.normalize(); W.left.crossVectors(W.n, W.up).normalize(); }
    function want(W, i, out) { const [s, h, w] = LIMBS[i]; return out.copy(W.p).addScaledVector(W.up, h).addScaledVector(W.left, s * w).addScaledVector(W.vel, .13); }
    function reach(W, i, d, wait = 0) { const l = W.limbs[i]; if (l.g) { l.g0 = l.g; l.l0.copy(l.l); } settle(W.v, want(W, i, t3), 3); l.g = part; local(part, t3, l.l); if (!l.g0) { l.g0 = l.g; l.l0.copy(l.l); } l.u = -wait / d; l.d = d; }
    /** moves the limbs on; grip(i) is called for every hand that finds a new hold */
    function limbs(W, dt, grip) {
      axes(W); const sp = W.vel.length(); W.idle = sp > .15 ? 0 : W.idle + dt; W.pull *= Math.exp(-dt * 7); let busy = false;
      for (let i = 0; i < 4; i++) {
        const l = W.limbs[i]; if (!l.g) reach(W, i, .01); const was = l.u; if (l.u < 1) { l.u = Math.min(1, l.u + dt / l.d); busy = busy || l.u < 1; if (l.u >= 1 && was < 1) { W.pull = 1; if (grip) grip(i, l); } }
        l.w.copy(l.l).applyMatrix4(l.g.matrixWorld); const u = clamp(l.u, 0, 1); if (u < 1) { t3.copy(l.l0).applyMatrix4(l.g0.matrixWorld); l.w.lerpVectors(t3, l.w, sm(u)).addScaledVector(W.n, S(u * 3.1416) * (LIMBS[i][3] ? .13 : .09)); }
      }
      if (busy) return; const far = p => Math.max(...PAIRS[p].map(i => want(W, i, t3).distanceTo(W.limbs[i].w))), lim = sp > .15 ? .19 : W.idle > .12 ? .1 : .3, a = W.pair ^ 1, b = far(a) > lim ? a : far(W.pair) > lim * 1.5 ? W.pair : -1; if (b < 0) return;
      W.pair = b; const d = clamp(.3 - sp * .055, .12, .26); reach(W, PAIRS[b][0], d); reach(W, PAIRS[b][1], d, .035);
    }

    // ---- getting on and off
    function attach(v, p, stand) {
      const b = body(), w = c.view.get(player), t = c.transform.get(player); settle(v, p); r = { v, part: null, l: V3(), n: N.clone(), k: stand ? 1 : 0, stand, edge: 0, ph: 0, T: 0, bad: 0, vel: V3(), acc: V3(), q: p.clone(), free: null, sh: 0, W: climber(v), a: 0, av: 0, c: 0, cv: 0, leap: null, want: 0, slip: 0, vault: stand ? .3 : 0, look: 0, stab: null, from: { p: t.pos.clone(), t: 0, d: clamp(.12 + t.pos.distanceTo(p) * .05, .14, .26) }, first: true };
      r.W.p.copy(p); r.W.n.copy(N); axes(r.W); if (!stand) { t1.set(b.vx, b.vy, b.vz); r.av = clamp(t1.dot(r.W.left) * -1.1, -6, 6); r.cv = clamp(1.5 + t1.length() * .55, 0, 6); } keep(p); b.ride = r; b.glide = false; b.stun = 0; first = w.first; w.first = false; b.vx = b.vy = b.vz = 0; b.jumps = 0; b.jumpPrev = true;
      net.send('troll_ride', { id: idOf(v.e), on: true }); sound.play('land', { gap: 100, vol: .5 }); sound.play('step', { mat: v.b.kind === 'rock' ? 'stone' : 'grass', vol: .9, gap: 0 }); tufts(v, p, 7); hint('climb', 'Climb with the stick, jump to leap. When it shakes, hold still. When its hand comes, move!'); if (armed()) hint('stab', 'Hold the attack button to raise the sword, let go to drive it in. Look for the glowing spot!');
    }
    function tufts(v, p, n) { P.burst(n, { x: p.x, y: p.y, z: p.z, color: v.b.top, size: .09, size2: .05, life: .7, g: 7, spin: 4, lit: true }, { p: .22, v: 1.3 }); }
    function keep(p) { r.part = part; local(part, p, r.l); r.n.copy(N); }
    function leave(vx = 0, vy = 0, vz = 0, pause = .4) {
      if (!r) return; const b = body(), w = c.view.get(player), t = c.transform.get(player); r.v.rider = null; r.v.aim = false; if (!r.held) net.send('troll_ride', { id: idOf(r.v.e), on: false }); else ui.set('power', null); b.ride = null; b.cling = 0; b.face = null; w.soft = 0; if (hits(t.pos) && r.free) t.pos.copy(r.free); for (let i = 0; i < 12 && hits(t.pos); i++) t.pos.y += .15;
      b.vx = vx; b.vy = vy; b.vz = vz; b.ground = false; b.jumps = 1; b.baseY = t.pos.y; if (first) w.first = true; first = false; wait = pause; push = 0; combat.S.charge = 0; const m = c.model.get(player); if (m) { m.noFlow = false; m.hand.rotation.x = 0; } r = null;
    }
    const jumpOff = (x, y, z, pause) => { const p = c.transform.get(player).pos; sound.play('swing', { pitch: .75, vol: .5, gap: 0 }); tufts(r.v, p, 5); leave(x, y, z, pause); };
    events.on('teleported', () => { if (r) { r.free = null; leave(); } }); net.on('troll_off', m => { if (r) { const held = r.held; leave(m.vx, m.vy, m.vz, held ? 1.2 : .8); body().stun = held ? .15 : .5; events.emit('shake', held ? .4 : .7); sound.play(held ? 'swing' : 'thud', { gap: 0 }); } }); net.on('faint', () => leave());
    /** in its hand */
    function caught(v) { if (r) leave(); const b = body(), w = c.view.get(player); r = { v, held: true, T: 0, wr: 0, kick: 0, sx: 0, from: { p: c.transform.get(player).pos.clone(), t: 0, d: .16 }, free: null, vel: V3(), a: 0, c: 0, k: 0 }; b.ride = r; b.glide = false; first = w.first; w.first = false; b.vx = b.vy = b.vz = 0; b.jumpPrev = true; combat.S.slam = false; events.emit('shake', .8); sound.play('hitbig', { pitch: .6, gap: 0 }); }
    function wriggle() { r.wr = Math.min(WRIGGLE, r.wr + 1); r.kick = 1; net.send('troll_wriggle', { n: 1 }); sound.play('slide', { gap: 0, pitch: .9 + r.wr * .07, vol: .7 }); const p = c.transform.get(player).pos; P.burst(3, { x: p.x, y: p.y + 1.5, z: p.z, color: 0x8fd3ff, size: .08, life: .4, g: 8, vy: 1.5 }, { p: .2, v: 1.6 }); }
    function held(t, b, i, dt) {
      const v = r.v, D = c.troll.get(v.e); if (v.gone || !D) return leave(0, 2, 0); r.T += dt; r.wr = Math.max(0, r.wr - dt * 1.1); r.kick *= Math.exp(-dt * 7); if (i.jump && !b.jumpPrev) wriggle(); b.jumpPrev = i.jump; const sx = Math.sign(Math.round(i.mx)); if (sx && sx !== r.sx) { r.sx = sx; wriggle(); }
      const h = trolls.hand(v), W = c.view.get(player); at.set(h.x, h.y - 1.02 + r.kick * .06, h.z); const f = r.from; f.t += dt; t.pos.copy(at); if (f.t < f.d) t.pos.lerpVectors(f.p, at, sm(f.t / f.d)); b.ground = true; b.cling = 0; b.wet = false; b.vx = b.vy = b.vz = 0; b.face = Math.atan2(v.x - t.pos.x, v.z - t.pos.z) + S(r.T * 9) * .25 * r.kick; ui.set('power', r.wr / WRIGGLE); W.soft = 1; W.pull = 1.3;
      if (r.camY !== undefined && Math.abs(wrap(W.yaw - r.camY)) > .002) r.look = 0; else r.look = (r.look ?? 9) + dt; if (r.look > .8) { W.yaw += wrap(Math.atan2(t.pos.x - v.x, t.pos.z - v.z) + .45 - W.yaw) * Math.min(1, dt * 4.5); W.pitch += (-.12 - W.pitch) * Math.min(1, dt * 4); } r.camY = W.yaw;   // over its shoulder into the troll's face
    }

    /** not on it: it is solid; and the moment one gets hold of it */
    function near(t, b, i, yaw, dt) {
      const p = t.pos; let pushing = false; for (const v of trolls.all.values()) {
        if (v.gone || Math.hypot(p.x - v.x, p.z - v.z) > 6 || p.y > v.y + 8 || p.y < v.y - 3) continue; const cr = c.critter.get(v.e); if (!cr || cr.state === 8) continue; const s = S(yaw), co = C(yaw), tilt = Math.min(1, Math.hypot(i.mx, i.mz)); let mx = i.mx * co + i.mz * s, mz = -i.mx * s + i.mz * co;
        if (wait <= 0 && !flight.isFlying && !(b.stun > 0) && !b.wet && !combat.S.slam && !combat.S.dodge) {
          // landing on top of it
          if (b.vy < 1 && !b.ground) { at.set(p.x, p.y, p.z); const d = field(v, at); if (d < .2 && d > -.6) { settle(v, at); if (N.y > .55) return attach(v, at, true); } }
          if (!b.tired && (b.stamina ?? 1) > .05) {
            if (tilt < .2 && !b.ground) { mx = b.vx * .2; mz = b.vz * .2; } const l = Math.hypot(mx, mz);
            // in the air and going towards it: the arms reach out for it, the more the faster one comes
            if (!b.ground && l > .2) { const X = mx / l, Z = mz / l; for (const [o, h] of [[0, CHEST], [.45, CHEST + .15], [.85, CHEST + .3], [.45, CHEST - .5]]) { at.set(p.x + X * o, p.y + h, p.z + Z * o); const d = field(v, at); if (d > .5 || d < -.5) continue; normal(v, at, N); if (-(X * N.x + Z * N.z) < .15 && d > .15) continue; settle(v, at); if (N.y > -.6) return attach(v, at, N.y > .7); } }
            // on foot: walking against it is enough (with the sword out one wants to fight: there it takes a jump)
            if (b.ground && tilt > .55 && !armed()) { at.set(p.x, p.y + 1, p.z); const d = field(v, at); if (d < .55) { normal(v, at, N); const f = Math.hypot(N.x, N.z) || 1; if (-(mx * N.x + mz * N.z) / f / tilt > .72) { pushing = true; push += dt; if (push > .2 || b.sprinting) { at.y += .4; settle(v, at); if (N.y > -.6 && at.y > p.y + .5) return attach(v, at, false); } } } }
          }
        }
        if (flight.noclip) continue; for (const h of [.35, 1.2]) { at.set(p.x, p.y + h, p.z); const d = field(v, at) - .3; if (d >= 0) continue; normal(v, at, N); let x = N.x, z = N.z; const l = Math.hypot(x, z); if (l < .15) { x = p.x - v.x; z = p.z - v.z; } const L = Math.hypot(x, z) || 1, m = Math.min(-d, dt * 9); x = x / L * m; z = z / L * m; Q.copy(p); Q.x += x; Q.z += z; if (!hits(Q)) { p.x = Q.x; p.z = Q.z; const w = (b.vx * x + b.vz * z) / (m * m || 1); if (w < 0) { b.vx -= x * w; b.vz -= z * w; } } }
      }
      if (!pushing) push = 0;
    }
    /** a gap or a step in the way (from the back onto the head): is there something to stand on just behind it? */
    function over(v, from) { for (const d of [.3, .55, .8, 1.05]) for (const h of [.5, .1]) { const q = over.at.copy(from).addScaledVector(go, d); q.y += h; settle(v, q); if (N.y > .55 && Math.abs(q.y - from.y) < .95 && Math.hypot(q.x - from.x, q.z - from.z) > .22) return true; } return false; }
    over.at = V3();

    // ---- the sword, driven in from above
    function raise() { if (!r || r.held || r.stab || !armed()) return; r.stab = { t: 0, k: 0, down: false }; }
    function plunge() { const s = r?.stab; if (!s || s.down) return; s.down = true; s.quick = s.k < .45 ? (r.combo = (r.combo || 0) % 3 + 1) : 0; s.t = 0;   // tapped: quick cuts, left, right and a jab; held: driven in with both hands
      sound.play('swing', { pitch: .7 + s.k * .2, gap: 0 }); }
    events.on('attack', k => { if (!r) return; if (r.drive) { if (k === 'press' || k === 'tap') r.hit = true; return; } if (r.held) { if (k === 'press' || k === 'tap' || k === 'down') wriggle(); return; } if (k === 'press' || k === 'down') raise(); else if (k === 'up') plunge(); else if (k === 'tap') { raise(); plunge(); } });
    /** where the blade goes in */
    function point(out) { if (r.stand) { const y = c.transform.get(player).yaw; out.copy(r.W.p); out.x += S(y) * .4; out.z += C(y) * .4; settle(r.v, out, 2); } else out.copy(r.W.p).addScaledVector(r.W.up, .3); return out; }
    function stabbing(dt) {
      const s = r.stab, v = r.v, W = r.W, D = c.troll.get(v.e), spot = trolls.spot(v); point(t3); const close = spot && t3.distanceTo(spot) < .85; v.aim = !!close && armed(); if (!s) { combat.S.charge = 0; return; } s.t += dt;
      if (!s.down) { s.k = Math.min(1, s.t / STAB.raise); combat.S.charge = s.k * .56; if (s.k >= 1 && !s.rung) { s.rung = true; sound.play('ready', { gap: 0 }); } return; } combat.S.charge = 0;
      if (s.t >= .1 && !s.done) {
        s.done = true; const weak = close && D.spot > 0, k = s.k, big = weak && k > .5, col = weak ? [0xffffff, 0xfbff86, 0xf9c22b] : [0xffffff, 0xc7dcd0]; net.send('troll_stab', { id: idOf(v.e), k, spot: weak ? D.spot : 0 }); crit.hit(v.e, big ? .16 : .07); events.emit('landed', v.e, k > .5); r.stop = big ? .1 : .04; events.emit('shake', big ? .7 : .3 + .2 * k); sound.play(k > .5 ? 'hitbig' : 'hit', { gap: 0, pitch: .7 }); if (weak) sound.play('crit', { gap: 0 });
        P.add({ x: t3.x, y: t3.y, z: t3.z, color: 0xffffff, size: big ? 2.4 : 1.1, size2: .1, life: .13, kind: 1, a: 1 }); for (let i = 0; i < (big ? 26 : 9); i++) { const a = Math.random() * 6.283, w = 1 + Math.random() * (big ? 6 : 3); P.add({ x: t3.x, y: t3.y, z: t3.z, vx: N.x * w + S(a) * w * .6, vy: 1 + N.y * w + Math.random() * 2, vz: N.z * w + C(a) * w * .6, color: col[i % col.length], size: .15, size2: .03, life: .5, g: 9 }); } tufts(v, t3, 8);
        if (s.quick && s.quick < 3) { const d = s.quick === 1 ? 1 : -1; for (let i = -7; i <= 7; i++) P.add({ x: t3.x + W.left.x * i * .07 * d + N.x * .08, y: t3.y + W.left.y * i * .07 + W.up.y * i * .03 * d + N.y * .08, z: t3.z + W.left.z * i * .07 * d + N.z * .08, vx: W.left.x * d * 2, vz: W.left.z * d * 2, color: i % 3 ? 0x8ff8e2 : 0xffffff, size: .16 - Math.abs(i) * .012, size2: .02, life: .16 + (i + 7) * .012, kind: 1 }); } if (!s.quick) { r.cv += 2; W.pull = 1; }
      }
      if (s.t > (s.quick ? .27 : .46)) r.stab = null;
    }

    /** on the shoulders of a friend: the stick says where it goes, the sword button lets it strike, jump gets up */
    function driving(t, b, i, yaw, dt) {
      const v = r.v, D = c.troll.get(v.e), W = c.view.get(player); if (v.gone || !D || D.mood !== 2 || flight.isFlying) { r.drive = false; return leave(0, 4, 0); } r.T += dt; v.driven = .2; const s = trolls.seat(v), f = r.from; at.set(s.x, s.y - .72, s.z); f.t += dt; if (f.t < f.d) { t2.copy(at); at.lerpVectors(f.p, t2, sm(f.t / f.d)); at.y += S(sm(f.t / f.d) * 3.1416) * .25; } t.pos.copy(at); r.vel.lerp(t1.copy(at).sub(r.q).divideScalar(Math.max(dt, .004)).clampLength(0, 9), .3); r.q.copy(at);
      if (hits(t.pos)) { r.bad += dt; if (r.bad > .8) return leave(0, 3, 0); } else { r.bad = 0; (r.free ||= V3()).copy(t.pos); } b.ground = true; b.cling = 0; b.wet = false; b.vx = b.vy = b.vz = 0; b.face = v.yaw; movement.recover(b, dt); if (i.jump && !b.jumpPrev) { b.jumpPrev = true; r.drive = false; return jumpOff(S(v.yaw) * 2, 7, C(v.yaw) * 2, .5); } b.jumpPrev = i.jump;
      const sn = S(yaw), co = C(yaw); r.sendT = (r.sendT || 0) - dt; if (r.sendT <= 0 || r.hit) { r.sendT = .12; net.send('troll_steer', { x: i.mx * co + i.mz * sn, z: -i.mx * sn + i.mz * co, run: !!i.sprint || Math.hypot(i.mx, i.mz) > .97, hit: !!r.hit }); r.hit = false; }
      const turn = last === null ? 0 : wrap(v.yaw - last); last = v.yaw; void turn; W.pull = 3.2; W.soft = 1; const l = local(v.b.root, t.pos, t1); v.rider = { x: 0, y: l.y, z: l.z };
    }
    function riding(t, b, i, yaw, dt) {
      const v = r.v, cr = c.critter.get(v.e), D = c.troll.get(v.e), W = r.W, view = c.view.get(player); if (v.gone || !cr || !D) return leave(0, 2, 0); if (flight.isFlying) return leave(); r.T += dt; if (r.stop > 0) { r.stop -= dt; }
      const p = Q.copy(r.l).applyMatrix4(r.part.matrixWorld), idt = 1 / Math.max(dt, .004);
      // how the hold is moved about: its velocity, and from the changes of that the swinging of the body that hangs from it
      t1.copy(p).sub(r.q).multiplyScalar(idt).clampLength(0, 14); if (r.first) { r.vel.copy(t1); r.first = false; } t2.copy(t1).sub(r.vel).multiplyScalar(idt).clampLength(0, 60); r.acc.lerp(t2, 1 - Math.exp(-dt * 22)); r.vel.lerp(t1, 1 - Math.exp(-dt * 26));
      if (cr.state === 8 && v.fall > 1.1) return leave(S(v.yaw + 1.57) * 4, 5, C(v.yaw + 1.57) * 4, 1); settle(v, p); const n = r.n.copy(N); W.p.copy(p); W.n.copy(n); axes(W); const hang = !r.stand, edge = i.jump && !b.jumpPrev; b.jumpPrev = i.jump; if (edge) r.want = .16; else r.want -= dt;
      const roll = clamp(-r.acc.dot(W.left) * .9 + r.vel.dot(W.left) * -1.5, -40, 40), peel = clamp(-r.acc.dot(n) * .9, -30, 34), h = Math.min(dt, .03); r.av += (roll - r.a * 34 - r.av * 4.6) * h; r.a = clamp(r.a + r.av * h, -1.15, 1.15); r.cv += (peel - r.c * 42 - r.cv * 6) * h; r.c = clamp(r.c + r.cv * h, -.04, 1.15); if (r.c <= -.04) r.cv = Math.max(0, r.cv);
      const shaking = D.act === ACT.shake && v.t > .75 && v.t < 2.7, tilt = Math.min(1, Math.hypot(i.mx, i.mz)), s = S(yaw), co = C(yaw), wx = i.mx * co + i.mz * s, wz = -i.mx * s + i.mz * co, slow = r.stab ? .35 : 1;
      if (r.stand && D.mood === 2 && !shaking && tilt < .15 && !r.stab) { r.idle = (r.idle || 0) + dt; const st = trolls.seat(v); if (r.idle > 1.1 && Math.hypot(st.x - p.x, st.z - p.z) < 1.7) { r.drive = true; r.idle = 0; r.from = { p: t.pos.clone(), t: 0, d: .5 }; r.q.copy(t.pos); hint('drive', 'Your friend goes where you point. Sword button: it strikes. Jump: get up'); return; } } else r.idle = 0;
      // where the stick wants to go along the surface
      go.set(0, 0, 0); let sp = 0; if (tilt > .12) {
        if (r.stand) { go.set(wx, 0, wz).addScaledVector(n, -(wx * n.x + wz * n.z)).normalize(); sp = tilt * (i.sprint && !b.tired ? 4 : 2.8) * slow; }
        else { t2.copy(W.left); if (t2.x * co - t2.z * s < -.25) t2.negate(); go.addScaledVector(W.up, -i.mz).addScaledVector(t2, i.mx).normalize(); sp = (i.sprint ? 2.7 : 1.85) * tilt * slow * (.7 + .62 * W.pull); }
      }
      if (shaking) {
        r.sh += dt; if (r.stand && tilt > .3 && r.sh > .3) { sound.play('slide', { gap: 0 }); return leave(n.x * 5 + v.b.size * S(v.yaw) * -4, 6, n.z * 5 - C(v.yaw) * 4, .9); }
        if (hang && tilt > .35 && r.sh > .2 && r.slip <= 0) { r.slip = .4; spend(b, .07); sound.play('slide', { gap: 0, pitch: .8 }); W.limbs[W.pair].u = 1; } sp = 0; spend(b, dt / 7);
      } else r.sh = 0;
      if (b.tired) { sound.play('slide', { gap: 0 }); return leave(n.x * 2.5, 1, n.z * 2.5, 1); }
      // jump: along the surface, or off it
      if (r.want > 0 && !shaking && !r.leap && r.T > .12) {
        r.want = 0; if (r.stand) return jumpOff(go.x * sp + r.vel.x * .7, R.jumpSpeed + Math.max(0, r.vel.y) * .4, go.z * sp + r.vel.z * .7, .35);
        if (tilt > .3 && i.mz < .55) { if (b.stamina > .08) { spend(b, .08); r.leap = { t: -.09, d: .36, dir: go.clone(), up: go.dot(W.up) }; r.stab = null; sound.play('swing', { pitch: .85, vol: .55, gap: 0 }); tufts(v, p, 4); } } else return jumpOff(n.x * 6 + r.vel.x * .5, 6.4, n.z * 6 + r.vel.z * .5, .45);
      }
      let off = 0; const L = r.leap; if (L) {
        const u0 = Math.max(0, L.t / L.d); L.t += dt; const u = clamp(L.t / L.d, 0, 1); if (L.t < 0) off = -.07; go.copy(L.dir).addScaledVector(n, -L.dir.dot(n)).normalize(); sp = 1.45 / L.d * 1.5708 * S((u0 + u) / 2 * 3.1416); if (L.t >= 0) off = S(u * 3.1416) * .34; r.a += (L.dir.dot(W.left) * -.5 * S(u * 3.1416) - r.a) * Math.min(1, dt * 10);
        if (u >= 1) { r.leap = null; for (let j = 0; j < 4; j++) reach(W, j, j < 2 ? .06 : .13); W.pull = 1; r.cv += 2.2; sound.play('land', { gap: 0, vol: .45 }); sound.play('step', { mat: v.b.kind === 'rock' ? 'stone' : 'grass', gap: 0 }); tufts(v, p, 6); events.emit('kick', -.12); }
      } else if (hang) { if (!shaking) spend(b, dt * (sp > 0 ? (i.sprint ? 1 / 13 : 1 / 26) : 1 / 90)); } else if (!shaking) movement.recover(b, dt);
      // the velocity follows the stick quickly, and stops quicker still
      t1.copy(go).multiplyScalar(sp); if (r.slip > 0) { r.slip -= dt; t1.copy(W.up).multiplyScalar(-1.7); } W.vel.addScaledVector(n, -W.vel.dot(n)); W.vel.lerp(t1, L ? 1 : 1 - Math.exp(-dt * (sp > 0 ? 14 : 22))); const real = W.vel.length(), was = at.copy(p);
      if (real > .03) { const steps = Math.ceil(real * dt / .09); for (let k = 0; k < steps; k++) { p.addScaledVector(W.vel, dt / steps); settle(v, p, 3); } }
      if (r.stand) { if (N.y < .5) { if (n.y > .5 && sp > 0) { r.edge += dt; if (over(v, was)) { p.copy(over.at); r.edge = 0; r.from = { p: t.pos.clone(), t: 0, d: .2 }; } else if (r.edge < .3) { p.copy(was); settle(v, p); W.vel.multiplyScalar(.2); } else { r.stand = false; r.edge = 0; r.lower = .4; r.W.limbs.forEach(l => l.g = null); } } else { r.stand = false; r.W.limbs.forEach(l => l.g = null); } } else r.edge = Math.max(0, r.edge - dt * 2); }
      else if (N.y > .66 && !r.leap && (W.vel.y >= -.05 || real < .05)) { r.stand = true; r.vault = .42; sound.play('land', { gap: 100, vol: .4 }); }
      keep(p); r.q.copy(p); r.ph += real * dt; r.vault = Math.max(0, r.vault - dt); r.lower = Math.max(0, (r.lower || 0) - dt); r.rest = !hang || real > .1 || shaking || r.stab || r.leap ? 0 : (r.rest || 0) + dt; r.k = mix(r.k, r.stand ? 1 : 0, 1 - Math.exp(-dt * 11)); const k = r.k; W.p.copy(p); W.n.copy(N);
      // the body: feet on the surface, or hanging in front of it
      const hg = HANG + off - .03 * W.pull; t1.set(mix(p.x + N.x * hg, p.x, k), mix(p.y - CHEST + N.y * hg, p.y, k), mix(p.z + N.z * hg, p.z, k)); const f = r.from; if (f.t < f.d) { f.t += dt; const u = sm(f.t / f.d); t2.copy(t1); t1.lerpVectors(f.p, t2, u); t1.y += S(u * 3.1416) * .12; }
      const q = t2.copy(t1); let up = 0; while (hits(q) && up < 5) { q.y += .12; up++; } if (hits(q)) { r.bad += dt; if (r.free) q.copy(r.free); if (r.bad > .3) return leave(n.x * 3, 2, n.z * 3, .7); } else { r.bad = 0; (r.free ||= V3()).copy(q); if (up && hang && i.mz > .2 && !r.leap) { t.pos.copy(q); leave(0, 0, 0, .5); body().ground = true; return; } }
      t.pos.copy(q); b.cling = r.stand ? 0 : 1; b.ground = true; b.wet = false; b.crouch = false; b.sprinting = r.stand && i.sprint && sp > 3.2; const w = r.stand ? 1 : 0; b.vx = W.vel.x * w; b.vz = W.vel.z * w; b.vy = 0; b.lean = Math.asin(clamp(N.y, -1, 1)); b.hold = shaking ? 1 : 0;
      const turn = last === null ? 0 : wrap(v.yaw - last); last = v.yaw; if (r.stand && sp < .1) t.yaw += turn; if (hang) { b.face = Math.atan2(-N.x, -N.z); if (Math.hypot(N.x, N.z) < .2) b.face = t.yaw; } else if (!b.drive) b.face = null;
      limbs(W, dt, r.stand || r.leap ? null : (j, l) => { if (j > 1) return; sound.play('step', { mat: v.b.kind === 'rock' ? 'stone' : 'grass', vol: .55, pitch: 1.1, gap: 50 }); tufts(v, l.w, 2); }); if (hang && r.sh > .1 && Math.random() < dt * 14) tufts(v, W.limbs[Math.random() * 2 | 0].w, 2);
      stabbing(dt); if (!r) return;
      // the camera: turns along with the troll, and when nobody turns it, comes round to where the climber can be seen
      if (r.camY !== undefined && Math.abs(wrap(view.yaw - r.camY)) > .002) r.look = 0; else r.look += dt; view.yaw += turn * .85; if (hang) { const a = wrap(Math.atan2(N.x, N.z) - view.yaw), hid = Math.abs(a) > 1.5; if (Math.hypot(N.x, N.z) > .3 && r.look > (hid ? .35 : .8) && (hid || tilt > .1) && Math.abs(a) > .25) view.yaw += clamp(a, -1, 1) * dt * (hid ? 2.8 : 1.3); } r.camY = view.yaw; view.pull = 1.5; view.soft = 1;
      const l = local(v.b.root, p, t1); v.rider = { x: l.x, y: l.y, z: l.z };
    }

    // ---- what it looks like. Hands and feet go where the holds are; everything else is weight
    const px = (t, w, F, o) => { const x = w.x - t.pos.x, z = w.z - t.pos.z, s = S(t.yaw), k = C(t.yaw); o[0] = (x * k - z * s) / F; o[1] = (w.y - t.pos.y) / F; o[2] = (x * s + z * k) / F; return o; }, o = [0, 0, 0];
    function follow(e, t) {   // somebody else who climbs: the holds are found here too
      let g = others.get(e), v = null, bd = 1.2; at.set(t.pos.x, t.pos.y + CHEST, t.pos.z); for (const w of trolls.all.values()) { if (w.gone || Math.hypot(w.x - at.x, w.z - at.z) > 6) continue; const d = Math.abs(field(w, at)); if (d < bd) { bd = d; v = w; } } if (!v) { others.delete(e); return null; } if (!g || g.W.v !== v) others.set(e, g = { W: climber(v), a: 0, c: 0, q: at.clone() }); return g;
    }
    character.addPose((e, m, t, b, dt) => {
      const me = e === player, g = me ? r : b.cling ? follow(e, t) : null; let grabbed = me && !!r?.held; if (!me) for (const v of trolls.all.values()) if (v.held && replica.local(v.held) === e) { grabbed = true; const h = trolls.hand(v); m.gripW = (m.gripW || 0) + (1 - (m.gripW || 0)) * Math.min(1, dt * 14); t.pos.lerp(t1.set(h.x, h.y - 1.02, h.z), m.gripW); t.yaw = Math.atan2(v.x - t.pos.x, v.z - t.pos.z); } if (!grabbed) m.gripW = 0;
      const q = rig(m), T = m.time; q.mirror = false;
      const H = m.held_ = mix(m.held_ || 0, grabbed && !m.dead ? 1 : 0, Math.min(1, dt * 14)); if (H > .01) {   // in a fist: both hands on the thumb, legs kicking
        const k = me && r ? r.kick || 0 : .4, f = T * (9 + 8 * k); q.R(-.95 - .3 * k * S(f), .5, -1.1, H); q.L(-.95 + .3 * k * S(f), -.5, -1.1, H); q.legs(-.35 + S(f) * (.35 + .5 * k), .8 + S(f + 1) * .5, -.35 - S(f) * (.35 + .5 * k), .8 - S(f + 1) * .5, H); q.torso((-.12 + .2 * k * S(f * 1.3)) * H, S(f * .8) * (.12 + .4 * k) * H, S(f * .6) * .1 * H); q.head(-.3 * H, S(T * 5) * .25 * H, 0); m.hand.visible = false;
      }
      const w = m.cl_ = mix(m.cl_ || 0, b.cling && !m.dead ? 1 : 0, Math.min(1, dt * 14)), st = me && r && !r.held ? r.stab : null; if (!me && g) { const W = g.W; settle(W.v, W.p.copy(at.set(t.pos.x, t.pos.y + CHEST, t.pos.z))); W.n.copy(N); if (dt > 0) W.vel.lerp(t1.set(b.vx, b.vy, b.vz), Math.min(1, dt * 8)); b.lean = Math.asin(clamp(N.y, -1, 1)); limbs(W, dt); }
      if (w > .01) {
        const lean = clamp((b.lean || 0) * .95, -.6, 1.15), leap = me && r?.leap ? S(clamp(r.leap.t / r.leap.d, 0, 1) * 3.1416) : 0, a = g?.a || 0, pe = Math.max(0, g?.c || 0), shake = b.hold ? 1 : 0, swing = clamp((Math.abs(a) + pe * 1.2 - .16) / .3, 0, 1), tired = clamp(1 - (b.stamina ?? 1) / .25, 0, 1) * (me ? 1 : 0), W = g?.W, sp = W ? W.vel.length() : 0, br = S(T * (2.4 + tired * 5)) * (.02 + .03 * tired);
        m.noFlow = w > .9; const u = m.upper.rotation, h = m.P.head.rotation; m.hips.position.set(0, 0, 0); m.hips.rotation.set(0, 0, 0); u.set(mix(u.x, .1 + br, w), mix(u.y, 0, w), mix(u.z, 0, w)); q.pitch(lean * w, CHEST); q.pitch(pe * w, GRIP); q.roll(a * w, GRIP); q.legs(-.7, 1.2, -.7, 1.2, w);
        if (W) {   // the shoulder of the higher hand comes forward, the hip gives way to the other side
          const dh = clamp((W.limbs[0].w.y - W.limbs[1].w.y) * 1.1, -.5, .5); u.y += dh * .4 * w; u.z += dh * .22 * w; m.hips.position.x -= dh * .07 * w; m.hips.rotation.z -= dh * .1 * w; const B = bodyOf(m, w), F = B.F, foot = 1 - Math.max(swing, leap);
          if (leap > .05) { const d = r.leap; q.R(-2.9, -.1 - d.dir.dot(W.left) * .4, -.1, leap * w); q.L(-2.9, .1 - d.dir.dot(W.left) * .4, -.1, leap * w); q.legs(.35 * leap, .5, -.5, 1.3 * (1 - leap * .4), leap * w); }
          if (swing > .02) { const f = T * 13; q.legs(.15 + S(f) * .4 * swing, .35 + S(f + .8) * .3, .05 - S(f) * .4 * swing, .4 - S(f + .8) * .3, swing * w); }
          // left in peace for a while it lets one arm hang, shakes it out and looks round; then the other
          const rs = me ? r?.rest || 0 : 0, rk = sm((rs - 1.6) / .6) * (1 - swing), ri = Math.floor(rs / 4.2) & 1, rp = (rs % 4.2) / 4.2, one = rk * sm(rp / .12) * (1 - sm((rp - .82) / .15)); if (one > .02) { const f = S(T * 15) * .16 * sm((rp - .15) / .1) * (1 - sm((rp - .4) / .1)); if (ri) q.R(.12 + f, -.28, -.25 + f, one * w); else q.L(.12 + f, .28, -.25 + f, one * w); q.torso(-.1 * one * w, (ri ? -.35 : .35) * one * w, (ri ? .1 : -.1) * one * w); m.hips.rotation.z += (ri ? .07 : -.07) * one * w; }
          const loose = tired * (S(T * 1.7) > .55 ? 1 : 0);   // hardly any strength left: one hand slips and catches hold again
          for (let i = 0; i < 4; i++) { if (i === 0 && st) continue; const arm = LIMBS[i][3], kk = (arm ? 1 - leap : foot) * (i === 1 && loose ? .25 : 1) * (i === (ri ? 0 : 1) ? 1 - one : 1); if (kk < .02) continue; t1.copy(W.limbs[i].w).addScaledVector(W.n, .035); if (i === 1 && loose) t1.y -= .25; px(t, t1, F, o); const X = bodyOf(m, w * kk); if (arm) X.hand(i ? m.P.armL : m.P.armR, o[0], o[1], o[2]); else X.foot(i === 3 ? m.P.legL : m.P.legR, o[0], o[1], o[2]); }
          // looks where it goes; hides its face when it is shaken; looks about while it rests
          const vu = W.vel.dot(W.up) / 2, vl = W.vel.dot(W.left) / 2; h.x = mix(h.x, shake ? .35 : -.3 - .35 * clamp(vu, -.9, 1) - lean * .4, w); h.y = mix(h.y, shake ? .2 : one > .1 ? (ri ? -.9 : .9) * one + S(T * .9) * .25 : sp > .2 ? clamp(vl, -1, 1) * .9 : S(T * .6) * .5 * (1 - tired), w); h.z = mix(h.z, S(T * 38) * .05 * shake, w); if (tired > .3 && Math.random() < dt * 5) P.add({ x: t.pos.x, y: t.pos.y + 1.75, z: t.pos.z, vx: (Math.random() - .5) * 1.5, vy: 1.4, vz: (Math.random() - .5) * 1.5, color: 0x8fd3ff, size: .08, size2: .04, life: .5, g: 8 });
        }
        if (!st) m.hand.visible = false; if (w < .9) m.noFlow = false;
      } else if (me && m.wasCl) { m.noFlow = false; } m.wasCl = w > .01;
      const dk = m.dr_ = mix(m.dr_ || 0, me && r?.drive ? 1 : 0, Math.min(1, dt * 9)); if (dk > .01) {   // on its shoulders: legs either side of the neck, hands in its hair, swaying with every step
        const wv = S(T * 2.2) * .03 + clamp(r?.vel?.y || 0, -2, 2) * .05; q.legs(-1.15, 1.1, -1.15, 1.1, dk); m.P.legR.rotation.z = -.55 * dk; m.P.legL.rotation.z = .55 * dk; q.R(-.95 + wv, .12, -.55, dk); q.L(-.95 - wv, -.12, -.55, dk); q.torso((.16 + wv) * dk, S(T * 1.1) * .08 * dk, S(T * 1.7) * .04 * dk); q.head(-.1 * dk, S(T * .7) * .25 * dk);
      }
      if (me && r && !r.held && !r.drive && r.k > .3) {   // standing on something that moves: knees soft, arms out, down on all fours while it shakes
        const sway = clamp(Math.hypot(r.acc.x, r.acc.z) / 26 + r.vel.length() * .1, 0, 1), k = r.k, go = r.va = mix(r.va || 0, r.vault > 0 ? sm(r.vault / .3) : b.hold ? 1 : 0, Math.min(1, dt * 16)), z = r.sw_ = mix(r.sw_ || 0, sway, Math.min(1, dt * 5)); if (z > .02 && !st && go < .9) { const a = clamp(r.a, -.5, .5); q.crouch(.28 * z * k, .7 * z * k * (m.sp < .4 ? 1 : 0)); q.R(-.3 - a * .8, -.95 + a * .7, -.35, z * .85 * k); q.L(-.3 + a * .8, .95 + a * .7, -.35, z * .85 * k); q.torso(.08 * z * k, 0, -a * .55 * k); q.head(0, 0, a * .3 * k); }
        if (go > .02) { q.crouch(.85 * go, go); q.torso(.62 * go); q.head(-.45 * go); const F = bodyOf(m, 1).F; for (const s of [-1, 1]) { const y = t.yaw; t1.copy(r.W.p); t1.x += S(y) * .42 + C(y) * .24 * s; t1.z += C(y) * .42 - S(y) * .24 * s; settle(r.v, t1, 2); px(t, t1, F, o); bodyOf(m, go).hand(s < 0 ? m.P.armR : m.P.armL, o[0], o[1], o[2]); } }
      }
      if (st) {   // the sword: up over the head with all one has, then down with the whole weight
        const u = st.down ? 1 - sm(st.t / .1) : sm(st.t / .3), k = st.down && st.t > .28 ? 1 - sm((st.t - .28) / .14) : 1, dn = 1 - u; if (st.down && st.quick) {   // quick ones: the blade draws across, one way and back, then a short jab
        const n = st.quick, a = sm(st.t / .13), z = 1 - sm((st.t - .17) / .1), d = n === 1 ? 1 : -1; m.hand.visible = true; m.noFlow = true; const h = r.stand ? 0 : 1; if (n === 3) { q.R(mix(-.4, -1.35 - .5 * h, a), -.05, mix(-1.9, -.1, a), z); m.hand.rotation.x = mix(1.1, .25, a) * z; q.torso(.2 * a * z, mix(-.4, .35, a) * z); } else { q.R(-1.15 - .55 * h, mix(-1.15, .85, d > 0 ? a : 1 - a), mix(-.7, -.12, S(a * 3.14)), z); m.hand.rotation.x = .35 * z; q.torso(.24 * z * (1 - h), mix(-.6, .6, d > 0 ? a : 1 - a) * z * (1 - .5 * h)); } if (r.stand) { q.crouch(.42 * z, z); q.L(.5, .7, -.7, z); } } else { m.hand.visible = true; m.noFlow = true; m.hand.rotation.x = 2.75 * k; if (r.stand) { q.both(mix(-.75, -2.75, u), .32, mix(-.35, -.75, u), k); q.torso((.55 * dn - .28 * u) * k); q.head((-.25 * dn + .1 * u) * k); q.crouch((st.down ? .62 * dn : .2 * u) * k, k); } else { q.R(mix(-1.5, -2.9, u), -.35 * u, mix(-.5, -.9, u), k); q.torso(-.16 * u * k, -.4 * u * k); }
        if (!st.down && st.k >= 1) { m.upper.rotation.z += S(T * 40) * .02; if (Math.random() < dt * 20) P.add({ x: t.pos.x + (Math.random() - .5) * .4, y: t.pos.y + 2.2, z: t.pos.z + (Math.random() - .5) * .4, vy: .8, color: 0xfbff86, size: .12, size2: .02, life: .35, kind: 1 }); }
        } } else if (me && m.stabbed) m.hand.rotation.x = 0; if (me) m.stabbed = !!st;
    });
    return {
      get riding() { return r; }, field, normal, leave, attach,
      update(dt) {
        const t = c.transform.get(player), b = body(), i = b.stun > 0 ? { mx: 0, mz: 0 } : c.intent.get(player), view = c.view.get(player), yaw = view.yaw; wait -= dt; let mine = null; for (const v of trolls.all.values()) if (v.held && replica.local(v.held) === player) mine = v;
        if (mine && !(r && r.held)) { if (!r || !r.held) caught(mine); } else if (!mine && r && r.held && r.T > .5) leave(0, 3, 0); if (r && r.held) held(t, b, i, dt); else if (r && r.drive) driving(t, b, i, yaw, dt); else if (r) riding(t, b, i, yaw, dt); else { last = null; near(t, b, i, yaw, dt); } if (!r) view.soft = 0;
        let close = null; if (!r) for (const v of trolls.all.values()) if (!v.gone && Math.hypot(v.x - t.pos.x, v.z - t.pos.z) < 9) close = close ? [...close, v] : [v]; view.solid = close ? q => { for (const v of close) if (Math.hypot(v.x - q.x, v.z - q.z) < 4 && field(v, q) < .3) return true; return false; } : null;
      },
    };
  },
};
