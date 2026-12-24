// Dedicated server: the same createServer() as single player, with a WebSocket per player.
//   node server/node/main.mjs [--port 8124] [--seed 123] [--ops]
// Clients join with the game page + ?server=ws://HOST:PORT (and &name=NAME), e.g.
//   python3 -m http.server 8123   then   http://127.0.0.1:8123/client/index.html?server=ws://127.0.0.1:8124
// --ops makes every player an operator (/tp, /fly, /cycle...); otherwise only the first player to join is.
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { loadResources } from '../../shared/resources/index.js';
import { loadModules } from '../../shared/modules.js';
import { createServer, newSeed } from '../ServerApp.js';
import { createWebSocketServer } from './WebSocketServer.js';

const args = process.argv.slice(2), opt = n => { const i = args.indexOf('--' + n); return i < 0 ? undefined : args[i + 1]; };
const dir = new URL('../../shared/resources/', import.meta.url);
const game = await loadModules('server');
const res = await loadResources(game.resources, n => JSON.parse(fs.readFileSync(new URL(n + '.json', dir), 'utf8')));
if (args.includes('--ops')) res.server.opsByDefault = true;
const seed = opt('seed') !== undefined ? +opt('seed') : newSeed(), port = +(opt('port') || res.server.port);
/** land is made in a thread of its own */
const helper = init => { const t = new Worker(new URL('./gen.mjs', import.meta.url)), w = { postMessage: (m, l) => t.postMessage(m, l), terminate: () => t.terminate(), onmessage: null, onerror: null }; t.on('message', data => w.onmessage?.({ data })); t.on('error', e => w.onerror?.(e)); w.postMessage(init); return w; };
const server = await createServer(res, { game, seed, helper, onError: (where, err) => console.error(new Date().toISOString(), where, err) });
server.start();
createWebSocketServer({
  port,
  onConnection(transport, req) {
    const who = req.socket.remoteAddress; console.log('connected', who);
    const conn = server.addClient(transport);
    transport.onClose(() => console.log('left', who, conn.session ? conn.session.name : '(before joining)'));
  },
});
console.log(`Seed ${seed} (--seed ${seed} makes the same world again)`);
console.log(`VibeCraft server on ws://0.0.0.0:${port} (modules: ${game.schema.modules.join(', ')}; protocol ${game.schema.fingerprint})`);
