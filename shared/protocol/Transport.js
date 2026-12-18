// Transport = how messages travel. Both ends only see this interface:
//   send(msg, transfer?)   onMessage(fn)   close()
// Endpoint adds typed dispatch on top: endpoint.on(TYPE, fn), endpoint.send(TYPE, fields, transfer?).
//
// Implementations:
//   PortTransport  - wraps a Worker / MessagePort / worker global scope (local single player: server in a Web Worker)
//   (later) WebSocketTransport + a codec for a dedicated server. Nothing else in the game needs to change.
export class PortTransport {
  constructor(port) { this.port = port; }
  send(msg, transfer) { this.port.postMessage(msg, transfer || []); }
  onMessage(fn) { this.port.onmessage = e => fn(e.data); }
  close() { if (this.port.terminate) this.port.terminate(); else if (this.port.close) this.port.close(); }
}

export class Endpoint {
  constructor(transport) {
    this.transport = transport; this.handlers = new Map(); this.unhandled = null;
    transport.onMessage(m => {
      const h = this.handlers.get(m.t);
      if (h) for (const f of h) f(m); else if (this.unhandled) this.unhandled(m);
    });
  }
  on(type, fn) { let a = this.handlers.get(type); if (!a) this.handlers.set(type, a = []); a.push(fn); }
  send(type, fields = {}, transfer) { fields.t = type; this.transport.send(fields, transfer); }
  /** resolves with the next message of this type */
  once(type) { return new Promise(res => { const f = m => { const a = this.handlers.get(type); a.splice(a.indexOf(f), 1); res(m); }; this.on(type, f); }); }
}
