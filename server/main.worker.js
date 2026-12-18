// Local server entry point (single player): runs inside a module Web Worker started by the client
// (client/net/LocalServer.js). The worker's message port is the one client connection.
// A dedicated server would instead do: createServer(res).start(); and addClient(new WebSocketTransport(socket)) per socket.
import { loadResources } from '../shared/resources/index.js';
import { PortTransport } from '../shared/protocol/Transport.js';
import { createServer } from './ServerApp.js';

const early = [];
self.onmessage = e => early.push(e.data);   // messages that arrive while resources load
(async () => {
  try {
    const res = await loadResources();
    const server = createServer(res);
    const transport = new PortTransport(self);
    server.addClient(transport);
    server.start();
    for (const m of early) self.onmessage({ data: m });
  } catch (err) {
    self.postMessage({ t: 0, error: String(err && err.stack || err) });
  }
})();
