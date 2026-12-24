// Balloon animals (server): the one thing a mime makes that can be seen. When it has a moment to itself in a fight (you sit in its box, stand on it, are behind glass or far away) it blows up
// a long balloon and twists it into a dog, a rabbit, a giraffe or a bird, three at most. They go for whoever it is cross with, each in its own way, have 1 hp and pop: that gives everybody
// around a push. Bodies are animals (critters.json: balloon_*, of rubber); without the mime that made them, or once it is not cross any more, the air goes out of them.
import { ST } from '../critters/server.js';
import { PETS, MOST } from './shared.js';
// near: how close it goes; wind: seconds of warning; reach, dmg, kb: the blow; rest: seconds until the next one
const WAYS = { balloon_dog: { near: 1.3, wind: .4, reach: 1.55, dmg: 1, kb: 4, rest: 1.2 }, balloon_rabbit: { near: 3, wind: .36, reach: .9, dmg: 1, kb: 5, rest: 1.5 }, balloon_giraffe: { near: 2, wind: .62, reach: 2.6, dmg: 2, kb: 7, rest: 2.1 }, balloon_bird: { near: 3.2, wind: .42, reach: 1, dmg: 1, kb: 4, rest: 2.4 } };

export function balloonAnimals({ c, crit, events, sessions, players, survival, entities, go, cover, fx }) {
  const all = new Map(), rnd = (a, b) => a + Math.random() * (b - a), dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z), of = g => { let n = 0; for (const b of all.values()) if (b.owner === g && !b.out) n++; return n; };
  /** one more for mime g: kind (index in PETS), colour. Returns the entity or null */
  function make(g, kind, colour, x, y, z) { if (of(g) >= MOST) return null; const e = crit.add(PETS[kind], x, y, z, colour), m = crit.all.get(e); m.own = m.sure = true; m.yaw = g.m.yaw; c.critter.get(e).yaw = g.m.yaw; m.ty = y + 1; c.vel.get(e).y = 3; all.set(e, { e, m, owner: g, way: WAYS[PETS[kind]], t: 0, phase: 'born', rest: rnd(.3, 1), side: Math.random() < .5 ? 1 : -1, a: rnd(0, 6.28) }); return e; }
  events.on('critterDied', (e, k, p) => { const b = all.get(e); if (b) pop(b, p); });
  /** bang: everybody near gets a push, nobody is hurt */
  function pop(b, p) {
    all.delete(b.e); const x = p.x, y = p.y + b.m.k.h * .5, z = p.z, R = 3; fx(10 + (c.critter.get(b.e)?.variant ?? 0), x, y, z); const shove = q => { const d = Math.hypot(q.x - x, q.z - z), h = Math.abs(q.y + .6 - y); if (d > R || h > 2.6) return null; const k = 1 - d / R * .6; return d < .05 ? [rnd(-1, 1) * 2, 2.8 * k, rnd(-1, 1) * 2] : [(q.x - x) / d * 5.5 * k, 2.8 * k, (q.z - z) / d * 5.5 * k]; };
    for (const s of sessions) { const q = sessions.pos(s), v = q && shove(q); if (v) players.push(s, ...v); }
    for (const [e, m] of crit.all) { if (e === b.e || m.dead || m.k.sky) continue; const q = c.pos.get(e), v = q && shove(q), w = c.vel.get(e), mass = m.k.mass || 1; if (!v || mass > 3) continue; w.x += v[0] / Math.max(1, mass); w.y = Math.max(w.y, v[1] / Math.max(1, mass)); w.z += v[2] / Math.max(1, mass); m.stun = Math.max(m.stun, .22); }
    for (const [e] of c.prefab) { if (c.critter.has(e) || c.glass.has(e) || c.stuck.has(e)) continue; const q = c.pos.get(e), w = c.vel.get(e), v = q && w && shove(q); if (v) { w.x += v[0]; w.y += v[1]; w.z += v[2]; } }
    entities.remove(b.e);
  }
  /** the knot comes undone: it whizzes about, smaller and smaller, and is gone */
  function letGo(b) { if (b.out) return; b.out = true; b.t = 0; b.m.hp = 0; b.m.dead = 1; c.critter.get(b.e).state = ST.dead; const p = c.pos.get(b.e); fx(4, p.x, p.y, p.z); }
  function hit(b, s, p, q, dmg = b.way.dmg) { if ((s.dodgeT || 0) > 0) { crit.stun(b.e, 1.6); sessions.broadcast('critter_fx', { id: b.e, fx: 6 }); events.emit('perfectDodge', s, b.e); return; } if (survival.busy(s) || s.whirl > 0) return; const d = dist(p, q) || 1; players.push(s, (q.x - p.x) / d * b.way.kb, 3, (q.z - p.z) / d * b.way.kb); survival.hurt(s, dmg); }
  function mind(b, dt) {
    const { e, m, way: W, owner: g } = b, p = c.pos.get(e), cr = c.critter.get(e), v = c.vel.get(e), s = g.target, q = s && sessions.pos(s); b.t += dt;
    if (b.out) { if ((b.zig = (b.zig || 0) - dt) < 0) { b.zig = .13; b.a += rnd(1, 2.6) * b.side; } v.x = Math.sin(b.a) * 7; v.z = Math.cos(b.a) * 7; v.y = rnd(1.5, 5); cr.yaw = b.a; return; }
    if (!q || g.gone || g.mode !== 'cross' && g.mode !== 'away' || !survival.on) return letGo(b); if (m.stun > 0) { b.phase = 'hunt'; return; }
    const d = dist(p, q), look = Math.atan2(q.x - p.x, q.z - p.z), fly = m.k.move === 'fly', still = () => { m.sp = 0; if (cr.state !== ST.wind) cr.state = ST.idle; }, walled = cover({ x: p.x, y: p.y + m.k.h * .6, z: p.z }, { x: q.x, y: q.y + 1, z: q.z }); b.rest -= dt; m.look = undefined;
    if (b.phase === 'born') { m.yaw = look; still(); if (fly) m.ty = p.y + 1; if (b.t > .55) b.phase = 'hunt'; return; }
    if (b.phase === 'wind') {   // fair warning: it stands still and shakes
      m.sp = 0; cr.state = ST.wind; if (b.t < W.wind * .7) m.yaw = look; if (b.t < W.wind) return; b.phase = 'go'; b.t = 0; b.done = false; sessions.broadcast('critter_fx', { id: e, fx: 3 }); const a = m.yaw;
      if (m.k.name === 'balloon_dog') { v.x = Math.sin(a) * 6; v.z = Math.cos(a) * 6; v.y = 2; } if (m.k.name === 'balloon_rabbit') { const f = Math.min(7.5, d * 1.75); v.x = Math.sin(a) * f; v.z = Math.cos(a) * f; v.y = 6.2; m.hop = 1; } return;
    }
    if (b.phase === 'go') {
      if (fly) { m.yaw = look; m.sp = 8; cr.state = ST.move; m.ty = q.y + .7; } else { m.sp = 0; cr.state = ST.idle; } const T = fly ? 1.3 : m.k.name === 'balloon_rabbit' ? .75 : .16;
      if (!b.done && !walled && d < W.reach && Math.abs(p.y - q.y) < 1.8 && (m.k.name !== 'balloon_giraffe' || Math.abs(Math.atan2(Math.sin(look - m.yaw), Math.cos(look - m.yaw))) < .7)) { b.done = true; hit(b, s, p, q); } if (b.t > T || b.done && b.t > .12) { b.phase = 'hunt'; b.rest = W.rest * rnd(.8, 1.3); b.side = -b.side; } return;
    }
    // round and round while there is glass in between or it is somebody else's turn, else up to it
    const ready = b.rest <= 0 && !(s.nip > 0) && !walled && !survival.busy(s); if (ready && d < W.near + .25 && Math.abs(p.y - q.y) < (fly ? 5 : 1.9)) { b.phase = 'wind'; b.t = 0; s.nip = .75; m.yaw = look; return; }
    const r = ready ? W.near * .8 : W.near + (walled ? .5 : 1.1); b.a += dt * b.side * (fly ? 1.5 : .9); if (fly) { const a = b.a, x = q.x + Math.sin(a) * r, z = q.z + Math.cos(a) * r; m.yaw = Math.atan2(x - p.x, z - p.z); m.sp = Math.min(m.k.run, 1.5 + Math.hypot(x - p.x, z - p.z) * 2.5); m.ty = q.y + 2.5; cr.state = ST.move; m.look = d < 5 ? look : undefined; return; }
    if (!ready && d < r + 1 && d > r - .7) { const a = Math.atan2(p.x - q.x, p.z - q.z) + b.side * .8, t = { x: q.x + Math.sin(a) * r, y: p.y, z: q.z + Math.cos(a) * r }; if (go(b, p, t, m.k.speed * 1.4, dt, .3)) b.side = -b.side; m.look = look; return; }
    if (!ready && d < r) { const t = { x: p.x + (p.x - q.x) / (d || 1) * 1.5, y: p.y, z: p.z + (p.z - q.z) / (d || 1) * 1.5 }; go(b, p, t, m.k.speed * 1.3, dt, .3); m.look = look; return; }
    go(b, p, { x: q.x, y: q.y, z: q.z }, m.k.run, dt, r);
  }
  return { all, make, of, letGo, update(dt) { for (const s of sessions) if (s.nip > 0) s.nip -= dt; for (const [e, b] of all) { if (!c.critter.has(e)) all.delete(e); else mind(b, dt); } } };
}
