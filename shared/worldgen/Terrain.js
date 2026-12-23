// Deterministic terrain (Project 1's generator). Used by the server (to build columns), by the client's mesher workers
// (to rebuild terrain locally: only edits travel over the network) and by the occlusion worker. Everything here must
// stay deterministic and identical on all sides; change it only together with worldgen.json.
//
// Biomes (worldgen.biomes = biomes.json): the land is cut into irregular cells, each with a biome that shapes the height,
// chooses surface, soil, trees, plants and landmarks (features.js). Without `biomes` the classic generator runs (the
// mechanics tests use it: worldgen.biomes = null). Order in a cell: ground, landmarks, trees, plants; ground wins except
// where a landmark has a floor or a pool (y <= 0).
//
// The land itself: epicHeight() (continents, erosion, warped ridges, mesas, gorges, strata), then roof(): floating islands and rock
// bridges, a second layer of ground over some columns.
// New on top of Project 1: seed, temperature map (cold areas: snow surface, frozen sea surface), iron ore veins in stone,
// apples hanging under generated trees, tall grass in patches (worldgen.json grass). With seed 0 the terrain shape is exactly Project 1's.
import { hash3 } from '../util/math.js';
import { TREES, LANDMARKS, FAMILY, OPEN, features } from './features.js';
import { createCaves } from './caves.js';
import { packCell, makeLiq, LIQ_FULL } from '../world/coords.js';

// things that carry no snow
const NO_SNOW = new Set(['ice_spike', 'ice_boulder', 'frozen_tree', 'snow_fort', 'snowman', 'sky_isle', 'floating_ruin', 'frozen_ship', 'geyser']);

const GRASSY = new Set(['tall_grass', 'dry_grass', 'fern', 'giant_fern', 'wheat', 'reeds', 'frost_flower', 'brown_mushroom', 'red_mushroom', 'dead_bush', 'ember_flower']);   // spread evenly; all else grows in drifts
export function createTerrain(cfg, reg, liquids) {
  const H = cfg.height, SEA = cfg.seaLevel, SEED = Math.imul(cfg.seed | 0, 0x9E3779B1) | 0;
  const B = {
    AIR: 0, GRASS: reg.id('grass'), DIRT: reg.id('dirt'), STONE: reg.id('stone'), SAND: reg.id('sand'), WOOD: reg.id('wood'),
    LEAVES: reg.id('leaves'), SNOW: reg.id('snow'), ICE: reg.id('ice'), ORE: reg.id('iron_ore'), TALL_GRASS: reg.idOr('tall_grass', 0), GRAVEL: reg.idOr('gravel', 0), SEAGRASS: reg.idOr('seagrass', 0),
  };
  const FLOW_STATE = reg.flows[B.SAND] ? 8 : 0;   // generated sand is full (level 8) when sand has layers (blocks.json layeredSand)
  const SEA_LIQ = makeLiq(liquids.WATER, LIQ_FULL);   // sea water: a full cell of water in the liquid layer
  const TC = cfg.trees, TEMP = cfg.temperature, ORE = cfg.ironOre, GR = cfg.grass;

  function hash(x, z) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ SEED; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
  function noise(x, z) { const X = Math.floor(x), Z = Math.floor(z), f = x - X, g = z - Z, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), a = hash(X, Z), b = hash(X + 1, Z), c = hash(X, Z + 1), d = hash(X + 1, Z + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
  function fbm(x, z, o) { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x, z); x *= 2.03; z *= 2.03; a *= .5; } return s; }
  const step = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  // fixed-size direct-mapped cache for low-frequency layers on an 8-block grid (zero allocations, no GC spikes).
  // channels: 0..2 Project 1's continent/mountain/plateau layers, 3 temperature
  const LC_N = 16384, LC_M = LC_N - 1, LCx = new Int32Array(LC_N).fill(0x7fffffff), LCz = new Int32Array(LC_N), LCv = new Float32Array(LC_N * 4);
  function lowAt(i, j) {
    const k = ((Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & LC_M), b = k * 4;
    if (LCx[k] !== i || LCz[k] !== j) {
      const x = i * 8, z = j * 8; LCx[k] = i; LCz[k] = j;
      LCv[b] = fbm(x / 900 + 3, z / 900, 3); LCv[b + 1] = fbm(x / 700 + 9, z / 700, 3); LCv[b + 2] = fbm(x / 380 + 31, z / 380 + 7, 3);
      LCv[b + 3] = fbm(x / TEMP.scale + 101, z / TEMP.scale - 47, 3);
    }
    return b;
  }
  function low(x, z, ch) {
    const tx = x / 8, tz = z / 8, i = Math.floor(tx), j = Math.floor(tz), fx = tx - i, fz = tz - j;
    const a = LCv[lowAt(i, j) + ch], b = LCv[lowAt(i + 1, j) + ch], c = LCv[lowAt(i, j + 1) + ch], d = LCv[lowAt(i + 1, j + 1) + ch];
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }
  function classicHeight(x, z) {
    const tx = x / 8, tz = z / 8, i = Math.floor(tx), j = Math.floor(tz), fx = tx - i, fz = tz - j, ifx = 1 - fx, ifz = 1 - fz;
    let o = lowAt(i, j); const a0 = LCv[o], a1 = LCv[o + 1], a2 = LCv[o + 2];
    o = lowAt(i + 1, j); const b0 = LCv[o], b1 = LCv[o + 1], b2 = LCv[o + 2];
    o = lowAt(i, j + 1); const c0 = LCv[o], c1 = LCv[o + 1], c2 = LCv[o + 2];
    o = lowAt(i + 1, j + 1); const d0 = LCv[o], d1 = LCv[o + 1], d2 = LCv[o + 2];
    const L0 = (a0 * ifx + b0 * fx) * ifz + (c0 * ifx + d0 * fx) * fz;
    const L1 = (a1 * ifx + b1 * fx) * ifz + (c1 * ifx + d1 * fx) * fz;
    const L2 = (a2 * ifx + b2 * fx) * ifz + (c2 * ifx + d2 * fx) * fz;
    let h = SEA + (L0 - .45) * 210 + (fbm(x / 140, z / 140, 4) - .46) * 36;
    const m = step(.43, .6, L1);
    if (m > 0) { let r = 0, a = .55, f = 1 / 300; for (let k = 0; k < 4; k++) { const n = 1 - Math.abs(2 * noise(x * f + k * 17, z * f) - 1); r += a * n * n; a *= .5; f *= 2.1; } h += m * r * r * 200; }
    const p = step(.52, .55, L2) * (1 - m);
    if (p > 0) h += p * (132 + fbm(x / 90, z / 90, 2) * 5 - h);
    return h;
  }
  // ---- the shape of the land (with biomes). Not one noise: maps of continents, of erosion (where mountains may rise) and of mesas
  // choose what kind of land it is, and only then details are added. Coordinates are bent first (domain warping), so
  // ranges curve; mountains are a ridged multifractal (sharp crests, each octave only on the ridges of the one before, so
  // valleys stay smooth like eroded ones); gorges cut the high land down to a river; strata give cliffs their steps.
  // Slow maps live on an 8-block grid. channels: 0 continent, 1 mountains 0..1, 2 mesas 0..1, 3 isle region, 4 bridge height, 5 hills
  const EC_ = 8, EN = 16384, EM = EN - 1, EX = new Int32Array(EN).fill(0x7fffffff), EZ = new Int32Array(EN), EV = new Float32Array(EN * EC_), F3 = 1 / .875;
  function epicAt(i, j) {
    const k = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & EM, b = k * EC_; if (EX[k] === i && EZ[k] === j) return b; EX[k] = i; EZ[k] = j;
    const x0 = i * 8, z0 = j * 8, x = x0 + (noise(x0 / 430 + 7.1, z0 / 430) - .5) * 300 + (noise(x0 / 120 - 3, z0 / 120 + 8) - .5) * 60, z = z0 + (noise(x0 / 430 - 90, z0 / 430 + 33) - .5) * 300 + (noise(x0 / 120 + 61, z0 / 120) - .5) * 60;
    const c = fbm(x / 1250 + 3, z / 1250 - 5, 3) * F3, e = fbm(x / 820 + 60, z / 820 + 11, 3) * F3;
    EV[b] = c; EV[b + 1] = step(.5, .63, e) * step(.44, .53, c); EV[b + 2] = step(.53, .56, fbm(x / 470 - 31, z / 470 + 70, 3) * F3) * step(.45, .5, c) * (1 - step(.5, .57, e));
    EV[b + 3] = step(.7, .8, noise(x0 / 760 + 19, z0 / 760 - 44)); EV[b + 4] = 116 + noise(x0 / 330 - 8, z0 / 330 + 3) * 46; EV[b + 5] = noise(x / 520 + 200, z / 520); return b;
  }
  const EO = new Float64Array(6);
  function epic(x, z) { const tx = x / 8, tz = z / 8, i = Math.floor(tx), j = Math.floor(tz), fx = tx - i, fz = tz - j, w0 = (1 - fx) * (1 - fz), w1 = fx * (1 - fz), w2 = (1 - fx) * fz, w3 = fx * fz; EO.fill(0); let o = epicAt(i, j); for (let c = 0; c < 6; c++) EO[c] += EV[o + c] * w0; o = epicAt(i + 1, j); for (let c = 0; c < 6; c++) EO[c] += EV[o + c] * w1; o = epicAt(i, j + 1); for (let c = 0; c < 6; c++) EO[c] += EV[o + c] * w2; o = epicAt(i + 1, j + 1); for (let c = 0; c < 6; c++) EO[c] += EV[o + c] * w3; return EO; }
  const COAST = [[0, -48], [.3, -40], [.39, -17], [.435, -4], [.45, 3], [.5, 9], [.6, 17], [.72, 30], [1, 44]];
  const spline = (S, v) => { for (let i = 1; i < S.length; i++) if (v < S[i][0]) { const a = S[i - 1], b = S[i], t = (v - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t; } return S[S.length - 1][1]; };
  const RUG = { v: 0 };   // how much of the relief every biome must keep here (0 plain .. 1 mountains, mesas, gorges)
  // summits are eased in below the ceiling of the world, so they stay pointed
  function epicHeight(x, z) {
    const E = epic(x, z), c = E[0], m = E[1], p = E[2], hills = E[5]; let h = SEA + spline(COAST, c);
    h += (fbm(x / 150, z / 150, 4) * 1.0667 - .5) * (12 + 46 * step(.45, .7, hills));
    // steep coasts: here and there the land ends in a cliff
    const cl = step(.55, .68, noise(x / 390 + 77, z / 390)); if (cl > 0 && c > .43) h += cl * 24 * step(.447, .457, c + (noise(x / 31, z / 31) - .5) * .012);
    if (m > 0) {
      const wx = x + (noise(x / 90 + 5, z / 90) - .5) * 46, wz = z + (noise(x / 90, z / 90 + 50) - .5) * 46; let r = 0, a = .56, f = 1 / 390, w = 1;
      for (let k = 0; k < 6; k++) { let n = 1 - Math.abs(2 * noise(wx * f + k * 17.3, wz * f - k * 9.1) - 1); n *= n; r += a * n * w; w = Math.min(1, n * 1.7); a *= .52; f *= 2.13; }
      h += m * (10 + Math.pow(r, 1.45) * 232);
    }
    if (p > 0) { const e2 = step(.6, .64, noise(x / 95 + 12, z / 95) * .7 + noise(x / 27, z / 27) * .3), flat = SEA + 52 + (noise(x / 60, z / 60) - .5) * 4 + e2 * 26; h += Math.max(0, flat - h) * p; }
    // gorges: walls down to a river, only where the land is high
    const g = Math.abs(noise(x / 360 - 14, z / 360 + 28) * .78 + noise(x / 88 + 3, z / 88) * .22 - .5) + (noise(x / 19, z / 19) - .5) * .006, high = step(SEA + 26, SEA + 44, h); let cut = 0;
    if (g < .05 && high > 0) { cut = (1 - step(.019, .027, g)) * high; const ledge = (1 - step(.034, .041, g)) * high * .45; h += (SEA - 4 + Math.min(1, g / .019) ** 3 * 7 - h) * cut; if (cut < 1) h -= ledge * (1 - cut) * Math.min(22, h - SEA); }
    // strata: hard and soft rock, cliffs and shelves on the way up
    const s = Math.max(m, p * .4) * step(.42, .6, noise(x / 230 - 60, z / 230)); if (s > 0 && h > SEA + 20) { const q = (h + (noise(x / 41, z / 41) - .5) * 10) / 15, f = q - Math.floor(q); h += ((Math.floor(q) + step(.3, .62, f)) * 15 - q * 15) * s * .85; }
    if (h > 200) h = 200 + 42 * (1 - Math.exp((200 - h) / 62)); RUG.v = Math.max(m, p, cut, cl * .5 * step(.44, .46, c)); return h;
  }
  const clampH = h => Math.max(4, Math.min(H - 10, Math.floor(h)));
  // ---- biomes ---------------------------------------------------------------------------------------------------------
  const BC = cfg.biomes || null, BL = BC ? BC.list.map((b, i) => compile(b, i)) : [], AQUA = new Uint8Array(256), SEA_CELLS = 65536, SM = SEA_CELLS - 1;
  for (const d of reg.defs) if (d && d.aquatic) AQUA[d.id] = 1;
  function compile(b, index) {
    const id = n => n ? reg.id(n) : 0;
    return { ...b, index, topId: id(b.top), soilId: b.soil ? id(b.soil) : B.DIRT, bodyId: b.body && b.body !== 'bands' ? id(b.body) : 0, bands: b.body === 'bands', checkId: id(b.checker), lift: b.lift || 0,
      sandy: ['sand', 'red_sand', 'pink_sand', 'star_sand'].includes(b.top), wet: b.shape === 'puddles', cliffId: b.cliff ? id(b.cliff) : b.body && b.body !== 'bands' ? id(b.body) : ['sand', 'red_sand', 'pink_sand', 'star_sand'].includes(b.top) ? reg.idOr('sandstone', B.STONE) : B.STONE, mireId: reg.idOr('quicksand', 0),
      treeList: expand(b.trees || [], OPEN, b.snow), plantList: (b.plants || []).map(p => ({ id: id(p.b), p: p.p, grass: GRASSY.has(p.b) })), plantMax: (b.plants || []).reduce((t, p) => t + p.p * (GRASSY.has(p.b) ? 1.75 : 6), 0),
      markList: [...(b.marks || []), ...(b.markChance || b.alone ? [] : BC.landmarks.common)] };
  }
  /** [[name, weight]...] -> [[feature, cumulative share]...]: a species becomes all its shapes (features.js FAMILY), '~' = under snow */
  function expand(list, kinds, snow) {
    const out = [], sum = list.reduce((t, x) => t + x[1], 0) || 1; let acc = 0;
    for (const [n, k] of list) { const F = (kinds || FAMILY)[n] || [n]; for (const f of F) { if (!TREES[f]) throw new Error('biomes.json: no feature ' + f); acc += k / sum / F.length; out.push([snow && !NO_SNOW.has(n) ? f + '~' : f, acc]); } }
    return out;
  }
  const BANDS = BC ? ['terracotta_orange', 'terracotta_orange', 'terracotta_red', 'terracotta_orange', 'terracotta_yellow', 'terracotta_brown', 'terracotta_red', 'terracotta_white', 'terracotta_orange', 'terracotta_red', 'terracotta_red', 'terracotta_yellow'].map(n => reg.id(n)) : null;
  // climate choice per cell, cached
  const cells = new Map();
  function cellAt(i, j) {
    const k = i * 67108864 + j; let c = cells.get(k); if (c) return c;
    if (cells.size > 20000) cells.clear();
    const sp = v => Math.max(0, Math.min(.999, (v - .5) * 1.75 + .5)), t = sp(noise(i * .37 + 71.3, j * .37 - 18.7) * .75 + hash(i * 3 + 5, j * 7 - 9) * .25), h = sp(noise(i * .41 - 33.1, j * .41 + 52.9) * .7 + hash(i * 11 - 2, j * 5 + 3) * .3);
    const wonder = hash(i * 17 + 1, j * 29 - 4) < BC.wonders; let sum = 0; const pick = [];
    for (const b of BL) { const w = wonder ? b.wonder || 0 : b.t && t >= b.t[0] && t <= b.t[1] && h >= b.h[0] && h <= b.h[1] ? b.w : 0; if (w) { sum += w; pick.push(b, sum); } }
    let b = BL[0]; const r = hash(i * 23 - 7, j * 13 + 11) * sum; for (let q = 0; q < pick.length; q += 2) if (r < pick[q + 1]) { b = pick[q]; break; }
    c = { px: (i + .15 + .7 * hash(i * 7 + 13, j * 3 - 21)) * BC.cell, pz: (j + .15 + .7 * hash(i * 5 - 31, j * 9 + 17)) * BC.cell, b, t }; cells.set(k, c); return c;
  }
  // columns: height + biome, cached (direct-mapped): everything below asks for the same column many times
  const CX = new Int32Array(SEA_CELLS).fill(0x7fffffff), CZ = new Int32Array(SEA_CELLS), CH = new Int16Array(SEA_CELLS), CB = new Uint8Array(SEA_CELLS), CT = new Float32Array(SEA_CELLS), CL = new Uint8Array(SEA_CELLS), CO0 = new Uint8Array(SEA_CELLS), CO1 = new Uint8Array(SEA_CELLS), near = new Array(9), nd = new Float64Array(9);
  function locate(x, z) {   // fills near/nd with the 9 cells around, returns the index of the nearest
    const wx = x + (noise(x / 61 + 9.7, z / 61) - .5) * BC.warp * 2 + (noise(x / 13 + 41, z / 13) - .5) * 7, wz = z + (noise(x / 61 - 51, z / 61 + 77.7) - .5) * BC.warp * 2 + (noise(x / 13, z / 13 + 87) - .5) * 7, ci = Math.floor(wx / BC.cell), cj = Math.floor(wz / BC.cell); let m = 0;
    for (let q = 0; q < 9; q++) { const c = near[q] = cellAt(ci + q % 3 - 1, cj + (q / 3 | 0) - 1); nd[q] = Math.hypot(c.px - wx, c.pz - wz); if (nd[q] < nd[m]) m = q; }
    return m;
  }
  /** the ground a biome makes of the base height h0 */
  // a volcano: a cone around the middle of its cell, a crater with a lake of magma, streams of it down the slopes
  const VR = 118, VC = 17, VH = 96;
  function volcano(c, x, z) { const dx = x - c.px, dz = z - c.pz, d = Math.hypot(dx, dz) * (1 + (noise(x / 27 + 5, z / 27) - .5) * .22), a = Math.atan2(dz, dx), s = Math.abs(noise(a * 2.2 + 50 + c.px, d / 34) - .5); return { d, rim: VH * (1 - VC / VR) ** 1.4, up: d < VR ? VH * (1 - d / VR) ** 1.4 : 0, stream: s < .035 + .02 * (1 - d / VR) && d < VR * .86 }; }
  function shaped(b, h0, x, z, c, rug) {
    const keep = b.shape === 'puddles' || b.shape === 'volcano' ? .15 : b.shape === 'flat' ? .35 : b.open ? .3 : .92, rel = b.relief + Math.max(0, 1 - b.relief) * rug * keep; if (b.shape === 'puddles' || b.shape === 'volcano') rug = 0;
    const base = SEA + 5; let h = base + (h0 - base) * rel + b.lift * (1 - rug) + (b.relief < .9 ? (noise(x / 47 + 5, z / 47) - .5) * 9 * Math.min(1, b.relief * 3) : 0);
    switch (b.shape) {
      case 'dunes': { const d = 1 - Math.abs(2 * noise(x / 44 + z / 90, z / 26) - 1); h += d * d * 9; break; }
      case 'hills': h += (Math.sin(x / 17 + noise(x / 50, z / 50) * 6) + Math.sin(z / 19 + noise(z / 50 + 7, x / 50) * 6)) * 4 + 4; break;
      case 'mesa': { const m = noise(x / 70 + 300, z / 70), t = step(.46, .52, m) * 16 + step(.6, .65, m) * 14; h = base + 3 + (h - base) * .45 + t; break; }
      case 'steps': h = base + Math.floor((h - base) / 3 + noise(x / 24, z / 24) * 2.4) * 3; break;
      case 'columns': { const u = Math.floor(x / 3 + (Math.floor(z / 3) & 1) * .5), v = Math.floor(z / 3); h += Math.floor(hash(u, v) * 5) + Math.floor(noise(u / 5, v / 5) * 9); break; }
      case 'craggy': { const c = 1 - Math.abs(2 * noise(x / 31 - 8, z / 31 + 8) - 1); h += c * c * c * 22 - 3; break; }
      case 'puddles': h = Math.min(h, SEA + 4 + (h - SEA) * .1) - step(.52, .66, noise(x / 15 + 60, z / 15)) * 4; break;
      case 'flat': h = base + 1 + (h - base) * (.05 + .95 * rug * .8); break;
      case 'volcano': { const v = volcano(c, x, z); h = base + 2 + (h - base) * .3; h += v.d < VC ? v.rim - Math.min(13, (VC - v.d) * 3) : v.up + (noise(x / 9, z / 9) - .5) * 5 * (v.up > 4 ? 1 : 0) - (v.stream ? 1.6 : 0); break; }
      case 'terraces': { const u = Math.floor((h - base) / 6 + 1.2 + noise(x / 60, z / 60) * 2.2), f = noise(x / 19 + 8, z / 19); h = base + u * 6 + (f > .62 ? 2 : 0); break; }
      case 'ridges': { const e = 1 - Math.abs(2 * noise(x / 58 + 9, z / 58 - 9) - 1); h += e * e * 20 - 4; break; }
      case 'sinkholes': { const q = noise(x / 21 + 90, z / 21 - 40); h += 4 - step(.6, .68, q) * 14; h = Math.max(h, SEA + 2); break; }
      case 'spires': { const q = noise(x / 12 + 33, z / 12); h += step(.64, .72, q) * (18 + noise(x / 40, z / 40) * 26); break; }
    }
    return h;
  }
  function column(x, z) {
    const k = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) & SM; if (CX[k] === x && CZ[k] === z) return k;
    const h0 = epicHeight(x, z), rug = RUG.v, m = locate(x, z), d0 = nd[m], land = step(SEA - 6, SEA + 8, h0); let h = h0;
    if (land > 0) {
      let sum = 0, acc = 0; for (let q = 0; q < 9; q++) { const w = 1 - (nd[q] - d0) / BC.blend; if (w <= 0) continue; const w2 = w * w; sum += w2; acc += w2 * shaped(near[q].b, h0, x, z, near[q], rug); }
      h = h0 + (acc / sum - h0) * land;
      // rivers: winding valleys through the low land, down to the sea's level
      const rv = Math.abs(lowRiver(x, z)), lowland = 1 - step(SEA + 22, SEA + 44, h);
      if (rv < .05 && lowland > 0) h += (SEA - 4 - h) * (1 - step(.008, .05, rv)) * lowland * land;
    }
    CX[k] = x; CZ[k] = z; CH[k] = clampH(h); CB[k] = near[m].b.index; CT[k] = near[m].t; CL[k] = 0; roof(k, x, z, near[m].b, land);
    if (near[m].b.shape === 'volcano' && h > SEA + 1) { const v = volcano(near[m], x, z); CL[k] = (v.d < VC - 3.4 || (v.stream && v.d > VC - 1)) ? 1 : 0; if (v.d < VC - 3.4) { const c = near[m]; CH[k] = clampH(SEA + 7 + v.rim - 13 + (c.b.lift || 0)); } }
    return k;
  }
  // ---- rivers have a direction: they lie along the line where a slow noise is exactly .5, and that line is followed (the noise is their stream function:
  // along its contours nothing gathers and nothing thins out, whatever the bends). The water itself does not move; game/currents makes the push of it.
  const lowRiver = (x, z) => noise(x / 310 + 13.3, z / 310 - 4.4) * .7 + noise(x / 95 - 20, z / 95 + 9) * .3 - .5, gorgeRiver = (x, z) => noise(x / 360 - 14, z / 360 + 28) * .78 + noise(x / 88 + 3, z / 88) * .22 - .5;
  /** the river in a column: {x, z: which way it runs (length 1), k: how hard (1 in the middle of an ordinary one, narrow ones and gorges more)}, or null */
  function river(x, z) {
    if (!BC || CH[column(x, z)] >= SEA) return null; let out = null;
    for (const [N, edge, much] of [[lowRiver, .034, 1], [gorgeRiver, .024, 1.3]]) {
      const v = Math.abs(N(x, z)); if (v >= edge) continue; const gx = (N(x + 2, z) - N(x - 2, z)) / 4, gz = (N(x, z + 2) - N(x, z - 2)) / 4, g = Math.hypot(gx, gz); if (g < 1e-5) continue;
      const k = (1 - step(.008, edge, v)) * Math.max(.75, Math.min(1.2, g / .003)) * much; if (k > .02 && (!out || k > out.k)) out = { x: -gz / g, z: gx / g, k };
    }
    if (out) { const land = step(SEA - 6, SEA + 8, epicHeight(x, z)); out.k *= Math.min(1, land * 2); if (out.k < .02) return null; }   // the sea swallows it
    return out;
  }
  // a second layer of ground over some columns (CO0..CO1, 0 = none): floating islands, and bridges of rock that join mountains
  // over valleys and gorges. Everything that stands on the ground can stand on it too.
  function roof(k, x, z, b, land) {
    CO0[k] = CO1[k] = 0; const E = epic(x, z), isle = E[3], h = CH[k]; if (b.shape === 'volcano') return;
    if (isle > 0) {
      const q = (noise(x / 74 + 9, z / 74) * .72 + noise(x / 23, z / 23 - 60) * .28) * (.7 + .3 * isle), t = (q - .56) / .3;
      if (t > 0) { const lvl = 172 + Math.floor(noise(x / 420 + 5, z / 420) * 5) * 9, top = Math.round(lvl + Math.min(1, t * 2.2) * 5 + noise(x / 17, z / 17) * 3), bot = Math.round(top - 3 - Math.pow(Math.min(1, t), .75) * 46 * (.72 + .5 * noise(x / 9 + 3, z / 9)) - noise(x / 4, z / 4) * 3); if (bot > h + 12 && top < H - 24) { CO0[k] = bot; CO1[k] = top; return; } }
    }
    if (E[1] > .16 && land > .9) {
      const g = Math.abs(noise(x / 205 + 41, z / 205 - 13) * .8 + noise(x / 47, z / 47 + 5) * .2 - .5) / .03; if (g < 1) { const mid = 1 - g * g, top = Math.round(E[4] + mid * 3 + noise(x / 21, z / 21) * 4), bot = Math.round(top - 3 - 7 * mid - noise(x / 7, z / 7) * 4); if (bot > h + 5 && top < H - 24) { CO0[k] = bot; CO1[k] = top; } }
    }
  }
  /** {bottom, top} of the floating ground over a column, or null */
  const roofAt = (x, z) => { const k = column(x, z); return CO1[k] ? { bottom: CO0[k], top: CO1[k] } : null; };
  const roofBlock = (y, k) => { const b = BL[CB[k]], t = CO1[k]; return y === t ? b.topId : y > t - 4 ? b.soilId : b.bands ? BANDS[y % BANDS.length] : b.cliffId; };
  /** bare rock: the ground falls away by 3 or more next to it (1), and rises as much on another side (2) */
  function steep(x, z, h) { let lo = h, hi = h; for (let i = 0; i < 4; i++) { const q = CH[column(x + (i === 0 ? 1 : i === 1 ? -1 : 0), z + (i === 2 ? 1 : i === 3 ? -1 : 0))]; if (q < lo) lo = q; if (q > hi) hi = q; } return h - lo >= 3 ? hi - h >= 2 || h - lo >= 7 ? 2 : 1 : 0; }
  const height = BC ? (x, z) => CH[column(x, z)] : (x, z) => clampH(classicHeight(x, z));
  const biome = BC ? (x, z) => BL[CB[column(x, z)]] : () => null;
  /** names and weights of the biomes around a point (sky, ambience): [[name, weight], ...] */
  function biomeAt(x, z) {
    const m = locate(x, z), d0 = nd[m], out = new Map(); for (let q = 0; q < 9; q++) { const w = 1 - (nd[q] - d0) / (BC.blend * 1.6); if (w > 0) out.set(near[q].b.name, (out.get(near[q].b.name) || 0) + w * w); }
    return [...out];
  }
  /** cold climate: snow instead of grass, frozen sea surface */
  const temperature = BC ? (x, z) => biome(x, z).snow ? 0 : 1 : (x, z) => low(x, z, 3) + (noise(x / 11 + 517, z / 11 - 233) - .5) * 2 * TEMP.edgeDither;   // ragged, not speckled, border
  const cold = BC ? (x, z) => !!biome(x, z).snow : (x, z) => temperature(x, z) < TEMP.coldBelow;
  // Project 1's surface rule, plus snow where it is cold
  /** st = steepness 0..2 when the caller knows it (far terrain), else it is worked out */
  function surf(h, x, z, st) {
    if (BC) {
      const cc = column(x, z), b = BL[CB[cc]]; if (CL[cc]) return LAVA;
      if (h <= SEA + 1 && !(b.wet && h >= SEA - 1)) return h < SEA - 14 && B.GRAVEL && noise(x / 20, z / 20) > .55 ? B.GRAVEL : b.sandy ? b.topId : B.SAND;
      if (h < SEA) return b.mire && h >= SEA - 3 ? b.mireId : b.soilId;
      if (b.mire && noise(x / 9 + 70, z / 9) > b.mire && h < SEA + 14) return b.mireId;
      if (h > SEA + 4 && (st === undefined ? steep(x, z, h) : st) === 2) return b.bands ? BANDS[h % BANDS.length] : b.cliffId;
      if (!b.dry && !b.bands && h > 168 + noise(x / 26, z / 26) * 22) return B.SNOW;
      if (b.peaks && h > 132 + noise(x / 18, z / 18) * 22) return B.STONE;
      return b.checkId && ((x >> 2) + (z >> 2)) & 1 ? b.checkId : b.topId;
    }
    const s = h <= SEA + 1 ? B.SAND : h > 178 ? B.SNOW : h > 146 ? B.STONE : B.GRASS; return s === B.GRASS && cold(x, z) ? B.SNOW : s; }
  const under = (h, x, z) => { if (!BC) return h <= SEA + 1 ? B.SAND : B.DIRT; const b = biome(x, z); if (b.mire && surf(h, x, z) === b.mireId) return b.mireId; if (h > SEA + 4 && steep(x, z, h)) return b.bands ? BANDS[h % BANDS.length] : b.cliffId; return h <= SEA + 1 && !b.wet ? (b.sandy ? b.soilId : B.SAND) : b.peaks && h > 150 ? B.STONE : b.soilId; };
  /** block of the ground at depth: y <= h - 4 (the soil and the surface are above) */
  const deep = (y, h, b) => b && y > h - 4 - BC.bodyDepth ? b.bands ? BANDS[y % BANDS.length] : b.bodyId || B.STONE : B.STONE;
  // features: {x, h, z, v: variant} of a tree cell or a landmark cell, cached
  pack.holds = id => reg.collision[id] === 1 || reg.isOpaqueCube(id) || reg.isCutoutCube(id);   // can snow lie on it?
  const FT = BC ? features(TREES, pack) : null, FL = BC ? features(LANDMARKS, pack) : null, RT = BC ? 9 : 2;   // RT: no tree reaches further than this (tools/tests/ambience checks)
  function pack(id, st) { return id === '#water' ? packCell(0, 0, SEA_LIQ) : packCell(reg.id(id), st ?? (id === 'sand' ? FLOW_STATE : 0), 0); }
  const LAVA = reg.idOr('magma', B.STONE);
  const CV = BC ? createCaves({ cfg: BC, reg, noise, hash, step, height, SEA, H, TREES_F: FT, MARKS_F: FL, expand, pack: packCell, liq: SEA_LIQ, AQUA, stateOf: genState }) : null;
  const treeCache = new Map(), markCache = new Map(), LC = BC ? BC.landmarks.cell : 0;
  const campRoll = (cx, cz) => hash(cx * 29 + 11, cz * 31 - 7);
  /** goblins look for level ground: of a few places in the cell they take the flattest one, if it is flat enough */
  function goblinCamp(cx, cz) {
    const r = campRoll(cx, cz); if (r >= (BC.landmarks.camps || 0)) return null; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if ((i || j) && campRoll(cx + i, cz + j) < r) return null;   // never two next to each other
    let best = null, bd = 3.5;
    for (let n = 0; n < 5; n++) {
      const x = cx * LC + 15 + Math.floor(hash(cx * 5 + n * 71, cz * 3 - n) * (LC - 30)), z = cz * LC + 15 + Math.floor(hash(cx * 11 - n, cz * 7 + n * 53) * (LC - 30)), b = biome(x, z), h = height(x, z); if (b.alone && !b.open || h <= SEA + 1 || h > 165) continue;
      let lo = h, hi = h; for (let i = 0; i < 12 && hi - lo < bd; i++) { const r = i & 1 ? 12 : 6, q = height(x + Math.round(Math.cos(i * .5236) * r), z + Math.round(Math.sin(i * .5236) * r)); lo = Math.min(lo, q); hi = Math.max(hi, q); }
      if (hi - lo >= bd || CV.mouthNear(x, z, 14)) continue; bd = hi - lo; const L = FL(b.snow ? 'goblin_camp~' : 'goblin_camp'); best = { x, h: Math.round((lo + hi) / 2), z, vi: Math.floor(hash(cx + 501, cz - 77) * L.length), name: 'goblin_camp', sky: false }; best.v = L[best.vi]; if (bd < 1) break;
    }
    return best;
  }
  function landmark(cx, cz) {
    const k = cx * 67108864 + cz; let t = markCache.get(k); if (t !== undefined) return t; if (markCache.size > 5000) markCache.clear(); t = null;
    const g = goblinCamp(cx, cz); if (g) { markCache.set(k, g); return g; }
    const x = cx * LC + 18 + Math.floor(hash(cx * 3 - 8, cz * 5 + 2) * (LC - 36)), z = cz * LC + 18 + Math.floor(hash(cx * 7 + 4, cz * 11 - 6) * (LC - 36)), b = biome(x, z), h = height(x, z), near8 = Math.floor(hash(cx * 19 - 1, cz * 23 + 8) * 89) + cx * 2 + cz * 3 + 30000;
    if (hash(cx * 13 + 3, cz * 17 + 5) < (b.markChance || BC.landmarks.chance) && b.markList.length) {
      const name = b.markList[near8 % b.markList.length], L = FL(b.snow && !NO_SNOW.has(name) ? name + '~' : name);
      const v = L[Math.floor(hash(cx + 501, cz - 77) * L.length)], sky = name === 'sky_isle' || name === 'floating_ruin', R = Math.min(8, v.radius); let lo = h, hi = h;
      if (!sky) for (const [i, j] of [[R, 0], [-R, 0], [0, R], [0, -R], [R, R], [-R, -R]]) { const q = height(x + i, z + j); lo = Math.min(lo, q); hi = Math.max(hi, q); }
      if (sky ? h < 150 : name === 'shipwreck' ? hi < SEA + 3 || hi - lo < 4 : hi - lo <= 6 && h > SEA + 1 && h < 170 && !(b.shape === 'volcano' && h > SEA + 40) && !CV.mouthNear(x, z, v.radius)) t = { x, h: name === 'shipwreck' || sky ? h : Math.round((lo + hi) / 2), z, v, name, sky };
    }
    markCache.set(k, t); return t;
  }
  /** trees stand in groves with glades between them: how much of a biome's density there is here (about 1 on average) */
  function grove(b, x, z) { const n = noise(x / 58 + 913.1, z / 58 - 407.7) * .7 + noise(x / 23 - 55.3, z / 23 + 81.9) * .3; return b.density > .5 ? .08 + 1.25 * step(.3, .46, n) : .05 + 2.6 * step(.48, .66, n); }
  function treeB(cx, cz) {
    const k = cx * 67108864 + cz; let t = treeCache.get(k); if (t !== undefined) return t; if (treeCache.size > 60000) treeCache.clear(); t = null;
    const x = cx * TC.cell + 2 + (hash(cx, cz + 99) * 3 | 0), z = cz * TC.cell + 2 + (hash(cx + 57, cz) * 3 | 0), kc = column(x, z), up = CO1[kc] && hash(cx - 5, cz + 71) < .8 ? CO1[kc] : 0, h = up || CH[kc], b = BL[CB[kc]], r = hash(cx * 7 + 1, cz * 13 + 5); let name = null;
    if (h < SEA - 3) { const T = CT[column(x, z)]; if (!b.snow && r < (T > .6 ? .34 : .2)) name = T > .6 && h > SEA - 24 ? 'coral' : 'kelp_tuft'; }
    else if (h > SEA + (b.wet ? 0 : 1) + (b.sandy ? -1 : 0) && (up || h < (b.peaks ? 128 : 176)) && r < b.density * (up ? 1.3 : grove(b, x, z)) && (up || steep(x, z, h) < 2) && b.treeList.length) { const q = hash(cx * 31 + 9, cz * 37 - 3); name = b.treeList.find(e => q < e[1])?.[0] || b.treeList[0][0]; }
    if (name && !up && (CV.mouthNear(x, z, 3) || CL[column(x, z)])) name = null;
    if (name && !up) { const L = landmark(Math.floor(x / LC), Math.floor(z / LC)); if (L && !L.sky && Math.max(Math.abs(L.x - x), Math.abs(L.z - z)) <= L.v.radius + 2) name = null; }
    if (name) { const V = FT(name), v = V[Math.floor(hash(cx - 91, cz + 43) * V.length)]; if (h + v.top < H - 2 && !(h < SEA && name === 'kelp_tuft' && h + v.top >= SEA)) t = { x, h, z, v, name }; }
    treeCache.set(k, t); return t;
  }
  function tree(cx, cz) {
    if (BC) { const t = treeB(cx, cz); return t && t.name === 'oak' ? [t.x, t.h, t.z] : null; }
    if (hash(cx * 7 + 1, cz * 13 + 5) > 1 - TC.chance) return null;   // Project 1: > .4
    const x = cx * TC.cell + 2 + (hash(cx, cz + 99) * 3 | 0), z = cz * TC.cell + 2 + (hash(cx + 57, cz) * 3 | 0), h = height(x, z);
    return surf(h, x, z) === B.GRASS ? [x, h, z] : null;
  }
  /** tree canopy over the column (x,z) for far LOD: top leaf y, or -1. canopyBottom = lowest leaf y (trunk base + 4). */
  function canopyTop(x, z) {
    if (BC) return farFeature(x, z) ? FF.top : -1;
    const t = tree(Math.floor(x / TC.cell), Math.floor(z / TC.cell)); if (!t) return -1;
    const dx = Math.abs(x - t[0]), dz = Math.abs(z - t[2]);
    return dx <= 1 && dz <= 1 ? t[1] + 7 : dx <= 2 && dz <= 2 ? t[1] + 5 : -1;
  }
  // what stands on a column, for far terrain: top and lowest y and the block seen from above (null = nothing)
  const FF = { top: 0, bottom: 0, id: 0, side: 0, slab: false };   // slab: floating ground
  function farFeature(x, z) {
    FF.slab = false; { const k = column(x, z); if (CO1[k]) { FF.top = CO1[k]; FF.bottom = CO0[k]; FF.id = BL[CB[k]].topId; FF.side = BL[CB[k]].bands ? BANDS[0] : BL[CB[k]].cliffId; FF.slab = true; const t = treeB(Math.floor(x / TC.cell), Math.floor(z / TC.cell)); if (t && t.h === CO1[k]) { const c = t.v.cols.get(x - t.x + 64 + (z - t.z + 64) * 128); if (c && c[1] > 0) FF.top += c[1]; if (c && c[1] > 1) FF.id = c[2]; } return FF; } }
    const L = landmark(Math.floor(x / LC), Math.floor(z / LC)); let t = L, c = L && L.v.cols.get(x - L.x + 64 + (z - L.z + 64) * 128);
    if (!c) { t = treeB(Math.floor(x / TC.cell), Math.floor(z / TC.cell)); c = t && t.h >= SEA - 1 && t.v.cols.get(x - t.x + 64 + (z - t.z + 64) * 128); }
    if (!c || c[1] < 1) return null; FF.top = t.h + c[1]; FF.bottom = t.h + c[0]; FF.id = c[2]; return FF;
  }
  /** everything a far cell needs to know about one column besides its ground (one object, reused): floating land roof0..roof1 with its three blocks, and what
   *  stands on the ground or on that land: tree0..tree1, its leaves and what is under them (a trunk where the column has one). 0 = there is none */
  const FC = { roof0: 0, roof1: 0, roofTop: 0, roofSoil: 0, roofRock: 0, tree0: 0, tree1: 0, leaf: 0, trunk: 0 };
  function farColumn(x, z) {
    const k = column(x, z), b = BL[CB[k]]; FC.roof0 = CO0[k]; FC.roof1 = CO1[k]; FC.tree0 = FC.tree1 = FC.trunk = 0; if (CO1[k]) { FC.roofTop = b.topId; FC.roofSoil = b.soilId; FC.roofRock = b.bands ? BANDS[0] : b.cliffId; }
    const L = landmark(Math.floor(x / LC), Math.floor(z / LC)); let t = L, c = L && L.v.cols.get(x - L.x + 64 + (z - L.z + 64) * 128);
    if (!c) { t = treeB(Math.floor(x / TC.cell), Math.floor(z / TC.cell)); c = t && t.h >= SEA - 1 && t.v.cols.get(x - t.x + 64 + (z - t.z + 64) * 128); }
    if (c && c[1] >= 1) { FC.tree0 = t.h + c[0]; FC.tree1 = t.h + c[1]; FC.leaf = c[2]; FC.trunk = c[3] || 0; } return FC;
  }
  /** what a slope is made of under its top block (soil, or bare rock where it is steep) */
  const farRock = (x, z, h) => under(h, Math.floor(x), Math.floor(z));
  const canopyBottom = (x, z) => { if (BC) return farFeature(x, z) ? FF.bottom : -1; const t = tree(Math.floor(x / TC.cell), Math.floor(z / TC.cell)); return t ? t[1] + 4 : -1; };
  // Apples: 0..max per tree, hanging under the lowest leaf layer (y = trunk base + 4), never under the trunk.
  const RING = []; for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (dx || dz) RING.push([dx, dz]);
  function treeApples(cx, cz) {
    const t = tree(cx, cz); if (!t) return [];
    const n = Math.floor(hash(cx * 3 + 11, cz * 5 + 7) * (TC.apples.max + 1)), out = [], used = new Set();
    for (let j = 0; out.length < n && j < 12; j++) {
      const k = Math.floor(hash(cx + j * 31, cz - j * 17 + 3) * RING.length); if (used.has(k)) continue; used.add(k);
      const [dx, dz] = RING[k], hx = t[0] + dx, hy = t[1] + 4, hz = t[2] + dz;
      out.push({ key: `${cx},${cz},${k}`, hang: [hx, hy, hz], pos: [hx + .5, hy - .2, hz + .5] });
    }
    return out;
  }
  // Iron ore: up to veinsPerRegion blobs per region (16^3), each kept inside its region so a cell only checks one region.
  const OR = ORE.region, ORAD = ORE.radius, ORAD2 = ORAD * ORAD;
  function vein(rx, ry, rz, v, out) {
    if (hash3(rx, ry, rz, SEED + 1000 + v) >= ORE.chance) return false;
    const span = OR - 2 * Math.ceil(ORAD) - 1;
    out[0] = rx * OR + Math.ceil(ORAD) + hash3(rx, ry, rz, SEED + 2000 + v) * span;
    out[1] = ry * OR + Math.ceil(ORAD) + hash3(rx, ry, rz, SEED + 3000 + v) * span;
    out[2] = rz * OR + Math.ceil(ORAD) + hash3(rx, ry, rz, SEED + 4000 + v) * span;
    return true;
  }
  const inVein = (x, y, z, c) => { const dx = x + .5 - c[0], dy = (y + .5 - c[1]) * 1.4, dz = z + .5 - c[2]; return dx * dx + dy * dy + dz * dz + hash3(x, y, z, SEED + 77) * 1.2 < ORAD2; };
  const vc = [0, 0, 0];
  function oreAt(x, y, z) {
    if (y < ORE.minY || y > ORE.maxY) return false;
    const rx = Math.floor(x / OR), ry = Math.floor(y / OR), rz = Math.floor(z / OR);
    for (let v = 0; v < ORE.veinsPerRegion; v++) if (vein(rx, ry, rz, v, vc) && inVein(x, y, z, vc)) return true;
    return false;
  }
  /** calls fn(x,y,z) for every ore cell in [x0,x1]x[z0,z1] (inclusive) below yMax. The caller checks the cell is stone. */
  function forEachOre(x0, z0, x1, z1, yMax, fn) {
    const top = Math.min(yMax, ORE.maxY);
    for (let ry = Math.floor(ORE.minY / OR); ry <= Math.floor(top / OR); ry++)
      for (let rz = Math.floor(z0 / OR); rz <= Math.floor(z1 / OR); rz++)
        for (let rx = Math.floor(x0 / OR); rx <= Math.floor(x1 / OR); rx++)
          for (let v = 0; v < ORE.veinsPerRegion; v++) {
            if (!vein(rx, ry, rz, v, vc)) continue;
            const r = Math.ceil(ORAD) + 1;
            for (let y = Math.max(ORE.minY, Math.floor(vc[1] - r)); y <= Math.min(top, Math.floor(vc[1] + r)); y++)
              for (let z = Math.max(z0, Math.floor(vc[2] - r)); z <= Math.min(z1, Math.floor(vc[2] + r)); z++)
                for (let x = Math.max(x0, Math.floor(vc[0] - r)); x <= Math.min(x1, Math.floor(vc[0] + r)); x++)
                  if (inVein(x, y, z, vc)) fn(x, y, z);
          }
  }
  // Single-cell lookup (physics, raycasts). For whole areas use fill(), which is much faster.
  function ground(y, h, x, z) {
    if (BC && y <= h) { const c = CV.cell(x, y, z, h); if (c === B.STONE) return oreAt(x, y, z) ? B.ORE : B.STONE; if (c !== undefined) return -1 - c; }
    if (y > h) return y === SEA && cold(x, z) ? B.ICE : B.AIR;
    if (y === h) return surf(h, x, z);
    if (y > h - 4) return under(h, x, z);
    const d = deep(y, h, BC ? biome(x, z) : null); return d === B.STONE && oreAt(x, y, z) ? B.ORE : d;
  }
  const at = (t, x, y, z) => t.v.at.get(x - t.x + 64 + (z - t.z + 64) * 128 + (y - t.h + 40) * 16384);
  const inside = (t, x, z) => Math.abs(x - t.x) <= t.v.radius && Math.abs(z - t.z) <= t.v.radius;
  /** the whole cell (packed) with biomes: landmark floors, ground, landmark, trees, plants, water */
  function cellB(x, y, z) {
    if (y < 0) return B.STONE; if (y >= H) return 0;
    const h = height(x, z), L = landmark(Math.floor(x / LC), Math.floor(z / LC)), mine = L && inside(L, x, z);
    if (mine && y <= L.h && y >= L.h - 6) { const v = at(L, x, y, z); if (v !== undefined && L.name !== 'shipwreck') return v; }
    const g = ground(y, h, x, z); if (g < 0) return -1 - g; if (g) return packCell(g, genState(g), 0);
    const kc = column(x, z); if (CO1[kc] && y >= CO0[kc] && y <= CO1[kc]) { const id = roofBlock(y, kc); return packCell(id, genState(id), 0); }
    let v;
    if (mine) { v = at(L, x, y, z); if (v === undefined && L.v.down) { const c = L.v.cols.get(x - L.x + 64 + (z - L.z + 64) * 128); if (c && c[0] <= 1 && y < L.h + c[0]) v = c[3]; } }
    if (v === undefined) {
      const C = TC.cell; search: for (let cz = Math.floor((z - RT - 4) / C); cz <= Math.floor((z + RT) / C); cz++) for (let cx = Math.floor((x - RT - 4) / C); cx <= Math.floor((x + RT) / C); cx++) { const t = treeB(cx, cz); if (t && inside(t, x, z) && (v = at(t, x, y, z)) !== undefined) break search; }
      if (v === undefined && y === h + 1 && !CV.holed(x, z, h)) { const p = plantAt(x, z, h); if (p) v = p; }
      if (v === undefined && CO1[kc] && y === CO1[kc] + 1) { const p = plantOf(BL[CB[kc]], x, z); if (p) v = p; }
    }
    const wet = y <= SEA; if (v === undefined) return wet ? packCell(0, 0, SEA_LIQ) : 0;
    return wet && AQUA[v & 4095] ? packCell(v & 4095, 0, SEA_LIQ) : v;
  }
  /** plant on top of the ground (0 = none): each biome's list, thicker in patches */
  function plantAt(x, z, h) {
    const b = biome(x, z);
    if (h < SEA - 1) return h > SEA - 20 && !b.snow && B.SEAGRASS && hash(x + 1711, z - 337) < .05 + .4 * step(.5, .7, noise(x / 13 + 7, z / 13)) ? B.SEAGRASS : 0;
    if (h <= SEA + 1 && !b.wet || h < SEA || h > 170 || !b.plantList.length) return 0; const s = surf(h, x, z); if (s === B.STONE || s === LAVA || (s === B.SNOW && !b.snow) || s === b.cliffId && s !== b.topId) return 0;
    return plantOf(b, x, z);
  }
  function plantOf(b, x, z) {
    if (!b.plantList.length) return 0;
    // grass is thicker in patches; every flower has its own drifts: broad patches of one colour, almost nothing in between
    let r = hash(x + 91711, z - 31337); if (r > b.plantMax) return 0; const thick = .25 + 1.5 * step(.35, .7, noise(x / 19 + 311.7, z / 19 - 97.3));
    for (let i = 0; i < b.plantList.length; i++) { const p = b.plantList[i], k = p.p * (p.grass ? thick : .06 + 5.9 * step(.6, .74, noise(x / 27 + i * 91.7, z / 27 - i * 57.3))); if (r < k) return p.id; r -= k; }
    return 0;
  }
  function gen(x, y, z) {
    if (BC) return cellB(x, y, z) & 4095;
    if (y < 0) return B.STONE; if (y >= H) return B.AIR;
    const h = height(x, z), b = ground(y, h, x, z); if (b) return b;
    const t = tree(Math.floor(x / TC.cell), Math.floor(z / TC.cell));
    if (t) { const dx = Math.abs(x - t[0]), dz = Math.abs(z - t[2]), dy = y - t[1]; if (!dx && !dz && dy > 0 && dy <= 5) return B.WOOD; if (dy >= 4 && dy <= 7 && dx <= (dy > 5 ? 1 : 2) && dz <= (dy > 5 ? 1 : 2)) return B.LEAVES; }
    return y === h + 1 && grassAt(x, z, h) ? B.TALL_GRASS : 0;
  }
  /** tall grass on top of the grass block at height h? (patches: base chance + meadow noise) */
  function grassAt(x, z, h) {
    if (!GR || !B.TALL_GRASS || h + 1 >= H || surf(h, x, z) !== B.GRASS) return false;
    return hash(x + 91711, z - 31337) < GR.base + GR.meadow * step(.45, .75, noise(x / GR.scale + 311.7, z / GR.scale - 97.3));
  }
  function genState(id) { return id === B.SAND ? FLOW_STATE : 0; }
  /** generated liquid byte of a cell: the sea (below sea level, above the ground, not the ice) */
  const genLiquid = (x, y, z) => y <= SEA && y > height(x, z) && !(y === SEA && cold(x, z)) ? SEA_LIQ : 0;
  const genPacked = BC ? cellB : (x, y, z) => { const id = gen(x, y, z); return packCell(id, genState(id), id ? 0 : genLiquid(x, y, z)); };
  /**
   * Fill a box of columns [x0..x1]x[z0..z1] (inclusive, world coords) into ids/sts/liq (arrays cleared by the caller) with index
   *   (x - ox) * sx + (z - oz) * sz + y * sy.
   * Returns {minH, maxY} (lowest surface, highest non-air y + 8).
   */
  function fill(x0, z0, x1, z1, ids, sts, liq, ox, oz, sx, sz, sy) {
    let minH = H, maxY = 0;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const h = height(x, z), b = (x - ox) * sx + (z - oz) * sz, s = surf(h, x, z), u = under(h, x, z), st = Math.max(0, h - 3), bm = BC ? biome(x, z) : null;
      if (h < minH) minH = h; const top = Math.max(h, SEA) + 8; if (top > maxY) maxY = top;
      if (sy === 1) {
        if (st > 0) ids.fill(B.STONE, b, b + st);
        if (bm && (bm.bands || bm.bodyId)) for (let y = Math.max(0, h - 3 - BC.bodyDepth); y < st; y++) ids[b + y] = deep(y, h, bm);
        ids.fill(u, b + st, b + h); ids[b + h] = s;
        if (u === B.SAND) sts.fill(FLOW_STATE, b + st, b + h);
        if (s === B.SAND) sts[b + h] = FLOW_STATE;
        if (h < SEA) { liq.fill(SEA_LIQ, b + h + 1, b + SEA + 1); if (cold(x, z)) { ids[b + SEA] = B.ICE; liq[b + SEA] = 0; } }
      } else {
        for (let y = 0; y < st; y++) ids[b + y * sy] = bm ? deep(y, h, bm) : B.STONE;
        for (let y = st; y < h; y++) { ids[b + y * sy] = u; if (u === B.SAND) sts[b + y * sy] = FLOW_STATE; }
        ids[b + h * sy] = s; if (s === B.SAND) sts[b + h * sy] = FLOW_STATE;
        if (h < SEA) { for (let y = h + 1; y <= SEA; y++) liq[b + y * sy] = SEA_LIQ; if (cold(x, z)) { ids[b + SEA * sy] = B.ICE; liq[b + SEA * sy] = 0; } }
      }
    }
    if (BC) {
      minH = Math.min(minH, CV.fill(x0, z0, x1, z1, ids, sts, liq, ox, oz, sx, sz, sy));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const k = column(x, z), t = CO1[k]; if (!t) continue; if (t + 10 > maxY) maxY = Math.min(H - 1, t + 10); for (let y = CO0[k]; y <= t; y++) { const i = (x - ox) * sx + (z - oz) * sz + y * sy, id = roofBlock(y, k); ids[i] = id; sts[i] = genState(id); liq[i] = 0; } }
      const put = (x, y, z, v, over) => {
        if (y < 0 || y >= H) return; const i = (x - ox) * sx + (z - oz) * sz + y * sy; if (ids[i] && !over) return;
        const id = v & 4095; if (over || !(liq[i] && !id)) { ids[i] = id; sts[i] = v >>> 12 & 255; if (!(AQUA[id] && liq[i])) liq[i] = v >>> 20; } if (y + 2 > maxY) maxY = y + 2;
      };
      for (let cz = Math.floor(z0 / LC); cz <= Math.floor(z1 / LC); cz++) for (let cx = Math.floor(x0 / LC); cx <= Math.floor(x1 / LC); cx++) {
        const L = landmark(cx, cz); if (!L || L.x + L.v.radius < x0 || L.x - L.v.radius > x1 || L.z + L.v.radius < z0 || L.z - L.v.radius > z1) continue; const a = L.v.list;
        for (let n = 0; n < a.length; n += 4) { const x = L.x + a[n], z = L.z + a[n + 2]; if (x < x0 || x > x1 || z < z0 || z > z1) continue; put(x, L.h + a[n + 1], z, a[n + 3], a[n + 1] <= 0 && L.name !== 'shipwreck'); }
        if (L.v.down) for (const [key, c] of L.v.cols) { if (c[0] > 1) continue; const x = L.x + key % 128 - 64, z = L.z + (key >> 7) - 64; if (x < x0 || x > x1 || z < z0 || z > z1) continue; for (let y = L.h + c[0] - 1; y > height(x, z); y--) put(x, y, z, c[3], false); }
      }
      const C = TC.cell;
      for (let cz = Math.floor((z0 - RT - 4) / C); cz <= Math.floor((z1 + RT) / C); cz++) for (let cx = Math.floor((x0 - RT - 4) / C); cx <= Math.floor((x1 + RT) / C); cx++) {
        const t = treeB(cx, cz); if (!t || t.x + t.v.radius < x0 || t.x - t.v.radius > x1 || t.z + t.v.radius < z0 || t.z - t.v.radius > z1) continue; const a = t.v.list;
        for (let n = 0; n < a.length; n += 4) { const x = t.x + a[n], z = t.z + a[n + 2]; if (x >= x0 && x <= x1 && z >= z0 && z <= z1) put(x, t.h + a[n + 1], z, a[n + 3], false); }
      }
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const h = height(x, z), p = CV.holed(x, z, h) ? 0 : plantAt(x, z, h); if (p) put(x, h + 1, z, p, false); const k = column(x, z); if (CO1[k]) { const q = plantOf(BL[CB[k]], x, z); if (q) put(x, CO1[k] + 1, z, q, false); } }
      forEachOre(x0, z0, x1, z1, maxY, (x, y, z) => { const i = (x - ox) * sx + (z - oz) * sz + y * sy; if (ids[i] === B.STONE && y <= height(x, z) - 4) ids[i] = B.ORE; });
      return { minH, maxY };
    }
    // trees (leaves never replace anything)
    const C = TC.cell;
    for (let cz = Math.floor((z0 - 5) / C); cz <= Math.floor((z1 + 5) / C); cz++)
      for (let cx = Math.floor((x0 - 5) / C); cx <= Math.floor((x1 + 5) / C); cx++) {
        const t = tree(cx, cz); if (!t) continue;
        for (let dy = 1; dy <= 7; dy++) {
          const y = t[1] + dy; if (y >= H) continue; const r = dy > 5 ? 1 : 2;
          for (let dx = -2; dx <= 2; dx++) {
            const x = t[0] + dx; if (x < x0 || x > x1) continue;
            for (let dz = -2; dz <= 2; dz++) {
              const z = t[2] + dz; if (z < z0 || z > z1) continue;
              const blk = !dx && !dz && dy <= 5 ? B.WOOD : dy >= 4 && Math.abs(dx) <= r && Math.abs(dz) <= r ? B.LEAVES : 0;
              if (blk) { const i = (x - ox) * sx + (z - oz) * sz + y * sy; if (!ids[i]) ids[i] = blk; }
            }
          }
        }
      }
    // tall grass last: trees win the cell
    if (GR && B.TALL_GRASS) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const h = height(x, z); if (!grassAt(x, z, h)) continue;
      const i = (x - ox) * sx + (z - oz) * sz + (h + 1) * sy; if (!ids[i]) ids[i] = B.TALL_GRASS;
    }
    forEachOre(x0, z0, x1, z1, maxY, (x, y, z) => { const i = (x - ox) * sx + (z - oz) * sz + y * sy; if (ids[i] === B.STONE) ids[i] = B.ORE; });
    return { minH, maxY };
  }
  /** craters within r blocks: [{x, y (the lake of magma), z}] */
  const volcanoes = (x, z, r) => { const out = [], C = BC.cell; for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) { const c = cellAt(i, j); if (c.b.shape !== 'volcano' || Math.hypot(c.px - x, c.pz - z) > r) continue; const X = Math.floor(c.px), Z = Math.floor(c.pz), k = column(X, Z); if (CL[k]) out.push({ x: X, y: CH[k], z: Z }); } return out; };
  /** the cave biome at a point under the ground, or null above it */
  const underAt = (x, y, z) => { if (!CV || y > 150) return null; x = Math.floor(x); z = Math.floor(z); return y < height(x, z) - 5 ? CV.biome(x, z) : null; };
  return { H, SEA, B, SEA_LIQ, river, genLiquid, genPacked, canopyTop, canopyBottom, coldBelow: TEMP.coldBelow, treeCell: TC.cell, height, surf, cold, temperature, tree, treeApples, gen, genState, fill, oreAt, hash, farFeature: BC ? farFeature : null, farColumn, farRock, biome, biomeAt: BC ? biomeAt : null, biomes: BL, caves: CV, volcanoes: BC ? volcanoes : null, roofAt: BC ? roofAt : () => null, rugged: BC ? (x, z) => { epicHeight(x, z); return RUG.v; } : () => 0, under: underAt, zone: (x, y, z) => underAt(x, y, z) || biome(Math.floor(x), Math.floor(z)), landmark: BC ? landmark : () => null, landmarkCell: LC };
}
