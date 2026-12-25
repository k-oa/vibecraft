// The world generator as the rest of the game sees it. The work is done in Rust (rust/src: relief, rivers, caves, terrain; ARCHITECTURE.md §7a, §7d tell how the world is made): the same
// WebAssembly runs in the server, in the page and in every worker, so all sides make the same world from the seed; only players' changes travel over the network.
// Here: the numbers and names of worldgen.json, biomes.json and blocks.json are turned into ids and handed over, trees and camps are drawn (features.js) when Rust asks for one,
// and single questions (height, biome, block at...) are passed on. Tuning needs no Rust, only what is new in kind does.
//
// Everything the generator says must follow from the seed and the place, never from what was asked before.
// Without `biomes` the classic generator runs (the mechanics tests use it: worldgen.biomes = null).
import { TREES, LANDMARKS, FAMILY, OPEN, features } from './features.js';
import { packCell, makeLiq, LIQ_FULL } from '../world/coords.js';
import { instance } from '../native/native.js';

// things that carry no snow
const NO_SNOW = new Set(['ice_spike', 'ice_boulder', 'frozen_tree', 'snow_fort', 'snowman', 'sky_isle', 'floating_ruin', 'frozen_ship', 'geyser', 'hot_pool', 'iceberg', 'salt_pillar', 'sulfur_vent']);
const GRASSY = new Set(['tall_grass', 'dry_grass', 'heather', 'cattail', 'fern', 'giant_fern', 'wheat', 'reeds', 'frost_flower', 'brown_mushroom', 'red_mushroom', 'dead_bush', 'ember_flower']);   // spread evenly; all else grows in drifts
/** what kinds of place there are (biomes.json at.class), in the order of rust/src/terrain.rs Cls */
export const CLASSES = ['deepsea', 'sea', 'river', 'lake', 'crater', 'beach', 'cliffcoast', 'island', 'wetland', 'lowland', 'hills', 'highland', 'plateau', 'steep', 'mountain', 'peak', 'volcano', 'ashland', 'dome'];
const SPOTS = ['', 'dome', 'volcano', 'caldera'], KEYS = ['t', 'm', 'c', 'e', 'w', 'alt'], fl = Math.floor;

/**
 * cfg: worldgen.json with seed and biomes; reg, liquids: the registries. The object that comes back asks its own copy of the world:
 *   height waterAt biome cold temperature surf under gen genPacked(x, y, z) fill course river courseFalls caves spots landmark fieldsAt zone ... (below, each with a line)
 */
export function createTerrain(cfg, reg, liquids) {
  const H = cfg.height, SEA = cfg.seaLevel, BC = cfg.biomes || null, TC = cfg.trees, id = n => n ? reg.id(n) : 0, FLOW = reg.flows[reg.id('sand')] ? 8 : 0;   // generated sand is full (level 8) when sand has layers (blocks.json layeredSand)
  if (H !== 256) throw new Error('worldgen.json height: only 256 is built in (rust/src/light.rs)');
  const SEA_LIQ = makeLiq(liquids.WATER, LIQ_FULL), B = { AIR: 0, GRASS: reg.id('grass'), DIRT: reg.id('dirt'), STONE: reg.id('stone'), SAND: reg.id('sand'), WOOD: reg.id('wood'), LEAVES: reg.id('leaves'), SNOW: reg.id('snow'), ICE: reg.id('ice'), ORE: reg.id('iron_ore'), TALL_GRASS: reg.idOr('tall_grass', 0), GRAVEL: reg.idOr('gravel', 0), SEAGRASS: reg.idOr('seagrass', 0) };
  // ---- features by number: Rust asks for one the first time it needs it
  const pack = (n, st) => n === '#water' ? packCell(0, 0, SEA_LIQ) : packCell(reg.id(n), st ?? (n === 'sand' ? FLOW : 0), 0); pack.holds = i => reg.collision[i] === 1 || reg.isOpaqueCube(i) || reg.isCutoutCube(i);   // can snow lie on it?
  const drawn = features({ ...TREES, ...LANDMARKS }, pack), names = [], index = new Map(), nameId = n => { let i = index.get(n); if (i === undefined) { index.set(n, i = names.length); names.push(n); } return i; };
  const feature = i => { const L = drawn(names[i]), out = [0, L.length]; for (const v of L) { out.push(v.radius, v.top, v.low, v.down ? 1 : 0, v.name === 'cave_pillar' ? 1 : 0, v.list.length / 4); for (const n of v.list) out.push(n); } return Int32Array.from(out); };
  /** [[name, weight]...] -> [[feature, share up to here]...]: a species becomes all its shapes (features.js FAMILY), '~' = under snow */
  const expand = (list, kinds, snow) => {
    const out = [], sum = list.reduce((t, x) => t + x[1], 0) || 1; let acc = 0;
    for (const [n, k] of list) { const F = (kinds || FAMILY)[n] || [n]; for (const f of F) { if (!TREES[f]) throw new Error('biomes.json: no feature ' + f); acc += k / sum / F.length; out.push([nameId(snow && !NO_SNOW.has(n) ? f + '~' : f), acc]); } }
    return out;
  };
  const rgb = (h, d) => /^#[0-9a-f]{6}$/i.test(h || '') ? [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) : d, WATERS = ['sea', 'deepsea', 'river', 'lake', 'crater'];
  const list = BC ? BC.list.map((b, i) => ({ ...b, index: i, weight: b.weight ?? 1, at: b.at || {}, wet: !!b.wet, topId: id(b.top), sandy: ['sand', 'red_sand'].includes(b.top), water: WATERS.some(c => (b.at?.class || []).includes(c)), grassRGB: rgb(b.grass, [121, 192, 90]), leafRGB: rgb(b.leaves, [87, 165, 55]) })) : [];
  const caves = BC ? BC.caves.map((b, i) => ({ ...b, index: i, cave: true })) : [];
  const native = instance({ feature, shape: () => { throw new Error('no meshes here: client/render/workers/native.js'); } }), { ex, lend, i32, u16, u8, f64, io } = native;
  lend(native.text(JSON.stringify(settings())), (p, n) => ex.init(p, n));
  /** everything rust/src/terrain.rs Gen::new reads */
  function settings() {
    const s = { seed: cfg.seed | 0, height: H, seaLevel: SEA, flow: FLOW, trees: cfg.trees, temperature: cfg.temperature, ironOre: cfg.ironOre, grass: cfg.grass || null, relief: cfg.relief || null, liquids: { WATER: liquids.WATER, FALLING: liquids.FALLING }, ids: { cave_bed: reg.idOr('gravel', B.STONE) }, aqua: reg.defs.filter(d => d && d.aquatic).map(d => d.id), biomes: null };
    for (const n of ['grass', 'dirt', 'stone', 'sand', 'wood', 'leaves', 'snow', 'ice', 'iron_ore', 'tall_grass', 'gravel', 'magma', 'mossy_stone', 'cobblestone']) s.ids[n] = reg.idOr(n, 0);
    if (!BC) return s;
    const by = {}; for (const c of CLASSES) by[c] = []; for (const b of list) for (const c of b.at.class || []) { if (!by[c]) throw new Error('biomes.json ' + b.name + ': no land class ' + c); by[c].push(b.index); }
    // the open land (landFamily: lowland, hills, highland, plateau) shares one choice, so a biome keeps its ground when the land rises a little
    const FAM = BC.landFamily || [], all = [...new Set(FAM.flatMap(c => by[c] || []))]; for (const c of FAM) if (by[c]) by[c] = all;
    const plants = b => (b.plants || []).map(p => [id(p.b), p.p, GRASSY.has(p.b)]);
    s.biomes = { bodyDepth: BC.bodyDepth, landmarks: BC.landmarks, ground: BC.ground, treeLine: BC.treeLine || null, caveCell: BC.caveCell, caveWater: BC.caveWater, caveEntrances: BC.caveEntrances, byClass: CLASSES.map(c => by[c]), oak: nameId('oak'), camp: [nameId('goblin_camp'), nameId('goblin_camp~')], rock: nameId('mermaid_rock'),
      strata: BC.strata ? { ...BC.strata, beds: BC.strata.beds.map(([n, at, thick]) => [reg.id(n), at, thick]) } : null, bands: ['terracotta_orange', 'terracotta_yellow', 'terracotta_orange', 'terracotta_red', 'terracotta_white', 'terracotta_orange', 'terracotta_brown', 'terracotta_red'].map(n => reg.id(n)),
      list: list.map(b => ({ water: b.water, sandy: b.sandy, wet: b.wet, snow: !!b.snow, nogoblins: !!b.nogoblins, top: b.topId, soil: b.soil ? id(b.soil) : B.DIRT, body: b.body === 'bands' ? -1 : id(b.body), bed: id(b.bed), crater: id(b.crater), cliff: b.cliff ? id(b.cliff) : b.sandy ? reg.idOr('sandstone', B.STONE) : B.STONE, weight: b.weight, at: KEYS.map(k => b.at[k] || null), density: b.density ?? 0, trees: expand(b.trees || [], OPEN, b.snow), plants: plants(b), plantMax: plants(b).reduce((t, p) => t + p[1] * (p[2] ? 1.75 : 6), 0) })),
      caves: caves.map(b => ({ w: b.w || 1, top: id(b.top), soil: id(b.soil) || B.STONE, wall: id(b.wall) || B.STONE, ceil: id(b.ceil || b.wall) || B.STONE, density: b.density ?? 0, hangDensity: b.hangDensity ?? .4, sunken: b.sunken || 0, steps: b.steps || 0, lava: !!b.lava, trees: expand(b.trees || [], null), hang: expand(b.hang || [], null), plants: plants(b) })) };
    return s;
  }

  // ---- single questions. Places are whole blocks: anything else is the block it lies in
  const height = (x, z) => ex.height(fl(x), fl(z)), waterAt = (x, z) => ex.water_at(fl(x), fl(z)), cold = (x, z) => ex.cold(fl(x), fl(z)) === 1;
  const biome = BC ? (x, z) => list[ex.biome(fl(x), fl(z))] : () => null, roofAt = BC ? (x, z) => { const r = ex.roof(fl(x), fl(z)); return r ? { bottom: r >> 8, top: r & 255 } : null; } : () => null;
  const genState = i => i === B.SAND ? FLOW : 0, genPacked = (x, y, z) => ex.cell(x, y, z) >>> 0;
  /** the river in a column, as shared/physics/Courses.js wants it: {X, Z, x, z: the way it runs, k: how hard, top: height of its surface, part: its stretch, source, mouth, pool (a lake where it
   * ends in a hollow), fall: {top, x, z, key} below the edge of a waterfall, bed: its lowest water cell}, or null */
  const course = BC ? (x, z) => { if (!ex.course(x = fl(x), z = fl(z))) return null; const o = io(); return { X: x, Z: z, x: o[0], z: o[1], k: o[2], top: o[3], part: o[4], source: !!o[5], mouth: !!o[6], pool: !!o[7], fall: o[9] ? { top: o[10], x: o[11], z: o[12], key: o[13] } : null, bed: o[8] }; } : null;
  /** names and weights of the biomes around a point (sky, ambience): [[name, weight], ...] */
  const biomeAt = (x, z) => { const out = new Map(); for (const [i, j, w] of [[0, 0, 2], [28, 0, 1], [-28, 0, 1], [0, 28, 1], [0, -28, 1]]) { const n = biome(x + i, z + j).name; out.set(n, (out.get(n) || 0) + w); } return [...out]; };
  const FIELDS = { c: 0, e: 0, w: 0, t: 0, m: 0, v: 0, mount: 0, slope: 0, ground: 0, h: 0, water: 0, biome: 0, cls: '' };
  /** the numbers of a column (one object, reused): {c, e, w, t (with height), m, v, mount, slope, ground, h, water, biome, cls} */
  const fieldsAt = (x, z) => { ex.fields(fl(x), fl(z)); const o = io(), F = FIELDS; F.c = o[0]; F.e = o[1]; F.w = o[2]; F.t = o[3]; F.m = o[4]; F.v = o[5]; F.mount = o[6]; F.slope = o[7]; F.ground = o[8]; F.h = o[9]; F.water = o[10]; F.biome = o[11]; F.cls = CLASSES[o[12]]; return F; };
  /** the goblin camp or the mermaid rock of a cell of `landmarkCell` blocks: {x, h, z, v: what it is made of, vi: which of them}, or null */
  const landmark = BC ? (cx, cz) => { if (!ex.landmark(cx, cz)) return null; const [x, h, z, n, vi] = io(); return { x, h, z, vi, name: names[n].startsWith('mermaid') ? 'mermaid_rock' : 'goblin_camp', sky: false, v: drawn(names[n])[vi] }; } : () => null;
  const tree = (cx, cz) => { if (!ex.oak(cx, cz)) return null; const o = io(); return [o[0], o[1], o[2]]; };   // the plain oak of a tree cell: [x, ground, z]
  // Apples: 0..max per oak, hanging under the lowest leaves (trunk base + 4), never under the trunk
  const RING = []; for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (dx || dz) RING.push([dx, dz]);
  function treeApples(cx, cz) {
    const t = tree(cx, cz); if (!t) return []; const n = fl(ex.hash(cx * 3 + 11, cz * 5 + 7) * (TC.apples.max + 1)), out = [], used = new Set();
    for (let j = 0; out.length < n && j < 12; j++) { const k = fl(ex.hash(cx + j * 31, cz - j * 17 + 3) * RING.length); if (used.has(k)) continue; used.add(k); const [dx, dz] = RING[k], hx = t[0] + dx, hy = t[1] + 4, hz = t[2] + dz; out.push({ key: `${cx},${cz},${k}`, hang: [hx, hy, hz], pos: [hx + .5, hy - .2, hz + .5] }); }
    return out;
  }
  const CV = BC ? {
    list: caves, waterLevel: BC.caveWater, entranceCell: BC.caveEntrances.cell,
    /** the way down in a cell of entranceCell blocks: a shaft {shaft, x, z, R, f, k, h, reach} or a stairway {x, z, dx, dz, L, f, h, reach, ex, ez}, or null */
    entrance: (ci, cj) => { if (!ex.entrance(ci, cj)) return null; const o = io(); return o[0] ? { shaft: true, x: o[1], z: o[2], R: o[3], f: o[4], k: o[5], h: o[6], reach: o[7] } : { shaft: false, x: o[1], z: o[2], dx: o[8], dz: o[9], L: o[10], f: o[4], h: o[6], reach: o[7], ex: o[11], ez: o[12] }; },
    /** true where the ground is cut (or about to be) */
    mouthNear: (x, z, r) => ex.mouth_near(x, z, r) === 1, holed: (x, z, h) => ex.holed(fl(x), fl(z), h) === 1,
    /** floor and ceiling of the hall under a column ({f, k, b}: first solid blocks and the biome), or null */
    at: (x, z) => { const c = ex.cave(fl(x), fl(z)); return c >> 16 ? { f: c >> 8 & 255, k: c >> 16, b: caves[c & 255] } : null; }, biome: (x, z) => caves[ex.cave(fl(x), fl(z)) & 255],
  } : null;
  /** the cave biome at a point under the ground, or null above it */
  const under = (x, y, z) => !CV || y > 150 ? null : y < height(x, z) - 5 ? CV.biome(x, z) : null;

  // ---- areas
  /**
   * Fill the columns x0..x1, z0..z1 (inclusive) into ids / sts / liq (typed arrays) with index (x - ox) * sx + (z - oz) * sz + y * sy.
   * Returns {minH, maxY} (lowest surface, highest non-air y + 8).
   */
  function fill(x0, z0, x1, z1, ids, sts, liq, ox, oz, sx, sz, sy) { const n = (x1 - ox) * sx + (z1 - oz) * sz + (H - 1) * sy + 1, r = ex.fill(x0, z0, x1, z1, ox, oz, sx, sz, sy, n), p = ex.bytes(); liq.set(u16(p, n)); ids.set(u8(p + n * 2, n)); sts.set(u8(p + n * 3, n)); return { minH: r >> 16, maxY: r & 0xffff }; }
  /** a 16 x 16 column in 16 sections of 16^3 (x | z << 4 | y << 8): {mixed: a bit for each that is not all the same, uniform: the cell of each that is, ids, sts, liq: the cells of the mixed ones, one after the other} */
  function column(cx, cz) {
    const mixed = ex.column(cx, cz), p = ex.bytes(), uniform = Array.from(io().subarray(0, 16)), S = 4096; let n = 0; for (let s = 0; s < 16; s++) if (mixed >> s & 1) n++; else uniform[s] >>>= 0;
    const ids = new Uint8Array(n * S), sts = new Uint8Array(n * S), liq = new Uint16Array(n * S); for (let s = 0, k = 0; s < 16; s++) if (mixed >> s & 1) { ids.set(u8(p + 131072 + s * S, S), k); sts.set(u8(p + 196608 + s * S, S), k); liq.set(u16(p + s * S * 2, S), k); k += S; uniform[s] = 0; } return { mixed, uniform, ids, sts, liq };
  }
  // ---- the rivers of a tile of 2 km are the dearest thing in the world (20,000 heights): worked out by one thread, then handed to the others
  const tiles = BC && !cfg.relief.rivers.off ? {
    span: cfg.relief.rivers.grid * cfg.relief.rivers.tile, reach: Math.ceil(cfg.relief.lakeCell * 1.7 + cfg.relief.lakeRadius[1] + 45), make: (i, j) => ex.tile_make(i, j) === 1, has: (i, j) => ex.tile_has(i, j) === 1,
    /** a tile as numbers, for keep() of another thread */
    numbers: (i, j) => { const n = ex.tile_numbers(i, j); return f64(ex.nums(), n).slice(); }, keep: (i, j, a) => { lend(a, (p, n) => ex.tile_keep(i, j, p, n)); },
    /** a tile that was worked out here since the last question: [i, j], or null */
    made: () => { if (!ex.tile_made()) return null; const o = io(); return [o[0], o[1]]; },
    /** all tiles that are known here: [[i, j], ...] */
    all: () => { const n = ex.tile_list(), a = i32(ex.words(), n * 2).slice(); return Array.from({ length: n }, (_, k) => [a[k * 2], a[k * 2 + 1]]); },
  } : null;

  let DRY = null;
  return {
    H, SEA, B, SEA_LIQ, native, tiles, height, waterAt, biome, cold, roofAt, course, river: course || (() => null), genPacked, genState, gen: (x, y, z) => genPacked(x, y, z) & 4095, genLiquid: (x, y, z) => ex.liquid(x, y, z), fill, column,
    temperature: (x, z) => ex.temperature(fl(x), fl(z)), surf: (h, x, z, st = -1) => ex.surf(h, fl(x), fl(z), st), farRock: (x, z, h) => ex.under(h, fl(x), fl(z)), canopyTop: (x, z) => ex.canopy_top(fl(x), fl(z)), canopyBottom: (x, z) => ex.canopy_bottom(fl(x), fl(z)), coldBelow: cfg.temperature.coldBelow,
    /** columns [x, z] below the edge of a waterfall within r blocks */
    courseFalls: BC ? (x, z, r) => { const n = ex.falls(x, z, r), a = i32(ex.words(), n), out = []; for (let i = 0; i < n; i += 2) out.push([a[i], a[i + 1]]); return out; } : null,
    /** the same world without rivers, made when first asked: fast for looking far and wide (/go), since rivers are worked out in tiles */
    dry: () => DRY || (DRY = BC && !cfg.relief.rivers?.off ? createTerrain({ ...cfg, relief: { ...cfg.relief, rivers: { ...cfg.relief.rivers, off: true } } }, reg, liquids) : null),
    treeCell: TC.cell, tree, treeApples, oreAt: (x, y, z) => ex.ore_at(x, y, z) === 1, hash: (x, z) => ex.hash(x, z), biomeAt: BC ? biomeAt : null, biomes: list, fieldsAt: BC ? fieldsAt : null, caves: CV, volcanoes: BC ? () => [] : null,
    /** the rare landforms within r blocks, nearest first: [{kind, x, z, r, top}] */
    spots: BC ? (x, z, r) => { const n = ex.spots(x, z, r), o = io(); return Array.from({ length: n }, (_, i) => ({ kind: SPOTS[o[i * 5]], x: o[i * 5 + 1], z: o[i * 5 + 2], r: o[i * 5 + 3], top: o[i * 5 + 4] })); } : () => [],
    climate: BC ? (x, z) => { ex.climate(x, z); const [c, e, w, t, m, isle, bridge, v] = io(); return { c, e, w, t, m, isle, bridge, v }; } : null, rugged: BC ? (x, z) => ex.mount(fl(x), fl(z)) : () => 0,
    under, zone: (x, y, z) => under(x, y, z) || biome(x, z), landmark, landmarkCell: BC ? BC.landmarks.cell : 0,
  };
}
