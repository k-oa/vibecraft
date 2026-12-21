// Deterministic terrain (Project 1's generator). Used by the server (to build columns), by the client's mesher workers
// (to rebuild terrain locally: only edits travel over the network) and by the occlusion worker. Everything here must
// stay deterministic and identical on all sides; change it only together with worldgen.json.
//
// New on top of Project 1: seed, temperature map (cold areas: snow surface, frozen sea surface), iron ore veins in stone,
// apples hanging under generated trees, tall grass in patches (worldgen.json grass). With seed 0 the terrain shape is exactly Project 1's.
import { hash3 } from '../util/math.js';
import { packCell, makeLiq, LIQ_FULL } from '../world/coords.js';

export function createTerrain(cfg, reg, liquids) {
  const H = cfg.height, SEA = cfg.seaLevel, SEED = Math.imul(cfg.seed | 0, 0x9E3779B1) | 0;
  const B = {
    AIR: 0, GRASS: reg.id('grass'), DIRT: reg.id('dirt'), STONE: reg.id('stone'), SAND: reg.id('sand'), WOOD: reg.id('wood'),
    LEAVES: reg.id('leaves'), SNOW: reg.id('snow'), ICE: reg.id('ice'), ORE: reg.id('iron_ore'), TALL_GRASS: reg.idOr('tall_grass', 0),
  };
  const FLOW_STATE = 8;   // generated sand is full (level 8)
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
  function height(x, z) {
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
    return Math.max(4, Math.min(H - 10, Math.floor(h)));
  }
  /** cold climate: snow instead of grass, frozen sea surface */
  const temperature = (x, z) => low(x, z, 3) + (noise(x / 11 + 517, z / 11 - 233) - .5) * 2 * TEMP.edgeDither;   // ragged, not speckled, border
  const cold = (x, z) => temperature(x, z) < TEMP.coldBelow;
  // Project 1's surface rule, plus snow where it is cold
  function surf(h, x, z) { const s = h <= SEA + 1 ? B.SAND : h > 178 ? B.SNOW : h > 146 ? B.STONE : B.GRASS; return s === B.GRASS && cold(x, z) ? B.SNOW : s; }
  const under = h => h <= SEA + 1 ? B.SAND : B.DIRT;
  function tree(cx, cz) {
    if (hash(cx * 7 + 1, cz * 13 + 5) > 1 - TC.chance) return null;   // Project 1: > .4
    const x = cx * TC.cell + 2 + (hash(cx, cz + 99) * 3 | 0), z = cz * TC.cell + 2 + (hash(cx + 57, cz) * 3 | 0), h = height(x, z);
    return surf(h, x, z) === B.GRASS ? [x, h, z] : null;
  }
  /** tree canopy over the column (x,z) for far LOD: top leaf y, or -1. canopyBottom = lowest leaf y (trunk base + 4). */
  function canopyTop(x, z) {
    const t = tree(Math.floor(x / TC.cell), Math.floor(z / TC.cell)); if (!t) return -1;
    const dx = Math.abs(x - t[0]), dz = Math.abs(z - t[2]);
    return dx <= 1 && dz <= 1 ? t[1] + 7 : dx <= 2 && dz <= 2 ? t[1] + 5 : -1;
  }
  const canopyBottom = (x, z) => { const t = tree(Math.floor(x / TC.cell), Math.floor(z / TC.cell)); return t ? t[1] + 4 : -1; };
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
    if (y > h) return y === SEA && cold(x, z) ? B.ICE : B.AIR;
    if (y === h) return surf(h, x, z);
    if (y > h - 4) return under(h);
    return oreAt(x, y, z) ? B.ORE : B.STONE;
  }
  function gen(x, y, z) {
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
  const genState = id => id === B.SAND ? FLOW_STATE : 0;
  /** generated liquid byte of a cell: the sea (below sea level, above the ground, not the ice) */
  const genLiquid = (x, y, z) => y <= SEA && y > height(x, z) && !(y === SEA && cold(x, z)) ? SEA_LIQ : 0;
  const genPacked = (x, y, z) => { const id = gen(x, y, z); return packCell(id, genState(id), id ? 0 : genLiquid(x, y, z)); };
  /**
   * Fill a box of columns [x0..x1]x[z0..z1] (inclusive, world coords) into ids/sts/liq (arrays cleared by the caller) with index
   *   (x - ox) * sx + (z - oz) * sz + y * sy.
   * Returns {minH, maxY} (lowest surface, highest non-air y + 8).
   */
  function fill(x0, z0, x1, z1, ids, sts, liq, ox, oz, sx, sz, sy) {
    let minH = H, maxY = 0;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const h = height(x, z), b = (x - ox) * sx + (z - oz) * sz, s = surf(h, x, z), u = under(h), st = Math.max(0, h - 3);
      if (h < minH) minH = h; const top = Math.max(h, SEA) + 8; if (top > maxY) maxY = top;
      if (sy === 1) {
        if (st > 0) ids.fill(B.STONE, b, b + st);
        ids.fill(u, b + st, b + h); ids[b + h] = s;
        if (u === B.SAND) sts.fill(FLOW_STATE, b + st, b + h);
        if (s === B.SAND) sts[b + h] = FLOW_STATE;
        if (h < SEA) { liq.fill(SEA_LIQ, b + h + 1, b + SEA + 1); if (cold(x, z)) { ids[b + SEA] = B.ICE; liq[b + SEA] = 0; } }
      } else {
        for (let y = 0; y < st; y++) ids[b + y * sy] = B.STONE;
        for (let y = st; y < h; y++) { ids[b + y * sy] = u; if (u === B.SAND) sts[b + y * sy] = FLOW_STATE; }
        ids[b + h * sy] = s; if (s === B.SAND) sts[b + h * sy] = FLOW_STATE;
        if (h < SEA) { for (let y = h + 1; y <= SEA; y++) liq[b + y * sy] = SEA_LIQ; if (cold(x, z)) { ids[b + SEA * sy] = B.ICE; liq[b + SEA * sy] = 0; } }
      }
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
  return { H, SEA, B, SEA_LIQ, genLiquid, genPacked, canopyTop, canopyBottom, coldBelow: TEMP.coldBelow, treeCell: TC.cell, height, surf, cold, temperature, tree, treeApples, gen, genState, fill, oreAt, hash };
}
