// Transport = how bytes travel. Every transport carries ArrayBuffers produced by the schema codec (GameSchema), the
// same bytes in single player and online. Both ends only see this interface:
//   send(buffer)   onMessage(fn(buffer))   onClose(fn)   close()
// Implementations:
//   PortTransport      a Worker / MessagePort / worker global scope (single player: server in a Web Worker)
//   WebSocketTransport browser or Node WebSocket (dedicated server, see server/node/)
//   loopbackPair()     two connected in-memory ends (tests, bots)
// Endpoint adds message names on top: endpoint.on('blocks', fn), endpoint.send('place', {...}).

export class PortTransport {
  constructor(port) { this.port = port; this.closeFns = []; }
  send(buf) { this.port.postMessage(buf, [buf]); }
  onMessage(fn) { this.port.onmessage = e => fn(e.data); }
  onClose(fn) { this.closeFns.push(fn); }
  close() { if (this.port.terminate) this.port.terminate(); else if (this.port.close) this.port.close(); for (const f of this.closeFns) f(); }
}

export class WebSocketTransport {
  constructor(ws) {
    this.ws = ws; ws.binaryType = 'arraybuffer'; this.fn = null; this.closeFns = []; this.queue = [];
    ws.addEventListener('message', e => { if (this.fn) this.fn(e.data); });
    ws.addEventListener('close', () => { for (const f of this.closeFns) f(); });
    ws.addEventListener('open', () => { for (const b of this.queue) ws.send(b); this.queue = []; });
  }
  send(buf) { if (this.ws.readyState === 1) this.ws.send(buf); else if (this.ws.readyState === 0) this.queue.push(buf); }
  onMessage(fn) { this.fn = fn; }
  onClose(fn) { this.closeFns.push(fn); }
  close() { this.ws.close(); }
}

/** two connected in-memory transports. `async: false` delivers immediately (deterministic tests). */
export function loopbackPair({ async = false } = {}) {
  const mk = () => ({ fn: null, closeFns: [], peer: null, open: true,
    send(buf) { if (!this.open) return; const p = this.peer, b = buf.slice(0); if (async) queueMicrotask(() => p.fn && p.fn(b)); else if (p.fn) p.fn(b); },
    onMessage(fn) { this.fn = fn; },
    onClose(fn) { this.closeFns.push(fn); },
    close() { if (!this.open) return; this.open = this.peer.open = false; for (const f of this.closeFns.concat(this.peer.closeFns)) f(); },
  });
  const a = mk(), b = mk(); a.peer = b; b.peer = a; return [a, b];
}

/**
 * Named messages over a transport. `receives` is the direction this side accepts ('c2s' on the server, 's2c' on the
 * client). A message that fails to decode, or a handler that throws, is reported to onError and dropped: a bad
 * packet never takes the game down.
 */
export class Endpoint {
  constructor(transport, schema, receives, { onError } = {}) {
    this.transport = transport; this.schema = schema; this.receives = receives;
    this.handlers = new Map(); this.unhandled = null; this.sent = 0; this.bytesOut = 0; this.bytesIn = 0; this.held = null; this.pass = null;
    this.onError = onError || ((err, m) => console.error('net' + (m ? ' ' + m.$type : '') + ':', err));
    transport.onMessage(buf => {
      let m;
      this.bytesIn += buf.byteLength;
      try { m = schema.decode(buf, receives); } catch (err) { this.onError(err, null); return; }
      if (this.held && !this.pass.has(m.$type)) this.held.push(m); else this.dispatch(m);
    });
  }
  dispatch(m) {
    const h = this.handlers.get(m.$type);
    if (!h) { if (this.unhandled) this.unhandled(m); return; }
    for (const f of h) { try { f(m); } catch (err) { this.onError(err, m); } }
  }
  on(name, fn) { this.schema.message(name); let a = this.handlers.get(name); if (!a) this.handlers.set(name, a = []); a.push(fn); return () => a.splice(a.indexOf(fn), 1); }
  send(name, fields = {}) { const buf = this.schema.encode(name, fields); this.sent++; this.bytesOut += buf.byteLength; this.transport.send(buf); }
  /** queue incoming messages (except `pass`) until release(): the client holds them while it builds its systems */
  hold(pass = ['welcome', 'kick']) { this.held = []; this.pass = new Set(pass); }
  release() { const q = this.held || []; this.held = null; for (const m of q) this.dispatch(m); }
  /** resolves with the next message of this type */
  once(name) { return new Promise(res => { const off = this.on(name, m => { off(); res(m); }); }); }
  close() { this.transport.close(); }
}
