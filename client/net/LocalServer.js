// Starts the server in a module Web Worker (single player) and returns a protocol Endpoint connected to it.
// For a dedicated server this would be replaced by a WebSocket transport; nothing else on the client changes.
import { PortTransport, Endpoint } from '../../shared/protocol/Transport.js';

export function connectLocal() {
  const worker = new Worker(new URL('../../server/main.worker.js', import.meta.url), { type: 'module' });
  worker.addEventListener('error', e => showError('Server worker: ' + (e.message || e)));
  const ep = new Endpoint(new PortTransport(worker));
  ep.on(0, m => showError('Server: ' + m.error));
  return ep;
}
export function showError(text) {
  const d = document.createElement('div'); d.id = 'err'; d.textContent = text; document.body.append(d);
  console.error(text);
}
