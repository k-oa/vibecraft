// Runs last every tick: sends each client what changed near it.
//   - COLUMN_EDITS: full edit list of every edited column that came into the client's sync radius
//   - BLOCKS: cells changed this tick inside the radius
//   - FIRE / CHARGE: burning faces (x,y,z,mask) and shock waves inside the radius
//   - ENTITY_*: networked entities inside the simulated area (spawn / move / data / remove)
//   - PLAYERS: the other players
import { S2C } from '../../shared/protocol/messages.js';
import { COL, colKey, colFromKey } from '../../shared/world/coords.js';

export default {
  name: 'net', order: 900, deps: ['world', 'sessions', 'ecs', 'tracker', 'serverConfig', 'system:fire', 'system:shock'],
  create({ world, sessions, ecs, tracker, serverConfig, 'system:fire': fire, 'system:shock': shock }) {
    const c = ecs.c, ENT_R = (serverConfig.simRadius + .5) * COL, cc = [0, 0];
    const inR = (p, x, z, r) => (x - p.x) ** 2 + (z - p.z) ** 2 <= r * r;
    function syncColumns(s, p) {
      const r = s.syncRadius + COL, out = [], transfer = [];
      for (const key of world.editedCols) {
        if (s.sentCols.has(key)) continue;
        colFromKey(key, cc); const x = cc[0] * COL + 8, z = cc[1] * COL + 8;
        if (!inR(p, x, z, r)) continue;
        const ed = world.columnEdits(key, cc[0], cc[1]); s.sentCols.add(key);
        if (ed) { out.push(ed); transfer.push(ed.idx.buffer, ed.cells.buffer); }
      }
      for (const key of s.sentCols) { colFromKey(key, cc); if (!inR(p, cc[0] * COL + 8, cc[1] * COL + 8, r + 48)) s.sentCols.delete(key); }
      if (out.length) s.send(S2C.COLUMN_EDITS, { cols: out }, transfer);
    }
    function filterXYZ(list, stride, p, r, s, markCols) {
      const out = [];
      for (let i = 0; i < list.length; i += stride) if (inR(p, list[i], list[i + 2], r)) {
        for (let k = 0; k < stride; k++) out.push(list[i + k]);
        if (markCols) s.sentCols.add(colKey(Math.floor(list[i] / COL), Math.floor(list[i + 2] / COL)));
      }
      return out;
    }
    function syncEntities(s, p) {
      const spawn = [], ids = [], xyz = [], vel = [], gone = [];
      for (const [e, n] of c.net) {
        const q = c.pos.get(e), v = c.vel.get(e), near = inR(p, q.x, q.z, ENT_R);
        if (!near) continue;
        if (!s.knownEntities.has(e)) { s.knownEntities.add(e); spawn.push({ id: e, kind: n.kind, x: q.x, y: q.y, z: q.z, vx: v.x, vy: v.y, vz: v.z, data: { ...n.data } }); continue; }
        if (tracker.moved.has(e)) { ids.push(e); xyz.push(q.x, q.y, q.z); vel.push(v.x, v.y, v.z); }
        if (tracker.changed.has(e)) s.send(S2C.ENTITY_DATA, { id: e, data: { ...n.data } });
      }
      for (const e of s.knownEntities) { const q = c.pos.get(e); if (!c.net.has(e) || !inR(p, q.x, q.z, ENT_R + 8)) { gone.push(e); s.knownEntities.delete(e); } }
      if (spawn.length) s.send(S2C.ENTITY_SPAWN, { list: spawn });
      if (ids.length) { const a = new Float64Array(ids), b = new Float32Array(xyz), d = new Float32Array(vel); s.send(S2C.ENTITY_MOVE, { ids: a, xyz: b, vel: d }, [a.buffer, b.buffer, d.buffer]); }
      if (gone.length) s.send(S2C.ENTITY_REMOVE, { ids: gone });
    }
    let tick = 0;
    return {
      update() {
        tick++;
        const changes = world.drainChanges(), fires = fire.drain(), waves = shock.drain();
        for (const s of sessions) {
          const p = sessions.pos(s), r = s.syncRadius;
          if (!s.lastColCheck || tick % 10 === 0) { syncColumns(s, p); s.lastColCheck = tick; }
          if (changes.length) {
            const f = filterXYZ(changes, 4, p, r + COL, s, true);
            if (f.length) {
              const xyz = new Int32Array(f.length / 4 * 3), cells = new Uint32Array(f.length / 4);
              for (let i = 0, j = 0; i < f.length; i += 4, j++) { xyz[j * 3] = f[i]; xyz[j * 3 + 1] = f[i + 1]; xyz[j * 3 + 2] = f[i + 2]; cells[j] = f[i + 3]; }
              s.send(S2C.BLOCKS, { xyz, cells }, [xyz.buffer, cells.buffer]);
            }
          }
          if (fires.length) { const f = filterXYZ(fires, 4, p, r); if (f.length) s.send(S2C.FIRE, { cells: new Int32Array(f) }); }
          for (const w of waves) if (inR(p, w.x, w.z, r)) s.send(S2C.CHARGE, { cells: w.cells.slice() });
          syncEntities(s, p);
          if (sessions.size > 1) {
            const list = [];
            for (const o of sessions) if (o !== s) { const t = sessions.pos(o); list.push({ id: o.id, ...t }); }
            s.send(S2C.PLAYERS, { list });
          }
        }
        tracker.flushFlags();
      },
    };
  },
};
