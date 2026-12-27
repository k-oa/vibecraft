import { damageRules } from './resolution.js';
// Harm (server). See module.js.
const harm = {
  name: 'harm', order: 36, deps: ['events', 'sessions', 'resources', 'system:push', 'system:matter', 'system:fire', 'system:effects', 'system:status'],
  create({ events, sessions, resources, 'system:push': push, 'system:matter': matter, 'system:fire': fire, 'system:effects': effects, 'system:status': status }) {
    const K = resources.harm.kinds, groups = new Map();
    const known = kind => { if (!K[kind]) throw new Error(`No harm of kind "${kind}" (shared/resources/harm.json)`); return K[kind]; };
    const groupOf = e => { for (const G of groups.values()) if (G.has(e)) return G; return null; };
    /** the share that gets through what it is made of, wears and holds: 1 = all of it */
    function through(e, kind) { let f = 1; const part = p => { const r = p?.resists; if (r) f *= 1 - Math.max(0, Math.min(1, r[kind] ?? r.all ?? 0)); }; part(matter.props(e)); for (const p of matter.gear(e)) part(p); return f; }

    const rules = damageRules();
    rules.register('vanilla:resistance', 'mitigation', (amount, hit) =>
      amount * through(hit.target, hit.kind));

    function hurt(target, amount, options = {}) {
      const group = groupOf(target);
      const kind = options.kind || 'blow';
      known(kind);
      if (!group || !(amount > 0)) return 0;

      const hit = Object.freeze({ target, kind, source: options.src, by: options.by });
      const resolved = rules.resolve(amount, hit);
      if (!resolved) return 0;
      const applied = group.take(target, resolved, { ...options, kind }) || 0;
      if (applied > 0) events.emit('damageApplied', { ...hit, amount: applied });
      return applied;
    }

    /** is he just dodging? Whoever struck at him (who: an entity, null for a thing that flies) stands there dazed. quiet: without the stars */
    function evades(who, s, quiet = false) { if (!(s.dodgeT > 0)) return false; if (who !== null) { if (!quiet) effects.play('dizzy', who); events.emit('perfectDodge', s, who); } return true; }
    /**
     * somebody (who: entity, or null: a thing that flies) strikes at a player who is within its reach. n half hearts, kind, thrown {x, y, z} (system:push), under: what it puts him under and for how long ({silk: 2}, vanilla/status), heat: it burns.
     * -> 'dodged' | 'missed' (whirls with the sword, has fainted or just woken up) | 'hit'
     */
    function attack(who, s, { n = 0, kind = 'blow', thrown = null, under = null, heat = 0, quiet = false } = {}) {
      if (evades(who, s, quiet)) return 'dodged'; const P = groups.get('player'); if (P.busy(s) || s.whirl > 0) return 'missed';
      if (thrown) push.push(s.e, thrown); if (under) for (const name in under) status.apply(s.e, name, { secs: under[name], by: who }); if (n) hurt(s.e, n, { kind, src: who ?? undefined }); if (heat) P.scorch(s, heat); return 'hit';
    }
    /** something landed with this speed (blocks a second, downwards) */
    function fell(e, speed) { const N = K.fall[groupOf(e)?.name]; if (N && speed > N.safe) hurt(e, (speed - N.from) * N.each, { kind: 'fall' }); }

    /** harm at a place reaches every member of the group; size: reach is counted in it */
    function area(G, kind, x, y, z, size) {
      const N = K[kind][G.name], o = N.offset || [0, 0, 0]; if (!N.steps && !N.most) return;
      for (const e of G.all()) {
        const p = G.spot(e, K[kind].to); if (!p) continue; const d = Math.hypot(p.x - x - o[0], p.y - y - o[1], p.z - z - o[2]), r = (N.reach || 0) * size, n = N.steps ? N.steps.find(q => d < q[0])?.[1] : d < r ? N.least + (N.most - N.least) * (1 - d / r) : 0;
        if (!n || kind === 'bolt' && matter.insulated(e)) continue; hurt(e, n, { from: { x, z }, kb: N.kb, up: N.up, kind }); if (N.ignites) fire.igniteBody(e);
      }
    }
    /**
     * Something that can be hurt: has(e), all() -> its entities, spot(e, 'feet' | 'middle') -> where it is, take(e, n, opt) -> what it cost; may have shocked(e, by): before a shock costs
     * something, burning(e, sec): is it time again? (fire with `every`). From here on it is hurt by all that harm.json has a line for.
     */
    function group(name, G) {
      if (groups.has(name)) throw new Error('Two groups named ' + name); G.name = name; groups.set(name, G); const has = kind => !!K[kind][name];
      if (has('blast')) events.on('explosion', (x, y, z, power) => area(G, 'blast', x, y, z, power)); if (has('bolt')) events.on('lightning', (x, y, z) => area(G, 'bolt', x, y, z, 1));
      if (has('shock')) events.on(G.jolt || 'shocked', (q, { by = null, power = 1 } = {}) => { const e = G.jolt ? q.e : q; if (!G.has(e) || G.shocked && !G.shocked(e, by)) return; const { most, each, ...N } = K.shock[name]; hurt(e, most ?? power * each, { ...N, by, kind: 'shock', from: G.beside?.(e) }); G.jolted?.(e); });
      if (has('fire')) events.on('burns', (e, sec) => { if (!G.has(e)) return; const N = K.fire[name]; if (!N.every) hurt(e, N.each * sec, { kind: 'fire' }); else if (G.burning(e, sec, N.every)) hurt(e, N.each, { kind: 'fire' }); });
      return G;
    }
    return { modifier: rules.register, hurt, attack, evades, fell, group, groupOf, through, kinds: K };
  },
};
export default { systems: [harm] };
