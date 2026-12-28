// What every creature with a mind of its own needs (goblins, trolls, mimes, succubi, mermaids; server). A mind is { e, m: its animal in vanilla/critters, ... } in a Map of its kind.
//   system:minds   run(minds, dt, {...})      one tick for all of a kind: dead, led by somebody, stunned and burning come before its own will, for everybody in the same way
//                  strays(kind)               animals of this kind that have no mind yet (made by /spawn or by the dice)
//                  nearest(p, r, ok)          the closest player -> { s, q: his place, d }          speed(s), looks(s, q, p, width)
//                  face(g, q), still(g)       turn to somebody; stand
//                  legs(body, opt)            getting somewhere: straight on, else along a way, and what to do when it is caught
//   The small things (rnd, chance, pick, wrap, dist, toward, ahead) are plain functions to import.
import { ST } from './states.js';
import { makeWalker } from './path.js';
export const rnd = (a, b) => a + Math.random() * (b - a), chance = p => Math.random() < p, pick = l => l[Math.floor(Math.random() * l.length)];
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z), toward = (p, q) => Math.atan2(q.x - p.x, q.z - p.z), ahead = (p, yaw, d) => ({ x: p.x + Math.sin(yaw) * d, y: p.y, z: p.z + Math.cos(yaw) * d });

const minds = {
  name: 'minds', order: 56.9, deps: ['ecs', 'sessions', 'world', 'physics', 'registry', 'system:critters', 'system:fire', 'system:status'],
  create({ ecs, sessions, world, physics, registry, 'system:critters': crit, 'system:fire': fire, 'system:status': status }) {
    const c = ecs.c, all = [];
    const face = (g, q) => { const p = c.pos.get(g.e); if (p && q) g.m.yaw = toward(p, q); }, still = g => { g.m.sp = 0; c.critter.get(g.e).state = ST.idle; };
    /** runs about in flames */
    const ablaze = (g, dt) => { g.m.sp = g.m.k.run; g.m.yaw += rnd(-1, 1) * dt * 8; };
    /**
     * think(g, p, cr, dt) is only asked when it has a will of its own. Before that, each may be left out: before (every tick; true = nothing more today), led (it has no will of its own: charmed, held; vanilla/status),
     * stunned (false: too big to be stunned), burning (it runs about in flames; false = it thinks all the same)
     */
    function run(kind, dt, { before, led, stunned, burning, think }) {
      for (const g of kind.values()) {
        const p = c.pos.get(g.e), cr = c.critter.get(g.e), m = g.m; if (!p || !cr || m.dead || before?.(g, p, cr, dt)) continue;
        const S = status.stops(g.e, 'think'); if (S === 'stunned') { if (stunned !== false) { stunned?.(g, p, cr, dt); continue; } } else if (S) { led?.(g, p, cr, dt); continue; }
        if (burning && fire.burns(g.e) && burning(g, p, cr, dt) !== false) { ablaze(g, dt); continue; }
        think(g, p, cr, dt);
      }
    }
    function nearest(p, r, ok = null, high = 6) { let b = null; for (const s of sessions) { const q = sessions.pos(s); if (!q || ok && !ok(s)) continue; const d = dist(p, q); if (d < r && Math.abs(q.y - p.y) < high && (!b || d < b.d)) b = { s, q, d }; } return b; }

    /**
     * How a body gets somewhere. body: path.js; avoid(x, y, z): what it goes round; searches: how many ways may be searched for in one tick by all who share these legs, most: how long one may take.
     * What it remembers: g.nav (the way), g.last, g.jam, g.step (a step to the side), g.side
     */
    function legs(body, { avoid = null, searches = 1, most = 900 } = {}) {
      const walker = makeWalker({ world, physics, registry }, body, avoid); let left = searches; all.push(() => { left = searches; });
      const L = {
        walker,
        /** the next point on the way to t = {x, y, z}, or null: it cannot get any closer */
        way(g, p, t, near, dt) {
          let N = g.nav; const d = dist(p, t); if (N) N.t -= dt; const old = !N || g.m.was && N.t <= 0 && (Math.hypot(N.x - t.x, N.z - t.z) > Math.max(.8, d * .15) || N.t < -2.5 || N.direct || N.i >= N.pts.length);
          if (old) {
            if (d < 24 && Math.abs(t.y - p.y) < 1.7 && walker.straight(p, t)) N = g.nav = { x: t.x, z: t.z, t: .3, direct: true, pts: [], i: 0, whole: true };
            else if (left > 0) { left--; const f = walker.find(p, t, Math.max(near, .8), most); N = g.nav = { x: t.x, z: t.z, t: f && f.whole ? .8 : 1.6, pts: f ? f.pts : [], i: f && f.pts.length > 1 ? 1 : 0, whole: !!f && f.whole, look: 0 }; } else if (!N) return t;
          }
          if (N.direct) return t; if ((N.look -= dt) <= 0) { N.look = .15; for (let k = Math.min(N.pts.length - 1, N.i + 6); k > N.i; k--) if (walker.straight(p, N.pts[k])) { N.i = k; break; } }   // corners are cut where there is room
          while (N.i < N.pts.length && dist(p, N.pts[N.i]) < .35 && N.pts[N.i].y - p.y < .6) N.i++; return N.i < N.pts.length ? N.pts[N.i] : N.whole ? t : null;
        },
        /** is it just stepping aside? */
        aside(g, dt) { if (!(g.step && (g.step.t -= dt) > 0)) return false; g.m.yaw = g.step.yaw; return true; },
        /** wants to get on but does not: another way, a step to the side, and at last out of whatever it is caught in. true: it gives up for now */
        jammed(g, p, dt) {
          const l = g.last || (g.last = { x: p.x, z: p.z, t: 0, want: 0 }); l.t += dt; l.want += Math.min(3, g.m.sp) * dt; if (l.t < .7 || !g.m.was && l.t < 1.6) return false; const got = Math.hypot(p.x - l.x, p.z - l.z), stuck = l.want > .4 && got < l.want * .3; g.last = null; if (!stuck) { g.jam = 0; return false; }
          g.jam = (g.jam || 0) + 1; g.nav = null; g.side = -(g.side || 1); if (g.jam === 2 || g.jam === 3) g.step = { yaw: g.m.yaw + g.side * 1.7, t: .45 }; if (g.jam <= 3) return false; g.jam = 0; const r = walker.room(p, g.m.k.w, g.m.k.h); if (r) Object.assign(p, r); return true;
        },
        /** all of it: one step on the way to t at speed sp. -> 'there' | 'on' | 'no' (no closer than this) */
        go(g, p, t, sp, dt, near = .5) {
          const m = g.m, d = dist(p, t); if (d < near) { still(g); return 'there'; } m.sp = Math.min(sp, Math.max(.8, d * 4)); if (L.aside(g, dt)) return 'on';
          const q = L.way(g, p, { x: t.x, y: t.y ?? p.y, z: t.z }, near, dt); if (!q) { still(g); m.yaw = toward(p, t); return 'no'; } m.yaw = toward(p, q); return L.jammed(g, p, dt) ? (still(g), 'no') : 'on';
        },
      };
      return L;
    }
    return {
      run, ablaze, nearest, face, still, legs, *strays(kind) { for (const [e, m] of crit.all) if (m.k.name === kind && !m.own) yield e; },
      speed: s => { const v = c.vel.get(s.e); return v ? Math.hypot(v.x, v.z) : 0; }, /** is he (at q) looking at p? */ looks: (s, q, p, width = .75) => Math.abs(wrap(Math.atan2(p.x - q.x, p.z - q.z) - (c.avatar.get(s.e)?.yaw ?? 0))) < width,
      update() { for (const f of all) f(); },
    };
  },
};
export default minds;
