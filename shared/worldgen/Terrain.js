// Deterministic terrain (Project 1's generator). Used by the server (to build columns), by the client's mesher workers
// (to rebuild terrain locally: only edits travel over the network) and by the occlusion worker. Everything here must
// stay deterministic and identical on all sides; change it only together with worldgen.json.
//
// Worldgen v2 (worldgen.biomes = biomes.json): the land comes first (relief.js: continents, erosion, mountains with eroded
// slopes and gullies, plateaus, rivers, lakes), then each column takes the biome whose ranges fit its numbers best
// (chooseBiome: temperature, humidity, continentalness, erosion, weirdness, height, slope, water). Biomes no longer change
// the height: they choose blocks, trees and plants. Water: every body has one level (the sea and the rivers share the
// sea's, a lake has its own and a closed rim), so finite water never runs away. The only structure is the goblin camp.
// roof(): floating islands and rock bridges, a second layer of ground over some columns.
// Without `biomes` the classic generator runs (the mechanics tests use it: worldgen.biomes = null): Project 1's terrain
// with seed, temperature map, iron ore, apples and tall grass.
import { hash3 } from '../util/math.js';
import { TREES, LANDMARKS, FAMILY, OPEN, features } from './features.js';
import { createCaves } from './caves.js';
import { createRelief } from './relief.js';
import { packCell, makeLiq, LIQ_FULL } from '../world/coords.js';

// things that carry no snow
const NO_SNOW = new Set(['ice_spike', 'ice_boulder', 'frozen_tree', 'snow_fort', 'snowman', 'sky_isle', 'floating_ruin', 'frozen_ship', 'geyser', 'hot_pool', 'iceberg', 'salt_pillar', 'sulfur_vent']);

const GRASSY = new Set(['tall_grass', 'dry_grass', 'heather', 'cattail', 'fern', 'giant_fern', 'wheat', 'reeds', 'frost_flower', 'brown_mushroom', 'red_mushroom', 'dead_bush', 'ember_flower']);   // spread evenly; all else grows in drifts
export function createTerrain(cfg, reg, liquids) {
  const H = cfg.height, SEA = cfg.seaLevel, SEED = Math.imul(cfg.seed | 0, 0x9E3779B1) | 0;
  const B = {
    AIR: 0, GRASS: reg.id('grass'), DIRT: reg.id('dirt'), STONE: reg.id('stone'), SAND: reg.id('sand'), WOOD: reg.id('wood'),
    LEAVES: reg.id('leaves'), SNOW: reg.id('snow'), ICE: reg.id('ice'), ORE: reg.id('iron_ore'), TALL_GRASS: reg.idOr('tall_grass', 0), GRAVEL: reg.idOr('gravel', 0), SEAGRASS: reg.idOr('seagrass', 0),
  };
  const FLOW_STATE = reg.flows[B.SAND] ? 8 : 0;   // generated sand is full (level 8) when sand has layers (blocks.json layeredSand)
  const SEA_LIQ = makeLiq(liquids.WATER, LIQ_FULL);   // sea water: a full cell of water in the liquid layer
  const FALL_LIQ = makeLiq(liquids.FALLING, LIQ_FULL);   // a waterfall (game/fluids keeps it while the river above arrives)
  /** the water of cell y of column kc (below its water level): full, or the top cell of a river as full as its surface is high */
  const wetCell = (kc, y) => { const t = CRT[kc]; return t && y >= t - 1 ? makeLiq(liquids.WATER, Math.max(1, Math.min(LIQ_FULL, Math.round((t - y) * LIQ_FULL)))) : SEA_LIQ; };
  /** falling water under the edge of a fall, above the pool, up to the height of the river above */
  const fallCell = (kc, y) => CFT[kc] && y > CW[kc] && y <= Math.ceil(CFT[kc] - 1e-6) - 1 ? FALL_LIQ : 0;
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
  const clampH = h => Math.max(4, Math.min(H - 10, Math.floor(h)));
  // ---- worldgen v2: the land first (relief.js), then the biome that fits it --------------------------------------------
  const BC = cfg.biomes || null, RL = BC ? createRelief({ cfg, hash, noise, step, SEA, H }) : null, LAPSE = BC ? cfg.relief.lapse : 0;
  const BL = BC ? BC.list.map((b, i) => compile(b, i)) : [], AQUA = new Uint8Array(256), SEA_CELLS = 65536, SM = SEA_CELLS - 1;
  for (const d of reg.defs) if (d && d.aquatic) AQUA[d.id] = 1;
  function compile(b, index) {
    const id = n => n ? reg.id(n) : 0, sandy = ['sand', 'red_sand'].includes(b.top);
    const cls = b.at?.class || [];
    const rgb = (h, d) => /^#[0-9a-f]{6}$/i.test(h || '') ? [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) : d;
    return { ...b, index, weight: b.weight ?? 1, grassRGB: rgb(b.grass, [121, 192, 90]), leafRGB: rgb(b.leaves, [87, 165, 55]), water: ['sea', 'deepsea', 'river', 'lake', 'crater'].some(c => cls.includes(c)), bedId: b.bed ? id(b.bed) : 0, craterId: b.crater ? id(b.crater) : 0,
      topId: id(b.top), soilId: b.soil ? id(b.soil) : B.DIRT, bodyId: b.body === 'bands' ? -1 : b.body ? id(b.body) : 0, sandy, wet: !!b.wet,
      cliffId: b.cliff ? id(b.cliff) : sandy ? reg.idOr('sandstone', B.STONE) : B.STONE, at: b.at || {},
      treeList: expand(b.trees || [], OPEN, b.snow), plantList: (b.plants || []).map(p => ({ id: id(p.b), p: p.p, grass: GRASSY.has(p.b) })), plantMax: (b.plants || []).reduce((t, p) => t + p.p * (GRASSY.has(p.b) ? 1.75 : 6), 0) };
  }
  /** [[name, weight]...] -> [[feature, cumulative share]...]: a species becomes all its shapes (features.js FAMILY), '~' = under snow */
  function expand(list, kinds, snow) {
    const out = [], sum = list.reduce((t, x) => t + x[1], 0) || 1; let acc = 0;
    for (const [n, k] of list) { const F = (kinds || FAMILY)[n] || [n]; for (const f of F) { if (!TREES[f]) throw new Error('biomes.json: no feature ' + f); acc += k / sum / F.length; out.push([snow && !NO_SNOW.has(n) ? f + '~' : f, acc]); } }
    return out;
  }
  // The biome of a column. First the land says what kind of place it is (CLASS below, from height, slope, water, the
  // coast, rare landforms); of the biomes that list that class in "at.class", those whose ranges fit the place
  // (t temperature, falling by `lapse` per 100 blocks above the sea; m humidity; optional c, e, w, alt) share it: the land is
  // cut into bent cells (relief.biomeCell blocks), and each cell ranks all biomes at random (by weight); a column takes the
  // best ranked of those that fit it. So a biome keeps its ground across hills and valleys as long as it fits there.
  // If none fits, the nearest in temperature and humidity takes it. biomes.json says it all.
  const CLASSES = ['deepsea', 'sea', 'river', 'lake', 'crater', 'beach', 'cliffcoast', 'island', 'wetland', 'lowland', 'hills', 'highland', 'plateau', 'steep', 'mountain', 'peak', 'volcano', 'ashland', 'dome'];
  const BYCLASS = {}; for (const c of CLASSES) BYCLASS[c] = [];
  for (const b of BL) for (const c of b.at.class || []) { if (!BYCLASS[c]) throw new Error('biomes.json ' + b.name + ': no land class ' + c); BYCLASS[c].push(b.index); }
  // the open land (biomes.json landFamily: lowland, hills, highland, plateau) shares one choice, so a biome keeps its ground when the land
  // rises a little and small hilly islands are not cut into several biomes; a biome's own `at` ranges (t, m, alt...) still apply
  const FAM = BC && BC.landFamily || []; { const all = [...new Set(FAM.flatMap(c => BYCLASS[c] || []))]; for (const c of FAM) if (BYCLASS[c]) BYCLASS[c] = all; }
  const P = { t: 0, m: 0, c: 0, e: 0, w: 0, alt: 0, v: 0, ci: 0, cj: 0, cls: 'lowland' }, KEYS = ['t', 'm', 'c', 'e', 'w', 'alt'], ALT = 1 / 60;
  const fits = a => { for (const k of KEYS) { const r = a[k]; if (r && (P[k] < r[0] || P[k] > r[1])) return false; } return true; };
  const FIT = new Int32Array(BL.length);
  function chooseBiome() {
    let L = BYCLASS[P.cls]; if (!L.length) L = BYCLASS.lowland;
    let n = 0, sum = 0; for (const i of L) if (fits(BL[i].at)) { FIT[n++] = i; sum += BL[i].weight; }
    if (n) { let best = FIT[0], br = -Infinity; for (let j = 0; j < n; j++) { const i = FIT[j], r = Math.log(hash(P.ci * 977 + i * 31, P.cj * 613 - i * 17) + 1e-9) / BL[i].weight; if (r > br) { br = r; best = i; } } void sum; return best; }
    let best = L[0], bd = Infinity;
    for (const i of L) { const a = BL[i].at; let d = 0; for (const k of KEYS) { const r = a[k]; if (!r) continue; const g = P[k] < r[0] ? r[0] - P[k] : P[k] > r[1] ? P[k] - r[1] : 0; d += (k === 'alt' ? g * ALT : g) ** 2; } if (d < bd) { bd = d; best = i; } }
    return best;
  }
  /** what kind of place a column is (one of CLASSES), from the relief (RL.B, RL.OUT) */
  // how steep the land is (blocks per block, before rivers and lakes, smoothed so classes do not speckle): gradients on an 8-block lattice of cached heights, blended
  const LG = 8, LN = 16384, LM = LN - 1, LXi = new Int32Array(LN).fill(0x7fffffff), LZi = new Int32Array(LN), LHv = new Float32Array(LN);
  function latH(i, j) { const k = (Math.imul(i, 83492791) ^ Math.imul(j, 2971215073)) & LM; if (LXi[k] !== i || LZi[k] !== j) { LXi[k] = i; LZi[k] = j; LHv[k] = RL.land(i * LG, j * LG).h; } return LHv[k]; }
  const latS = (i, j) => (Math.abs(latH(i + 1, j) - latH(i - 1, j)) + Math.abs(latH(i, j + 1) - latH(i, j - 1))) / (2 * LG);
  /** the land's height and steepness at a broader scale (about 24 and 32 blocks): what biomes go by, so they come in patches, not speckles */
  function heightBroad(x, z) { const fx = x / LG, fz = z / LG, i = Math.floor(fx), j = Math.floor(fz); let t = 0; for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) t += latH(i + a, j + b); return t / 16; }
  const slopeBroad = (x, z) => (slopeAt(x, z) * 2 + slopeAt(x + 16, z) + slopeAt(x - 16, z) + slopeAt(x, z + 16) + slopeAt(x, z - 16)) / 6;
  function slopeAt(x, z) { const fx = x / LG, fz = z / LG, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j; return (latS(i, j) * (1 - u) + latS(i + 1, j) * u) * (1 - v) + (latS(i, j + 1) * (1 - u) + latS(i + 1, j + 1) * u) * v; }
  const Q = { water: 0, pond: false, lake: false, crater: false, river: 0, spot: '', spotD: 9, mount: 0, plateau: 0, slope: 0 };
  function classOf(alt, broad = alt) {   // alt: this column's height above the sea (shores); broad: the land's (everything else)
    const Bq = Q, sl = Q.slope, f = P;
    if (Q.water) return Q.pond ? 'wetland' : Q.crater ? 'crater' : Q.lake ? 'lake' : Q.river > .05 ? 'river' : f.c < .2 ? 'deepsea' : 'sea';
    if (Bq.spot === 'dome' && Bq.spotD < 1) return 'dome';
    if ((Bq.spot === 'volcano' || Bq.spot === 'caldera') && Bq.spotD < 1) return 'volcano';
    if ((Bq.spot === 'volcano' || Bq.spot === 'caldera') && Bq.spotD < 1.9) return 'ashland';
    if (alt <= 3 && f.c < .52) return sl > .45 ? 'cliffcoast' : 'beach';
    if (broad <= 40 && f.c < .53 && sl > .45) return 'cliffcoast';
    if (f.c < .435) return 'island';
    if (broad >= 128) return 'peak';
    if (sl > 1) return 'steep';
    if (Bq.mount > .45 && broad > 40) return 'mountain';
    if (Bq.plateau > .5) return 'plateau';
    if (broad > 62) return 'highland';
    if (broad > 24 || sl > .35) return 'hills';
    if (broad < 10 && sl < .25 && P.m > .62 && P.t > .12) return 'wetland';
    return 'lowland';
  }
  // columns: height, water level, biome, temperature, floating ground, cached (direct-mapped): everything asks for the same column many times
  const CSL = new Float32Array(SEA_CELLS), CSO = new Int8Array(SEA_CELLS), CBK = new Uint8Array(SEA_CELLS), CRT = new Float32Array(SEA_CELLS), CFT = new Float32Array(SEA_CELLS), CK = new Uint8Array(SEA_CELLS), CS = new Array(SEA_CELLS), CX = new Int32Array(SEA_CELLS).fill(0x7fffffff), CZ = new Int32Array(SEA_CELLS), CH = new Int16Array(SEA_CELLS), CW = new Int16Array(SEA_CELLS), CB = new Uint8Array(SEA_CELLS), CT = new Float32Array(SEA_CELLS), CR = new Uint8Array(SEA_CELLS), CO0 = new Uint8Array(SEA_CELLS), CO1 = new Uint8Array(SEA_CELLS), CM = new Float32Array(SEA_CELLS);
  const FIELDS = { c: 0, e: 0, w: 0, t: 0, m: 0, v: 0, mount: 0, slope: 0, ground: 0, h: 0, water: 0, biome: 0, cls: '' };
  function column(x, z) {
    const k = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) & SM; if (CX[k] === x && CZ[k] === z) return k;
    const broad = BC ? heightBroad(x, z) : 0;   // first of all: what it has not remembered it asks RL.land for, and that writes over the numbers read below (RL.fields, RL.B)
    const o = RL.column(x, z), h = o.h, f = RL.fields(x, z), jt = (noise(x / 97 + 7.7, z / 97 - 3.1) - .5) * .06, jm = (noise(x / 83 - 41, z / 83 + 9) - .5) * .06;
    CX[k] = x; CZ[k] = z; CH[k] = h; CW[k] = o.water; CR[k] = Math.round(o.river * 255); CRT[k] = o.top; CFT[k] = o.fall; CM[k] = RL.B.mount; CK[k] = RL.B.crater > 0 ? 1 : 0;
    const hb = BC ? Math.max(Math.min(h, SEA + 2), broad) : h;   // broad height (but low land at the shore stays low)
    P.t = f.t + jt - LAPSE * Math.max(0, hb - SEA) / 100; P.m = f.m + jm; P.c = f.c; P.e = f.e; P.w = f.w; P.alt = hb - SEA;
    P.v = f.v; { const S = cfg.relief.biomeCell, wx = x + (noise(x / 290 + 3.7, z / 290) - .5) * S * .7 + (noise(x / 37, z / 37 + 9) - .5) * 30, wz = z + (noise(x / 290 - 8, z / 290 + 41) - .5) * S * .7 + (noise(x / 37 + 5, z / 37) - .5) * 30; P.ci = Math.floor(wx / S); P.cj = Math.floor(wz / S); }
    const Bq = RL.B; Object.assign(Q, { water: o.water > h ? o.water : 0, pond: o.pond, lake: o.lake, crater: Bq.crater > 0, river: o.river, spot: Bq.spot, spotD: Bq.spotD, mount: Bq.mount, plateau: Bq.plateau, slope: Bq.slope });
    const isle = f.isle, bridge = f.bridge;   // RL.land below writes over f and B
    Q.slope = CSL[k] = slopeAt(x, z); CBK[k] = o.bank ? 1 : 0;
    CSO[k] = BC.strata ? Math.round((noise(x / 260 + 41, z / 260 - 17) - .5) * BC.strata.tilt + (noise(x / 61 - 3, z / 61 + 8) - .5) * 3) : 0;   // how the beds of rock lie: tilted, gently bent
    Q.slope = BC ? slopeBroad(x, z) : CSL[k]; P.cls = CS[k] = classOf(h - SEA, hb - SEA); CT[k] = P.t; CB[k] = chooseBiome(); roof(k, x, z, isle, bridge); return k;
  }
  /** the numbers of a column (debug colouring, /biome): {c, e, w, t (with height), m, mount, slope} */
  function fieldsAt(x, z) { const k = column(x, z), f = RL.fields(x, z); RL.land(x, z); Object.assign(FIELDS, { c: f.c, e: f.e, w: f.w, t: CT[k], m: f.m, v: f.v, mount: RL.B.mount, slope: RL.B.slope, ground: CSL[k], h: CH[k], water: CW[k] > CH[k] ? CW[k] : 0, biome: CB[k], cls: CS[k] }); return FIELDS; }
  /** a column of a river (relief rivers.js), as shared/physics/Courses.js wants it: {X, Z, x, z: the way it runs, k: how hard, top: height of
   * its surface, part: its stretch, source, mouth, pool (a lake where it ends in a hollow), fall: {top, x, z, key} below the edge of a waterfall, bed: its lowest water cell}, or null */
  function course(x, z) {
    if (!BC) return null; const kc = column(x, z); if (!CRT[kc]) return null; const bed = CH[kc] + 1, q = RL.rivers.query(x, z); if (!q || q.d >= q.w) return null;
    return { X: x, Z: z, x: q.dx, z: q.dz, k: q.k, top: q.top, part: q.part, source: q.source, mouth: q.mouth, pool: q.pool, fall: q.fall ? { ...q.fall } : null, bed };
  }
  /** the river in a column: {x, z: which way it runs (length 1), k: how hard}, or null (game/currents makes the push) */
  const river = course;
  // a second layer of ground over some columns (CO0..CO1, 0 = none): floating islands, and bridges of rock that join mountains
  // over valleys. Everything that stands on the ground can stand on it too.
  function roof(k, x, z, isle, bridge) {
    CO0[k] = CO1[k] = 0; const h = CH[k]; if (!cfg.relief.sky) return;   // floating islands and rock bridges are off (worldgen.json relief.sky)
    if (isle > 0) {
      const q = (noise(x / 74 + 9, z / 74) * .72 + noise(x / 23, z / 23 - 60) * .28) * (.7 + .3 * isle), t = (q - .56) / .3;
      if (t > 0) { const lvl = 172 + Math.floor(noise(x / 420 + 5, z / 420) * 5) * 9, top = Math.round(lvl + Math.min(1, t * 2.2) * 5 + noise(x / 17, z / 17) * 3), bot = Math.round(top - 3 - Math.pow(Math.min(1, t), .75) * 46 * (.72 + .5 * noise(x / 9 + 3, z / 9)) - noise(x / 4, z / 4) * 3); if (bot > h + 12 && top < H - 24) { CO0[k] = bot; CO1[k] = top; return; } }
    }
    if (CM[k] > .5 && !CW[k]) {
      const g = Math.abs(noise(x / 205 + 41, z / 205 - 13) * .8 + noise(x / 47, z / 47 + 5) * .2 - .5) / .03; if (g < 1) { const mid = 1 - g * g, top = Math.round(bridge + mid * 3 + noise(x / 21, z / 21) * 4), bot = Math.round(top - 3 - 7 * mid - noise(x / 7, z / 7) * 4); if (bot > h + 5 && top < H - 24) { CO0[k] = bot; CO1[k] = top; } }
    }
  }
  /** {bottom, top} of the floating ground over a column, or null */
  const roofAt = (x, z) => { const k = column(x, z); return CO1[k] ? { bottom: CO0[k], top: CO1[k] } : null; };
  const roofBlock = (y, k) => { const b = BL[CB[k]], t = CO1[k]; return y === t ? (b.sandy || b.water ? B.GRASS : b.topId) : y > t - 4 ? B.DIRT : B.STONE; };
  /** bare rock: the ground falls away by 3 or more next to it (1), and rises as much on another side (2) */
  function steep(x, z, h) { let lo = h, hi = h; for (let i = 0; i < 4; i++) { const q = CH[column(x + (i === 0 ? 1 : i === 1 ? -1 : 0), z + (i === 2 ? 1 : i === 3 ? -1 : 0))]; if (q < lo) lo = q; if (q > hi) hi = q; } return h - lo >= 3 ? hi - h >= 2 || h - lo >= 7 ? 2 : 1 : 0; }
  const height = BC ? (x, z) => CH[column(x, z)] : (x, z) => clampH(classicHeight(x, z));
  /** the water level over a column (0 = none): the sea's, or a lake's own */
  const waterAt = BC ? (x, z) => { const k = column(x, z); return CW[k] > CH[k] ? CW[k] : 0; } : (x, z) => height(x, z) < SEA ? SEA : 0;
  const biome = BC ? (x, z) => BL[CB[column(x, z)]] : () => null;
  /** the biome a column borrows its looks from (ground, plants, trees): its own, or near a border now and then a neighbour's,
   * from a point up to about MIX blocks away, moved by a smooth wobble. So two biomes meet in a wavy line, not a straight one.
   * Water biomes lend nothing to dry land and borrow nothing; a column under water keeps its own. */
  const MIX = 11;
  const looks = BC ? (x, z) => {
    const own = CB[column(x, z)], b = BL[own]; if (b.water) return b;
    // a smooth wobble (no single blocks: the border is a wavy line, with tongues and islands of the neighbour some blocks across)
    const dx = Math.round((noise(x / 17 + 31.7, z / 17 - 8.3) * .7 + noise(x / 6.3 - 2.1, z / 6.3 + 44.9) * .3 - .5) * 2.6 * MIX), dz = Math.round((noise(x / 17 - 71.1, z / 17 + 5.9) * .7 + noise(x / 6.3 + 19.4, z / 6.3 - 3.3) * .3 - .5) * 2.6 * MIX);
    if (!dx && !dz) return b; const o = BL[CB[column(x + dx, z + dz)]]; return o.water || o.index === own ? b : o;
  } : () => null;
  /** names and weights of the biomes around a point (sky, ambience): [[name, weight], ...] */
  function biomeAt(x, z) {
    const out = new Map(); for (const [i, j, w] of [[0, 0, 2], [28, 0, 1], [-28, 0, 1], [0, 28, 1], [0, -28, 1]]) { const n = BL[CB[column(x + i, z + j)]].name; out.set(n, (out.get(n) || 0) + w); }
    return [...out];
  }
  /** cold climate: snow instead of grass, frozen water surface */
  const temperature = BC ? (x, z) => CT[column(x, z)] : (x, z) => low(x, z, 3) + (noise(x / 11 + 517, z / 11 - 233) - .5) * 2 * TEMP.edgeDither;   // ragged, not speckled, border
  const cold = BC ? (x, z) => { const k = column(x, z); return !!BL[CB[k]].snow || CT[k] < .1; } : (x, z) => temperature(x, z) < TEMP.coldBelow;
  /** st = steepness 0..2 when the caller knows it (far terrain), else it is worked out */
  function surf(h, x, z, st) {
    if (BC) {
      const cc = column(x, z), w = CW[cc] > h, ck = CK[cc], b = looks(x, z);
      if (w) return b.bedId || (b.sandy || !b.water ? (h < SEA - 14 && B.GRAVEL && noise(x / 20, z / 20) > .55 ? B.GRAVEL : B.SAND) : b.topId);
      if (ck && b.craterId) return b.craterId;   // the floor of a volcano's crater
      if (h > SEA + 4 && (st === undefined ? steep(x, z, h) : st) === 2) return b.cliffId;
      const sl = CSL[cc], G = BC.ground;
      if (h > SEA + 14 && sl > (b.snow ? G.snowRock : G.rock) + (noise(x / 23 + 3, z / 23 - 7) * .7 + noise(x / 7 - 5, z / 7 + 1) * .3 - .5) * G.patchy) return b.cliffId;   // bare rock where the mountainside is steep (snow does not stay there)
      if (B.GRAVEL && !b.sandy && !b.snow && h > SEA + 26 && sl > G.scree && noise(x / 9 - 31, z / 9 + 5) > .7 - (sl - G.scree) * 2) return B.GRAVEL;   // scree below the rock
      if (CBK[cc] && !b.snow && noise(x / 6 + 77, z / 6 - 13) > .5) return b.sandy ? B.SAND : B.GRAVEL || b.topId;   // gravel bars along rivers
      return b.topId;
    }
    const s = h <= SEA + 1 ? B.SAND : h > 178 ? B.SNOW : h > 146 ? B.STONE : B.GRASS; return s === B.GRASS && cold(x, z) ? B.SNOW : s; }
  const under = (h, x, z) => { if (!BC) return h <= SEA + 1 ? B.SAND : B.DIRT; const b = looks(x, z); if (h > SEA + 4 && steep(x, z, h) || h > SEA + 14 && CSL[column(x, z)] > (b.snow ? BC.ground.snowRock : BC.ground.rock) + BC.ground.patchy / 2) return b.cliffId; return b.soilId; };
  /** block of the ground at depth: y <= h - 4 (the soil and the surface are above) */
  const BANDS = BC ? ['terracotta_orange', 'terracotta_yellow', 'terracotta_orange', 'terracotta_red', 'terracotta_white', 'terracotta_orange', 'terracotta_brown', 'terracotta_red'].map(n => reg.id(n)) : [];
  /** body 'bands' (biomes.json): striped terracotta, the stripes level all through the land */
  /** beds of rock in the stone (biomes.json strata): bands at a height that tilts from place to place; seen in cliffs, gorges and caves */
  const STR = BC && BC.strata ? BC.strata.beds.map(([n, at, thick]) => [reg.id(n), at, thick]) : [], STP = BC && BC.strata ? BC.strata.period : 1;
  function bed(y, k) { const m = ((y + CSO[k]) % STP + STP) % STP; for (const [id, at, th] of STR) if (m >= at && m < at + th) return id; return B.STONE; }
  /** how deep below the surface beds are drawn (deeper only caves would show them, and the stone there stays plain) */
  const BEDS = BC && BC.strata ? BC.strata.depth : 0;
  const deep = (y, h, b) => b && b.bodyId && y > h - 4 - BC.bodyDepth ? (b.bodyId < 0 ? BANDS[(y >> 1) % 8] : b.bodyId) : B.STONE;
  // features: {x, h, z, v: variant} of a tree cell or a landmark cell, cached
  pack.holds = id => reg.collision[id] === 1 || reg.isOpaqueCube(id) || reg.isCutoutCube(id);   // can snow lie on it?
  const FT = BC ? features(TREES, pack) : null, FL = BC ? features(LANDMARKS, pack) : null, RT = BC ? 9 : 2;   // RT: no tree reaches further than this (tools/tests/ambience checks)
  function pack(id, st) { return id === '#water' ? packCell(0, 0, SEA_LIQ) : packCell(reg.id(id), st ?? (id === 'sand' ? FLOW_STATE : 0), 0); }
  const CV = BC ? createCaves({ cfg: BC, reg, noise, hash, step, height, SEA, H, TREES_F: FT, MARKS_F: FL, expand, pack: packCell, liq: SEA_LIQ, AQUA, stateOf: genState }) : null;
  const treeCache = new Map(), markCache = new Map(), LC = BC ? BC.landmarks.cell : 0;
  const campRoll = (cx, cz) => hash(cx * 29 + 11, cz * 31 - 7);
  /** goblins look for level ground: of a few places in the cell they take the flattest one, if it is flat enough. The only structure. */
  function goblinCamp(cx, cz) {
    const r = campRoll(cx, cz); if (r >= (BC.landmarks.camps || 0)) return null; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if ((i || j) && campRoll(cx + i, cz + j) < r) return null;   // never two next to each other
    let best = null, bd = 3.5;
    for (let n = 0; n < 5; n++) {
      const x = cx * LC + 15 + Math.floor(hash(cx * 5 + n * 71, cz * 3 - n) * (LC - 30)), z = cz * LC + 15 + Math.floor(hash(cx * 11 - n, cz * 7 + n * 53) * (LC - 30)), b = biome(x, z), h = height(x, z); if (b.nogoblins || waterAt(x, z) || h <= SEA + 1 || h > 165) continue;
      let lo = h, hi = h, wet = false; for (let i = 0; i < 12 && hi - lo < bd && !wet; i++) { const r = i & 1 ? 12 : 6, X = x + Math.round(Math.cos(i * .5236) * r), Z = z + Math.round(Math.sin(i * .5236) * r), q = height(X, Z); wet = !!waterAt(X, Z); lo = Math.min(lo, q); hi = Math.max(hi, q); }
      if (wet || hi - lo >= bd || CV.mouthNear(x, z, 14)) continue; bd = hi - lo; const L = FL(b.snow ? 'goblin_camp~' : 'goblin_camp'); best = { x, h: Math.round((lo + hi) / 2), z, vi: Math.floor(hash(cx + 501, cz - 77) * L.length), name: 'goblin_camp', sky: false }; best.v = L[best.vi]; if (bd < 1) break;
    }
    return best;
  }
  function landmark(cx, cz) {
    const k = cx * 67108864 + cz; let t = markCache.get(k); if (t !== undefined) return t; if (markCache.size > 5000) markCache.clear();
    t = goblinCamp(cx, cz); markCache.set(k, t); return t;
  }
  /** trees stand in groves with glades between them: how much of a biome's density there is here (about 1 on average) */
  function grove(b, x, z) { const n = noise(x / 58 + 913.1, z / 58 - 407.7) * .7 + noise(x / 23 - 55.3, z / 23 + 81.9) * .3; return b.density > .5 ? .08 + 1.25 * step(.3, .46, n) : .05 + 2.6 * step(.48, .66, n); }
  /** trees thin out towards the tree line (a little higher where it is warm) and grow thicker along rivers */
  function placeFor(x, z, h) {
    const L = BC.treeLine; if (!L) return 1; const line = L.alt + (CT[column(x, z)] - .3) * L.warm + (noise(x / 47 + 9, z / 47 - 2) - .5) * 14, alt = h - SEA;
    let f = 1 - step(line - L.fade, line, alt); if (f > 0 && alt < line - L.fade && RL.rivers.near(x, z, L.waterReach)) f *= L.water; return f;
  }
  function treeB(cx, cz) {
    const k = cx * 67108864 + cz; let t = treeCache.get(k); if (t !== undefined) return t; if (treeCache.size > 60000) treeCache.clear(); t = null;
    const x = cx * TC.cell + 2 + (hash(cx, cz + 99) * 3 | 0), z = cz * TC.cell + 2 + (hash(cx + 57, cz) * 3 | 0), kc = column(x, z), up = CO1[kc] && hash(cx - 5, cz + 71) < .8 ? CO1[kc] : 0, h = up || CH[kc], wet = !up && CW[kc] > h, b = looks(x, z), r = hash(cx * 7 + 1, cz * 13 + 5); let name = null;
    if (!wet || b.water) { if ((up || !wet || b.wet) && r < b.density * (up ? 1.3 : grove(b, x, z) * placeFor(x, z, h)) && (up || steep(x, z, h) < 2) && b.treeList.length) { const q = hash(cx * 31 + 9, cz * 37 - 3); name = b.treeList.find(e => q < e[1])?.[0] || b.treeList[0][0]; } }
    if (name && !up && CV.mouthNear(x, z, 3)) name = null;
    if (name && !up) { const L = landmark(Math.floor(x / LC), Math.floor(z / LC)); if (L && Math.max(Math.abs(L.x - x), Math.abs(L.z - z)) <= L.v.radius + 2) name = null; }
    if (name) { const V = FT(name), v = V[Math.floor(hash(cx - 91, cz + 43) * V.length)]; if (h + v.top < H - 2) t = { x, h, z, v, name }; }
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
    FF.slab = false; { const k = column(x, z); if (CO1[k]) { FF.top = CO1[k]; FF.bottom = CO0[k]; FF.id = roofBlock(CO1[k], k); FF.side = B.STONE; FF.slab = true; const t = treeB(Math.floor(x / TC.cell), Math.floor(z / TC.cell)); if (t && t.h === CO1[k]) { const c = t.v.cols.get(x - t.x + 64 + (z - t.z + 64) * 128); if (c && c[1] > 0) FF.top += c[1]; if (c && c[1] > 1) FF.id = c[2]; } return FF; } }
    const L = landmark(Math.floor(x / LC), Math.floor(z / LC)); let t = L, c = L && L.v.cols.get(x - L.x + 64 + (z - L.z + 64) * 128);
    if (!c) { t = treeB(Math.floor(x / TC.cell), Math.floor(z / TC.cell)); c = t && t.v.cols.get(x - t.x + 64 + (z - t.z + 64) * 128); }
    if (!c || c[1] < 1) return null; FF.top = t.h + c[1]; FF.bottom = t.h + c[0]; FF.id = c[2]; return FF;
  }
  /** everything a far cell needs to know about one column besides its ground (one object, reused): floating land roof0..roof1 with its three blocks, and what
   *  stands on the ground or on that land: tree0..tree1, its leaves and what is under them (a trunk where the column has one). 0 = there is none */
  const FC = { roof0: 0, roof1: 0, roofTop: 0, roofSoil: 0, roofRock: 0, tree0: 0, tree1: 0, leaf: 0, trunk: 0, water: 0 };
  function farColumn(x, z) {
    const k = column(x, z); FC.roof0 = CO0[k]; FC.roof1 = CO1[k]; FC.tree0 = FC.tree1 = FC.trunk = 0; FC.water = CW[k] > CH[k] ? CW[k] : 0; if (CO1[k]) { FC.roofTop = roofBlock(CO1[k], k); FC.roofSoil = B.DIRT; FC.roofRock = B.STONE; }
    const L = landmark(Math.floor(x / LC), Math.floor(z / LC)); let t = L, c = L && L.v.cols.get(x - L.x + 64 + (z - L.z + 64) * 128);
    if (!c) { t = treeB(Math.floor(x / TC.cell), Math.floor(z / TC.cell)); c = t && t.v.cols.get(x - t.x + 64 + (z - t.z + 64) * 128); }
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
    if (y > h) return y === waterAt(x, z) && cold(x, z) ? B.ICE : B.AIR;
    if (y === h) return surf(h, x, z);
    if (y > h - 4) return under(h, x, z);
    let d = deep(y, h, BC ? biome(x, z) : null); if (d === B.STONE && BC && STR.length && y >= h - 3 - BEDS) d = bed(y, column(x, z)); return d === B.STONE && oreAt(x, y, z) ? B.ORE : d;
  }
  const at = (t, x, y, z) => t.v.at.get(x - t.x + 64 + (z - t.z + 64) * 128 + (y - t.h + 40) * 16384);
  const inside = (t, x, z) => Math.abs(x - t.x) <= t.v.radius && Math.abs(z - t.z) <= t.v.radius;
  /** the whole cell (packed) with biomes: camp floors, ground, camp, trees, plants, water */
  function cellB(x, y, z) {
    if (y < 0) return B.STONE; if (y >= H) return 0;
    const h = height(x, z), L = landmark(Math.floor(x / LC), Math.floor(z / LC)), mine = L && inside(L, x, z);
    if (mine && y <= L.h && y >= L.h - 6) { const v = at(L, x, y, z); if (v !== undefined) return v; }
    const g = ground(y, h, x, z); if (g < 0) return -1 - g; if (g) return packCell(g, genState(g), 0);
    const kc = column(x, z); if (CO1[kc] && y >= CO0[kc] && y <= CO1[kc]) { const id = roofBlock(y, kc); return packCell(id, genState(id), 0); }
    let v;
    if (mine) { v = at(L, x, y, z); if (v === undefined && L.v.down) { const c = L.v.cols.get(x - L.x + 64 + (z - L.z + 64) * 128); if (c && c[0] <= 1 && y < L.h + c[0]) v = c[3]; } }
    if (v === undefined) {
      const C = TC.cell; search: for (let cz = Math.floor((z - RT - 4) / C); cz <= Math.floor((z + RT) / C); cz++) for (let cx = Math.floor((x - RT - 4) / C); cx <= Math.floor((x + RT) / C); cx++) { const t = treeB(cx, cz); if (t && inside(t, x, z) && (v = at(t, x, y, z)) !== undefined) break search; }
      if (v === undefined && y === h + 1 && !CV.holed(x, z, h)) { const p = plantAt(x, z, h); if (p) v = p; }
      if (v === undefined && CO1[kc] && y === CO1[kc] + 1) { const p = plantOf(BL[CB[kc]], x, z); if (p) v = p; }
    }
    const wet = y <= CW[kc] && y > h; if (v === undefined) return wet ? packCell(0, 0, wetCell(kc, y)) : y > h && CFT[kc] ? packCell(0, 0, fallCell(kc, y)) : 0;
    return wet && AQUA[v & 4095] ? packCell(v & 4095, 0, wetCell(kc, y)) : v;
  }
  /** plant on top of the ground (0 = none): each biome's list, thicker in patches; under water only aquatic plants */
  function plantAt(x, z, h) {
    const wet = CW[column(x, z)] > h, b = looks(x, z); if (h > 170 || !b.plantList.length) return 0;
    const s = surf(h, x, z); if (s === B.STONE || s === b.cliffId && s !== b.topId) return 0;
    const p = plantOf(b, x, z); return !p || wet === !!AQUA[p] ? p : 0;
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
  /** generated liquid byte of a cell: water above the ground up to its body's level, not the ice */
  const genLiquid = (x, y, z) => { const w = waterAt(x, z), h = height(x, z); if (BC && y > h && y > w) return fallCell(column(x, z), y); return w && y <= w && y > h && !(y === w && cold(x, z)) ? (BC ? wetCell(column(x, z), y) : SEA_LIQ) : 0; };
  const genPacked = BC ? cellB : (x, y, z) => { const id = gen(x, y, z); return packCell(id, genState(id), id ? 0 : genLiquid(x, y, z)); };
  /**
   * Fill a box of columns [x0..x1]x[z0..z1] (inclusive, world coords) into ids/sts/liq (arrays cleared by the caller) with index
   *   (x - ox) * sx + (z - oz) * sz + y * sy.
   * Returns {minH, maxY} (lowest surface, highest non-air y + 8).
   */
  function fill(x0, z0, x1, z1, ids, sts, liq, ox, oz, sx, sz, sy) {
    let minH = H, maxY = 0;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const h = height(x, z), b = (x - ox) * sx + (z - oz) * sz, s = surf(h, x, z), u = under(h, x, z), st = Math.max(0, h - 3), bm = BC ? biome(x, z) : null, W = waterAt(x, z);
      if (h < minH) minH = h; const top = Math.max(h, W) + 8; if (top > maxY) maxY = top;
      if (sy === 1) {
        if (st > 0) ids.fill(B.STONE, b, b + st);
        if (BC && STR.length) { const kc = column(x, z); for (let y = Math.max(0, h - 3 - BEDS); y < st; y++) ids[b + y] = bed(y, kc); }
        if (bm && bm.bodyId) for (let y = Math.max(0, h - 3 - BC.bodyDepth); y < st; y++) ids[b + y] = deep(y, h, bm);
        ids.fill(u, b + st, b + h); ids[b + h] = s;
        if (u === B.SAND) sts.fill(FLOW_STATE, b + st, b + h);
        if (s === B.SAND) sts[b + h] = FLOW_STATE;
        if (W) { const kc = BC ? column(x, z) : 0; if (BC && (CRT[kc] || CFT[kc])) { for (let y = h + 1; y <= W; y++) liq[b + y] = wetCell(kc, y); for (let y = Math.max(h, W) + 1; CFT[kc] && fallCell(kc, y); y++) liq[b + y] = FALL_LIQ; } else liq.fill(SEA_LIQ, b + h + 1, b + W + 1); if (cold(x, z)) { ids[b + W] = B.ICE; liq[b + W] = 0; } }
      } else {
        for (let y = 0; y < st; y++) ids[b + y * sy] = bm ? deep(y, h, bm) : B.STONE;
        if (BC && STR.length) { const kc = column(x, z); for (let y = Math.max(0, h - 3 - BEDS); y < st; y++) if (ids[b + y * sy] === B.STONE) ids[b + y * sy] = bed(y, kc); }
        for (let y = st; y < h; y++) { ids[b + y * sy] = u; if (u === B.SAND) sts[b + y * sy] = FLOW_STATE; }
        ids[b + h * sy] = s; if (s === B.SAND) sts[b + h * sy] = FLOW_STATE;
        if (W) { const kc = BC ? column(x, z) : -1; for (let y = h + 1; y <= W; y++) liq[b + y * sy] = kc >= 0 ? wetCell(kc, y) : SEA_LIQ; if (kc >= 0) for (let y = Math.max(h, W) + 1; CFT[kc] && fallCell(kc, y); y++) liq[b + y * sy] = FALL_LIQ; if (cold(x, z)) { ids[b + W * sy] = B.ICE; liq[b + W * sy] = 0; } }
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
        for (let n = 0; n < a.length; n += 4) { const x = L.x + a[n], z = L.z + a[n + 2]; if (x < x0 || x > x1 || z < z0 || z > z1) continue; put(x, L.h + a[n + 1], z, a[n + 3], a[n + 1] <= 0); }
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
  /** the cave biome at a point under the ground, or null above it */
  const underAt = (x, y, z) => { if (!CV || y > 150) return null; x = Math.floor(x); z = Math.floor(z); return y < height(x, z) - 5 ? CV.biome(x, z) : null; };
  let DRY = null;
  return { H, SEA, B, SEA_LIQ, river, course: BC ? course : null, courseFalls: BC ? (x, z, r) => RL.rivers.fallColumns(x, z, r) : null,
    /** the same world without rivers, made when first asked: fast for looking far and wide (/go), since rivers are worked out in tiles */
    dry: () => DRY || (DRY = BC && !cfg.relief.rivers?.off ? createTerrain({ ...cfg, relief: { ...cfg.relief, rivers: { ...cfg.relief.rivers, off: true } } }, reg, liquids) : null), genLiquid, genPacked, canopyTop, canopyBottom, coldBelow: TEMP.coldBelow, treeCell: TC.cell, height, waterAt, surf, cold, temperature, tree, treeApples, gen, genState, fill, oreAt, hash,
    farFeature: BC ? farFeature : null, farColumn, farRock, biome, biomeAt: BC ? biomeAt : null, biomes: BL, fieldsAt: BC ? fieldsAt : null, caves: CV, volcanoes: BC ? () => [] : null,
    roofAt: BC ? roofAt : () => null, spots: BC ? (x, z, r) => RL.spotsWithin(x, z, r) : () => [], climate: BC ? (x, z) => RL.fields(x, z) : null, rugged: BC ? (x, z) => { column(x, z); return CM[column(x, z)]; } : () => 0, under: underAt, zone: (x, y, z) => underAt(x, y, z) || biome(Math.floor(x), Math.floor(z)), landmark: BC ? landmark : () => null, landmarkCell: LC };
}
