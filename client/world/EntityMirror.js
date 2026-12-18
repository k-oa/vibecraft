// Client copy of the server's networked entities (apples, arrows...). Server state: x,y,z, vx,vy,vz, data; `age` = seconds
// since the last server update (views extrapolate with it). Views subscribe per kind with on(kind, {spawn, data, remove}).
import { S2C } from '../../shared/protocol/messages.js';

export class EntityMirror {
  constructor({ net }) {
    this.map = new Map(); this.views = new Map();
    const view = (k, f, ...a) => { const v = this.views.get(k); if (v && v[f]) v[f](...a); };
    net.on(S2C.ENTITY_SPAWN, m => { for (const e of m.list) { e.age = 0; this.map.set(e.id, e); view(e.kind, 'spawn', e); } });
    net.on(S2C.ENTITY_MOVE, m => {
      for (let i = 0; i < m.ids.length; i++) {
        const e = this.map.get(m.ids[i]); if (!e) continue;
        e.x = m.xyz[i * 3]; e.y = m.xyz[i * 3 + 1]; e.z = m.xyz[i * 3 + 2]; e.vx = m.vel[i * 3]; e.vy = m.vel[i * 3 + 1]; e.vz = m.vel[i * 3 + 2]; e.age = 0;
      }
    });
    net.on(S2C.ENTITY_DATA, m => { const e = this.map.get(m.id); if (e) { Object.assign(e.data, m.data); view(e.kind, 'data', e); } });
    net.on(S2C.ENTITY_REMOVE, m => { for (const id of m.ids) { const e = this.map.get(id); if (e) { view(e.kind, 'remove', e); this.map.delete(id); } } });
  }
  on(kind, handlers) { this.views.set(kind, handlers); }
  *ofKind(kind) { for (const e of this.map.values()) if (e.kind === kind) yield e; }
}
