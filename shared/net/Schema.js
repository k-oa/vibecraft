// GameSchema: everything both sides must agree on, built from the module manifests (game/*/module.js):
//   - messages      name -> {id, dir: 'c2s' | 's2c', codec}
//   - components    replicated / persisted ECS components: name -> {id, sync, persist, codec}
//   - cell layers   sparse per-cell state (fire, charge...): name -> {id, codec for one value}
// Ids are assigned in sorted name order, so the client and the server get the same numbers as long as they load the
// same modules. `fingerprint` hashes every definition; the handshake compares it, so a client built from different
// modules is refused with a clear message instead of misreading bytes.
//
// Component `sync`: 'all' (every client in range), 'owner' (only the client whose player entity it is),
// 'others' (everyone except the owner: things the owner predicts itself, like its own position), or absent
// (server only). `persist: true` components are saved with the entity when its column unloads.
import { compile, Writer, Reader, hashString } from './codec.js';

/** messages with fixed ids: the handshake must be readable before fingerprints are compared */
const HANDSHAKE = {
  hello: { id: 1, dir: 'c2s', fields: { fingerprint: 'str', name: 'str', syncRadius: 'u16' } },
  kick: { id: 2, dir: 's2c', fields: { reason: 'str' } },
  welcome: { id: 3, dir: 's2c', fields: { session: 'u32', entity: 'u32', seed: 'f64', spawn: { x: 'f64', y: 'f64', z: 'f64' } } },
};
const FIRST_ID = 16;

export class GameSchema {
  constructor(manifests) {
    this.modules = manifests.map(m => m.name);
    this.messages = new Map(); this.byId = [];
    this.components = new Map(); this.componentsById = [];
    this.layers = new Map(); this.layersById = [];
    const msgDefs = { ...HANDSHAKE }, compDefs = {}, layerDefs = {};
    const add = (kind, defs, name, def, mod) => {
      if (defs[name]) throw new Error(`${kind} "${name}" defined twice (module ${mod})`);
      for (const f of Object.keys(def.fields || {})) if (f.startsWith('$')) throw new Error(`${kind} "${name}": field names may not start with $ (${f})`);
      defs[name] = { ...def, module: mod };
    };
    for (const m of manifests) {
      for (const [n, d] of Object.entries(m.messages || {})) add('message', msgDefs, n, d, m.name);
      for (const [n, d] of Object.entries(m.components || {})) add('component', compDefs, n, d, m.name);
      for (const [n, d] of Object.entries(m.cellStates || {})) add('cell state', layerDefs, n, d, m.name);
    }
    let id = FIRST_ID;
    for (const n of Object.keys(msgDefs).sort()) {
      const d = msgDefs[n]; if (d.dir !== 'c2s' && d.dir !== 's2c') throw new Error(`message ${n}: dir must be c2s or s2c`);
      const e = { name: n, id: HANDSHAKE[n] ? HANDSHAKE[n].id : id++, dir: d.dir, fields: d.fields || {}, codec: compile(d.fields || {}) };
      this.messages.set(n, e); this.byId[e.id] = e;
    }
    let cid = 0;
    for (const n of Object.keys(compDefs).sort()) {
      const d = compDefs[n];
      if (d.sync && !['all', 'owner', 'others'].includes(d.sync)) throw new Error(`component ${n}: bad sync ${d.sync}`);
      const f = d.fields || {}, flat = Object.values(f).every(t => typeof t === 'string' && !t.endsWith('[]') && t !== 'any') ? Object.keys(f) : null;
      const e = { name: n, id: cid++, sync: d.sync || null, persist: !!d.persist, fields: f, flat, codec: compile(f), module: d.module, revision: d.revision || null };
      this.components.set(n, e); this.componentsById[e.id] = e;
    }
    if (cid > 255) throw new Error('too many components');
    let lid = 0;
    for (const n of Object.keys(layerDefs).sort()) {
      const d = layerDefs[n], type = d.type || 'u8';
      const e = { name: n, id: lid++, type, persist: !!d.persist, codec: compile(type), module: d.module };
      this.layers.set(n, e); this.layersById[e.id] = e;
    }
    const sorted = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
    const strip = o => JSON.stringify(o, (k, v) => k === 'module' || k === 'doc' ? undefined : v);
    this.fingerprint = hashString(strip({ m: sorted(msgDefs), c: sorted(compDefs), l: sorted(layerDefs) }));
  }
  message(name) { const m = this.messages.get(name); if (!m) throw new Error('Unknown message ' + name); return m; }
  component(name) { return this.components.get(name); }
  layer(name) { const l = this.layers.get(name); if (!l) throw new Error('Unknown cell state layer ' + name + ' (is its module loaded?)'); return l; }

  encode(name, fields) {
    const m = this.message(name), w = new Writer(64);
    w.u16v(m.id); m.codec.write(w, fields); return w.finish();
  }
  /** decode a message into {$type: name, ...fields}; `expect` = the direction this side may receive (a server never accepts s2c messages) */
  decode(buf, expect) {
    const r = new Reader(buf), id = r.u16v(), m = this.byId[id];
    if (!m) throw new Error('unknown message id ' + id);
    if (expect && m.dir !== expect) throw new Error(`message ${m.name} sent the wrong way`);
    const out = m.codec.read(r); out.$type = m.name;
    if (!r.done) throw new Error(`message ${m.name}: ${r.u8.byteLength - r.p} extra bytes`);
    return out;
  }

  // ---- components: [u8 id][fields] records, used by entity replication and persistence
  writeComponent(w, name, data) { const c = this.components.get(name); w.u8v(c.id); c.codec.write(w, data); }
  readComponent(r) { const c = this.componentsById[r.u8v()]; if (!c) throw new Error('unknown component'); return [c.name, c.codec.read(r)]; }
  /**
   * Change detection for replication: changed(name, data, prev) compares a component with its previous snapshot and
   * returns the new snapshot when it differs, or null when it does not. Flat components (only numbers, bools,
   * strings) compare field values; components declared with `revision: 'field'` compare only that counter (their
   * owner increments it on every change: big arrays are not re-encoded every tick); others compare their encoded bytes.
   */
  changed(name, data, prev) {
    const c = this.components.get(name), f = c.flat;
    if (c.revision) { const r = data[c.revision]; return r === prev ? null : r; }   // the owner bumps it on every change
    if (f) {
      if (prev) { let same = true; for (let i = 0; i < f.length; i++) if (prev[i] !== data[f[i]]) { same = false; break; } if (same) return null; }
      const snap = new Array(f.length); for (let i = 0; i < f.length; i++) snap[i] = data[f[i]]; return snap;
    }
    const key = this.componentKey(name, data); return key === prev ? null : key;
  }
  /** stable value used to detect changes: the encoded bytes of the component, as a string */
  componentKey(name, data) { const c = this.components.get(name), w = new Writer(32); c.codec.write(w, data); let s = ''; for (let i = 0; i < w.p; i++) s += String.fromCharCode(w.u8[i]); return s; }
  /** a fresh copy with only the schema's fields (what the other side will see) */
  copyComponent(name, data) { const c = this.components.get(name), w = new Writer(32); c.codec.write(w, data); return c.codec.read(new Reader(w.finish())); }
}
