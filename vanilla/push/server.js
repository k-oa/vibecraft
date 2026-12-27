// Pushes (server). See module.js. Everything here is a speed that is added; what somebody does with his own legs, wings or motor is his own business.
const push = {
  name: 'push', order: 4, deps: ['ecs'],
  create({ ecs }) {
    const c = ecs.c, kinds = new Map(), of = e => { for (const K of kinds.values()) if (K.has(e)) return K; return null; };
    /** loose things: what lies about or flies. Not what hangs, sticks in something or belongs to another kind */
    const fixed = e => c.anchor?.has(e) || c.stuck?.has(e) || c.riding?.has(e) || c.glass?.has(e) || c.mimeprop?.has(e);
    /**
     * has(e), all() -> entities, spot(e) -> its feet (or its middle, for things) with mid: how far up its middle is, take(e, v, opt) -> did it budge. The first kind that has it counts, loose things last
     */
    function kind(name, K) { if (kinds.has(name)) throw new Error('Two kinds of push named ' + name); const loose = kinds.get('thing'); kinds.delete('thing'); kinds.set(name, { mid: 0, spot: e => c.pos.get(e), ...K, name }); if (loose) kinds.set('thing', loose); }
    kind('thing', { has: e => !!c.prefab?.has(e) && c.vel.has(e) && c.pos.has(e) && !fixed(e), *all() { for (const e of c.prefab.keys()) if (of(e)?.name === 'thing') yield e; }, take(e, v) { const u = c.vel.get(e); u.x += v.x; u.y += v.y; u.z += v.z; return true; } });
    const api = {
      kind,
      /** opt: stun: seconds without a will of its own, knock: a blow: it goes that way whatever it was doing, strong: up to which weight a body is thrown like a light one */
      push(e, v, opt = {}) { const K = of(e); return !!K && K.take(e, v, opt) !== false; },
      away(p, q, speed, up = 0) { const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1; return { x: dx / d * speed, y: up, z: dz / d * speed }; },
      /** field(place, how far up its middle is, name of its kind). opt.skip: an entity, and what push() knows */
      wave(field, { skip = null, ...opt } = {}) {
        for (const K of [...kinds.values()]) for (const e of [...K.all()]) { const p = e !== skip && K.spot(e); if (!p) continue; const v = field(p, K.mid, K.name); if (v) K.take(e, v, opt); }
      },
    };
    return api;
  },
};
export default { systems: [push] };
