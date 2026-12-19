// Connected players and the server side of the protocol.
//   net.on('place', (session, msg) => ...)     handle a client message (any module); runs only for joined sessions
//   net.send(session, 'say', {text})           one client
//   net.broadcast('emote', fields, except)     every joined client (but `except`)
// A session = one client connection + its player entity (components: owner {session, predicts}, pos, ...).
// Events (EventBus): 'join' (session) after WELCOME was sent, 'leave' (session) before its entity is destroyed.
import { Endpoint } from '../../shared/net/Transport.js';

export class Session {
  constructor(id, endpoint, e, name) {
    this.id = id; this.endpoint = endpoint; this.e = e; this.name = name;
    this.syncRadius = 160;
    this.op = false;                // may run operator commands (/tp, /fly...)
    this.net = {};                  // replication bookkeeping (server/net/Replication.js)
  }
  send(name, fields) { this.endpoint.send(name, fields); }
  say(text) { this.send('say', { text }); }
}

export class Sessions {
  constructor({ ecs, schema, events, onError }) {
    this.ecs = ecs; this.schema = schema; this.events = events; this.map = new Map(); this.nextId = 1; this.handlers = new Map();
    this.onError = onError || ((err, m) => console.error('net' + (m ? ' ' + m.$type : '') + ':', err));
  }
  [Symbol.iterator]() { return this.map.values(); }
  get size() { return this.map.size; }
  get(id) { return this.map.get(id); }
  /** register a handler for a client message: fn(session, msg) */
  on(name, fn) { this.schema.message(name); let a = this.handlers.get(name); if (!a) this.handlers.set(name, a = []); a.push(fn); }
  send(s, name, fields) { s.send(name, fields); }
  broadcast(name, fields, except = null) { for (const s of this.map.values()) if (s !== except) s.send(name, fields); }
  /**
   * A new connection. onHello(endpoint, msg) decides: it returns a Session (joined) or null (refused: it kicked).
   * Until then only 'hello' is accepted.
   */
  accept(transport, onHello) {
    const ep = new Endpoint(transport, this.schema, 'c2s', { onError: this.onError });
    let session = null;
    ep.unhandled = m => {
      if (!session) { if (m.$type === 'hello') { session = onHello(ep, m); if (session) { this.map.set(session.id, session); this.events.emit('join', session); } } return; }
      const h = this.handlers.get(m.$type); if (!h) return;
      for (const f of h) { try { f(session, m); } catch (err) { this.onError(err, m); } }
    };
    const close = () => { if (!session || !this.map.has(session.id)) return; this.events.emit('leave', session); this.ecs.destroy(session.e); this.map.delete(session.id); };
    if (transport.onClose) transport.onClose(close);
    return { close() { close(); ep.close(); }, get session() { return session; } };
  }
  /** position of a session's player (the pos component of its entity) */
  pos(s) { return this.ecs.c.pos.get(s.e); }
  /** nearest session to a point, with its squared distance */
  nearest(x, y, z) {
    let best = null, bd = Infinity;
    for (const s of this.map.values()) { const p = this.pos(s); if (!p) continue; const d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = s; } }
    return best ? { session: best, d2: bd } : null;
  }
}
