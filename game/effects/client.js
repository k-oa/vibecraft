// Effects (client): plays an entry of effects.json. See module.js.
import { namesOf } from './shared.js';
const S = Math.sin, C = Math.cos, NEAR = 22;   // how far the ground trembles

const effects = {
  name: 'effects', order: 8, deps: ['ecs', 'net', 'resources', 'particles', 'decals', 'sound', 'events', 'player', 'renderer', 'replica'],
  create({ ecs, net, resources, particles: P, decals, sound, events, player, renderer, replica }) {
    const c = ecs.c, T = resources.effects, names = namesOf(T), code = new Map(), places = new Map(), bodies = [], cam = renderer.cam;
    const hex = v => Array.isArray(v) ? v.map(hex) : v === 'tint' ? v : parseInt(v, 16), paint = (o, tint) => o.color === 'tint' ? tint ?? 0xffffff : Array.isArray(o.color) && o.color.includes('tint') ? o.color.map(q => q === 'tint' ? tint ?? 0xffffff : q) : o.color;
    // read once: colors become numbers, "like" is filled in, what is not for the particle is kept apart
    const split = o => { const { n = 1, up = [0, 0], ahead = 0, wide = false, spread = {}, r = 0, out = 0, ...p } = o; if (p.color !== undefined) p.color = hex(p.color); return { n, up, ahead, wide, spread, r, out, p }; };
    const table = new Map(names.map(n => { const { like, ...own } = T[n], E = { ...(like ? T[like] : {}), ...own }; for (const k of ['burst', 'one', 'ring', 'mark']) if (E[k]) E[k] = E[k].map(split); return [n, E]; }));
    const spot = (o, at) => ({ x: at.x + S(at.yaw || 0) * (o.ahead || 0), y: at.y + (o.up?.[0] || 0) * (at.h || 0) + (o.up?.[1] || 0), z: at.z + C(at.yaw || 0) * (o.ahead || 0) }), any = v => Array.isArray(v) ? v[0] + Math.random() * (v[1] - v[0]) : v, one = v => Array.isArray(v) ? v[Math.random() * v.length | 0] : v;
    const near = p => Math.hypot(p.x - cam.position.x, p.y - cam.position.y, p.z - cam.position.z);
    /** the ground trembles: how much depends on how near one stands */
    function quake(p, k) { const d = near(p); if (d < NEAR) { events.emit('shake', k * (1 - d / NEAR)); if (c.body.get(player)?.ground) events.emit('kick', -.35 * k * (1 - d / NEAR)); } }
    /** a body for an effect that happens to entity e */
    function bodyOf(e) { for (const f of bodies) { const b = f(e); if (b) return b; } const p = c.transform.get(e)?.pos || c.rpos.get(e); return p ? { x: p.x, y: p.y, z: p.z, h: 0, w: 0, yaw: c.transform.get(e)?.yaw || 0 } : null; }
    /** at = {x, y, z, h, w, yaw} (height, half width: 0 for a point). e: whom it concerns, tint: its color, k: how strong (sound and tremble) */
    function show(name, at, { e, tint, k = 1, v = 0 } = {}) {
      const E = table.get(name); if (!E) throw new Error(`No effect "${name}" (shared/resources/effects.json)`); if (![at.x, at.y, at.z].every(Number.isFinite)) return;
      for (const q of E.sound || []) { const { play, after, up, ahead, ...o } = q, run = () => sound.play(play, { ...o, ...spot(q, at), vol: (o.vol ?? 1) * k }); if (after) setTimeout(run, after); else run(); }
      if (!E.seen || near(at) < E.seen) {
        for (const o of E.one || []) P.add({ ...o.p, color: one(paint(o.p, tint)), ...spot(o, at) });
        for (const o of E.burst || []) P.burst(o.n, { ...o.p, color: paint(o.p, tint), ...spot(o, at) }, o.wide ? { ...o.spread, p: at.w || 0 } : o.spread);
        for (const o of E.ring || []) { const p = spot(o, at); for (let i = 0; i < o.n; i++) { const a = i / o.n * 6.283; P.add({ ...o.p, color: one(paint(o.p, tint)), vy: any(o.p.vy), x: p.x + C(a) * o.r, y: p.y, z: p.z + S(a) * o.r, vx: C(a) * o.out, vz: S(a) * o.out }); } }
      }
      for (const o of E.mark || []) decals.add({ ...o.p, ...spot(o, at) });
      if (E.quake) quake(at, E.quake * k); if (E.shake) events.emit('shake', Math.max(0, E.shake[0] * (1 - near(at) / E.shake[1]))); if (E.flash) events.emit('flash', E.flash.color, Math.max(0, E.flash.k * (1 - near(at) / E.flash.far)), E.flash.speed); if (E.crack) events.emit('crack', at.x, at.y, at.z, E.crack);
      if (at.view && E.body) for (const [n, q] of Object.entries(E.body)) at.view[n] = typeof q === 'number' ? Math.max(at.view[n] || 0, q) : q; if (at.cry && E.cry) at.cry(...E.cry);
      if (E.mine && e === player) { const m = E.mine; if (m.flash) events.emit('flash', ...m.flash); if (m.face) events.emit('face', ...m.face); const b = m.stun && c.body.get(player); if (b) b.stun = Math.max(b.stun || 0, m.stun); }
      for (const f of code.get(name) || []) f(at, { e, v });
    }
    const local = id => replica.toLocal.get(id);
    net.on('effect', m => { const name = names[m.n], e = local(m.id), at = name && e !== undefined && (places.get(name)?.(e) || bodyOf(e)); if (at) show(name, at, { e, v: m.v, tint: tints.get(name)?.(m.v) }); });
    net.on('effect_at', m => { const name = names[m.n]; if (name) show(name, { x: m.x, y: m.y, z: m.z }, { e: local(m.id), v: m.v, tint: tints.get(name)?.(m.v) }); });
    const tints = new Map();
    return { show, quake, names, bodyOf, body: f => { bodies.push(f); }, on(name, f) { if (!table.has(name)) throw new Error(`No effect "${name}" (shared/resources/effects.json)`); const l = code.get(name); if (l) l.push(f); else code.set(name, [f]); }, place: (name, f) => places.set(name, f), /** the color of variant v */ tint: (name, f) => tints.set(name, f) };
  },
};
export default { systems: [effects] };
