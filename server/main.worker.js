// Local server entry point (single player): runs inside a module Web Worker started by the client
// (client/net/connect.js). The worker's message port is the one client connection; it carries the same encoded
// bytes as a network connection would. The dedicated server is server/node/main.mjs (same createServer()).
// LAN players (client/net/lan.js): the page sends {lan: 'open', id} with a MessagePort for each player who joins this
// device over the local network, and {lan: 'close', id} when they leave; each port is one more client connection.
import { loadResources } from '../shared/resources/index.js';
import { loadModules } from '../shared/modules.js';
import { PortTransport } from '../shared/net/Transport.js';
import { createServer, newSeed } from './ServerApp.js';

/** a thread for making land; a browser that cannot start one from here does without */
function helper(init) { try { const w = new Worker(new URL('./world/gen.worker.js', import.meta.url), { type: 'module' }); w.postMessage(init); return w; } catch (err) { console.warn('[server] no helper thread:', err); return null; } }

const early = [];
self.onmessage = e => early.push(e);   // messages that arrive while resources load (kept whole: LAN ones carry a port)
(async () => {
  try {
    const game = await loadModules('server');
    const res = await loadResources(game.resources);
    const given = new URL(self.location.href).searchParams.get('seed'), seed = given !== null ? +given | 0 : newSeed();   // a new world every start (client ?seed=N keeps one)
    const server = await createServer(res, { game, seed, onError: (where, err) => console.error('[server] ' + where + ':', err), onPerf: perf => self.postMessage({ perf }), helper });
    const post = m => self.postMessage(m); server.tiles.join(self, post);   // the rivers around the spawn are known here first: the page need not work them out again
    const transport = new PortTransport(self);
    server.addClient(transport);
    const lanPlayers = new Map(), local = self.onmessage;
    self.onmessage = e => {
      const d = e.data;
      if (d && d.lan === 'open') { const t = new PortTransport(e.ports[0]); server.addClient(t); lanPlayers.set(d.id, t); }
      else if (d && d.lan === 'close') { const t = lanPlayers.get(d.id); lanPlayers.delete(d.id); if (t) t.close(); }
      else if (d && d.type === 'tile') server.tiles.add(d, post);
      else if (d && d.dev === 'hold') d.on ? server.stop() : (server.stop(), server.start());   // films (client/debug/TestKit.js: walk): the server waits and goes on tick by tick
      else if (d && d.dev === 'tick') { server.tick(); e.ports[0].postMessage(1); }
      else local(e);
    };
    server.start();
    for (const m of early) self.onmessage(m);
  } catch (err) {
    self.postMessage({ error: String(err && err.stack || err) });   // plain object: shown by the client as a fatal error
  }
})();
