// Entities from prefabs (shared/resources/entities.json) and their persistence.
//   const e = entities.spawn('apple', {x, y, z}, { vel: {x,y,z}, components: { pickup: { delay: 0 } } })
//   entities.remove(e)
// A spawned entity gets: prefab {name}, pos, vel, and the prefab's components (deep copies, overridden per field by
// options.components). Its material (chemistry) is the prefab's: entities.props(e).
// `matter` (server only) = what the thing is made of and how big it is: {props, w, h, y0, alive}. Chemistry, buoyancy and electricity read only
// that, so whoever spawns something unusual says so: spawn('fallingBlock', pos, { matter: { props: registry.props(id) } }).
// Persistence: when a column unloads, entities standing in it are removed; those whose prefab has "persist" (and no
// `transient` component) are saved with the column as encoded components (schema "persist" components only) and
// spawned again when it loads. The encoding is the same binary format as the network, so saving to disk later is
// writing those bytes.
import { COL } from '../../shared/world/coords.js';
import { Writer, Reader } from '../../shared/net/codec.js';

// deep copy that keeps typed arrays (grid cells, wheel angles) as typed arrays
const clone = v => ArrayBuffer.isView(v) ? v.slice() : Array.isArray(v) ? v.map(clone) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;

export class Entities {
  constructor({ ecs, prefabs, schema, events }) {
    this.ecs = ecs; this.prefabs = prefabs; this.schema = schema; this.events = events;
    const c = ecs.c, inCol = (p, col) => Math.floor(p.x / COL) === col.cx && Math.floor(p.z / COL) === col.cz;
    const persisted = [...schema.components.values()].filter(d => d.persist).map(d => d.name);
    events.on('columnUnloading', (col, extra) => {
      for (const [e, pf] of [...c.prefab]) {
        const p = c.pos.get(e); if (!p || c.owner.has(e) || !inCol(p, col)) continue;
        if (prefabs.get(pf.name).persist && !c.transient.has(e)) {
          const w = new Writer(64); w.str(pf.name); const names = persisted.filter(n => c[n].has(e)); w.u8v(names.length);
          for (const n of names) schema.writeComponent(w, n, c[n].get(e));
          (extra.entities ||= []).push(w.finish());
        }
        this.remove(e);
      }
    });
    events.on('columnLoaded', (col, extra) => {
      for (const buf of extra.entities || []) {
        const r = new Reader(buf), name = r.str(), n = r.u8v(), comps = {};
        for (let i = 0; i < n; i++) { const [k, v] = schema.readComponent(r); comps[k] = v; }
        if (!prefabs.has(name) || !comps.pos) continue;
        const { pos, vel, ...rest } = comps;
        this.spawn(name, pos, { vel, components: rest });
      }
    });
  }
  spawn(name, pos, { vel = null, components = {}, matter = null } = {}) {
    const pf = this.prefabs.get(name), e = this.ecs.spawn(), c = this.ecs.c;
    c.prefab.set(e, { name });
    c.pos.set(e, { x: pos.x, y: pos.y, z: pos.z });
    c.vel.set(e, vel ? { x: vel.x, y: vel.y, z: vel.z } : { x: 0, y: 0, z: 0 });
    for (const [k, v] of Object.entries(pf.components)) c[k].set(e, { ...clone(v), ...(components[k] || {}) });
    for (const [k, v] of Object.entries(components)) if (!(k in pf.components)) c[k].set(e, clone(v));
    if (matter || pf.material !== 'none') c.matter.set(e, { props: pf.props, w: pf.size[0], h: pf.size[1], y0: pf.size[2], alive: pf.alive, ...matter });
    this.events.emit('entitySpawned', e, name);
    return e;
  }
  remove(e) { this.ecs.destroy(e); }
  /** what an entity is made of (materials.json properties), or null */
  props(e) { const m = this.ecs.c.matter.get(e); return m ? m.props : null; }
}
