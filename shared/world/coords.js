// Integer keys for cells and columns, used as Map/Set keys on both sides (exact in float64: < 2^53).
// x and z must stay within +-2^20 (about a million blocks), y within 0..255.
const OFF = 1 << 20, SPAN = 1 << 21;
export const COL = 16;                         // server column width (x and z); sections are 16x16x16
/** players and requests must stay inside this (keys above are exact up to 2^20); y has room for flying above the world */
export const WORLD_XZ = OFF - 1024;
export const inWorld = (x, y, z) => Math.abs(x) < WORLD_XZ && Math.abs(z) < WORLD_XZ && y > -512 && y < 2048;
export const cellKey = (x, y, z) => ((x + OFF) * SPAN + (z + OFF)) * 256 + y;
export function cellFromKey(k, out = [0, 0, 0]) {
  const y = k % 256, r = (k - y) / 256, z = r % SPAN, x = (r - z) / SPAN;
  out[0] = x - OFF; out[1] = y; out[2] = z - OFF; return out;
}
export const colKey = (cx, cz) => (cx + OFF) * SPAN + (cz + OFF);
export function colFromKey(k, out = [0, 0]) { const z = k % SPAN; out[0] = (k - z) / SPAN - OFF; out[1] = z - OFF; return out; }
export const colOf = v => Math.floor(v / COL);
/**
 * A cell packed in one 32-bit unsigned number:
 *   block id (12 bits) | block state << 12 (8 bits) | liquid << 20 (12 bits)
 * liquid = amount (0..LIQ_FULL, in 1/240ths of the cell volume) | liquid type << 8 (shared/resources/liquids.json, 0 = none).
 * Blocks and liquids are separate layers: a cell can hold a slab, snow layer, stairs or partial sand AND water.
 * Liquid amounts are fine-grained so lakes settle flat; eighths (LIQ_EIGHTH) stay the unit players see (bucket 5/8...).
 */
export const LIQ_FULL = 240, LIQ_EIGHTH = 30;
export const packCell = (id, st = 0, liq = 0) => id + st * 4096 + liq * 1048576;
export const cellId = v => v & 4095;
export const cellState = v => (v >>> 12) & 255;
export const cellLiquid = v => v >>> 20;
export const liqAmount = l => l & 255;
export const liqType = l => l >> 8;
export const makeLiq = (type, amount) => amount > 0 ? (type << 8) | amount : 0;
export const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const SIDE_DIRS = [DIRS[0], DIRS[1], DIRS[4], DIRS[5]];

/**
 * Everything that hangs together: starts at `from`, next(place, add, i) names what is beside a place, id(place) tells places apart; at most `most` are looked at.
 * seen: what other searches have found already is left out. -> the places in the order they were found, the nearest first. (Machines, sails, currents: one search for all of them.)
 */
export function flood(from, id, next, most = Infinity, seen = new Set()) {
  const list = [], add = q => { const k = id(q); if (seen.has(k)) return false; seen.add(k); list.push(q); return true; };
  for (const q of from) add(q); for (let i = 0; i < list.length && i < most; i++) next(list[i], add, i); return list;
}
