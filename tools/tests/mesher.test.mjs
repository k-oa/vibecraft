// Runs the mesher worker code in Node: near + far chunks, with shaped-block edits. node tools/tests/mesher.test.mjs
import { shared } from './load.mjs';
const { res, registry } = await shared();
let result; globalThis.self = globalThis; globalThis.postMessage = m => { result = m; };
await import('../../client/render/workers/mesher.worker.js');
self.onmessage({ data: { type: 'init', blocks: res.blocks, liquids: res.liquids, worldgen: res.worldgen, seed: 0 } });
const { liquids } = await shared(); const id = n => registry.id(n), pk = (i, s = 0, l = 0) => i + s * 4096 + l * 1048576, WL = l => liquids.WATER << 8 | l * 30;
const x0 = 672, z0 = -448, edits = [];
for (let i = 0; i < 8; i++) edits.push(x0 + 4 + i, 90, z0 + 4, pk(id('stone_slab'), i & 1), x0 + 4 + i, 90, z0 + 6, pk(id('stone_stairs'), i & 7), x0 + 4 + i, 90, z0 + 8, pk(id('snow_layer'), i + 1), x0 + 4 + i, 90, z0 + 10, pk(0, 0, WL(i + 1)), x0 + 4 + i, 91, z0 + 8, pk(0, 0, WL(8)), x0 + 4 + i, 90, z0 + 12, pk(id('sand'), i + 1));
let t = performance.now();
self.onmessage({ data: { key: 'a', x0, z0, sc: 1, edits: new Int32Array(edits), N: 32, merge: true } });
const q = r => r.out.reduce((a, o) => a + o.p.length / (o.lit ? 12 : 6), 0);
console.log('near chunk:', result.out.length, 'meshes,', q(result), 'quads,', result.out.filter(o => o.tr).length, 'transparent,', (performance.now() - t).toFixed(0), 'ms');
self.onmessage({ data: { key: 'a2', x0, z0, sc: 1, edits: new Int32Array(0), N: 32, merge: true } }); const base = q(result);
console.log('without edits', base, 'quads');
for (let k = 0; k < 4; k++) { const t1 = performance.now(); self.onmessage({ data: { key: 'w' + k, x0: x0 + 32 * k, z0, sc: 1, edits: new Int32Array(0), N: 32, merge: true } }); console.log('  near chunk (warm):', (performance.now() - t1).toFixed(1), 'ms, worker says', result.ms.toFixed(1), 'ms,', q(result), 'quads, probe', result.probe.y0 + '..' + result.probe.y1); }
// check fixed-point values: a slab top at y=90.5 -> 724
self.onmessage({ data: { key: 'b', x0, z0, sc: 1, edits: new Int32Array(edits), N: 32, merge: true } });
let halfs = 0, lit = 0; for (const o of result.out) for (let i = 0; i < o.p.length; i += (o.lit ? 12 : 6)) if (o.p[i + 1] === 724) halfs++;
console.log('quads starting at y=90.5:', halfs);
for (const o of result.out) if (o.lit) lit++; console.log('lit meshes', lit, '/', result.out.length);
self.onmessage({ data: { key: 'c', x0: 0, z0: 0, sc: 16, edits: new Int32Array(0), N: 32, merge: true } });
console.log('far node sc16:', q(result), 'quads');
let maxv = 0; for (const o of result.out) for (let i = 0; i < o.p.length; i++) if (i % 6 !== 3) maxv = Math.max(maxv, Math.abs(o.p[i]));
self.onmessage({ data: { key: 'd', x0: 0, z0: 0, sc: 64, edits: new Int32Array(0), N: 32, merge: true } });
for (const o of result.out) for (let i = 0; i < o.p.length; i++) if (i % 6 !== 3) maxv = Math.max(maxv, Math.abs(o.p[i]));
console.log('max |coord| fixed point', maxv, maxv < 32768 ? 'fits Int16' : 'OVERFLOW');
// ocean chunk: seabed must be meshed under transparent water
self.onmessage({ data: { key: 'e', x0: 0, z0: 0, sc: 1, edits: new Int32Array(0), N: 32, merge: true } });
console.log('ocean chunk:', q(result), 'quads,', result.out.filter(o => o.tr).map(o => o.p.length / 6), 'transparent quads');
const { terrain } = await shared();
console.log('origin cold?', terrain.cold(16, 16));
let wx = 0; for (; wx < 4000; wx += 32) if (!terrain.cold(wx + 16, 16) && terrain.height(wx + 16, 16) < 50) break;
self.onmessage({ data: { key: 'f', x0: wx, z0: 0, sc: 1, edits: new Int32Array(0), N: 32, merge: true } });
console.log('warm ocean chunk at', wx, ':', q(result), 'quads,', result.out.filter(o => o.tr).map(o => o.p.length / 6), 'transparent quads');
