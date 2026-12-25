// Status (server). See module.js.
import { namesOf } from './shared.js';
const status = {
  // after all minds have had their say and the bodies have moved: a tick counts when it has been spent under it
  name: 'status', order: 58.01, deps: ['ecs', 'events', 'resources', 'commands'],
  create({ ecs, events, resources, commands }) {
    const T = resources.status, names = namesOf(T), c = ecs.c, on = new Map();   // entity -> Map(name -> {left, by})
    const known = name => { const D = T[name]; if (!D) throw new Error(`No status "${name}" (shared/resources/status.json)`); return D; };
    const STOPS = {}; for (const n of names) for (const w of T[n].stops || []) (STOPS[w] ||= []).push(n);
    const has = (e, name) => { const S = on.get(e); return !!S && S.has(name); };
    /** what others hear of it */
    function tell(e) {
      const S = on.get(e), me = c.player.has(e); let bits = 0, by = 0; if (S) for (let i = 0; i < names.length; i++) { const q = S.get(names[i]), D = T[names[i]]; if (!q || !(D.tell === 'all' || D.tell === 'self' && me)) continue; bits |= 1 << i; if (q.by !== null && !by) by = q.by + 1; }
      const C = c.status.get(e); if (!bits) { if (C) c.status.delete(e); return; } if (!C) c.status.set(e, { on: bits, by }); else { if (C.on !== bits) C.on = bits; if (C.by !== by) C.by = by; }
    }
    function apply(e, name, { secs, by = null } = {}) {
      const D = known(name); if (D.not?.some(n => has(e, n))) return false; let S = on.get(e); const q = S?.get(name), t = secs ?? D.secs; if (!(t > 0)) return false;
      if (q) { q.left = Math.min(D.most ?? Infinity, D.adds ? q.left + t : Math.max(q.left, t)); if (by !== null) q.by = by; tell(e); events.emit('status', e, name, { secs: t, by, again: true }); return true; }
      if (!S) on.set(e, S = new Map()); S.set(name, { left: Math.min(D.most ?? Infinity, t), by }); tell(e); events.emit('status', e, name, { secs: t, by, again: false }); return true;
    }
    function clear(e, name, why = 'cleared') { known(name); const S = on.get(e); if (!S || !S.delete(name)) return false; if (!S.size) on.delete(e); tell(e); events.emit('statusOff', e, name, why); return true; }
    const forget = e => { if (on.delete(e) && c.status.has(e)) c.status.delete(e); }; ecs.onRemove('critter', forget); ecs.onRemove('player', forget);
    // what frees somebody
    const frees = (what, e) => { const S = on.get(e); if (S) for (const n of [...S.keys()]) if (T[n].ends?.includes(what)) clear(e, n, what); };
    events.on('burns', e => frees('burns', e)); events.on('critterShocked', e => frees('shocked', e)); events.on('jolted', s => frees('shocked', s.e)); events.on('fainted', s => frees('fainted', s.e));
    const api = {
      names, apply, clear, has, left: (e, name) => on.get(e)?.get(name)?.left ?? 0, table: T,
      stops(e, what) { const S = on.get(e), L = S && STOPS[what]; if (L) for (let i = 0; i < L.length; i++) if (S.has(L[i])) return L[i]; return null; },
      /** is he in somebody's hands (charmed, held)? */
      captive(e) { const S = on.get(e); if (S) for (const n of S.keys()) if (T[n].tied) return true; return false; },
      leader(e) { const S = on.get(e); if (S) for (const [n, q] of S) if (T[n].leads && q.by !== null) return q.by; return null; }, by: (e, name) => on.get(e)?.get(name)?.by ?? null,
      cure(e) { const S = on.get(e); if (S) for (const n of [...S.keys()]) if (T[n].cure) clear(e, n, 'cured'); },
      slow(e) { const S = on.get(e); let k = 1; if (S) for (const n of S.keys()) k *= T[n].slows ?? 1; return k; },
      update(dt) { for (const [e, S] of on) for (const [n, q] of S) if ((q.left -= dt) <= 0 || T[n].tied && q.by !== null && !c.pos.has(q.by)) clear(e, n, 'time'); },
    };
    commands.register('status', { usage: '/status name [seconds] [mobs]', help: 'puts somebody under something for a while: /status stunned 3 goblin, /status charmed 10 mime (it walks to you). Without mobs: yourself. Alone: the names', op: true, args: ['word?', 'number?', 'mobs?'], run(s, [name, secs, who]) { if (!name) return names.join(', '); if (!T[name]) throw new Error(`I do not know "${name}". There are: ${names.join(', ')}`); const l = who ? who.map(q => q.player?.e ?? q.e) : [s.e]; let n = 0; for (const e of l) if (api.apply(e, name, { secs, by: e === s.e ? null : s.e })) n++; return `${name}: ${n}`; } });
    return api;
  },
};
export default { systems: [status] };
