// Connects the client to a server and returns a protocol Endpoint (shared/net/Transport.js).
//   ?server=ws://host:port   joins a dedicated server (server/node/main.mjs)
//   in the app (window.Lan)  looks for a game on the local network (client/net/lan.js) and joins it; if there is none,
//                            starts its own server worker and hosts it for others on the same Wi-Fi
//   otherwise                single player: the server runs in a module Web Worker (server/main.worker.js)
// All carry the same encoded bytes, so single player exercises exactly what multiplayer does.
import { PortTransport, WebSocketTransport, Endpoint } from '../../shared/net/Transport.js';
import { lanAvailable, findHost, joinHost, hostLan } from './lan.js';

export async function connect(schema, { url = new URLSearchParams(location.search).get('server'), lan = new URLSearchParams(location.search).get('lan') !== '0' } = {}) {
  let transport, mode = 'local', host = null, server = null;
  if (url) {
    transport = new WebSocketTransport(new WebSocket(url)); mode = 'server';
    transport.onClose(() => showError('Disconnected from ' + url));
  } else if (lan && lanAvailable()) {
    // the app's network layer outlives this page: after a reload it would still host the previous session, and the search
    // below would find and join our own dead world (endless loading)
    try { globalThis.Lan.stop(); } catch (err) { /* nothing was running */ }
    status('Looking for a game on your Wi-Fi…');
    try {
      host = await findHost(schema.fingerprint);
      if (host) { status(`Joining ${host.name}…`); transport = joinHost(host); }
    } catch (err) { lan = false; transport = null; console.error('[lan] local network play is off:', err); }   // play on alone
    if (transport) {
      mode = 'lan-guest';
      transport.onClose(() => showError(`${host.name} closed the game (or the Wi-Fi connection was lost). Restart VibeCraft to play on.`));
    }
  }
  if (!transport) {
    const worker = new Worker(new URL('../../server/main.worker.js' + (/^-?\d+$/.test(new URLSearchParams(location.search).get('seed') || '') ? '?seed=' + new URLSearchParams(location.search).get('seed') : ''), import.meta.url), { type: 'module' });
    worker.addEventListener('error', e => showError('Server worker: ' + (e.message || e)));
    server = worker; transport = new PortTransport(worker); if (/[?&]dev/.test(location.search)) window.vcWorker = worker;
    try { if (lan && lanAvailable() && hostLan(worker, schema.fingerprint)) mode = 'lan-host'; }
    catch (err) { console.error('[lan] could not host on the local network:', err); }
  }
  status(null);
  const ep = new Endpoint(transport, schema, 's2c', { onError: (err, m) => showError('Network' + (m ? ' (' + m.$type + ')' : '') + ': ' + (err && err.stack || err)) });
  // the worker reports a crash while starting as a plain object, not an encoded message
  const onMsg = transport.port ? transport.port.onmessage : null;
  if (transport.port) transport.port.onmessage = e => { if (e.data && e.data.error) showError('Server: ' + e.data.error); else if (e.data && e.data.perf) ep.serverMs = e.data.perf; else if (e.data && e.data.type === 'tile') tile(e.data); else onMsg(e); };
  // rivers go both ways between this page and its own server (shared/worldgen/TileShare.js): what comes before the renderer is there waits
  const early = [], post = m => server.postMessage(m); let tile = m => early.push(m); if (server) ep.tiles = share => { tile = m => share.add(m, post); early.splice(0).forEach(tile); share.join(server, post); };
  ep.on('kick', m => showError('Refused by the server: ' + m.reason));
  ep.mode = mode; ep.host = host;
  return ep;
}
export function showError(text) {
  const d = document.createElement('div'); d.id = 'err'; d.textContent = text; const send = globalThis.vibecraft?.container.get('debugPanel').openReport; if (send) { const b = document.createElement('button'); b.className = 'btn2'; b.textContent = 'Report this'; b.style.cssText = 'display:block;margin-top:8px'; b.onclick = () => { d.remove(); send(); }; d.append(b); } document.body.append(d);
  console.error(text);
}
/** a line in the middle of the loading screen while connecting (null removes it) */
function status(text) {
  let d = document.getElementById('netstatus');
  if (!text) { if (d) d.remove(); return; }
  if (!d) { d = document.createElement('div'); d.id = 'netstatus'; document.body.append(d); }
  d.textContent = text;
}
