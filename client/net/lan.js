// Local network multiplayer (one Wi-Fi) on top of the app's native LAN layer (window.Lan:
// platform/android/java/app/vibecraft/Lan.java). On start, the game looks for a host on the local network for about a
// second; if one runs the same game version (protocol fingerprint), it joins it, otherwise it starts its own world and
// becomes a host others can join.
//   Joining: the host connection is a NativeTransport (id 0) instead of the server worker.
//   Hosting: each player who joins gets a MessageChannel to the server worker (server/main.worker.js), and this page
//   relays bytes between the native connection and that channel. Same encoded messages as every other transport.
// Without window.Lan (a desktop browser) none of this runs: single player as before, or ?server=ws://… .

const native = () => globalThis.Lan || null;
export const lanAvailable = () => !!native();

function toB64(buf) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(b64) {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}

/** one poller for the native event queue, dispatching per connection */
const handlers = new Map();   // id -> {message(buf), close()}
let onOpen = null, timer = 0;
function startPolling() {
  if (timer) return;
  timer = setInterval(() => {
    const ev = native().poll(); if (!ev) return;
    for (const line of ev.split('\n')) {
      const sp = line.indexOf(' '), kind = line.slice(0, sp), rest = line.slice(sp + 1);
      if (kind === 'm') { const sp2 = rest.indexOf(' '), h = handlers.get(+rest.slice(0, sp2)); if (h) h.message(fromB64(rest.slice(sp2 + 1))); }
      else if (kind === 'o') { const [id, ip] = rest.split(' '); if (onOpen) onOpen(+id, ip); }
      else if (kind === 'c') { const h = handlers.get(+rest); handlers.delete(+rest); if (h) h.close(); }
      else if (kind === 'e') console.warn('[lan]', rest);
    }
  }, 8);
}

/** a connection through the native layer, shaped like the other transports (shared/net/Transport.js) */
export class NativeTransport {
  constructor(id) {
    this.id = id; this.fn = null; this.closeFns = []; this.open = true;
    handlers.set(id, { message: b => this.fn && this.fn(b), close: () => { this.open = false; for (const f of this.closeFns) f(); } });
    startPolling();
  }
  send(buf) { if (this.open) native().send(this.id, toB64(buf)); }
  onMessage(fn) { this.fn = fn; }
  onClose(fn) { this.closeFns.push(fn); }
  close() { if (this.open) native().close(this.id); }
}

/** look for hosts on the local network: resolves to the first host with this fingerprint, or null */
export async function findHost(fingerprint, ms = 1000) {
  const lan = native(); if (!lan) return null;
  lan.discover(ms);
  const end = performance.now() + ms + 100;
  while (performance.now() < end) {
    await new Promise(r => setTimeout(r, 100));
    let hosts = []; try { hosts = JSON.parse(lan.found()); } catch { }
    const h = hosts.find(x => x.fp === fingerprint);
    if (h) return h;
  }
  return null;
}

/** join a host found by findHost: returns its transport, or null if it can't be reached */
export function joinHost(h) {
  return native().join(h.ip, h.port) ? new NativeTransport(0) : null;
}

/** host: accept LAN players and relay each to the server worker over its own MessageChannel */
export function hostLan(worker, fingerprint, { onJoin, onLeave } = {}) {
  const lan = native(); if (!lan) return null;
  const port = lan.host(fingerprint); if (port < 0) return null;
  onOpen = (id, ip) => {
    const ch = new MessageChannel();
    worker.postMessage({ lan: 'open', id }, [ch.port2]);
    const t = new NativeTransport(id);
    t.onMessage(buf => ch.port1.postMessage(buf, [buf]));
    ch.port1.onmessage = e => t.send(e.data);
    t.onClose(() => { worker.postMessage({ lan: 'close', id }); ch.port1.close(); if (onLeave) onLeave(ip); });
    if (onJoin) onJoin(ip);
  };
  startPolling();
  return { port, addresses: lan.addresses() };
}

export const deviceName = () => { const l = native(); return l ? l.name() : null; };
