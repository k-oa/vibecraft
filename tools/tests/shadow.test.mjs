// Sun shadow horizon map (client/render/workers/shadow.worker.js). node tools/tests/shadow.test.mjs
import { shared } from './load.mjs';
const { res, terrain: T } = await shared();
let out; globalThis.self = globalThis; globalThis.postMessage = m => { out = m; };
await import('../../client/render/workers/shadow.worker.js');
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
self.onmessage({ data: { type: 'init', blocks: res.blocks, liquids: res.liquids, worldgen: res.worldgen, seed: 0 } });
// a 30-high tower on the terrain; the sun at 45 degrees from +x: the shadow is ~30 blocks long towards -x
const x0 = 1000, z0 = -800, N = 512, tx = x0 + 300, tz = z0 + 256, gh = T.height(tx, tz) + 1;
const cols = []; for (let dx = 0; dx < 3; dx++) for (let dz = 0; dz < 3; dz++) cols.push(tx + dx, tz + dz, gh + 30);
self.onmessage({ data: { type: 'hm', level: 1, x0: x0 - 768, z0: z0 - 768, N: 512, cell: 4, cols: new Float32Array(0) } });
self.onmessage({ data: { type: 'hm', level: 0, x0, z0, N, cell: 1, cols: new Float32Array(cols) } });
const t = performance.now(); self.onmessage({ data: { type: 'sweep', id: 1, dir: [Math.SQRT1_2, Math.SQRT1_2, 0] } });
console.log('sweep both levels', (performance.now() - t).toFixed(1), 'ms (worker says', out.ms.toFixed(1), ')');
const L0 = out.levels.find(l => l.level === 0), S = (x, z) => L0.S[(x - x0) + (z - z0) * N];
const ground = x => T.height(x, tz + 1) + 1;
ok(S(tx - 10, tz + 1) > ground(tx - 10) + 15, 'ground 10 blocks behind the tower is in shadow (S well above it)');
ok(S(tx - 45, tz + 1) <= ground(tx - 45) + 1, 'ground 45 blocks behind is lit again (shadow ~30 long + hills)');
ok(S(tx + 6, tz + 1) <= ground(tx + 6) + 1, 'the sunny side of the tower is lit');
console.log(fails ? fails + ' FAILED' : 'all shadow tests passed'); if (fails) process.exit(1);
