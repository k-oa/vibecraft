// Minimal WebSocket server (RFC 6455) on node:http, no dependencies: binary messages, ping/pong, close, fragmented
// frames. Each connection is wrapped as a Transport (send(buf), onMessage(fn), onClose(fn), close()), the same
// interface as the single-player Worker port, so the game server cannot tell the difference.
import http from 'node:http';
import crypto from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11', MAX_MESSAGE = 1 << 22;

export function createWebSocketServer({ port, host = '0.0.0.0', onConnection, onRequest }) {
  const server = http.createServer((req, res) => { if (onRequest) onRequest(req, res); else { res.writeHead(426); res.end('WebSocket only'); } });
  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') { socket.destroy(); return; }
    const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.setNoDelay(true);
    onConnection(new SocketTransport(socket), req);
  });
  server.listen(port, host);
  return server;
}

class SocketTransport {
  constructor(socket) {
    this.socket = socket; this.fn = null; this.closeFns = []; this.closed = false;
    this.buf = Buffer.alloc(0); this.parts = []; this.partLen = 0;
    socket.on('data', d => { this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d; try { this.parse(); } catch (e) { this.close(); } });
    socket.on('close', () => this.finish());
    socket.on('error', () => this.finish());
  }
  parse() {
    for (;;) {
      const b = this.buf; if (b.length < 2) return;
      const fin = b[0] & 0x80, op = b[0] & 0x0f, masked = b[1] & 0x80; let len = b[1] & 0x7f, o = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); o = 4; }
      else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); o = 10; }
      if (!masked || len > MAX_MESSAGE) throw new Error('bad frame');   // clients must mask
      if (b.length < o + 4 + len) return;
      const mask = b.subarray(o, o + 4), data = Buffer.from(b.subarray(o + 4, o + 4 + len));
      for (let i = 0; i < len; i++) data[i] ^= mask[i & 3];
      this.buf = b.subarray(o + 4 + len);
      if (op === 8) { this.close(); return; }
      if (op === 9) { this.frame(10, data); continue; }
      if (op === 10) continue;
      if (op === 0 || op === 1 || op === 2) {
        this.parts.push(data); this.partLen += len; if (this.partLen > MAX_MESSAGE) throw new Error('message too big');
        if (!fin) continue;
        const all = this.parts.length === 1 ? this.parts[0] : Buffer.concat(this.parts); this.parts = []; this.partLen = 0;
        if (this.fn) this.fn(all.buffer.slice(all.byteOffset, all.byteOffset + all.length));
      }
    }
  }
  frame(op, payload) {
    if (this.closed) return;
    const n = payload.length, head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
    if (n >= 126 && n < 65536) { head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(n, 2); }
    else if (n >= 65536) { head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
    this.socket.write(Buffer.concat([head, payload]));
  }
  send(buf) { this.frame(2, Buffer.from(buf)); }
  onMessage(fn) { this.fn = fn; }
  onClose(fn) { this.closeFns.push(fn); }
  close() { if (this.closed) return; this.frame(8, Buffer.alloc(0)); this.closed = true; this.socket.end(); this.finish(); }
  finish() { if (this.done) return; this.done = true; this.closed = true; for (const f of this.closeFns) f(); }
}
