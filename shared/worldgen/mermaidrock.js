// Mermaid rocks: flat stones a little way off the shore, in the sea and in big lakes (rust/src/terrain.rs, make_rock, finds the place). Coordinates are blocks from the middle, y 0 = the topmost layer of water; what stands
// in the water goes down to the bottom by itself ("down"). Mermaids sit on the edges of what is one block over the water: they look for such edges in the world (vanilla/mermaids/server.js), so any rock like this will do.
const KINDS = [
  // [x, z, half long, half wide, top]   top 1 = to sit on, 0 = washed over, 2 and more = behind them
  [[0, 0, 3.6, 2.4, 1], [-1.6, -1.4, 1.5, 1.2, 3], [5.6, 2.4, 1.6, 1.3, 1], [3.4, 1.4, 2.2, 1.4, 0], [-5, 3, 1.4, 1.1, 0]],
  [[-2.4, 0, 2.6, 2.6, 1], [3.6, -1, 2.3, 1.9, 1], [.7, -3.2, 1.6, 1.2, 4], [.6, -.4, 2.6, 1.8, 0], [4.4, 4.4, 1.2, 1.2, 0]],
  [[0, 1, 4.4, 1.9, 1], [-3.6, -1.6, 1.4, 1.4, 2], [3.2, -2, 1.5, 1.2, 3], [0, -1, 3.6, 2.4, 0], [6.2, 2.6, 1.1, 1.3, 1]],
];
export const mermaid_rock = { down: true, variants: 12, build(set, over, r, k, v) {
  const plan = KINDS[v % 3], turn = v >> 2, H = new Map(), put = (x, z, h) => { const q = x + ',' + z; if (!H.has(q) || H.get(q)[2] < h) H.set(q, [x, z, h]); }, spin = (x, z) => { for (let q = turn; q > 0; q--) [x, z] = [-z, x]; return [x + 0, z + 0]; };
  for (const [cx, cz, a, b, top] of plan) for (let x = Math.floor(cx - a - 1); x <= cx + a + 1; x++) for (let z = Math.floor(cz - b - 1); z <= cz + b + 1; z++) { const d = Math.hypot((x - cx) / a, (z - cz) / b) + (r() - .5) * .18; if (d < 1) put(...spin(x, z), top > 1 ? Math.max(1, Math.round(top - d * 1.6)) : top); else if (d < 1.45 && top > 0) put(...spin(x, z), r() < .3 ? 0 : -1 - Math.floor(r() * 2)); }
  const at = (x, z) => H.get(x + ',' + z)?.[2] ?? -9, coral = ['coral_pink', 'coral_yellow', 'coral_blue'];
  for (const [x, z, h] of H.values()) for (let y = Math.min(h, -1); y <= h; y++) {
    const edge = Math.min(at(x + 1, z), at(x - 1, z), at(x, z + 1), at(x, z - 1)) < y, n = r(); let b = y >= 1 ? n < .3 ? 'cobblestone' : 'limestone' : y === 0 ? 'mossy_stone' : 'stone'; if (y === h && y >= 1) b = n < .16 ? 'moss' : n < .24 && h === 1 ? 'star_sand' : n < .3 ? 'mossy_stone' : 'limestone'; else if (y <= 0 && edge && n < .22) b = coral[Math.floor(r() * 3)]; over(x, y, z, b);
  }
  for (const [x, z, h] of H.values()) if (h === 1 && r() < .08) set(x, 2, z, r() < .6 ? 'coral_fan' : 'seagrass');
  // seaweed round about, up to just under the surface
  for (let i = 0; i < 26; i++) { const a = r() * 6.283, d = 4 + r() * 5, x = Math.round(Math.cos(a) * d), z = Math.round(Math.sin(a) * d); if (at(x, z) === -9 && Math.max(Math.abs(x), Math.abs(z)) <= 9) over(x, -1 - Math.floor(r() * 2), z, 'kelp'); }
} };
