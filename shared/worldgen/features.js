// Things that grow or stand on the ground: trees, giant plants, rocks, and landmarks (ruins, shrines, camps, islands...).
// Each builder draws voxels around its foot: x, z from the middle, y = 1 on the ground's surface. Builders run once per
// variant at start (deterministic: seeded by name and variant), so generating the world only copies lists.
//   set(x, y, z, 'block', state)   first write wins      over(...) replaces       r() random 0..1
// "down": true pieces reach down to the ground on slopes (foundations).
import { FLORA, FAMILY, OPEN } from './flora.js';
import { STRUCTURES } from './structures.js';
export { FAMILY, OPEN };
const S = Math.sin, C = Math.cos, PI = Math.PI, RD = Math.round;

const kit = (set, over, r) => {
  const ri = (a, b) => a + Math.floor(r() * (b - a + 1));
  const column = (x, z, y0, y1, id, st) => { for (let y = y0; y <= y1; y++) set(x, y, z, id, st); };
  const box = (x0, y0, z0, x1, y1, z1, id, st) => { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) set(x, y, z, id, st); };
  /** ellipsoid; `rough` nibbles its edge so it does not look like a ball */
  const blob = (cx, cy, cz, rx, ry, rz, id, rough = .12) => { for (let x = -Math.ceil(rx); x <= rx; x++) for (let y = -Math.ceil(ry); y <= ry; y++) for (let z = -Math.ceil(rz); z <= rz; z++) { const d = (x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2; if (d <= 1 - (d > .55 ? r() * rough * 2 : 0)) set(RD(cx + x), RD(cy + y), RD(cz + z), typeof id === 'function' ? id(x, y, z, d) : id); } };
  const disc = (cx, y, cz, rad, id, corner = .6) => { for (let x = -Math.ceil(rad); x <= rad; x++) for (let z = -Math.ceil(rad); z <= rad; z++) if (x * x + z * z <= rad * rad + corner) set(cx + x, y, cz + z, id); };
  const line = (x0, y0, z0, x1, y1, z1, id, st) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), 1); for (let i = 0; i <= n; i++) { const t = i / n; set(RD(x0 + (x1 - x0) * t), RD(y0 + (y1 - y0) * t), RD(z0 + (z1 - z0) * t), id, st); } };
  return { ri, column, box, blob, disc, line };
};

const spruceLike = (log, leaves, lo, hi, wide = 0) => (set, over, r, k) => { const h = k.ri(lo, hi); k.column(0, 0, 1, h, log); set(0, h + 1, 0, leaves); set(0, h + 2, 0, leaves); let rad = 0; for (let y = h; y >= 3 + (h > 10 ? 2 : 0); y--) { const i = h - y; rad = i % 3 === 0 ? Math.min(1 + Math.floor(i / 5) + wide, 3 + wide) - 1 : i % 3 === 1 ? Math.min(1 + Math.floor(i / 5) + wide, 3 + wide) : Math.min(2 + Math.floor(i / 5) + wide, 3 + wide); if (rad > 0) k.disc(0, y, 0, rad, leaves, .2); } };
const roundTree = (log, leaves, lo, hi, rad = 2.6, flat = .8) => (set, over, r, k) => { const h = k.ri(lo, hi); k.column(0, 0, 1, h, log); k.blob(0, h, 0, rad, rad * flat, rad, leaves); };
const palette = (...a) => (x, y, z) => a[((x * 7 + y * 13 + z * 5) % a.length + a.length) % a.length];

export const TREES = {
  // the classic oak (apples hang under it): same shape as always
  oak: { variants: 1, build(set) { for (let y = 1; y <= 5; y++) set(0, y, 0, 'wood'); for (let y = 4; y <= 7; y++) { const q = y > 5 ? 1 : 2; for (let x = -q; x <= q; x++) for (let z = -q; z <= q; z++) set(x, y, z, 'leaves'); } } },
  big_oak: { build(set, over, r, k) { const h = k.ri(7, 9); k.column(0, 0, 1, h, 'wood'); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + r(), x = RD(C(a) * 3), z = RD(S(a) * 3), y = h - 2 + k.ri(-1, 1); k.line(0, y - 1, 0, x, y, z, 'wood'); k.blob(x, y + 1, z, 2.2, 1.7, 2.2, 'leaves'); } k.blob(0, h + 1, 0, 2.7, 2.1, 2.7, 'leaves'); } },
  birch: { build(set, over, r, k) { const h = k.ri(6, 8); k.column(0, 0, 1, h, 'birch_log'); k.blob(0, h - 1, 0, 2.1, 2.8, 2.1, 'birch_leaves'); } },
  spruce: { build: spruceLike('spruce_log', 'spruce_leaves', 8, 11) }, small_spruce: { build: spruceLike('spruce_log', 'spruce_leaves', 5, 6) },
  redwood: { build(set, over, r, k) { const h = k.ri(22, 28); for (const [x, z] of [[0, 0], [1, 0], [0, 1], [1, 1]]) k.column(x, z, 1, h - (x + z) * 2, 'redwood_log'); for (const [x, z] of [[-1, 0], [2, 1], [0, 2], [1, -1]]) k.column(x, z, 1, k.ri(1, 3), 'redwood_log'); for (let y = 9; y < h; y += 3) { const q = 2 + (h - y) * .14; k.disc(0, y, 0, q, 'redwood_leaves'); k.disc(0, y + 1, 0, q - 1.2, 'redwood_leaves'); } k.blob(0, h, 0, 2.2, 3, 2.2, 'redwood_leaves'); } },
  jungle: { build(set, over, r, k) { const h = k.ri(12, 17); for (const [x, z] of [[0, 0], [1, 0], [0, 1], [1, 1]]) k.column(x, z, 1, h, 'jungle_log'); k.blob(.5, h + 1, .5, 5, 2.2, 5, 'jungle_leaves', .3); k.blob(k.ri(-3, 3), h - 4, k.ri(-3, 3), 2.8, 1.5, 2.8, 'jungle_leaves', .3); for (let i = 0; i < 10; i++) { const a = r() * 6.3, x = RD(C(a) * 4), z = RD(S(a) * 4); k.column(x, z, h - k.ri(2, 6), h, 'jungle_leaves'); } } },
  jungle_small: { build: roundTree('jungle_log', 'jungle_leaves', 5, 8, 2.8, .7) }, jungle_bush: { build(set, over, r, k) { set(0, 1, 0, 'jungle_log'); k.blob(0, 1, 0, 2.2, 1.7, 2.2, 'jungle_leaves', .3); } },
  acacia: { build(set, over, r, k) { const a = r() * 6.3, x = RD(C(a) * 2.4), z = RD(S(a) * 2.4), h = k.ri(5, 7); k.column(0, 0, 1, 3, 'acacia_log'); k.line(0, 3, 0, x, h, z, 'acacia_log'); k.disc(x, h + 1, z, 3.4, 'acacia_leaves'); k.disc(x, h + 2, z, 1.8, 'acacia_leaves'); if (r() < .6) { k.line(0, 3, 0, -x, h - 1, -z, 'acacia_log'); k.disc(-x, h, -z, 2.2, 'acacia_leaves'); } } },
  darkoak: { build(set, over, r, k) { const h = k.ri(6, 8); for (const [x, z] of [[0, 0], [1, 0], [0, 1], [1, 1]]) k.column(x, z, 1, h, 'darkoak_log'); k.disc(0, h, 0, 4.3, 'darkoak_leaves'); k.disc(0, h + 1, 0, 3.6, 'darkoak_leaves'); k.disc(0, h + 2, 0, 1.8, 'darkoak_leaves'); } },
  cherry: { build(set, over, r, k) { const h = k.ri(4, 5), a = r() * 6.3; k.column(0, 0, 1, h, 'cherry_log'); for (const s of [0, 2.2, 4.2]) { const x = RD(C(a + s) * 3), z = RD(S(a + s) * 3), y = h + k.ri(1, 2); k.line(0, h, 0, x, y, z, 'cherry_log'); k.blob(x, y + 1, z, 2.5, 1.6, 2.5, 'cherry_leaves', .25); } k.blob(0, h + 3, 0, 2.7, 1.7, 2.7, 'cherry_leaves', .25); for (let i = 0; i < 7; i++) { const q = r() * 6.3; k.column(RD(C(q) * 4), RD(S(q) * 4), h, h + 1, 'cherry_leaves'); } } },
  maple: { variants: 6, build(set, over, r, k, v) { const L = ['maple_leaves', 'maple_orange', 'maple_yellow'][v % 3], h = k.ri(5, 7); k.column(0, 0, 1, h, 'maple_log'); k.blob(0, h, 0, 3, 2.6, 3, L); } },
  willow: { build(set, over, r, k) { const h = k.ri(5, 6); k.column(0, 0, 1, h, 'wood'); k.blob(0, h + 1, 0, 3.6, 1.8, 3.6, 'spruce_leaves', .15); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.3, x = RD(C(a) * 3.4), z = RD(S(a) * 3.4); k.column(x, z, h - k.ri(2, 4), h, 'spruce_leaves'); } } },
  palm: { build(set, over, r, k) { const h = k.ri(7, 10), a = r() * 6.3, bx = C(a) * 2.4, bz = S(a) * 2.4; let x = 0, z = 0; for (let y = 1; y <= h; y++) { const t = (y / h) ** 2; x = RD(bx * t); z = RD(bz * t); set(x, y, z, 'palm_log'); } set(x, h + 1, z, 'palm_leaves'); for (let i = 0; i < 6; i++) { const q = i * PI / 3 + .2; for (let j = 1; j <= 3; j++) set(RD(x + C(q) * j), h + (j < 3 ? 1 : 0), RD(z + S(q) * j), 'palm_leaves'); } } },
  auric: { build(set, over, r, k) { const h = k.ri(9, 12); k.column(0, 0, 1, h, 'auric_log'); for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) k.column(x, z, 1, k.ri(1, 2), 'auric_log'); k.blob(0, h, 0, 3.2, 3.6, 3.2, 'auric_leaves'); k.blob(k.ri(-2, 2), h - 4, k.ri(-2, 2), 2.4, 1.2, 2.4, 'auric_leaves'); } },
  lumen: { build(set, over, r, k) { const h = k.ri(7, 11); let x = 0, z = 0; for (let y = 1; y <= h; y++) { set(x, y, z, 'lumen_log'); if (y % 3 === 0) { if (r() < .5) x += k.ri(-1, 1); else z += k.ri(-1, 1); set(x, y, z, 'lumen_log'); } } k.blob(x, h, z, 3, 1.6, 3, 'lumen_leaves'); for (let i = 0; i < 8; i++) { const a = r() * 6.3; k.column(RD(x + C(a) * 2.6), RD(z + S(a) * 2.6), h - k.ri(2, 4), h, 'lumen_leaves'); } } },
  sketch_tree: { build(set, over, r, k) { const h = k.ri(4, 7); k.column(0, 0, 1, h, 'black_marble'); k.blob(0, h + 1, 0, 2.5, 2.2, 2.5, 'sketch_stone'); } },
  star_tree: { build(set, over, r, k) { const h = k.ri(6, 9); k.column(0, 0, 1, h, 'darkoak_log'); k.blob(0, h, 0, 2.6, 1.4, 2.6, 'lumen_leaves'); for (const y of [h + 3, h - 3]) k.disc(0, y, 0, 1.3, 'lumen_leaves', 0); set(0, h + 1, 0, 'lamp'); k.column(0, 0, h + 1, h + 3, 'darkoak_log'); } },
  dead_tree: { build(set, over, r, k) { const h = k.ri(4, 7); k.column(0, 0, 1, h, 'darkoak_log'); for (let i = 0; i < 3; i++) { const a = r() * 6.3, y = k.ri(3, h); k.line(0, y - 1, 0, RD(C(a) * 2), y + 1, RD(S(a) * 2), 'darkoak_log'); } } },
  bush: { build(set, over, r, k) { set(0, 1, 0, 'leaves'); if (r() < .7) set(1, 1, 0, 'leaves'); if (r() < .6) set(0, 1, 1, 'leaves'); if (r() < .4) set(0, 2, 0, 'leaves'); } },
  berry_bush: { build(set, over, r, k) { k.blob(0, 1, 0, 1.5, 1.2, 1.5, palette('cherry_leaves', 'leaves', 'leaves'), .2); } },
  boulder: { build(set, over, r, k) { const q = 1.2 + r() * 1.4; k.blob(0, .6, 0, q, q * .8, q * .9, palette('stone', 'mossy_stone', 'cobblestone', 'stone')); } }, basalt_rock: { build(set, over, r, k) { const h = k.ri(2, 5); for (const [x, z] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) k.column(x, z, 1, Math.max(1, h - k.ri(0, 2) - Math.abs(x) - Math.abs(z)), 'basalt'); } },
  cactus: { build(set, over, r, k) { k.column(0, 0, 1, k.ri(2, 4), 'cactus'); } }, big_cactus: { build(set, over, r, k) { const h = k.ri(5, 7); k.column(0, 0, 1, h, 'cactus'); const y = k.ri(2, 3); set(1, y, 0, 'cactus', 1); k.column(2, 0, y, y + 2, 'cactus'); set(-1, y + 1, 0, 'cactus', 1); k.column(-2, 0, y + 1, y + 2, 'cactus'); } },
  bamboo: { variants: 6, build(set, over, r, k) { for (let i = 0; i < 4; i++) { const x = k.ri(-2, 2), z = k.ri(-2, 2), h = k.ri(7, 13); k.column(x, z, 1, h, 'bamboo'); for (const [a, b, y] of [[1, 0, h], [-1, 0, h - 1], [0, 1, h - 2], [0, 0, h + 1]]) set(x + a, y, z + b, 'jungle_leaves'); } } },
  red_shroom: { build(set, over, r, k) { const h = k.ri(5, 8); k.column(0, 0, 1, h, 'mushroom_stem'); k.disc(0, h + 2, 0, 2, 'mushroom_red'); k.disc(0, h + 1, 0, 3.2, 'mushroom_red'); for (let a = 0; a < 18; a++) set(RD(C(a / 18 * 6.3) * 3.4), h, RD(S(a / 18 * 6.3) * 3.4), 'mushroom_red'); } },
  brown_shroom: { build(set, over, r, k) { const h = k.ri(5, 7); k.column(0, 0, 1, h, 'mushroom_stem'); k.disc(0, h + 1, 0, 4, 'mushroom_brown'); } },
  glow_shroom: { build(set, over, r, k) { const h = k.ri(4, 9); k.column(0, 0, 1, h, 'mushroom_stem'); k.disc(0, h + 2, 0, 1.2, 'glowcap'); k.disc(0, h + 1, 0, 2.6, 'glowcap'); if (r() < .5) { k.column(3, 1, 1, 3, 'mushroom_stem'); k.disc(3, 4, 1, 1, 'glowcap', .4); } } },
  crystal: { variants: 6, build(set, over, r, k, v) { const id = ['crystal_violet', 'crystal_aqua', 'crystal_rose'][v % 3], n = k.ri(2, 4); for (let i = 0; i < n; i++) { const a = r() * 6.3, t = r() * .7, h = k.ri(4, 9) * (i ? .7 : 1); for (let y = 0; y <= h; y++) { const x = RD(C(a) * t * y), z = RD(S(a) * t * y); set(x, y + 1, z, id); if (y < h * .55) { set(x + 1, y + 1, z, id); set(x, y + 1, z + 1, id); } } } } },
  ice_spike: { variants: 6, build(set, over, r, k) { const h = k.ri(5, 16), q = 1.4 + h * .11; for (let y = 1; y <= h; y++) k.disc(0, y, 0, q * (1 - y / (h + 1)) , y % 5 === 0 ? 'ice' : 'blue_ice', .1); } },
  hoodoo: { build(set, over, r, k) { const h = k.ri(6, 13), B = ['terracotta_red', 'terracotta_orange', 'terracotta_white', 'terracotta_yellow', 'terracotta_brown']; for (let y = 1; y <= h; y++) k.disc(0, y, 0, 1.2 + S(y * .9) * .5 + (y > h - 2 ? 1 : 0), B[(y >> 1) % 5]); } },
  pawn: { variants: 4, build(set, over, r, k, v) { const id = v % 2 ? 'marble' : 'black_marble'; k.disc(0, 1, 0, 2, id); k.disc(0, 2, 0, 1.4, id); k.column(0, 0, 3, 5, id); k.disc(0, 5, 0, 1, id, 0); k.blob(0, 7, 0, 1.6, 1.6, 1.6, id, 0); } },
  rook: { build(set, over, r, k) { const id = r() < .5 ? 'marble' : 'black_marble'; k.disc(0, 1, 0, 2.2, id); for (let y = 2; y <= 6; y++) k.disc(0, y, 0, 1.3, id); k.disc(0, 7, 0, 2.2, id); for (const [x, z] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) set(x, 8, z, id); } },
  rib: { build(set, over, r, k) { for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) for (let t = 0; t <= 10; t++) { const a = t / 10 * PI * .8; set(RD(s * (3.6 * S(a) + .5)), 1 + RD(4.4 * (1 - C(a)) * .75), i * 3, 'bone'); } k.box(0, 7, -4, 0, 7, 4, 'bone'); } },
  skull: { build(set, over, r, k) { k.blob(0, 2, 0, 3, 2.6, 3.4, 'bone', 0); over(-1, 3, 3, null); over(1, 3, 3, null); over(-2, 3, 3, null); over(2, 3, 3, null); k.box(-1, 1, 4, 1, 1, 5, 'bone'); } },
  slime_blob: { build(set, over, r, k) { const q = 1.4 + r() * 1.6; k.blob(0, .8, 0, q, q * .8, q, 'slime', 0); } },
  magma_vent: { build(set, over, r, k) { const h = k.ri(2, 4); for (let y = 1; y <= h; y++) for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) { const q = Math.hypot(x, z); if (q <= 2.7 - y * .5) set(x, y, z, q < .8 ? 'magma' : 'basalt'); } } },
  glitch_cube: { variants: 6, build(set, over, r, k) { for (let i = 0; i < 5; i++) { const x = k.ri(-3, 3), y = k.ri(1, 9), z = k.ri(-3, 3), s = k.ri(0, 1); k.box(x, y, z, x + s, y + s, z + s, r() < .5 ? 'glitch' : r() < .5 ? 'black_marble' : 'crystal_aqua'); } } },
  coral: { variants: 6, build(set, over, r, k, v) { const id = ['coral_pink', 'coral_blue', 'coral_yellow'][v % 3]; k.column(0, 0, 1, k.ri(2, 4), id); for (let i = 0; i < 4; i++) { const a = r() * 6.3, y = k.ri(1, 3); k.line(0, y, 0, RD(C(a) * 2), y + 1, RD(S(a) * 2), id); } } },
  kelp_tuft: { build(set, over, r, k) { k.column(0, 0, 1, k.ri(3, 7), 'kelp'); if (r() < .6) k.column(k.ri(1, 2), 1, 1, k.ri(2, 5), 'kelp'); } },
  pumpkins: { build(set, over, r, k) { set(0, 1, 0, 'pumpkin'); if (r() < .6) set(2, 1, k.ri(-1, 1), 'pumpkin'); if (r() < .25) set(-1, 1, 2, 'jack_lantern'); set(1, 1, 0, 'leaves'); } }, haystack: { build(set, over, r, k) { k.box(0, 1, 0, 1, 1, 1, 'hay'); set(0, 2, 0, 'hay'); } },
  giant_flower: { variants: 6, build(set, over, r, k, v) { const h = k.ri(5, 8), P = ['pink_sand', 'hay', 'blue_ice', 'terracotta_red', 'cotton_white', 'moss'][v]; k.column(0, 0, 1, h, 'bamboo'); set(1, 3, 0, 'leaves'); set(-1, 4, 0, 'leaves'); set(0, h + 1, 0, 'hay'); for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, 1], [1, -1], [-1, -1]]) set(x, h + 1, z, P); } },
  basalt_columns: { build(set, over, r, k) { for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (r() < .75) k.column(x, z, 1, k.ri(1, 7), 'basalt'); } },
};

// ---- landmarks: only the goblin camp now (structures.js)
export const LANDMARKS = {};
export const SPECIAL = { water: '#water' };

Object.assign(TREES, FLORA); Object.assign(LANDMARKS, STRUCTURES);

/**
 * features(defs, packOf) -> get(name): the variants of a feature, built the first time it is asked for:
 *   [{name, list: Int32Array [x, y, z, packed]..., at: Map(key -> packed), radius, top, low, cols}]   key = x + 64 + (z + 64) * 128 + (y + 40) * 16384
 * A name ending in '~' is the same thing under snow: a snow layer on top of every column.
 */
export function features(defs, packOf) {
  const out = new Map();
  return full => {
    let list0 = out.get(full); if (list0) return list0; const snowy = full.endsWith('~'), name = snowy ? full.slice(0, -1) : full, d = defs[name]; if (!d) throw new Error('no feature ' + name); out.set(full, list0 = []);
    for (let v = 0, n = d.variants || 4; v < n; v++) {
      let s = 7; for (const ch of name) s = Math.imul(s, 31) + ch.charCodeAt(0) | 0; s = (Math.imul(s ^ v * 7919, 2654435761) >>> 0) % 2147483646 + 1;
      const r = () => (s = s * 16807 % 2147483647) / 2147483647; r(); r();
      const vox = new Map(), put = (x, y, z, id, st) => vox.set(`${RD(x)},${RD(y)},${RD(z)}`, [RD(x), RD(y), RD(z), id === null ? null : packOf(id, st)]);
      const set = (x, y, z, id, st) => { if (!vox.has(`${RD(x)},${RD(y)},${RD(z)}`)) put(x, y, z, id, st); }, k = kit(set, put, r);
      d.build(set, put, r, k, v);
      if (snowy) { const tops = new Map(); for (const [x, y, z, p] of vox.values()) if (p !== null) { const q = x + ',' + z, t = tops.get(q); if (!t || y > t[1]) tops.set(q, [x, y, z, p]); } const SN = packOf('snow_layer', 1) & 4095; for (const [x, y, z, p] of tops.values()) if (y > 0 && (p & 4095) !== SN && packOf.holds(p & 4095) && r() < .92) put(x, y + 1, z, 'snow_layer', r() < .3 ? 2 : 1); }
      const list = []; let rad = 0, top = 0, low = 0; for (const [x, y, z, p] of vox.values()) { if (p === null) continue; list.push(x, y, z, p); rad = Math.max(rad, Math.abs(x), Math.abs(z)); top = Math.max(top, y); low = Math.min(low, y); }
      const V = { name, list: Int32Array.from(list), radius: rad, top, low, down: !!d.down }; let at = null, cols = null;
      Object.defineProperty(V, 'at', { get() { if (!at) { at = new Map(); for (let i = 0; i < list.length; i += 4) at.set(list[i] + 64 + (list[i + 2] + 64) * 128 + (list[i + 1] + 40) * 16384, list[i + 3]); } return at; } });
      Object.defineProperty(V, 'cols', { get() { if (!cols) { cols = new Map(); for (let i = 0; i < list.length; i += 4) { const key = list[i] + 64 + (list[i + 2] + 64) * 128, y = list[i + 1], id = list[i + 3] & 4095, c = cols.get(key); if (!c) cols.set(key, [y, y, id, id]); else { if (y < c[0]) { c[0] = y; c[3] = id; } if (y > c[1]) { c[1] = y; c[2] = id; } } } } return cols; } });
      list0.push(V);
    }
    return list0;
  };
}
