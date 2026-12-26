// Eyes, ears and what is noticed (server). See module.js for how to use it.
import { wrap, dist, toward } from '../critters/minds.js';
import { cellId } from '../../shared/world/coords.js';
const EVERY = .15, VIEW = 48, POSE = .2;   // seconds between two looks of one creature; blocks around a player in which the debug view shows creatures; seconds for which it is known how well somebody can be seen

const senses = {
  name: 'senses', order: 56.87, deps: ['ecs', 'sessions', 'events', 'world', 'physics', 'registry', 'items', 'resources', 'commands', 'terrain', 'system:critters', 'system:relations', 'system:weather', 'system:time', 'system:fire'],
  create({ ecs, sessions, events, world, physics, registry, items, resources, commands, terrain, 'system:critters': crit, 'system:relations': rel, 'system:weather': weather, 'system:time': time, 'system:fire': fire }) {
    const c = ecs.c, K = resources.critters.kinds, S = resources.senses, F = Math.floor, body = new Map(), poses = new Map(), tell = new Map(), viewers = new Map(); let now = 0, showT = 0, heard = [];
    const clamp = v => Math.max(0, Math.min(1, v));
    // ---- what light passes: glass, plants, everything without a body. The rest is a wall for the eyes
    const wall = id => { const d = registry.def(id); return !!d && d.collision !== false && registry.lightOpacity[id] > 0; }, plant = (x, y, z) => { const d = registry.def(cellId(world.cell(F(x), F(y), F(z)))); return !!d && d.material === 'foliage' && d.collision === false; };
    const block = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz); return d < .05 ? null : physics.raycast(a.x, a.y, a.z, dx / d, dy / d, dz / d, d - .15, wall); };
    const head = (e, p) => { const cr = c.critter.get(e), h = cr && K[cr.kind].head; return { x: p.x, y: p.y + (h ? h[1] : 1.6), z: p.z }; }, tall = e => { const cr = c.critter.get(e); return cr ? K[cr.kind].h : c.avatar.get(e)?.crouch ? 1.4 : 1.75; };
    // ---- how well somebody can be seen
    function light(e, p) {
      const X = F(p.x), Y = F(p.y + .5), Z = F(p.z), up = Math.cos((time.cycle ? time.t / time.cycle : 0) * 2 * Math.PI), sun = Math.max(S.light.moon, clamp((up + .12) / .35)); let l = weather.openSky(X, Y, Z) ? sun : terrain.under?.(p.x, p.y, p.z) ? 0 : sun * S.light.roof;
      const it = items.byName.get(c.avatar.get(e)?.held); if (fire.burns(e) || it?.block && registry.lightEmit[it.block] >> 8 > 9) return 1;
      const R = S.light.lamp; for (let y = -2; y <= 3 && l < 1; y++) for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) { const v = registry.lightEmit[cellId(world.cell(X + x, Y + y, Z + z))]; if (v) l = Math.max(l, Math.max(v >> 8, v >> 4 & 15, v & 15) / 14 * clamp(1.25 - Math.hypot(x, y, z) / R)); }
      return clamp(l);
    }
    function pose(e, p) {
      let o = poses.get(e); if (o && o.until > now) return o; const v = c.vel.get(e), a = c.avatar.get(e), crouch = !!a?.crouch, sp = v ? Math.hypot(v.x, v.z) : 0;
      if (!o) poses.set(e, o = {}); if (!(o.lightT > now)) { o.light = light(e, p); o.lightT = now + POSE * 3; } o.until = now + POSE; o.crouch = crouch; o.grass = crouch && (plant(p.x, p.y + .1, p.z) || plant(p.x, p.y + 1, p.z)); o.sp = sp; return o;
    }
    // ---- one creature
    function of(e) { let B = body.get(e); if (!B) { const k = K[c.critter.get(e).kind]; body.set(e, B = { e, k, eyes: { far: 14, wide: 150, dark: .4, ...k.eyes }, ears: k.ears ?? 1, know: new Map(), t: Math.random() * EVERY, who: [], see: 1, hear: 0, wide: 0, looks: [], used: now }); } return B; }
    ecs.onRemove('critter', e => { body.delete(e); poses.delete(e); for (const B of body.values()) B.know.delete(e); }); ecs.onRemove('player', e => { poses.delete(e); for (const B of body.values()) B.know.delete(e); });
    const about = (B, e) => { let r = B.know.get(e); if (!r) B.know.set(e, r = { e, n: 0, saw: 99, heard: 99, x: 0, y: 0, z: 0, why: '' }); return r; };
    /** looks for one of them: how much surer a second of this makes it. Writes down what it saw, for the debug view */
    function look(B, p, yaw, t, quiet = false) {
      const q = c.pos.get(t); if (!q) return null; const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z), flat = dist(p, q), h = tall(t), L = { e: t, x: q.x, y: q.y + h * .7, z: q.z, got: '', d }; if (!quiet) B.looks.push(L);
      if (d < S.notice.touch) { L.got = 'touches'; return { rate: 9, L }; } if (B.see <= 0) { L.got = 'eyes shut'; return null; }
      const half = (B.eyes.wide + B.wide) / 2 * Math.PI / 180, off = Math.abs(wrap(toward(p, q) - yaw)); if (off > half || Math.abs(q.y - p.y) > flat * 1.2 + 1.5) { L.got = 'behind it'; if (off <= half) L.got = 'above or below'; return null; } if (d > B.eyes.far * B.see) { L.got = 'too far'; return null; }
      const o = pose(t, q), far = B.eyes.far * B.see * (B.eyes.dark + (1 - B.eyes.dark) * o.light) * (o.crouch ? S.hide.crouch : 1) * (o.grass ? S.hide.grass : 1); if (d > far) { L.got = o.grass ? 'hidden in the grass' : o.light < .5 ? 'too dark' : 'too low to see'; return null; }
      const eye = head(B.e, p), a = block(eye, { x: q.x, y: q.y + h * .9, z: q.z }), b = block(eye, { x: q.x, y: q.y + h * .4, z: q.z }); if (a && b) { L.got = 'behind ' + (registry.def(a.id)?.label || 'a wall').toLowerCase(); L.x = a.px; L.y = a.py; L.z = a.pz; L.wall = true; return null; }
      L.got = a || b ? 'sees a part' : 'sees'; L.y = q.y + h * (a ? .4 : .9); return { L, rate: (S.notice.base + S.notice.clear * (1 - d / far)) * (a || b ? .6 : 1) * (off > half * .55 ? S.hide.edge : 1) * (o.sp < .3 ? S.hide.still : o.sp > 5 ? S.hide.run : 1) };
    }
    function sense(e, dt, { who = [], eyes = 1, ears = 1, wide = 0 } = {}) {
      const p = c.pos.get(e), cr = c.critter.get(e); if (!p || !cr) return null; const B = of(e); B.used = now; B.see = eyes; B.hear = ears; B.wide = wide; B.who = who; let best = null;
      if ((B.t -= dt) <= 0) {
        const step = EVERY - B.t; B.t = EVERY; B.looks = [];
        for (const t of who) { const g = look(B, p, cr.yaw, t); if (!g) continue; const r = about(B, t), q = c.pos.get(t); r.n = Math.min(1, r.n + g.rate * step); r.saw = 0; Object.assign(r, { x: q.x, y: q.y, z: q.z, why: g.L.got === 'touches' ? 'felt somebody' : 'saw somebody' }); }
        for (const [k, r] of B.know) { r.saw += step; r.heard += step; if (Math.min(r.saw, r.heard) > S.notice.keep) r.n -= S.notice.fade * step; if (r.n >= 1) r.sure = true; else if (r.n < S.notice.curious) r.sure = false; if (r.n <= 0 || k && !c.pos.has(k)) B.know.delete(k); }
      }
      for (const r of B.know.values()) if (!best || r.n > best.n) best = r; return best;
    }
    /** does it know that he is there? Once sure it stays so until it has seen and heard nothing of him for some seconds */
    const aware = (e, who) => !!body.get(e)?.know.get(who)?.sure;
    /** where it thinks he is: his place while it sees or hears him (fresh), else the last one it knew; null: it has no idea */
    function where(e, who) { const r = body.get(e)?.know.get(who), q = c.pos.get(who); if (!r || !q) return null; return r.saw < .8 || r.heard < .7 ? { x: q.x, y: q.y, z: q.z, fresh: true } : { x: r.x, y: r.y, z: r.z, fresh: false }; }
    /** the nearest player it knows of: { s, q (where it thinks he is), d } or null */
    function guest(e, far, { high = 14, ok = null } = {}) { const p = c.pos.get(e); let b = null; if (p) for (const s of sessions) { if (!aware(e, s.e) || ok && !ok(s)) continue; const q = where(e, s.e), d = q ? dist(p, q) : 1e9; if (d < far && Math.abs(q.y - p.y) < high && (!b || d < b.d)) b = { s, q, d }; } return b; }
    /** what it wonders about without being sure: { e, n, x, y, z, why } or null */
    function hint(e) { let b = null; for (const r of body.get(e)?.know.values() || []) if (!r.sure && r.n >= S.notice.curious && (!b || r.n > b.n)) b = r; return b; }
    /** it knows him from now on, whatever its eyes say: he struck it, somebody pointed at him */
    function reveal(e, who) { const q = c.pos.get(who); if (!q || !c.critter.has(e)) return; Object.assign(about(of(e), who), { n: 1, sure: true, saw: 0, x: q.x, y: q.y, z: q.z, why: 'was made aware' }); }
    /** one look, without waiting until it is sure: is this one in its sight, or closer than `near`? (large things like trolls) */
    function finds(e, who, near = 5) { const p = c.pos.get(e), q = c.pos.get(who); if (!p || !q) return false; return dist(p, q) < near || !!look(of(e), p, c.critter.get(e).yaw, who, true); }
    // ---- noises
    function noise(at, what, { by = 0, self = 0, k = 1 } = {}) {
      const loud = S.noises[what] * k; if (!(loud > 0)) throw new Error(`senses.json has no noise "${what}"`); const N = { what, x: at.x, y: at.y + .3, z: at.z, r: loud, by, ears: [] };
      for (const B of body.values()) {
        const p = c.pos.get(B.e); if (!p || B.hear <= 0 || now - B.used > .5 || self === B.e) continue; const most = loud * B.ears * B.hear, d = Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z); if (d > most) continue; if (by && !B.who.includes(by)) continue;   // a friend's steps mean nothing
        const w = block(head(B.e, p), { x: at.x, y: at.y + .5, z: at.z }), r = most * (w ? S.muffle.wall : 1) * (wet(p) ? S.muffle.rain : 1); N.ears.push([B.e, d <= r ? 1 : 0]); if (d > r) continue;
        const o = about(B, by), clear = 1 - d / r, miss = d * (w ? .3 : .12) * (Math.random() - .5) * 2, turn = Math.random() * 6.283; o.n = Math.max(o.n, Math.min(S.notice.sound, o.n + (STEPS.has(what) ? .14 : S.notice.odd) + .4 * clear)); o.heard = 0; if (o.saw > 1) Object.assign(o, { x: at.x + Math.sin(turn) * miss, y: at.y, z: at.z + Math.cos(turn) * miss, why: 'heard ' + WORDS[what] + (w ? ' behind a wall' : '') });
      }
      if (viewers.size) heard.push(N);
    }
    const STEPS = new Set(['creep', 'step', 'run']), WORDS = { creep: 'soft steps', step: 'steps', run: 'running', land: 'a thud', break: 'a block break', place: 'building', swing: 'a blade', cry: 'a cry', glass: 'glass break', explosion: 'a bang' }, wet = p => weather.state.fallAt(p.x, p.y, p.z) > .3;
    // steps of players: one every stride, and the thud when they come down
    function steps() {
      for (const s of sessions) {
        const p = c.pos.get(s.e), a = c.avatar.get(s.e); if (!p || !a) continue; const o = s.tread || (s.tread = { x: p.x, z: p.z, top: p.y, way: 0, air: false }), d = Math.hypot(p.x - o.x, p.z - o.z); o.x = p.x; o.z = p.z;
        if (a.fly || c.abilities.get(s.e)?.noclip || world.liquid(F(p.x), F(p.y + .2), F(p.z))) { o.top = p.y; o.air = false; o.way = 0; continue; }
        if (!a.ground) { o.top = o.air ? Math.max(o.top, p.y) : p.y; o.air = true; continue; } if (o.air) { o.air = false; const fell = o.top - p.y; if (fell > .9) noise(p, 'land', { by: s.e, k: Math.min(2, .45 + fell * .25) * (a.crouch ? .5 : 1) }); o.top = p.y; }
        if (d > 3) continue; if ((o.way += d) >= S.stride) { o.way = 0; noise(p, a.crouch ? 'creep' : a.sprint ? 'run' : 'step', { by: s.e }); }
      }
    }
    events.on('broke', (s, x, y, z) => noise({ x: x + .5, y, z: z + .5 }, 'break', { by: s.e })); events.on('placed', (s, x, y, z) => noise({ x: x + .5, y, z: z + .5 }, 'place', { by: s.e })); events.on('blow', (s, p) => noise(p, 'swing', { by: s.e }));
    events.on('explosion', (x, y, z) => noise({ x, y, z }, 'explosion')); events.on('glassBroke', e => { const p = c.pos.get(e); if (p) noise(p, 'glass'); }); events.on('critterHurt', e => { const p = c.pos.get(e); if (p && !c.critter.get(e)?.balloon) noise(p, 'cry', { self: e }); });
    // ---- the debug view: ten times a second, only for who asked for it
    const BITS = { eyes: 1, ears: 2, mind: 4 }, STATE = ['stands', 'walks', 'flees', 'follows', 'rests', 'is happy', 'hunts', 'winds up', 'dead'];
    const nm = e => c.player.has(e) ? c.player.get(e).name : rel.kindOf(e) || 'something', r2 = v => Math.round(v * 100) / 100;
    function show(s, on) {
      const o = sessions.pos(s), list = []; if (!o) return;
      for (const [e, cr] of c.critter) {
        const p = c.pos.get(e); if (!p || Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) > VIEW) continue; const B = body.get(e), live = B && now - B.used < .5, k = K[cr.kind], E = { id: e, k: k.name, h: k.h };
        if (on & 4) { const T = tell.get(k.name)?.(e); Object.assign(E, { state: T?.state || STATE[cr.state] || '', doing: T?.doing || '', why: T?.why || '' }); }
        if (live) { let best = null; for (const r of B.know.values()) if (!best || r.n > best.n) best = r; if (best) E.know = { n: r2(best.n), who: best.e ? nm(best.e) : '', why: best.why, at: [r2(best.x), r2(best.y), r2(best.z)], ago: r2(Math.min(best.saw, best.heard)) }; }
        if (live && on & 1) { E.eye = { y: k.head ? k.head[1] : 1.6, far: r2(B.eyes.far * B.see), wide: B.eyes.wide + B.wide }; E.looks = B.looks.map(L => [L.got, r2(L.x), r2(L.y), r2(L.z), L.wall ? 1 : 0]); }
        if (live && on & 2) E.ear = ['step', 'run'].map(w => r2(S.noises[w] * B.ears * B.hear * (wet(p) ? S.muffle.rain : 1))); list.push(E);
      }
      s.send('senses_view', { on, list, noises: on & 2 ? heard.filter(N => Math.hypot(N.x - o.x, N.z - o.z) < VIEW + N.r).map(N => [N.what, r2(N.x), r2(N.y), r2(N.z), N.r, N.ears.map(([e, y]) => [e, y])]) : [] });
    }
    for (const [n, text] of [['eyes', 'what creatures see: the cone of their eyes (it ends where a wall is) and a line to everybody they look for'], ['ears', 'what creatures hear: how far off they hear you walk (small circle) and run (large one), and every noise as a ring'], ['mind', 'what creatures have in mind: over every head its state, what it is doing and why, and how sure it is that somebody is there']])
      commands.register(n, { usage: `/${n} [on|off]`, help: text, op: true, run(s, a) { const was = viewers.get(s) || 0, on = a[0] === 'on' ? true : a[0] === 'off' ? false : !(was & BITS[n]), to = on ? was | BITS[n] : was & ~BITS[n]; if (to) viewers.set(s, to); else viewers.delete(s); if (to) show(s, to); else s.send('senses_view', { on: 0, list: [], noises: [] }); return `${{ eyes: 'What they see', ears: 'What they hear', mind: 'What they think' }[n]}: ${on ? 'ON' : 'OFF'}`; } });
    /* /sneak: one of them with its back to you, standing still for a while. Each kind says how that is done: sneak(kind, fn(e)) */
    const still = new Map(); commands.register('sneak', { usage: '/sneak [goblin|troll|mime|succubus]', help: 'to try the senses: one of them ten blocks in front of you, its back to you. With /eyes, /ears and /mind you see what it notices', op: true, run(s, a) {
      const kind = (a[0] || 'goblin').toLowerCase(), k = K.find(q => q.name === kind); if (!still.has(kind)) throw new Error(`I can do that with: ${[...still.keys()].join(', ')}`); const p = sessions.pos(s), yaw = c.avatar.get(s.e).yaw, w = k.w + .05, solid = (x, y, z) => physics.solidCell(F(x), F(y), F(z));
      for (const d of [10, 9, 11, 8, 12, 14, 7]) for (const o of [0, .3, -.3, .6, -.6]) { const x = p.x + Math.sin(yaw + o) * d, z = p.z + Math.cos(yaw + o) * d; let y = null; for (let h = F(p.y) + 3; h > p.y - 5; h--) if (solid(x, h - 1, z) && !solid(x, h, z)) { y = h; break; } if (y === null || physics.overlaps(x - w, y + .01, z - w, x + w, y + k.h, z + w)) continue;
        const e = crit.add(kind, x, y + .02, z); if (e === null || e === undefined) break; still.get(kind)(e); c.critter.get(e).yaw = crit.all.get(e).yaw = yaw + o; return `${k.label}, ${d} blocks ahead. It has not noticed you`; }
      throw new Error('no level ground in front of you'); } });
    events.on('leave', s => viewers.delete(s));
    return {
      sense, noise, aware, where, guest, hint, reveal, finds, sees: (e, q) => { const p = c.pos.get(e); return !!p && !block(head(e, p), { x: q.x, y: q.y + 1, z: q.z }); }, tells: (kind, fn) => tell.set(kind, fn), sneak: (kind, fn) => still.set(kind, fn), knows: e => body.get(e)?.know || new Map(),
      forget(e, who) { const B = body.get(e); if (!B) return; if (who === undefined) B.know.clear(); else B.know.delete(who); }, get curious() { return S.notice.curious; },
      update(dt) { now += dt; steps(); if (viewers.size && (showT -= dt) <= 0) { showT = .1; for (const [s, on] of viewers) show(s, on); heard = []; } },
    };
  },
};
export default { systems: [senses] };
