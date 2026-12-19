// Replication: runs last every tick and sends each client what changed near it. Nothing here knows about a feature:
// modules declare what is replicated (module.js), and this system diffs it.
//   - column_edits  full edit list of every edited column that comes into the client's sync radius
//   - blocks        cells changed this tick inside the radius
//   - cell_states   cell-state layer changes (fire, charge...) and a full snapshot of each column that comes into
//                   range (and a reset when it leaves, so nothing stale stays on the client)
//   - entities      entities near the client: spawn (all visible components), update (changed / removed
//                   components), remove. Changes are found by comparing each replicated component with the last tick,
//                   so systems just write their components; nothing has to be marked dirty.
// Visibility of a component (module.js "sync"): 'all', or 'owner' (only the client that owns the entity). The owner
// never receives the components its client predicts itself (owner.predicts, e.g. its own position).
import { COL, colKey, colFromKey, cellFromKey } from '../../shared/world/coords.js';
import { Writer } from '../../shared/net/codec.js';

export default {
  name: 'replication', order: 900, deps: ['world', 'sessions', 'ecs', 'schema', 'cellStates', 'serverConfig'],
  create({ world, sessions, ecs, schema, cellStates, serverConfig }) {
    const c = ecs.c, ENT_R = (serverConfig.simRadius + .5) * COL, cc = [0, 0], cell = [0, 0, 0];
    const synced = [...schema.components.values()].filter(d => d.sync);
    const inR = (p, x, z, r) => (x - p.x) ** 2 + (z - p.z) ** 2 <= r * r;
    const colCenterIn = (p, key, r) => { colFromKey(key, cc); return inR(p, cc[0] * COL + 8, cc[1] * COL + 8, r); };
    const state = s => s.net.cols ? s.net : Object.assign(s.net, { cols: new Set(), layerCols: new Set(), known: new Set(), lastCheck: -1 });

    // ---- blocks
    function syncColumns(s, p) {
      const r = s.syncRadius + COL, out = [], st = state(s);
      for (const key of world.editedCols) {
        if (st.cols.has(key) || !colCenterIn(p, key, r)) continue;
        colFromKey(key, cc); const ed = world.columnEdits(key, cc[0], cc[1]); st.cols.add(key);
        if (ed) out.push(ed);
      }
      for (const key of st.cols) if (!colCenterIn(p, key, r + 48)) st.cols.delete(key);
      if (out.length) s.send('column_edits', { cols: out });
    }
    function sendBlocks(s, p, changes) {
      const r = s.syncRadius + COL, st = state(s), xyz = [], cells = [];
      for (let i = 0; i < changes.length; i += 4) if (inR(p, changes[i], changes[i + 2], r)) {
        xyz.push(changes[i], changes[i + 1], changes[i + 2]); cells.push(changes[i + 3]);
        st.cols.add(colKey(Math.floor(changes[i] / COL), Math.floor(changes[i + 2] / COL)));
      }
      if (cells.length) s.send('blocks', { xyz: new Int32Array(xyz), cells: new Uint32Array(cells) });
    }

    // ---- cell-state layers
    const layers = [...cellStates.layers.values()];
    function snapshot(ck, out) {
      colFromKey(ck, cc);
      for (const L of layers) {
        const rec = out.get(L) || { layer: L.def.id, reset: [], xyz: [], values: [] }; out.set(L, rec);
        rec.reset.push(cc[0], cc[1]);
        for (const k of L.inColumn(ck)) { cellFromKey(k, cell); rec.xyz.push(cell[0], cell[1], cell[2]); rec.values.push(L.cells.get(k)); }
      }
    }
    function syncLayers(s, p, drained, full) {
      const st = state(s), r = s.syncRadius + COL, out = new Map();
      if (full) {
        for (const ck of cellStates.cols.keys()) if (!st.layerCols.has(ck) && colCenterIn(p, ck, r)) { st.layerCols.add(ck); snapshot(ck, out); }
        for (const ck of st.layerCols) if (!colCenterIn(p, ck, r + 48)) {
          st.layerCols.delete(ck); colFromKey(ck, cc);
          for (const L of layers) { const rec = out.get(L) || { layer: L.def.id, reset: [], xyz: [], values: [] }; out.set(L, rec); rec.reset.push(cc[0], cc[1]); }
        }
      }
      for (const d of drained) {
        for (let i = 0; i < d.keys.length; i++) {
          cellFromKey(d.keys[i], cell); if (!inR(p, cell[0], cell[2], r)) continue;
          const ck = colKey(Math.floor(cell[0] / COL), Math.floor(cell[2] / COL));
          if (!st.layerCols.has(ck)) { st.layerCols.add(ck); snapshot(ck, out); continue; }   // the snapshot includes this change
          const rec = out.get(d.layer) || { layer: d.layer.def.id, reset: [], xyz: [], values: [] }; out.set(d.layer, rec);
          rec.xyz.push(cell[0], cell[1], cell[2]); rec.values.push(d.values[i]);
        }
      }
      if (out.size) s.send('cell_states', { layers: [...out.values()].map(r => ({ layer: r.layer, reset: new Int32Array(r.reset), xyz: new Int32Array(r.xyz), values: new Uint32Array(r.values) })) });
    }

    // ---- entities
    let prev = new Map();   // entity -> Map<component, snapshot> (schema.changed)
    function diffEntities() {
      const cur = new Map(), changed = new Map(), gone = new Map();
      for (const d of synced) for (const [e, data] of c[d.name]) {
        let m = cur.get(e); if (!m) cur.set(e, m = new Map());
        const pm = prev.get(e), old = pm && pm.get(d.name), snap = schema.changed(d.name, data, old);
        m.set(d.name, snap || old);
        if (snap) { let s = changed.get(e); if (!s) changed.set(e, s = []); s.push(d.name); }
      }
      for (const [e, pm] of prev) {
        const m = cur.get(e); if (!m) continue;
        for (const n of pm.keys()) if (!m.has(n)) { let s = gone.get(e); if (!s) gone.set(e, s = []); s.push(schema.component(n).id); }
      }
      prev = cur;
      return { cur, changed, gone };
    }
    const visibleTo = (s, e, name) => {
      const d = schema.component(name), o = c.owner.get(e), mine = !!o && o.session === s.id;
      if (d.sync === 'owner' && !mine) return false;
      if (mine && o.predicts && o.predicts.includes(name)) return false;
      return true;
    };
    function encodeComps(s, e, names) {
      const w = new Writer(64); let n = 0; w.u8v(0);
      for (const name of names) { if (!visibleTo(s, e, name)) continue; schema.writeComponent(w, name, c[name].get(e)); n++; }
      if (!n) return null;
      w.u8[0] = n; return new Uint8Array(w.finish());
    }
    function syncEntities(s, p, diff) {
      const st = state(s), spawn = [], update = [], remove = [];
      for (const e of diff.cur.keys()) {
        const q = c.pos.get(e), own = c.owner.get(e)?.session === s.id;
        const near = own || !q || inR(p, q.x, q.z, ENT_R);
        if (!st.known.has(e)) {
          if (!near) continue;
          const comps = encodeComps(s, e, diff.cur.get(e).keys());
          st.known.add(e); spawn.push({ id: e, comps: comps || new Uint8Array([0]) });
          continue;
        }
        if (!own && q && !inR(p, q.x, q.z, ENT_R + 8)) { st.known.delete(e); remove.push(e); continue; }
        const ch = diff.changed.get(e), gn = diff.gone.get(e);
        if (!ch && !gn) continue;
        const comps = ch ? encodeComps(s, e, ch) : null;
        if (comps || gn) update.push({ id: e, comps: comps || new Uint8Array([0]), gone: new Uint8Array(gn || []) });
      }
      for (const e of st.known) if (!diff.cur.has(e)) { st.known.delete(e); remove.push(e); }
      if (spawn.length || update.length || remove.length) s.send('entities', { spawn, update, remove: new Uint32Array(remove) });
    }

    let tick = 0;
    return {
      /** bytes sent per client (debug) */
      stats: () => [...sessions].map(s => ({ id: s.id, bytes: s.endpoint.bytesOut, msgs: s.endpoint.sent })),
      update() {
        tick++;
        const changes = world.drainChanges(), drained = cellStates.drain(), diff = diffEntities();
        for (const s of sessions) {
          const p = sessions.pos(s); if (!p) continue;
          const st = state(s), full = st.lastCheck < 0 || tick - st.lastCheck >= 10;
          if (full) { syncColumns(s, p); st.lastCheck = tick; }
          if (changes.length) sendBlocks(s, p, changes);
          syncLayers(s, p, drained, full);
          syncEntities(s, p, diff);
        }
      },
    };
  },
};
