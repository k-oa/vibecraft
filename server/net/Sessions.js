// Connected players. A session = one client connection + its player entity (components: transform, inventory, player).
import { S2C } from '../../shared/protocol/messages.js';

export class Session {
  constructor(id, endpoint, e) {
    this.id = id; this.endpoint = endpoint; this.e = e;
    this.syncRadius = 160;
    this.sentCols = new Set();      // columns whose full edits this client has
    this.knownEntities = new Set(); // entity ids this client has spawned
    this.lastColCheck = null;
  }
  send(type, fields, transfer) { this.endpoint.send(type, fields, transfer); }
  say(text) { this.send(S2C.SAY, { text }); }
}

export class Sessions {
  constructor(ecs) { this.ecs = ecs; this.map = new Map(); this.nextId = 1; }
  add(endpoint, e) { const s = new Session(this.nextId++, endpoint, e); this.map.set(s.id, s); return s; }
  remove(s) { this.map.delete(s.id); }
  [Symbol.iterator]() { return this.map.values(); }
  get size() { return this.map.size; }
  pos(s) { return this.ecs.c.transform.get(s.e); }
  sendInventory(s) { const i = this.ecs.c.inventory.get(s.e); s.send(S2C.INVENTORY, { raw: i.raw, baked: i.baked, bucket: i.bucket }); }
  /** nearest session to a point, with its squared distance */
  nearest(x, y, z) {
    let best = null, bd = Infinity;
    for (const s of this.map.values()) { const p = this.pos(s), d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = s; } }
    return best ? { session: best, d2: bd } : null;
  }
}
