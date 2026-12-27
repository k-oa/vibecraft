// Client copy of the server's replicated entities (server/net/Replication.js). Each server entity becomes a client
// ECS entity with the same replicated components (pos, vel, prefab, cooked, avatar...), so views are ordinary
// systems that query components:
//   for (const [e, pos] of ecs.query('prefab', 'pos')) ...      ecs.onAdd('prefab', (e, p) => ...)
// Component objects are updated in place (views may keep references). `net` {id} holds the server id; `netAge`
// {t} the seconds since the last pos update (views extrapolate with it, see vanilla/entities/client.js).
// The local player's server entity is bound to the client's own player entity (bind()): it receives the
// components only its owner sees (inventory, abilities) but never the ones the client predicts (pos, avatar).
// Events: 'replica:spawn' (e), 'replica:remove' (e), 'replica:<component>' (e, data) on every change of a component.
import { Reader } from '../../shared/net/codec.js';

export class Replica {
  constructor({ net, ecs, schema, events }) {
    this.ecs = ecs; this.schema = schema; this.events = events;
    this.toLocal = new Map(); this.bound = new Set();
    const c = ecs.c;
    const apply = (e, bytes) => {
      if (!bytes.length) return;
      const r = new Reader(bytes), n = r.u8v(), recs = [];
      for (let i = 0; i < n; i++) recs.push(schema.readComponent(r));
      recs.sort((a, b) => (a[0] === 'prefab') - (b[0] === 'prefab'));   // prefab last: when it appears, the rest is there
      for (const [name, data] of recs) {
        const cur = c[name].get(e);
        if (cur && typeof cur === 'object' && !Array.isArray(cur)) Object.assign(cur, data); else c[name].set(e, data);
        if (name === 'pos') { const a = c.netAge.get(e); if (a) a.t = 0; else c.netAge.set(e, { t: 0 }); }
        events.emit('replica:' + name, e, c[name].get(e));
      }
    };
    net.on('entities', m => {
      for (const s of m.spawn) {
        let e = this.toLocal.get(s.id);
        if (e === undefined) { e = ecs.spawn(); this.toLocal.set(s.id, e); c.net.set(e, { id: s.id }); }
        apply(e, s.comps);
        events.emit('replica:spawn', e);
      }
      for (const u of m.update) {
        const e = this.toLocal.get(u.id); if (e === undefined) continue;
        apply(e, u.comps);
        for (const id of u.gone) { const d = schema.componentsById[id]; if (d) c[d.name].delete(e); }
      }
      for (const id of m.remove) {
        const e = this.toLocal.get(id); if (e === undefined) continue;
        this.toLocal.delete(id);
        if (this.bound.has(e)) continue;   // never destroy the local player
        events.emit('replica:remove', e); ecs.destroy(e);
      }
    });
  }
  /** the server entity `serverId` is the local entity `e` (the own player) */
  bind(serverId, e) { this.toLocal.set(serverId, e); this.bound.add(e); this.ecs.c.net.set(e, { id: serverId }); }
  local(serverId) { return this.toLocal.get(serverId); }
}
