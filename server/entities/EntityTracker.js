// Networked entities. A system that owns an entity kind (apples, arrows...) registers it here; NetSystem then tells
// each client when it comes into range (ENTITY_SPAWN), moves (ENTITY_MOVE), changes data (ENTITY_DATA) or goes away.
// Components used: net {kind, data}, pos {x,y,z}, vel {x,y,z}.
export class EntityTracker {
  constructor(ecs) { this.ecs = ecs; this.moved = new Set(); this.changed = new Set(); }
  add(e, kind, pos, vel, data = {}) {
    const c = this.ecs.c; c.net.set(e, { kind, data }); c.pos.set(e, pos); c.vel.set(e, vel || { x: 0, y: 0, z: 0 });
    return e;
  }
  markMoved(e) { this.moved.add(e); }
  setData(e, patch) { const n = this.ecs.c.net.get(e); if (!n) return; Object.assign(n.data, patch); this.changed.add(e); }
  remove(e) { this.ecs.destroy(e); this.moved.delete(e); this.changed.delete(e); }
  flushFlags() { this.moved.clear(); this.changed.clear(); }
}
