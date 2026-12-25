// The mind of a succubus (server). Modes:
//   arrive   haze, she unfolds out of it (nothing can hurt her yet)
//   idle     nobody to hunt: she strolls, stretches, looks at her nails
//   hunt     keeps some steps away, round and round, like a cat with a mouse: plays, washes, laughs. A kiss when the way is free, claws for who comes close, now and then a leap or the smoke
//   smoke    melts into rose smoke, steps out of it behind him, whispers (that is the warning: about a second), claws
//   leap     one beat of the wings up onto something high (a roof, a tree) or just up; `perch`: a look round; `glide`: down at him on open wings. She sinks all the time: this is no flying
//   lure     a kiss has met somebody: he walks to her (component `charm`), she calls him with a finger and comes to meet him
//   drain    holds him, the wings round both. His life goes into her; what is left of it is how much colour he has
//   sated, leave    she has had one, or the sun comes: laughs, haze, gone
// Her victims are players, goblins and mimes: `T` = { e, s (a player's session) or m (an animal) }. While one is charmed or drained his own mind is off (m.charmed; players: client.js).
// What frees: any harm that reaches her (not from the one she holds), fire on either of them, lightning near by. What she took goes back when she dies.
import { ST } from '../critters/server.js';
import { makeWalker, GOBLIN } from '../trolls/path.js';
import { ACTS, A, KISS_AT, CLAW_AT, LEAP_AT, LURE, LURE_SPEED, DRAIN, KISS, CLAW, HOLDS, STYLES, HUMANS } from './shared.js';
import { OUTFITS } from './outfits.js';
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

const succubi = {
  name: 'succubi', order: 57.7, deps: ['ecs', 'entities', 'events', 'sessions', 'world', 'registry', 'physics', 'commands', 'terrain', 'system:critters', 'system:players', 'system:survival', 'system:time', 'system:fire', 'system:goblins', 'system:mimes', 'system:matter'],
  create({ ecs, entities, events, sessions, world, registry, physics, commands, terrain, 'system:critters': crit, 'system:players': players, 'system:survival': survival, 'system:time': time, 'system:fire': fire, 'system:goblins': goblins }) {
    const c = ecs.c, mind = new Map(), kisses = new Map(), rnd = (a, b) => a + Math.random() * (b - a), chance = p => Math.random() < p, pick = l => l[Math.floor(Math.random() * l.length)], dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z), walker = makeWalker({ world, physics, registry }, GOBLIN);
    const night = () => { if (!time.cycle) return false; const u = time.t / time.cycle; return u > .3 && u < .7; }, fx = (n, p, id = 0) => sessions.broadcast('succubus_fx', { fx: n, x: p.x, y: p.y, z: p.z, id }), at = e => c.pos.get(e);
    let now = 0, searches = 0, dark = false;
    // ---- her victims
    const alive = T => !!T && (T.s ? [...sessions].includes(T.s) && survival.on && !survival.busy(T.s) && !c.abilities.get(T.e)?.fly && !c.abilities.get(T.e)?.god : crit.all.has(T.e) && T.m.hp > 0 && !T.m.dead && !T.m.proof && !(T.m.lift !== undefined));
    const chest = T => { const p = at(T.e); return { x: p.x, y: p.y + (T.s ? 1.2 : T.m.k.h * .65), z: p.z }; }, head = p => ({ x: p.x, y: p.y + 1.5, z: p.z });
    /** everybody a succubus could want: { e, s, m } */
    function* people() { for (const s of sessions) if (at(s.e)) yield { e: s.e, s }; for (const [e, m] of crit.all) if (HUMANS.has(m.k.name)) yield { e, m }; }
    const free = T => alive(T) && !c.charm.has(T.e), clear = (p, q) => { const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z), n = Math.ceil(d / .4); for (let i = 1; i < n; i++) if (physics.pointSolid(p.x + (q.x - p.x) * i / n, p.y + (q.y - p.y) * i / n, p.z + (q.z - p.z) * i / n)) return false; return !crit.cover?.(p, q); };
    function prey(u, p) { let best = null, bs = 1e9; for (const T of people()) { if (!free(T)) continue; const q = at(T.e), d = dist(p, q); if (d > (T.s ? 30 : 22) || Math.abs(q.y - p.y) > 12) continue; const w = d * (T.s ? .75 : 1) + (u.prey?.e === T.e ? -5 : 0); if (w < bs) { bs = w; best = T; } } return best; }
    /** how much life is left, 0..1 */
    const left = T => T.s ? T.s.v.hp / 10 : T.m.hp / (T.m.k.hp || 10);
    function charm(u, T, k) { const g = Math.round((1 - left(T)) * 100), C = c.charm.get(T.e); if (C) { C.k = k; C.by = u.e + 1; C.grey = g; } else c.charm.set(T.e, { by: u.e + 1, k, grey: g }); if (T.m) { T.m.charmed = true; if (k === 1) events.emit('charmed', T.e); } }
    /** he is himself again */
    function letGo(u) { const T = u.v; u.v = null; if (!T) return; if (c.charm.has(T.e)) c.charm.delete(T.e); if (T.m) { T.m.charmed = false; T.m.sp = 0; T.m.look = undefined; if (T.m.hp > 0 && crit.all.has(T.e) && T.m.k.name === 'goblin') goblins.bonds.rally(T.e, u.e); } }
    ecs.onRemove('critter', e => { for (const u of mind.values()) if (u.v && u.v.e === e) { u.v = null; if (u.mode === 'lure' || u.mode === 'drain') go(u, 'hunt'); } });
    events.on('leave', s => { for (const u of mind.values()) { if (u.v?.s === s) { u.v = null; go(u, 'hunt'); } if (u.prey?.s === s) u.prey = null; u.took.delete(s); } });
    // ---- her body
    function adopt(e, look = Math.floor(Math.random() * 0xffffffff)) {
      const m = crit.all.get(e); m.own = m.sure = true; m.proof = true; c.succubus.set(e, { look: look >>> 0, act: 0, n: 0, who: 0, style: 0 }); const u = { style: 0, hold: HOLDS.face, smokeT: rnd(5, 10), e, m, mode: 'arrive', t: 0, act: 0, at: 0, kissT: rnd(1, 2.4), clawT: 0, leapT: rnd(4, 9), side: chance(.5) ? 1 : -1, ring: 0, took: new Map(), v: null, prey: null, idle: 0, home: { ...at(e) }, spent: 0 }; mind.set(e, u); act(u, A.arrive); return u;
    }
    ecs.onRemove('succubus', e => { const u = mind.get(e); if (u) letGo(u); mind.delete(e); });
    const D = u => c.succubus.get(u.e);
    function act(u, a, who = 0) { const d = D(u); if (!d) return; if (u.act === a && !ACTS[a][1]) { if (d.who !== who) d.who = who; return; } u.act = a; u.at = 0; u.done = false; d.act = a; d.who = who; d.n = d.n + 1 & 255; }
    function go(u, mode) { if (u.mode === 'gone') return; if (['lure', 'drain'].includes(u.mode) && !['lure', 'drain'].includes(mode)) letGo(u); u.mode = mode; u.t = 0; u.m.look = undefined; u.nav = null; if (!['leap', 'glide'].includes(mode)) u.m.lift = undefined; if (['hunt', 'idle'].includes(mode)) act(u, 0); }
    const face = (u, q) => { const p = at(u.e); u.m.yaw = Math.atan2(q.x - p.x, q.z - p.z); u.m.look = undefined; }, still = u => { u.m.sp = 0; c.critter.get(u.e).state = ST.idle; };
    function leave(u) { if (u.mode === 'leave' || u.mode === 'gone') return; go(u, 'leave'); u.m.proof = true; still(u); act(u, A.leave); }
    /** walks to t; true when there (or when there is no way) */
    function walk(u, p, t, sp, dt, near) {
      const m = u.m, cr = c.critter.get(u.e), d = dist(p, t); if (d < near) { still(u); return true; } let N = u.nav; if (N) N.t -= dt;
      if (!N || N.t <= 0 && m.was) { if (walker.straight(p, { x: t.x, y: t.y ?? p.y, z: t.z })) N = u.nav = { t: .3, pts: [] }; else if (searches < 1) { searches++; const f = walker.find(p, { x: t.x, y: t.y ?? p.y, z: t.z }, Math.max(near, 1), 700); N = u.nav = { t: 1.3, pts: f ? f.pts : [], i: 1, none: !f || !f.pts.length }; } else if (!N) return false; }
      if (N.none) { still(u); u.lost = true; return true; } u.lost = false; let q = t; if (N.pts.length) { while (N.i < N.pts.length && dist(p, N.pts[N.i]) < .45) N.i++; q = N.pts[N.i] || t; } m.yaw = Math.atan2(q.x - p.x, q.z - p.z); m.sp = sp; cr.state = sp > 3 ? ST.hunt : ST.move; return false;
    }
    // ---- what happens to her
    events.on('critterHurt', (e, by, opt) => {
      const u = mind.get(e); if (!u || u.mode === 'gone') return; const held = u.v; if (held && by && held.s === by) { u.m.stun = 0; return; } if (held || u.mode === 'lure') { u.freed = now; go(u, 'hunt'); u.kissT = rnd(4.5, 7); }
      if (['glide', 'leap', 'perch', 'smoke'].includes(u.mode)) { u.m.proof = false; go(u, 'hunt'); } if (u.act && u.mode !== 'leave' && u.mode !== 'arrive') act(u, 0); if (by) { u.prey = { e: by.e, s: by }; u.stick = 12; } u.kissT = Math.max(u.kissT, .9); if (opt?.kind === 'fire') u.leapT = Math.min(u.leapT, .3);
    });
    events.on('critterDied', (e, k, p, by) => { const u = mind.get(e); if (!u) return; letGo(u); u.m.lift = undefined; u.mode = 'gone'; act(u, A.fall); u.m.dead = 1.35; for (const [s, n] of u.took) if ([...sessions].includes(s)) { survival.heal(s, n); fx(5, p, s.e); } if (by && !u.took.has(by)) { survival.heal(by, 2); fx(5, p, by.e); } });
    events.on('critterShocked', e => { for (const u of mind.values()) if (u.e === e || u.v?.e === e) free1(u); });
    events.on('lightning', (x, y, z) => { for (const u of mind.values()) { const p = at(u.e); if (u.v && p && Math.hypot(p.x - x, p.z - z) < 7) free1(u); } });
    events.on('jolted', s => { for (const u of mind.values()) if (u.v?.s === s) free1(u); }); events.on('burns', e => { for (const u of mind.values()) if (u.v?.e === e) free1(u); });
    events.on('fainted', s => { for (const u of mind.values()) if (u.v?.s === s && !u.killing) go(u, 'hunt'); });
    events.on('soothe', (p, r, by) => { for (const u of mind.values()) { const q = at(u.e); if (q && dist(p, q) < r && !['arrive', 'leave', 'gone', 'drain', 'sated'].includes(u.mode)) { u.calm = 3; void by; if (u.mode !== 'sit') { go(u, 'sit'); } } } });
    const free1 = u => { if (!u.v) return; go(u, 'hunt'); crit.stun(u.e, 1.1); u.kissT = rnd(4, 7); };
    // ---- the kiss: straight on, in a line; the first person it meets, a wall ends it
    function blow(u, p) { const T = u.prey, y = u.m.yaw, m = { x: p.x + Math.sin(y) * .6, y: p.y + 1.45, z: p.z + Math.cos(y) * .6 }, q = T && at(T.e) ? chest(T) : { x: m.x + Math.sin(y), y: m.y, z: m.z + Math.cos(y) }, d = Math.hypot(q.x - m.x, q.y - m.y, q.z - m.z) || 1, e = entities.spawn('blown_kiss', m, { components: { kiss: { by: u.e + 1 }, transient: {} } }); c.vel.set(e, { x: (q.x - m.x) / d * KISS.speed, y: (q.y - m.y) / d * KISS.speed, z: (q.z - m.z) / d * KISS.speed }); kisses.set(e, { u, far: 0 }); }
    function kissing(dt) {
      for (const [e, K] of kisses) {
        const p = at(e), v = c.vel.get(e); if (!p || !v) { kisses.delete(e); continue; } let end = K.far > KISS.far || !mind.has(K.u.e), hit = null; const n = 3;
        for (let i = 0; i < n && !end && !hit; i++) {
          const o = { x: p.x, y: p.y, z: p.z }; p.x += v.x * dt / n; p.y += v.y * dt / n; p.z += v.z * dt / n; if (physics.pointSolid(p.x, p.y, p.z) || crit.cover?.(o, p)) { end = true; break; }
          for (const T of people()) { if (!free(T)) continue; const q = at(T.e), h = T.s ? 1.8 : T.m.k.h, w = (T.s ? .3 : T.m.k.w) + KISS.r * .6; if (Math.hypot(q.x - p.x, q.z - p.z) < w && p.y > q.y - .2 && p.y < q.y + h + .25) { hit = T; break; } }
        }
        K.far += KISS.speed * dt; if (hit && hit.s && (hit.s.dodgeT || 0) > 0) { events.emit('perfectDodge', hit.s, K.u.e); K.u.kissT = 5; end = true; hit = null; }
        if (hit) { fx(1, p, hit.e); const u = K.u; if (['hunt', 'idle', 'perch'].includes(u.mode) || u.mode === 'lure' && !u.v) { go(u, 'lure'); u.v = hit; u.prey = hit; charm(u, hit, 1); act(u, A.beckon, hit.e + 1); if (hit.s) hit.s.say('Your feet walk to her by themselves'); } } else if (end) fx(2, p);
        if (hit || end) { kisses.delete(e); entities.remove(e); }
      }
    }
    // ---- the claws: before her. pounce = out of the air: that throws him off his feet
    function claw(u, p, pounce) {
      for (const T of [...people()]) { if (!alive(T) || c.charm.has(T.e)) continue; const q = at(T.e), d = dist(p, q); if (d > CLAW || Math.abs(q.y - p.y) > 1.5 || d > .5 && Math.abs(wrap(Math.atan2(q.x - p.x, q.z - p.z) - u.m.yaw)) > 1.2 || !clear(head(p), chest(T))) continue; const k = 1 / (d || 1), f = pounce ? 3.6 : 2.4;
        if (T.s) { if ((T.s.dodgeT || 0) > 0) { events.emit('perfectDodge', T.s, u.e); continue; } if (T.s.whirl > 0) continue; players.push(T.s, (q.x - p.x) * k * f, pounce ? 3.2 : 1.8, (q.z - p.z) * k * f); survival.hurt(T.s, 2, 10); } else crit.hurt(T.e, 6, p, { kb: 4, up: pounce ? 3 : 2, stun: pounce ? 1.2 : .5, kind: 'claw', src: u.e }); if (pounce) fx(4, q, T.e); }
      fx(3, { x: p.x, y: p.y, z: p.z }, u.e);
    }
    // ---- the rose smoke: gone here, there behind him
    const facing = T => T.s ? c.avatar.get(T.e).yaw : c.critter.get(T.e).yaw;
    function nook(T) { const q = at(T.e), y0 = facing(T) + Math.PI; for (const a of [0, .5, -.5, 1, -1, 1.5, -1.5]) { const x = q.x + Math.sin(y0 + a) * 1.35, z = q.z + Math.cos(y0 + a) * 1.35, y = floorAt(x, q.y + 1.2, z, 4); if (y === null || Math.abs(y - q.y) > 1.3 || physics.overlaps(x - .3, y + .05, z - .3, x + .3, y + 1.85, z + .3)) continue; if (clear({ x, y: y + 1.5, z }, chest(T))) return { x, y, z }; } return null; }
    function vanish(u) { if (!nook(u.prey)) return false; go(u, 'smoke'); still(u); u.m.proof = true; u.gone = false; act(u, A.fade); return true; }
    function smoking(u, p) {
      const T = u.prey, q = T && at(T.e); still(u);
      if (!u.gone) { if (u.t < ACTS[A.fade][1]) return; const n = q && free(T) && nook(T); u.gone = true; u.m.proof = false; u.t = 0; if (!n) { go(u, 'hunt'); return; } Object.assign(p, n); const v = c.vel.get(u.e); v.x = v.y = v.z = 0; face(u, q); c.critter.get(u.e).yaw = u.m.yaw; act(u, A.step, T.e + 1); fx(6, q, T.e); if (T.s) T.s.say('A whisper, right behind you'); return; }
      if (!q || !free(T)) { go(u, 'hunt'); return; } if (u.at < .8) face(u, q); if (u.t > ACTS[A.step][1]) { go(u, 'hunt'); u.clawT = 0; if (dist(p, q) < CLAW + .8) swipe(u, q); }
    }
    // ---- up and down again
    const floorAt = (x, y, z, down) => { for (let i = 0, h = Math.floor(y); i < down; i++, h--) if (physics.solidCell(Math.floor(x), h, Math.floor(z))) return h + 1; return null; };
    /** something high near by from where he can be seen: {x, y, z} */
    function height(p, q) { let best = null, bs = 0; for (let i = 0; i < 70; i++) { const a = rnd(0, 6.283), r = rnd(2.5, 9), x = Math.floor(p.x + Math.cos(a) * r) + .5, z = Math.floor(p.z + Math.sin(a) * r) + .5, y = floorAt(x, p.y + 8.4, z, 7); if (y === null || y < p.y + 2.2 || physics.overlaps(x - .3, y + .05, z - .3, x + .3, y + 1.9, z + .3) || physics.overlaps(p.x - .3, p.y + 2, p.z - .3, p.x + .3, y + 1.6, p.z + .3)) continue; const d = dist({ x, z }, q); if (d < 2.5 || d > 15) continue; const s = 3 + (y - p.y) * .5 - Math.abs(d - 7) * .3; if (s > bs) { bs = s; best = { x, y, z }; } } return best; }
    function spring(u, p, q) { const to = height(p, q); go(u, 'leap'); u.to = to; face(u, to || q); act(u, A.leap); still(u); u.up = false; }
    function leaping(u, p, cr, dt) {
      const m = u.m, v = c.vel.get(u.e), q = u.prey && at(u.prey.e); if (!u.up) { still(u); if (u.t < LEAP_AT) return; u.up = true; const h = u.to ? u.to.y - p.y + 1 : 4.6; v.y = Math.sqrt(40 * h); m.was = false; u.sail = v.y / 20; const T = u.sail + Math.sqrt(2 / 20), d = u.to ? dist(p, u.to) : 2.5; m.sp = Math.min(11, d / T); u.t = LEAP_AT; }
      cr.state = ST.hunt; if (u.to) { m.yaw = Math.atan2(u.to.x - p.x, u.to.z - p.z); if (dist(p, u.to) < .35) m.sp = 0; if (m.was && u.t > LEAP_AT + .35) { still(u); if (Math.abs(p.y - u.to.y) < .8) { go(u, 'perch'); act(u, A.perch); u.wait = rnd(1, 2.2); if (q) face(u, q); } else go(u, 'hunt'); return; } if (u.t > 3.6) go(u, 'hunt'); return; }
      if (v.y < 1) { if (q && alive(u.prey)) glide(u); else go(u, 'hunt'); }
    }
    function glide(u) { go(u, 'glide'); u.m.lift = -1.5; act(u, A.glide, u.prey ? u.prey.e + 1 : 0); }
    function gliding(u, p, cr, dt) {
      const m = u.m, q = u.prey && alive(u.prey) && at(u.prey.e); if (!q || u.t > 6 || m.was && u.t > .3) { go(u, 'hunt'); return; } const d = dist(p, q), dy = p.y - q.y, want = Math.atan2(q.x - p.x, q.z - p.z); m.yaw += wrap(want - m.yaw) * Math.min(1, dt * 2.6); cr.state = ST.hunt; m.sp = Math.min(8.5, 4 + u.t * 4); const T = d / 7.5, sink = Math.max(1.1, Math.min(4.2, dy / Math.max(.35, T)));
      m.lift = -sink; if (d < 4.2) { act(u, A.dive); m.lift = -Math.max(sink, 5); } if (d < 1.9 && dy < 1.6) { go(u, 'hunt'); swipe(u, q, true); }
    }
    function swipe(u, q, pounce = false) { face(u, q); still(u); act(u, A.claw); u.clawT = rnd(2.4, 4); u.pounce = pounce; }
    // ---- hunting
    function hunt(u, p, cr, dt) {
      const m = u.m; u.kissT -= dt; u.clawT -= dt; u.leapT -= dt; u.smokeT -= dt; u.stick = (u.stick || 0) - dt; const T = u.prey;
      if (u.act === A.kiss || u.act === A.claw) { still(u); const q = T && at(T.e); if (q && u.at < (u.act === A.kiss ? KISS_AT - .08 : .2)) face(u, q); if (!u.done && u.at >= (u.act === A.kiss ? KISS_AT : CLAW_AT)) { u.done = true; if (u.act === A.kiss) blow(u, p); else claw(u, p, u.pounce); } if (u.at >= ACTS[u.act][1]) act(u, 0); return; }
      if (!T || !free(T) || u.stick <= 0) { const N = prey(u, p); u.prey = N; u.stick = rnd(3, 6); if (!N) { go(u, 'idle'); u.idle = rnd(.5, 2); return; } return; }
      const q = at(T.e), d = dist(p, q), dy = q.y - p.y, seen = clear(head(p), chest(T)); if (d > 34) { u.prey = null; return; }
      if (u.act) { still(u); face(u, q); if (u.at >= ACTS[u.act][1] || d < 3 && u.at > .4) act(u, 0); return; }   /* playing about */
      if (d < CLAW - .3 && Math.abs(dy) < 1.4 && u.clawT <= 0 && seen) return swipe(u, q); if (seen && d > 3.4 && d < 13 && Math.abs(dy) < 7 && u.kissT <= 0) { still(u); face(u, q); act(u, A.kiss, T.e + 1); u.kissT = rnd(5, 8.5); return; }
      if (u.smokeT <= 0 && m.was && d > 3 && d < 15 && !fire.burns(u.e)) { u.smokeT = rnd(9, 16); if (vanish(u)) return; } if (u.leapT <= 0 && m.was && d > 4 && d < 17 && fire1(u) !== 2) { u.leapT = rnd(8, 15); return spring(u, p, q); }
      // round him at some steps' distance, looking at him; closer again and again
      if (d > 11 || !seen) { m.look = undefined; if (walk(u, p, q, Math.min(m.k.run, 2.6 + (d - 8) * .4), dt, 2.6) && u.lost && u.leapT > 1) u.leapT = 1; return; }
      if ((u.ringT = (u.ringT || 0) - dt) < 0) { u.ringT = rnd(1.4, 3.2); if (chance(.35)) u.side = -u.side; u.R = u.clawT < .6 && chance(.45) ? 1.7 : rnd(5, 8); u.lazy = chance(.25); if (d > 5.5 && u.kissT > 1.5 && chance(.3)) { u.kissT = Math.max(u.kissT, 2.5); act(u, pick([A.tease, A.laugh, A.tease, A.stretch])); still(u); return; } } if (u.lazy && d > 5) { still(u); face(u, q); return; }
      const a = Math.atan2(p.x - q.x, p.z - q.z) + u.side * (u.R < 3 ? .1 : .5), t = { x: q.x + Math.sin(a) * u.R, y: q.y, z: q.z + Math.cos(a) * u.R }; if (!walker.straight(p, t)) { u.side = -u.side; u.ringT = Math.min(u.ringT, .5); if (d > 4) walk(u, p, q, 3, dt, 3); else still(u); return; }
      m.yaw = Math.atan2(t.x - p.x, t.z - p.z); m.sp = u.R < 3 ? 4.4 : 2.1; cr.state = ST.hunt; m.look = Math.atan2(q.x - p.x, q.z - p.z);
    }
    const fire1 = u => fire.burns(u.e) ? 2 : 0;
    function idle(u, p, cr, dt) {
      if ((u.scan = (u.scan || 0) - dt) < 0) { u.scan = .5; const T = prey(u, p); if (T) { u.prey = T; u.stick = rnd(5, 9); go(u, 'hunt'); return; } }
      if (u.act) { still(u); if (u.at >= ACTS[u.act][1]) act(u, 0); return; } if (u.stroll) { if (walk(u, p, u.stroll, u.m.k.speed, dt, .5)) { u.stroll = null; u.idle = rnd(.5, 1.6); } return; } still(u);
      if ((u.idle -= dt) > 0) return; u.idle = rnd(1, 3); if (chance(.55)) act(u, pick([A.preen, A.stretch, A.tease, A.laugh])); else { const a = rnd(0, 6.283), r = rnd(3, 8), b = dist(p, u.home) > 18 ? u.home : { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }; u.stroll = { x: b.x, z: b.z }; }
    }
    // ---- he comes, and she drinks
    function luring(u, p, cr, dt) {
      const T = u.v; if (!alive(T)) { go(u, 'hunt'); return; } const q = at(T.e), d = dist(p, q); face(u, q); act(u, A.beckon, T.e + 1); charm(u, T, 1);
      if (T.m) { const m = T.m, k = c.critter.get(T.e); m.yaw = Math.atan2(p.x - q.x, p.z - q.z); m.look = undefined; if (d > .6 && !(m.stun > 0)) { m.sp = LURE_SPEED; k.state = ST.move; } else { m.sp = 0; k.state = ST.idle; } }
      if (d < 1.15 && Math.abs(p.y - q.y) < 1.1) { go(u, 'drain'); charm(u, T, 2); act(u, u.hold.act, T.e + 1); still(u); u.pulse = 0; if (T.m) goblins.bonds.rally(T.e, u.e); if (T.s) T.s.v.calm = 0; return; } if (u.t > LURE) { u.kissT = rnd(4, 7); go(u, 'hunt'); return; }
      if (u.t > .7 && d > 1.05 && walker.straight(p, q)) { u.m.sp = d > 5 ? 2.2 : 1.3; cr.state = ST.move; } else still(u);
    }
    function draining(u, p, cr, dt) {
      const T = u.v; if (!alive(T) && !(T && T.s && T.s.v.out > 0)) { go(u, 'hunt'); return; } const q = at(T.e), d = dist(p, q) || .01; if (d > 2.4 || Math.abs(p.y - q.y) > 1.6 || fire.burns(u.e) || fire.burns(T.e)) { free1(u); return; } still(u); face(u, q); act(u, u.hold.act, T.e + 1); const CLOSE = u.hold.near, back = u.hold.back ? Math.PI : 0;
      // close to him, both on their feet
      const k = Math.min(1, dt * 7), x = q.x + (p.x - q.x) / d * CLOSE, z = q.z + (p.z - q.z) / d * CLOSE; if (!physics.overlaps(x - .28, p.y + .1, z - .28, x + .28, p.y + 1.7, z + .28)) { p.x += (x - p.x) * k; p.z += (z - p.z) * k; } if (T.m) { T.m.sp = 0; T.m.yaw = Math.atan2(p.x - q.x, p.z - q.z) + back; c.critter.get(T.e).state = ST.idle; }
      if (u.t < .45) return; let end = false;
      if (T.s) { if ((u.pulse += dt) >= DRAIN / 10) { u.pulse = 0; u.took.set(T.s, (u.took.get(T.s) || 0) + 1); u.killing = true; survival.hurt(T.s, 1, 9); u.killing = false; end = T.s.v.out > 0; } } else { const m = T.m, n = (m.k.hp || 10) / DRAIN * dt; m.hp -= n; c.critter.get(T.e).hp = Math.max(1, Math.round(m.hp / (m.k.hp || 10) * 100)); if (m.hp <= 0) { m.hp = .01; m.charmed = false; end = true; } }
      u.m.hp = Math.min(u.m.k.hp, u.m.hp + dt * 2.5); cr.hp = Math.round(u.m.hp / u.m.k.hp * 100); charm(u, T, 2);
      if (end) { const e = T.e; u.v = null; if (T.m) { c.charm.get(e).grey = 100; c.charm.get(e).k = 3; crit.hurt(e, 99, null, { kind: 'drain' }); } else c.charm.delete(e); u.mode = 'sated'; u.t = 0; act(u, A.laugh); }
    }
    // ---- when she comes. Once a night the dice say whether, and at what hour, for each player; never two at once
    const taken = p => { for (const u of mind.values()) if (dist(at(u.e), p) < 140) return true; return false; };
    function ground(x, y, z) { const h = floorAt(x, y + 7, z, 18); if (h === null || physics.overlaps(x - .4, h + .05, z - .4, x + .4, h + 2, z + .4) || world.id(Math.floor(x), h, Math.floor(z)) && registry.def(world.id(Math.floor(x), h, Math.floor(z)))?.liquid) return null; return h; }
    function come(s) {
      const p = sessions.pos(s); if (terrain.under && terrain.under(p.x, p.y, p.z) || taken(p) || terrain.biome && terrain.biome(Math.floor(p.x), Math.floor(p.z))?.nogoblins) return false; const spots = [p]; for (const T of people()) if (T.m && dist(at(T.e), p) < 46) spots.push(at(T.e), at(T.e)); const o = pick(spots);
      for (let i = 0; i < 24; i++) { const a = rnd(0, 6.283), r = o === p ? rnd(13, 21) : rnd(8, 15), x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r; if (!world.isLoaded(Math.floor(x), Math.floor(z)) || dist({ x, z }, p) < 11) continue; const y = ground(x, o.y, z); if (y === null) continue; spawn(x, y, z, Math.atan2(p.x - x, p.z - z)); return true; } return false;
    }
    function spawn(x, y, z, yaw, look) { const e = crit.add('succubus', x, y, z); if (e === null || e === undefined) return null; const u = adopt(e, look); u.m.yaw = yaw; c.critter.get(e).yaw = yaw; return u; }
    function hours(dt) {
      const n = night(); if (n && !dark) for (const s of sessions) s.lust = chance(.5) ? rnd(15, time.cycle * .22) : null; if (!n && dark) for (const u of mind.values()) { u.dawn = rnd(0, 2.5); } dark = n;
      if (n && survival.on) for (const s of sessions) if (s.lust && (s.lust -= dt) <= 0) s.lust = come(s) ? null : 20;
    }
    const thing = commands.things?.get('succubus'); if (thing) { thing.usage = '/succubus [corset|suit|gown] [queen|dancer|flirt] [face|dip|behind|lift] [kiss|leap|smoke|claw]'; thing.help = 'A succubus steps out of the haze in front of you. By day she only stays when you call her'; thing.make = (s, i, words) => { const W = ['corset', 'suit', 'gown'], F = ['kiss', 'leap', 'smoke', 'claw'], H = Object.keys(HOLDS), odd = words.find(w => ![...W, ...F, ...H, ...STYLES].includes(w)), k = W.indexOf(words.find(w => W.includes(w))), first = words.find(w => F.includes(w)); if (odd) throw new Error(`I do not know "${odd}". How she looks: ${W.join(', ')}. How she carries herself: ${STYLES.join(', ')}. How she holds her victim: ${H.join(', ')}. What she begins with: ${F.join(', ')}`); const p = sessions.pos(s), v = c.avatar.get(s.e).yaw, x = p.x + Math.sin(v) * 7 + Math.cos(v) * i * 2, z = p.z + Math.cos(v) * 7 - Math.sin(v) * i * 2, y = ground(x, p.y, z) ?? p.y; let look = Math.floor(Math.random() * 1e9); if (k >= 0) look = look - look % OUTFITS.length + k; const u = spawn(x, y, z, v + Math.PI, look); u.called = true; u.style = Math.max(0, STYLES.indexOf(words.find(w => STYLES.includes(w)))); u.hold = HOLDS[words.find(w => H.includes(w))] || HOLDS.face; if (first === 'leap') { u.leapT = 0; u.kissT = 6; } else if (first === 'smoke') { u.smokeT = 0; u.kissT = u.leapT = 9; } else if (first === 'claw') { u.kissT = u.leapT = u.smokeT = 12; u.R = 2; u.ringT = 9; } else if (first === 'kiss') u.kissT = 0; return 'The air smells of smoke and roses'; }; }
    return {
      all: mind, vanish, swipe, spawn, adopt, go, leave, act, blow, charm, alive, people, letGo,
      update(dt) {
        now += dt; searches = 0; hours(dt); kissing(dt);
        for (const [e, m] of crit.all) if (m.k.name === 'succubus' && !m.own) adopt(e);
        for (const [e, u] of [...mind]) {
          const p = at(e), cr = c.critter.get(e), m = u.m; if (!p || !cr) continue; u.t += dt; u.at += dt; if (m.dead || u.mode === 'gone') continue;
          if (u.dawn !== undefined && !u.called && (u.dawn -= dt) < 0 && u.mode !== 'leave') { leave(u); continue; }
          if (u.mode === 'arrive') { still(u); if (u.t > 2) { m.proof = false; go(u, 'hunt'); u.prey = null; } continue; } if (u.mode === 'leave') { still(u); if (u.t > 1.5) entities.remove(e); continue; } if (u.mode === 'sated') { still(u); if (u.t > 1.9) leave(u); continue; }
          if (u.mode === 'sit') { still(u); act(u, A.sit); if ((u.calm -= dt) < 0) go(u, 'hunt'); continue; }
          { const w = u.style + (u.prey && ['hunt', 'leap', 'smoke'].includes(u.mode) ? 4 : 0), d = D(u); if (d.style !== w) d.style = w; }
          if (m.stun > 0) { if (u.v) free1(u); if (u.act) act(u, 0); continue; }
          if (u.mode === 'leap') leaping(u, p, cr, dt); else if (u.mode === 'perch') { still(u); const q = u.prey && alive(u.prey) && at(u.prey.e); if (q) face(u, q); if (u.act === A.kiss) { if (!u.done && u.at > KISS_AT) { u.done = true; blow(u, p); } if (u.at > 1.1) glide(u); } else if (u.t > u.wait) { if (!q) go(u, 'hunt'); else if (u.kissT < 2 && clear(head(p), chest(u.prey))) { u.kissT = rnd(5, 8); act(u, A.kiss, u.prey.e + 1); } else glide(u); } } else if (u.mode === 'glide') gliding(u, p, cr, dt);
          else if (u.mode === 'smoke') smoking(u, p); else if (u.mode === 'lure') luring(u, p, cr, dt); else if (u.mode === 'drain') draining(u, p, cr, dt); else if (u.mode === 'hunt') hunt(u, p, cr, dt); else idle(u, p, cr, dt);
        }
      },
    };
  },
};
export default { systems: [succubi] };
