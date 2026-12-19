// Connects the client to a server and returns a protocol Endpoint (shared/net/Transport.js).
//   single player (default): starts the server in a module Web Worker (server/main.worker.js)
//   ?server=ws://host:port   joins a dedicated server (server/node/main.mjs)
// Both carry the same encoded bytes, so single player exercises exactly what multiplayer does.
import { PortTransport, WebSocketTransport, Endpoint } from '../../shared/net/Transport.js';

export function connect(schema, { url = new URLSearchParams(location.search).get('server') } = {}) {
  let transport;
  if (url) {
    transport = new WebSocketTransport(new WebSocket(url));
    transport.onClose(() => showError('Disconnected from ' + url));
  } else {
    const worker = new Worker(new URL('../../server/main.worker.js', import.meta.url), { type: 'module' });
    worker.addEventListener('error', e => showError('Server worker: ' + (e.message || e)));
    transport = new PortTransport(worker);
  }
  const ep = new Endpoint(transport, schema, 's2c', { onError: (err, m) => showError('Network' + (m ? ' (' + m.$type + ')' : '') + ': ' + (err && err.stack || err)) });
  // the worker reports a crash while starting as a plain object, not an encoded message
  const onMsg = transport.port ? transport.port.onmessage : null;
  if (transport.port) transport.port.onmessage = e => { if (e.data && e.data.error) showError('Server: ' + e.data.error); else onMsg(e); };
  ep.on('kick', m => showError('Refused by the server: ' + m.reason));
  return ep;
}
export function showError(text) {
  const d = document.createElement('div'); d.id = 'err'; d.textContent = text; document.body.append(d);
  console.error(text);
}
