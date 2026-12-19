// Local server entry point (single player): runs inside a module Web Worker started by the client
// (client/net/connect.js). The worker's message port is the one client connection; it carries the same encoded
// bytes as a network connection would. The dedicated server is server/node/main.mjs (same createServer()).
import { loadResources } from '../shared/resources/index.js';
import { loadModules } from '../shared/modules.js';
import { PortTransport } from '../shared/net/Transport.js';
import { createServer } from './ServerApp.js';

const early = [];
self.onmessage = e => early.push(e.data);   // messages that arrive while resources load
(async () => {
  try {
    const game = await loadModules('server');
    const res = await loadResources(game.resources);
    const server = await createServer(res, { game, onError: (where, err) => console.error('[server] ' + where + ':', err) });
    const transport = new PortTransport(self);
    server.addClient(transport);
    server.start();
    for (const m of early) self.onmessage({ data: m });
  } catch (err) {
    self.postMessage({ error: String(err && err.stack || err) });   // plain object: shown by the client as a fatal error
  }
})();
