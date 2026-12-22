// Light engine tests (shared/lighting/LightEngine.js): Minecraft's light levels. node tools/tests/light.test.mjs
import { shared } from './load.mjs';
import { createLightEngine, lightRegion } from '../../shared/lighting/LightEngine.js';
import { Shapes } from '../../shared/world/shapes.js';
const { registry: reg, liquids } = await shared(null, { layeredSand: true });
const shapes = new Shapes(reg), E = createLightEngine(reg, liquids, shapes);
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const W = 40, H = 64, n = W * W * H;
function region() {
  const R = lightRegion(W, W, H); R.a = new Uint8Array(n); R.st = new Uint8Array(n); R.lq = new Uint16Array(n); R.top = H; return R;
}
const I = (x, y, z) => y + H * x + H * W * z, id = s => reg.id(s);
// 1. torch in a closed stone box (no sky): 14 at the torch, 14 - manhattan distance around it
let R = region();
for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) R.a[I(x, y, z)] = id('stone');
for (let z = 2; z < 38; z++) for (let x = 2; x < 38; x++) for (let y = 2; y < 40; y++) R.a[I(x, y, z)] = 0;
R.a[I(20, 10, 20)] = id('torch_orange');
E.prepare(R); E.sky(R); E.block(R);
const ch = (v, c) => (v >> (8 - 4 * c)) & 15;
ok(ch(R.blk[I(20, 10, 20)], 0) === 14 && ch(R.blk[I(20, 10, 20)], 1) === 9 && ch(R.blk[I(20, 10, 20)], 2) === 3, 'orange torch emits 14,9,3');
ok(ch(R.blk[I(23, 10, 20)], 0) === 11, 'red 11 three blocks away');
ok(ch(R.blk[I(22, 12, 21)], 0) === 9, 'red 9 at manhattan 5');
ok(ch(R.blk[I(20, 10, 34)], 0) === 0 && ch(R.blk[I(20, 10, 33)], 0) === 1, 'reaches 13 blocks');
ok(ch(R.blk[I(26, 10, 20)], 1) === 3 && ch(R.blk[I(29, 10, 20)], 1) === 0, 'green channel 9 - distance');
ok(R.sky[I(20, 20, 20)] === 0, 'no sky light in a closed box');
// wall: light goes around
for (let z = 2; z < 38; z++) for (let y = 2; y < 40; y++) R.a[I(22, y, z)] = id('stone');
for (let y = 2; y < 40; y++) R.a[I(22, y, 30)] = 0;   // a hole far away
E.prepare(R); E.sky(R); E.block(R);
ok(ch(R.blk[I(23, 10, 20)], 0) === 0, 'stone wall blocks light (path around is too long)');
R.a[I(22, 10, 24)] = 0; E.prepare(R); E.block(R);
ok(ch(R.blk[I(23, 10, 20)], 0) === 14 - 2 - 4 - 1 - 4, 'light goes through a hole: 14 - path length');
// 2. sky: open field, 15 down to the ground, an overhang casts light 15 - distance
R = region();
for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) for (let y = 0; y < 10; y++) R.a[I(x, y, z)] = id('stone');
for (let z = 10; z < 30; z++) for (let x = 10; x < 30; x++) R.a[I(x, 14, z)] = id('stone');   // roof 20x20 at y = 14
E.prepare(R); E.sky(R);
ok(R.sky[I(5, 10, 5)] === 15 && R.sky[I(5, 50, 5)] === 15, 'open sky 15 to the ground');
ok(R.sky[I(10, 10, 20)] === 14 && R.sky[I(12, 10, 20)] === 12, 'under a roof: 15 - distance from the edge');
ok(R.sky[I(20, 10, 20)] === 5, 'centre of a 20x20 roof: 15 - 10');
ok(R.sky[I(20, 9, 20)] === 0, 'inside stone: 0');
// leaves: opacity 1
for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) R.a[I(x, 14, z)] = 0;
R.a[I(5, 12, 5)] = id('leaves'); R.a[I(5, 11, 5)] = id('leaves');
E.prepare(R); E.sky(R);
ok(R.sky[I(5, 12, 5)] === 14 && R.sky[I(5, 11, 5)] === 14 && R.sky[I(5, 10, 5)] === 14, 'leaves: 14 inside (neighbours relight them sideways)');
// a big leaf canopy: light drops 1 per leaf
for (let z = 5; z < 35; z++) for (let x = 5; x < 35; x++) for (let y = 11; y < 15; y++) R.a[I(x, y, z)] = id('leaves');
E.prepare(R); E.sky(R);
ok(R.sky[I(20, 14, 20)] === 14 && R.sky[I(20, 11, 20)] === 11 && R.sky[I(20, 10, 20)] === 10, 'under a 4-leaf canopy: 15 - 1 per leaf - 1');
// water: opacity 1, sea floor gets darker
R = region();
for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) { for (let y = 0; y < 5; y++) R.a[I(x, y, z)] = id('stone'); for (let y = 5; y < 30; y++) R.lq[I(x, y, z)] = liquids.WATER << 8 | 240; }
E.prepare(R); E.sky(R);
ok(R.sky[I(20, 29, 20)] === 14 && R.sky[I(20, 20, 20)] === 5 && R.sky[I(20, 15, 20)] === 0, 'water: 1 per block, dark 15 deep');
// slab: a bottom slab roof stops light going down but lets it in from the side
R = region();
for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) for (let y = 0; y < 10; y++) R.a[I(x, y, z)] = id('stone');
for (let z = 10; z < 30; z++) for (let x = 10; x < 30; x++) R.a[I(x, 14, z)] = id('stone_slab');
E.prepare(R); E.sky(R);
ok(R.sky[I(20, 14, 20)] === 15, 'bottom slab cell itself: 15 from above');
ok(R.sky[I(20, 13, 20)] === 5, 'under a bottom slab: like under stone');
// full sand (a fluid-shaped block) blocks light like a cube, so smooth lighting never averages in its dark inside
ok((E.maskOf(id('sand'), 8, false) & 64) !== 0, 'full sand counts as an opaque cube for light');
ok((E.maskOf(id('sand'), 4, false) & 64) === 0, 'half sand does not');
// colour mixing
R = region();
R.a[I(10, 30, 10)] = id('torch_pink'); R.a[I(14, 30, 10)] = id('torch_green');
E.prepare(R); E.block(R);
const v = R.blk[I(12, 30, 10)];
ok(ch(v, 0) === 12 && ch(v, 1) === 12 && ch(v, 2) === 9, 'pink + green mix per channel (max)');
// speed: a mesher-sized region (62 x 62 x 256) with terrain
{
  const { terrain } = await shared(); const WW = 62, HH = 256, N = WW * WW * HH, Rb = lightRegion(WW, WW, HH);
  Rb.a = new Uint8Array(N); Rb.st = new Uint8Array(N); Rb.lq = new Uint16Array(N);
  const r = terrain.fill(1000, -800, 1000 + WW - 1, -800 + WW - 1, Rb.a, Rb.st, Rb.lq, 1000, -800, HH, HH * WW, 1); Rb.top = Math.min(HH, r.maxY);
  for (let k = 0; k < 20; k++) Rb.a[30 + 15 * k + HH * (5 + k) + HH * WW * 30] = 0;
  for (let rep = 0; rep < 3; rep++) { const t = performance.now(); E.prepare(Rb); E.sky(Rb); E.block(Rb); console.log('region 62x62x256 light:', (performance.now() - t).toFixed(1), 'ms'); }
}
console.log(fails ? fails + ' FAILED' : 'all light tests passed'); if (fails) process.exit(1);
