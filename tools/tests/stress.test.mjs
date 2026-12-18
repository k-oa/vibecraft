// Automaton stress test (node tools/tests/stress.test.mjs): sand dropped on the sea floor of a deep ocean, a ring of
// pits dug next to the sea, and a burning forest; reports server tick times (budget: 50 ms per tick at 20 ticks/s).
import { shared } from './load.mjs';
import { createServer } from '../../server/ServerApp.js';
import { C2S, S2C } from '../../shared/protocol/messages.js';
const { res, registry } = await shared();
const server = createServer(res), k = server.container, world = k.get('world'), terrain = k.get('terrain'), items = k.get('items');
let h; const t = { send() {}, onMessage: f => h = f, close() {} }; server.addClient(t); h({ t: C2S.HELLO, name: 's', syncRadius: 160 });
const session = k.get('sessions').map.values().next().value, tr = k.get('ecs').c.transform.get(session.e);
function run(label, n) {
  const ms = []; for (let i = 0; i < n; i++) { const t0 = performance.now(); server.tick(); ms.push(performance.now() - t0); }
  ms.sort((a, b) => a - b); const avg = ms.reduce((a, b) => a + b, 0) / n;
  console.log(`${label.padEnd(34)} avg ${avg.toFixed(1)} ms  p95 ${ms[Math.floor(n * .95)].toFixed(1)} ms  max ${ms[n - 1].toFixed(1)} ms  active ${k.get('system:fluids').active.size}`);
  return ms[Math.floor(n * .95)];
}
// deep warm ocean near spawn
const [sx, , sz] = server.spawn; let sea = null;
for (let r = 0; r < 2000 && !sea; r += 8) for (let a = 0; a < 32 && !sea; a++) { const x = Math.round(sx + Math.cos(a / 5) * r), z = Math.round(sz + Math.sin(a / 5) * r); if (terrain.height(x, z) < terrain.SEA - 20 && !terrain.cold(x, z)) sea = [x, z]; }
Object.assign(tr, { x: sea[0], y: 70, z: sea[1] });
run('load ocean area', 100);
const floor = terrain.height(sea[0], sea[1]);
// a layer of sand on the sea floor: 9x9 cells, placed like a player would (PLACE on the floor's top face)
for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const x = sea[0] + a, z = sea[1] + b, y = terrain.height(x, z);
  h({ t: C2S.PLACE, item: items.id('sand'), hit: { x, y, z, face: 2, py: y + 1, prev: [x, y + 1, z] }, look: { x: 0, z: 1 } }); }
console.log('sea floor at y', floor, 'depth', terrain.SEA - floor);
const p1 = run('sand layer on the sea floor', 400);
// fire: a burning forest near spawn
Object.assign(tr, { x: sx, y: 100, z: sz }); run('back to land', 60);
const fire = k.get('system:fire'); let lit = 0;
for (let a = -20; a <= 20 && lit < 30; a++) for (let b = -20; b <= 20 && lit < 30; b++) for (let y = 60; y < 140; y++) if (world.id(sx + a, y, sz + b) === registry.id('wood')) { if (fire.ignite(sx + a, y, sz + b, 0) || fire.ignite(sx + a, y, sz + b, 4)) lit++; break; }
const p2 = run('forest fire (' + lit + ' trunks lit)', 400);
console.log('cells burning now', fire.burning.size);
const ok = p1 < 50 && p2 < 50; console.log(ok ? 'within budget' : 'OVER BUDGET'); process.exit(ok ? 0 : 1);
