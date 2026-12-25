// Using things (server). See module.js.
const use = {
  name: 'use', order: 35.5, deps: ['ecs', 'sessions', 'registry', 'items', 'system:players', 'system:places'],
  create({ ecs, sessions, registry, items, 'system:players': players, 'system:places': places }) {
    const c = ecs.c, does = new Map(), holds = new Map();   // session -> what he holds on to
    const letGo = s => { const D = holds.get(s); holds.delete(s); D?.stop?.(s); };
    sessions.on('use_block', (s, m) => {
      letGo(s); if (!m.on) return; const p = places.at(m.e, m.x, m.y, m.z), T = p && registry.def(p.id).tap, D = T && does.get(T.does); if (!D || !D.far && !places.reach(s, p)) return;
      if (D.stop) holds.set(s, D); D.start(s, p, m.back);
    });
    const api = {
      /** what blocks with "tap": {"does": name} do. stop: it is held on to (start again changes it); far: it watches the distance itself */
      block(name, D) { if (does.has(name)) throw new Error('Two uses named ' + name); does.set(name, D); },
      /** the food somebody holds out (its name), or null: an apple about to be thrown counts */
      food(s) { const it = items.byName.get(c.avatar.get(s.e)?.held), w = it && (it.kind === 'food' ? it : items.byName.get(it.consumes)); return w?.kind === 'food' ? w.name : null; },
      /** takes one of it out of his hand -> its name, or null when he has none */
      feed(s) { const n = api.food(s); return n && players.take(s, n, 1) !== false ? n : null; },
      check() { return registry.defs.filter(d => d?.tap && !does.has(d.tap.does)).map(d => `${d.name}: nobody handles "${d.tap.does}"`); },
    };
    return api;
  },
};
export default { systems: [use] };
