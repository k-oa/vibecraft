// Relations (server). See module.js.
const FEELS = ['hunts', 'hates', 'fears', 'likes'];
const relations = {
  name: 'relations', order: 56.8, deps: ['ecs', 'sessions', 'resources', 'commands', 'system:critters'],
  create({ ecs, sessions, resources, commands, 'system:critters': crit }) {
    const c = ecs.c, K = resources.critters.kinds, TABLE = resources.relations.kinds, mood = new Map(), groups = new Map(), known = new Map(), names = new Map(); let now = 0;
    for (const [k, D] of Object.entries(TABLE)) for (const L of [D, ...Object.values(D.moods || {})]) for (const w of Object.keys(L)) if (!['is', 'moods', 'trust', ...FEELS].includes(w)) throw new Error(`relations.json: ${k} has an unknown line "${w}"`);
    const small = k => !k.sky && ['walk', 'hop'].includes(k.move) && k.h >= .5 && k.h <= 2, ME = new Map([['player', ['player', ...TABLE.player?.is || []]], ...K.map(k => [k.name, [k.name, ...TABLE[k.name]?.is || [], ...small(k) ? ['small'] : []]])]);
    const kindOf = e => c.player.has(e) ? 'player' : K[c.critter.get(e)?.kind]?.name, moodsOf = (k, e) => { const D = TABLE[k]?.moods, f = D && mood.get(k); return f ? f(e).filter(m => D[m]).map(m => D[m]) : []; };
    /** all he is: his kind, the words for it, and what his mood makes of him */
    const words = e => { const k = kindOf(e); if (!k) return []; const w = ME.get(k), M = moodsOf(k, e); return M.some(m => m.is) ? [...w, ...M.flatMap(m => m.is || [])] : w; };
    /** the name one is remembered by: a player's own (a second one of the same name gets a number), else the entity; a group is a name already */
    const id = x => typeof x === 'string' ? x : names.get(x) || (c.player.has(x) ? called(x) : 'e' + x);
    function called(e) { const n = 'player:' + c.player.get(e).name, used = new Set(names.values()); let k = n; for (let i = 2; used.has(k); i++) k = `${n}#${i}`; names.set(e, k); return k; }
    ecs.onRemove('player', e => names.delete(e)); ecs.onRemove('critter', e => { groups.delete(e); const k = 'e' + e; known.delete(k); for (const M of known.values()) M.delete(k); });
    // ---- what has been learned: who -> Map(whom -> { feel, n: points, until })
    function memory(who, whom) { const M = known.get(who), r = M && M.get(whom); if (!r) return null; if (r.until > now) return r; M.delete(whom); return null; }
    const put = (who, whom, r) => { let M = known.get(who); if (!M) known.set(who, M = new Map()); M.set(whom, r); return r; };
    /** somebody, as one may have an opinion of him: himself, his group, what he is */
    const faces = b => [id(b), ...groups.has(b) ? [groups.get(b)] : [], ...words(b)];
    function learned(who, F, need) { if (known.has(who)) for (const f of F) { const r = memory(who, f); if (r && (r.feel !== 'likes' || r.n >= need)) return r.feel; } return null; }
    function born(L, W) { for (const f of FEELS) if (L[f]?.includes(W[0])) return f; for (const f of FEELS) if (L[f]) for (let i = 1; i < W.length; i++) if (L[f].includes(W[i])) return f; return null; }
    const NONE = { feel: null, from: 'kind' };
    function of(a, b) {
      const k = kindOf(a), D = TABLE[k]; if (known.size) { const g = groups.get(a), i = id(a); if (known.has(i) || g && known.has(g)) { const F = faces(b); let f = learned(i, F, 0); if (f) return { feel: f, from: 'self' }; if (g && (f = learned(g, F, D?.trust ?? 1))) return { feel: f, from: 'group' }; } }
      if (!D) return NONE; const W = words(b); for (const m of moodsOf(k, a)) { const f = born(m, W); if (f) return { feel: f, from: 'kind' }; } const f = born(D, W); return f ? { feel: f, from: 'kind' } : NONE;
    }
    const api = {
      of, feels: (a, b) => of(a, b).feel, is: (e, word) => words(e).includes(word), kindOf,
      *all(a, feel) { for (const s of sessions) if (c.pos.has(s.e) && of(a, s.e).feel === feel) yield { e: s.e, s }; for (const [e, m] of crit.all) if (e !== a && of(a, e).feel === feel) yield { e, m }; },
      like(who, whom, n = 1, { most = Infinity, secs = Infinity } = {}) { who = id(who); whom = id(whom); const r = memory(who, whom), old = r?.feel === 'likes' ? r.n : 0; if (old >= most) return old; return put(who, whom, { feel: 'likes', n: Math.min(most, old + n), until: now + secs }).n; },
      turn(who, whom, feel, secs = Infinity) { if (!FEELS.includes(feel)) throw new Error(`"${feel}" is not a feeling: ${FEELS.join(', ')}`); put(id(who), id(whom), { feel, n: 0, until: now + secs }); },
      points(who, whom) { const r = memory(id(who), id(whom)); return !r ? 0 : r.feel === 'likes' ? r.n : -1; }, forget(who, whom) { known.get(id(who))?.delete(id(whom)); },
      friend(e) { let best = null, n = 0; const M = known.get(id(e)); if (M) for (const s of sessions) { const r = memory(id(e), id(s.e)); if (r?.feel === 'likes' && r.n > n) { n = r.n; best = s; } } return best; },
      join(e, group) { if (group) groups.set(e, group); else groups.delete(e); }, group: e => groups.get(e) || null, moods(kind, fn) { mood.set(kind, fn); },
      update(dt) { now += dt; },
    };
    commands.register('relation', { usage: '/relation mobs [likes|hates|fears|hunts|forget]', help: 'what they feel about you, and whether it is their own opinion, that of their group or of their kind: /relation goblin.nearest. With a word: that is what they feel from now on', op: true, args: ['mobs', 'word?'], run(s, [l, what]) {
      if (what && what !== 'forget' && !FEELS.includes(what)) throw new Error(`I do not know "${what}". There are: ${FEELS.join(', ')}, forget`); l = l.filter(q => !q.player); if (what) for (const q of l) if (what === 'forget') api.forget(q.e, s.e); else if (what === 'likes') { api.forget(q.e, s.e); api.like(q.e, s.e); } else api.turn(q.e, s.e, what);
      return l.slice(0, 12).map(q => { const r = of(q.e, s.e); return `${q.label}: ${r.feel ? `${r.feel} you (${{ self: 'its own opinion', group: 'its group', kind: 'all of its kind' }[r.from]})` : 'does not care about you'}`; }).join('\n') || 'nobody there'; } });
    return api;
  },
};
export default { systems: [relations] };
