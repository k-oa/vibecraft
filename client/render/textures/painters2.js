// The biome blocks' tiles (painters.js paints the first set and calls this with its tools). Most are recipes: one painter
// per family (grass, bark, rings, leaves, planks, stone...) and a small palette per kind, so everything stays one style.
// Plants are drawn as sprites: one character = one pixel, '.' = see-through.
export function paintMore({ each, put, get, buf, blobs, cells, field, mix, W }) {
  const lite = (c, t = .3) => mix(c, '#fff6dc', t), dark = (c, t = .25) => mix(c, '#3a2a58', t);
  const copy = (to, from) => { buf[to] = buf[from].slice(); };

  // ---- grasses: a soft two-tone lawn with a few bright tufts, and the same colours hanging over the soil
  const drip = [11, 13, 14, 12, 10, 11, 13, 15, 14, 12, 10, 11, 13, 14, 12, 10];
  const grass = (n, base, tip, soil = 'dirt', tufts = [[2, 3], [9, 1], [13, 6], [5, 8], [11, 11], [1, 13], [7, 14]], seed = 11) => {
    const mid = dark(base, .10), light = mix(base, tip, .5);
    each(n + '_top', blobs(4, seed, [mid, base, base, mix(base, tip, .22)]));
    for (const [x, y] of tufts) { put(n + '_top', x, y, tip); put(n + '_top', x, y + 1, light); put(n + '_top', x + 1, y + 1, light); }
    copy(n + '_side', soil); for (let x = 0; x < 16; x++) { const h = drip[(x + seed) % 16]; for (let y = 0; y < h; y++) put(n + '_side', x, y, y === 0 ? tip : y === 1 ? light : y > h - 3 ? mid : (x * 5 + (y >> 2) * 7) % 6 === 0 ? mix(base, light, .6) : base); put(n + '_side', x, h, dark(get(n + '_side', x, h) || base, .35)); }
  };
  // chocolate first: frosting drips over it
  each('chocolate', (x, y) => { const a = x % 8, b = y % 8; return a === 0 || b === 0 ? '#5a2f35' : a === 1 || b === 1 ? '#a4604f' : a === 7 || b === 7 ? '#6e3b3c' : '#87493f'; });
  grass('savanna_grass', '#d9b04c', '#f6da7a', 'dirt', undefined, 5); grass('jungle_grass', '#2fae52', '#7be05a', 'dirt', undefined, 7); grass('swamp_grass', '#7d9450', '#a8b864', 'dirt', undefined, 9);
  grass('autumn_grass', '#e0913c', '#ffc65c', 'dirt', undefined, 13); grass('podzol', '#8a6a3c', '#b8904e', 'dirt', [[3, 4], [10, 2], [12, 10], [5, 12]], 17); grass('mycelium', '#a07ab8', '#d6b0e4', 'dirt', [[2, 5], [8, 2], [13, 9], [5, 11]], 19);
  grass('glow_grass', '#1f8f8a', '#6ff5d0', 'dirt', undefined, 21); grass('arcane_grass', '#9560d8', '#d8a8ff', 'dirt', undefined, 23); grass('star_grass', '#34408f', '#a8c0ff', 'dirt', [[2, 3], [9, 1], [13, 6], [6, 9], [11, 13]], 25);
  grass('frosting', '#ff9ccc', '#ffd6ea', 'chocolate', [[3, 5], [12, 2], [8, 11]], 27); for (const [x, y, c] of [[2, 9, '#fff08a'], [3, 9, '#fff08a'], [9, 3, '#8fd3ff'], [9, 4, '#8fd3ff'], [13, 12, '#ffffff'], [14, 12, '#ffffff'], [6, 14, '#91db69'], [5, 1, '#a884f3'], [5, 2, '#a884f3']]) put('frosting_top', x, y, c);
  grass('cloud_grass', '#d6f2ee', '#ffffff', 'dirt', [[3, 4], [11, 2], [7, 10], [14, 12]], 29); grass('sketch_grass', '#f4f0e6', '#ffffff', 'dirt', [], 31);
  each('sketch_stone', (x, y) => (x + y * 2) % 16 === 0 || (x * 2 - y + 32) % 23 === 0 ? '#c4beb2' : '#eae5d9'); copy('sketch_grass_side', 'sketch_stone'); for (let x = 0; x < 16; x++) { const h = drip[x] - 2; for (let y = 0; y < h; y++) put('sketch_grass_side', x, y, '#fbf8f0'); put('sketch_grass_side', x, h, '#4a4656'); } for (const [x, y] of [[3, 3], [4, 2], [5, 3], [10, 9], [11, 8], [12, 9], [7, 13], [8, 12]]) put('sketch_grass_top', x, y, '#8a8494');
  each('moss_top', blobs(5, 33, ['#5f9f3e', '#74b446', '#86c44e', '#9ad45c']));

  // ---- soils and sands
  const ripple = (n, a, b, c, d) => each(n, (x, y) => { const w = W(y + Math.round(Math.sin(x * Math.PI / 8) * 1.4)) % 8; return w === 0 ? a : w === 1 ? b : w === 4 ? d : w === 5 ? c : mix(b, c, .5); });
  ripple('red_sand', '#f0a068', '#e8935a', '#d8804a', '#cc7442'); ripple('pink_sand', '#ffe0e4', '#ffd0d8', '#f8bcc8', '#f0aebc'); ripple('star_sand', '#6a78c8', '#5a68b8', '#4c58a4', '#444e96'); for (const [x, y] of [[3, 2], [11, 6], [6, 11], [14, 13]]) put('star_sand', x, y, '#e8f0ff');
  each('mud', blobs(3, 41, ['#5a4038', '#664a3e', '#705244', '#7a5b4a'])); each('clay', blobs(3, 43, ['#9aa8bc', '#a5b3c6', '#afbdce', '#bac7d6'])); each('ash', blobs(4, 47, ['#4e4656', '#585062', '#625a6e', '#6c6478']));
  const G = [['#6e6a78', '#827e8c', '#94909e', '#a6a2b0'], ['#6e6a78', '#8c7c78', '#a08e86', '#b4a298'], ['#6e6a78', '#7a8698', '#8e9aac', '#a2aebe']]; each('gravel', cells([[2, 2], [7, 1.5], [12, 3], [4.5, 6.5], [10, 7], [15, 8], [2, 11], [7, 12], [12.5, 12.5]], G, .7));

  // ---- stones
  const layer = (n, tones) => each(n, (x, y) => { const w = Math.round(Math.sin(x * Math.PI / 8) * .8), k = W(y + w); return tones[[0, 1, 1, 2, 2, 1, 1, 0, 0, 1, 2, 2, 1, 1, 0, 0][k]]; });
  layer('sandstone', ['#dcb878', '#e8c88a', '#f2d69c']); layer('terracotta_red', ['#b8503e', '#c45a46', '#ce6650']); layer('terracotta_orange', ['#d27a42', '#de884c', '#e89658']); layer('terracotta_yellow', ['#dca648', '#e8b454', '#f2c264']); layer('terracotta_white', ['#e4cdb8', '#eedac6', '#f6e6d4']); layer('terracotta_brown', ['#7c4a42', '#88544a', '#945e52']);
  each('basalt', (x, y) => { const k = x % 5; return k === 0 ? '#38324a' : k === 1 ? '#625c78' : k === 4 ? '#463f5a' : y % 8 === 7 ? '#463f5a' : '#524b68'; });
  const veins = (n, base, a, v, seed) => { const f = field(3, seed), g = field(4, seed + 5); each(n, (x, y) => { const k = Math.abs(f(x, y) - .5); return k < .035 ? v : k < .09 ? mix(base, v, .4) : g(x, y) > .55 ? a : base; }); };
  veins('marble', '#eef0f8', '#f8f9fd', '#c2c8dc', 51); veins('black_marble', '#2e2c42', '#38364e', '#6a688c', 53);
  const S1 = [['#757c97', '#828aa3', '#8d95ac', '#99a1b7']], M1 = [['#4f7a4a', '#5f9450', '#74aa58', '#8cc066'], ['#757c97', '#828aa3', '#8d95ac', '#99a1b7'], ['#5a7a58', '#6e9460', '#80a66c', '#94b87a']];
  each('mossy_stone', cells([[4, 3], [12.5, 2.5], [8.5, 8], [1, 9.5], [14, 11], [6, 14]], M1, .8, 1.25)); each('cobblestone', cells([[3, 3], [9, 2], [14, 5], [6, 8], [12, 10], [2, 11], [8, 14]], [['#5a6078', '#7c849c', '#8f97ae', '#a8b0c4'], ['#5a6078', '#737b94', '#858da6', '#9ea6bc']], 1.25)); void S1;
  const brick = (n, w, h, tones, gap) => each(n, (x, y) => { const r = Math.floor(y / h), xx = W(x + (r & 1 ? w >> 1 : 0)), u = xx % w, v = y % h, t = tones[(Math.floor(xx / w) + r * 2) % tones.length]; return u === 0 || v === h - 1 ? gap : v === 0 ? lite(t, .25) : u === w - 1 || v === h - 2 ? dark(t, .14) : t; });
  brick('stone_bricks', 8, 8, ['#949cb2', '#8c94ab'], '#646b86'); brick('bricks', 8, 4, ['#c8604e', '#b85446', '#d06c58'], '#e4c8b4');
  each('bone', (x, y) => y === 0 || y === 15 ? '#d8ccae' : x % 8 === 0 ? '#d8ccae' : x % 8 === 1 ? '#fffaf0' : x % 8 > 5 ? '#e6dcc4' : '#f4ecd8');
  { const f = field(4, 61); each('magma', (x, y) => { const k = Math.abs(f(x, y) - .5); return k < .05 ? '#fff08a' : k < .10 ? '#ffb03a' : k < .16 ? '#f5602c' : k < .22 ? '#8a3038' : '#42283c'; }); }
  each('blue_ice', (x, y) => { const k = W(x + y); return k === 2 || k === 3 ? '#a8e4ff' : k === 9 ? '#8cd2fb' : k > 10 && k < 13 ? '#62b2ee' : '#74c2f6'; });
  const gem = (n, d, m, l, h) => each(n, (x, y) => { const u = W(x + Math.floor(y / 2)) % 8, v = W(y - Math.floor(x / 4)) % 8; return u === 0 ? h : u < 3 ? l : u < 6 ? (v === 0 ? l : m) : d; });
  gem('crystal_violet', '#7a4ad0', '#9a6cf0', '#c4a0ff', '#f4e8ff'); gem('crystal_aqua', '#1a94b8', '#30c4dc', '#80ecf4', '#eaffff'); gem('crystal_rose', '#d0407c', '#f0689c', '#ffa0c4', '#ffeaf4');

  // ---- woods: bark, rings, planks, leaves
  const BARK = (n, b, style) => each(n + '_side', (x, y) => {
    if (style === 'birch') { const k = (y * 5 + (x >> 3) * 7) % 16; return (k === 2 && x % 8 > 1 && x % 8 < 6) || (k === 9 && x % 8 > 3 && x % 8 < 7) ? '#5a5466' : x % 8 === 0 ? b[1] : x % 8 === 1 ? '#ffffff' : b[3]; }
    if (style === 'stripes') { const k = W(x + y) % 8; return k < 3 ? '#f04f64' : k === 3 ? '#c8364e' : k === 7 ? '#ffd9e0' : '#fff6f4'; }
    if (style === 'rings') { const k = y % 5; return k === 0 ? b[0] : k === 1 ? b[3] : k === 4 ? b[1] : b[2]; }
    const u = W(x + Math.round(Math.sin(y * Math.PI / 8 + n.length) * .8)) % 5; return [b[0], b[3], b[2], b[2], b[1]][u];
  });
  const RING = (n, b, a, c) => each(n + '_top', (x, y) => { const ax = Math.abs(x - 7.5), ay = Math.abs(y - 7.5), m = Math.max(ax, ay), d = .55 * m + .45 * Math.hypot(ax, ay); return m > 7 ? b[0] : m > 6 ? b[2] : d < 1.3 ? dark(a, .2) : Math.floor(d * .62) % 2 ? a : c; });
  const PLANK = (n, c) => each(n + '_planks', (x, y) => { const r = y >> 2, v = y % 4, j = (r * 6 + 3) % 16; return v === 3 ? dark(c, .28) : x === j ? dark(c, .24) : v === 0 ? lite(c, .28) : (x + r * 5) % 11 === 4 && v === 2 ? dark(c, .10) : c; });
  // leaves: every kind has its own clumps, with real gaps between them (a third of the tile is see-through)
  const CLUMPS = {
    round: [[3, 2, 2.7], [11, 1, 2.8], [7, 6, 2.8], [15, 7, 2.6], [2, 10, 2.8], [10, 11, 2.9], [6, 15, 2.4], [14.5, 14, 2.2]],
    small: [[2, 1, 1.9], [7, 2, 2], [12, 1, 1.9], [4.5, 5, 2], [10, 5.5, 2.1], [15, 5, 1.9], [1.5, 8.5, 2], [7, 9, 2.1], [12.5, 9.5, 2], [4, 12.5, 2], [9.5, 13, 2.1], [15, 13, 1.9]],
    big: [[4, 3, 3.6], [12, 5, 3.6], [3, 11, 3.4], [11, 13, 3.6]],
  };
  const LEAF = (n, L, kind = 'round') => {
    buf[n] = Array(256).fill(null); const tone = l => l > .74 ? L[4] : l > .2 ? L[3] : l > -.45 ? L[2] : L[1];
    if (kind === 'needles') { for (let k = 0; k < 11; k++) { const x = (k * 7) % 16, y = (k * 5 + 1) % 16; for (let i = 0; i < 6; i++) { put(n, x + (i >> 1), y + i, i < 2 ? L[4] : i < 4 ? L[2] : L[1]); if (i % 2 === 0) { put(n, x - 1 + (i >> 1), y + i, L[1]); put(n, x + 1 + (i >> 1), y + i, L[3]); } } } return; }
    if (kind === 'fronds') { for (let k = 0; k < 6; k++) { const y = (k * 5) % 16, d = k & 1 ? 1 : -1; for (let i = 0; i < 9; i++) { const x = k * 6 + i * d, yy = y + (i * i >> 4); put(n, x, yy, L[4]); put(n, x, yy + 1, L[2]); if (i % 2) { put(n, x, yy + 2, L[1]); put(n, x, yy - 1, L[3]); } } } return; }
    if (kind === 'star') { for (const [x, y, r] of [[3, 3, 3], [11, 2, 2], [8, 8, 3], [15, 9, 2], [3, 12, 2], [12, 14, 3]]) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const m = Math.abs(i) + Math.abs(j); if (m <= r || (Math.abs(i) === Math.abs(j) && Math.abs(i) < r)) put(n, x + i, y + j, m === 0 ? L[1] : i + j < 0 ? L[4] : i + j === 0 ? L[3] : L[2]); } return; }
    if (kind === 'drops') { for (let x = 0; x < 16; x += 2) { const o = (x * 5) % 16; for (let y = 0; y < 16; y++) if ((y + o) % 8 < 5) { put(n, x, y, (y + o) % 8 === 0 ? L[1] : (y + o) % 8 < 3 ? L[2] : L[4]); if ((y + o) % 8 > 1) put(n, x + 1, y, L[3]); } } return; }
    for (const [cx, cy, r] of CLUMPS[kind]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.hypot(x, y + .2); if (d > r) continue; const l = -(x * .7 + y) / r; put(n, Math.floor(cx + x), Math.floor(cy + y), d > r - .75 && l < .1 ? L[0] : tone(l)); }
  };
  const LEAF_KIND = { birch: 'small', spruce: 'needles', jungle: 'big', acacia: 'small', darkoak: 'big', cherry: 'small', maple: 'star', palm: 'fronds', redwood: 'needles', auric: 'round', lumen: 'drops', candy: 'round' };
  const ramp = (a, z) => [a, mix(a, z, .25), mix(a, z, .48), mix(a, z, .74), z];
  for (const [n, b, ring, plank, leaf, style] of [
    ['birch', ['#8a8494', '#cfcad4', '#e4e0e4', '#f2eef0'], ['#ecd2a4', '#f6e2bc'], '#ecd09c', ramp('#5a9a3e', '#b4e060'), 'birch'], ['spruce', ['#3e2a38', '#54383e', '#6a4844', '#7c564c'], ['#a87c54', '#ba8c60'], '#93684a', ramp('#1d6a5a', '#4fae78')],
    ['jungle', ['#5e4a34', '#7a6040', '#92754c', '#a6875a'], ['#c89464', '#d8a674'], '#c48c5e', ramp('#1c8a3e', '#64d84e')], ['acacia', ['#665e66', '#7d7278', '#918488', '#a49698'], ['#e0804c', '#ee925c'], '#e0804e', ramp('#5e8e34', '#b0cc4e')],
    ['darkoak', ['#2e2230', '#402e38', '#523c42', '#62494a'], ['#6e4a3c', '#7e5846'], '#6a4638', ramp('#1c5a3e', '#3f9456')], ['cherry', ['#4e2e44', '#6a3e54', '#84505f', '#98606c'], ['#f0a8a8', '#f8c0bc'], '#f2b0b0', ramp('#e8709c', '#ffd0e0')],
    ['maple', ['#54404a', '#6c5458', '#866a68', '#9a7c76'], ['#d89a68', '#e6ac7c'], '#d08a58', ramp('#b8303c', '#ff6e4a')], ['palm', ['#7a5a3e', '#98724c', '#b48a5c', '#c89e6c'], ['#e4b878', '#f0c88c'], '#e2b474', ramp('#2a9a50', '#a0e05a'), 'rings'],
    ['redwood', ['#5e2a30', '#7e3a38', '#9e4a3e', '#b45a48'], ['#c86a54', '#da7e64'], '#b85a48', ramp('#205a44', '#4c9660')], ['auric', ['#b8a482', '#d8c6a0', '#eee0bc', '#fbf2d8'], ['#f4dc9c', '#fff0c0'], '#f2dca4', ramp('#d89428', '#ffec8a')],
    ['lumen', ['#1c3a5a', '#22506e', '#2a6a84', '#40a0a8'], ['#50c8c0', '#90f0dc'], '#3c9aa4', ramp('#1488a8', '#9affe4')], ['candy', ['#c8364e', '#f04f64', '#ffd9e0', '#fff6f4'], ['#fff6f4', '#f04f64'], '#ffb0cc', ramp('#c07ae8', '#f8dcff'), 'stripes'],
  ]) { BARK(n, b, style); RING(n, b, ring[0], ring[1]); PLANK(n, plank); LEAF(n + '_leaves', leaf, LEAF_KIND[n]); }
  PLANK('oak', '#dca468'); LEAF('maple_orange', ramp('#d86a24', '#ffc04c'), 'star'); LEAF('maple_yellow', ramp('#d89a20', '#ffe874'), 'star');

  // ---- soft and cute blocks
  const puffy = (n, c) => each(n, cells([[3, 3], [10, 2], [14.5, 7.5], [6.5, 8.5], [1.5, 12], [11, 12.5]], [[dark(c, .10), dark(c, .05), c, lite(c, .5)]], .7));
  puffy('cotton_white', '#f4f6fc'); puffy('cotton_pink', '#ffb8d8'); puffy('cotton_blue', '#b0dcff');
  const spots = (n, c, s, list) => { each(n, (x, y) => y > 13 ? dark(c, .12) : c); for (const [x, y, r] of list) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.hypot(i, j) <= r + .3) put(n, x + i, y + j, i + j < 0 ? s : dark(s, .08)); };
  spots('mushroom_red', '#e83e4c', '#fff6ea', [[4, 4, 2], [12, 3, 1], [10, 10, 2], [3, 12, 1]]); spots('mushroom_brown', '#b07a58', '#cc9a74', [[4, 5, 1], [11, 3, 2], [8, 11, 2], [14, 12, 1]]); spots('glowcap', '#2a7ad8', '#a4f4ff', [[4, 4, 2], [12, 3, 1], [10, 10, 2], [3, 12, 1]]);
  each('mushroom_stem', (x) => x % 6 === 0 ? '#dccab4' : x % 6 === 1 ? '#fff8ea' : '#f0e2cc');
  each('slime', (x, y) => { const m = Math.min(x, y, 15 - x, 15 - y); return m === 0 ? '#3f9e44' : m === 1 ? '#6cc85a' : m > 3 && m < 7 && (x < 7 && y < 7) ? '#d0ffa4' : '#8ee46a'; });
  for (const [n, c] of [['red', '#f0505a'], ['blue', '#4b8ff0'], ['yellow', '#ffd04a'], ['green', '#54c86a']]) each('toy_' + n, (x, y) => { const m = Math.min(x, y, 15 - x, 15 - y), d = Math.hypot(x - 7.5, y - 7.5); return x === 0 || y === 0 ? lite(c, .45) : m === 0 ? dark(c, .3) : d < 3.2 ? (x + y < 14 ? lite(c, .4) : lite(c, .2)) : d < 4.3 ? dark(c, .16) : c; });
  for (const [n, c] of [['red', '#f05a7c'], ['mint', '#5ce0b0']]) { each('gumdrop_' + n, (x, y) => mix(lite(c, .3), dark(c, .1), y / 15)); for (const [x, y] of [[2, 2], [7, 4], [12, 1], [4, 8], [10, 9], [14, 6], [1, 13], [7, 13], [13, 13]]) { put('gumdrop_' + n, x, y, '#ffffff'); put('gumdrop_' + n, x + 1, y + 1, lite(c, .7)); } }
  each('glitch', (x, y) => { const b = (y * 7 + (y >> 2) * 5) % 16, k = W(x + b) >> 2; return y % 4 === 3 ? '#120820' : k === 0 ? '#30e1b9' : k === 1 ? '#f0308c' : k === 2 ? '#2a1248' : '#5a28a0'; });
  each('pumpkin_side', (x, y) => { const k = x % 5; return k === 0 ? '#c8601c' : k === 1 ? '#ffae4a' : k === 4 ? '#e07a24' : y > 13 ? '#e07a24' : '#f79634'; }); each('pumpkin_top', (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5), a = Math.abs(Math.sin(Math.atan2(y - 7.5, x - 7.5) * 4)); return d < 1.8 ? '#5f9f3e' : d < 2.8 ? '#3f7a34' : a < .22 ? '#d06a20' : '#f79634'; });
  copy('pumpkin_face', 'pumpkin_side'); ['..aa......aa....', '.aaaa....aaaa...', '.aaaaa..aaaaa...', '................', '................', '.a..a..a..a..a..', '.aaaaaaaaaaaaa..', '..aaa.aaa.aaa...', '...aaaaaaaaa....'].forEach((r, j) => [...r].forEach((c, i) => { if (c === 'a') put('pumpkin_face', i + 1, j + 3, j % 4 ? '#ffe05a' : '#fff3a0'); }));
  each('hay_side', (x, y) => y === 4 || y === 11 ? '#c8504a' : (x * 3 + (y >> 1) * 5) % 7 === 0 ? '#c89830' : (x + y * 2) % 5 === 0 ? '#ffe486' : '#ecc458'); each('hay_top', (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5); return Math.floor(d) % 3 === 0 ? '#c89830' : '#ecc458'; });
  each('cactus_side', (x, y) => { const k = x % 4; return k === 0 ? '#1f7a50' : k === 2 && y % 5 === (x >> 2) * 2 % 5 ? '#fff6d8' : k === 1 ? '#5cd074' : '#38ac60'; }); each('cactus_top', (x, y) => Math.min(x, y, 15 - x, 15 - y) < 6 ? '#38ac60' : '#7ee07e');
  each('bamboo', (x, y) => y % 6 === 0 ? '#5f8f34' : y % 6 === 1 ? '#c8ec74' : x % 6 < 2 ? '#b0dc5c' : x % 6 > 4 ? '#7cb044' : '#98cc50');
  each('glass', (x, y) => { const m = Math.min(x, y, 15 - x, 15 - y); return m === 0 ? '#d8f4ff' : (x + y === 8 || x + y === 9) && m > 2 ? '#ffffff' : (x + y === 20) && m > 2 ? '#e8faff' : null; });
  each('paper_lantern', (x, y) => y < 2 || y > 13 ? '#8a3a44' : y % 3 === 0 ? '#f08a4a' : x < 3 || x > 12 ? '#ffb45a' : '#ffe08a'); each('lamp', (x, y) => { const m = Math.min(x, y, 15 - x, 15 - y), d = Math.abs(x - 7.5) + Math.abs(y - 7.5); return m === 0 ? '#c8a04a' : m === 1 ? '#ffe49a' : d < 4 ? '#ffffff' : d < 7 ? '#fff6c8' : '#ffe8a0'; });
  each('tnt_side', (x, y) => y > 4 && y < 11 ? (y === 5 || y === 10 ? '#d8ccc0' : '#fff6ea') : x % 4 === 0 ? '#a82838' : x % 4 === 1 ? '#ff7a6a' : '#e8444c'); ['aaa.a..a.aaa', '.a..aa.a..a.', '.a..a.aa..a.', '.a..a..a..a.'].forEach((r, j) => [...r].forEach((c, i) => { if (c === 'a') put('tnt_side', i + 2, j + 6, '#3a2a44'); }));
  each('tnt_top', (x, y) => { const u = x % 4 - 1.5, v = y % 4 - 1.5, d = Math.hypot(x - 7.5, y - 7.5); return d < 1.5 ? '#3a2a44' : Math.hypot(u, v) < 1.2 ? '#ff7a6a' : Math.hypot(u, v) < 1.9 ? '#e8444c' : '#a82838'; });
  for (const [n, c] of [['pink', '#ff7aac'], ['blue', '#4a90f8'], ['yellow', '#ffcc3c']]) each('coral_' + n, cells([[2, 3], [8, 2], [13, 5], [5, 8], [11, 10], [2, 13], [8, 14]], [[dark(c, .25), c, c, lite(c, .4)]], 1.1));

  // ---- plants
  const g = { d: '#2a8a4e', g: '#4dbb5f', l: '#8fe070', r: '#e8364a', R: '#ff7a6a', y: '#ffd23c', Y: '#fff29a', b: '#3f78f0', B: '#8cc0ff', p: '#ff7ab4', P: '#ffc4de', v: '#8a5ae0', V: '#c8a4ff', w: '#ffffff', W: '#dfe6f8', o: '#f08a2c', n: '#8a5a40', N: '#c49060', k: '#3a2a44', c: '#40d8e0', C: '#d4ffff', m: '#c84a8a' };
  const sprite = (n, rows, extra = {}) => { const C = { ...g, ...extra }; buf[n] = Array(256).fill(null); const top = 16 - rows.length; rows.forEach((r, j) => { const off = Math.floor((16 - r.length) / 2); [...r].forEach((ch, i) => { if (C[ch]) put(n, off + i, top + j, C[ch]); }); }); };
  sprite('poppy', ['..rRr...', '.rRRrr..', '.rrkrr..', '..rrr...', '...g....', '...g..l.', '.l.g.g..', '..gg....', '...g....']); sprite('dandelion', ['..yYy...', '.yYYyy..', '.yyyyo..', '..yyo...', '...g....', '.l.g....', '..gg.l..', '...gg...']);
  sprite('cornflower', ['.b.Bb.b..', '..bBBb...', '.bBvBb...', '..bbb....', '...g.....', '...g.l...', '.l.gg....', '..gg.....', '...g.....']); sprite('tulip', ['.p.P.p..', '.pPPpp..', '.ppPpp..', '..ppp...', '...g....', 'd..g..l.', 'dg.g.g..', '.dggg...', '..ggd...']);
  sprite('lavender', ['.V....V..', '.vV.V.vV.', '.Vv.vV.v.', '.vV.Vv.V.', '.vv.vV.v.', '..g..v.g.', '..g.vg.g.', '..g..g.g.', '...g.gg..', '...ggg...', '....g....']); sprite('daisy', ['..w.w...', '.wWwWw..', '..wYyw..', '.wWwWw..', '..w.w...', '...g....', '.l.g....', '..gg.l..', '...gg...']);
  sprite('sunflower', ['..yYyYy..', '.yYnnnYy.', '.YnNNnnY.', '.ynNnnny.', '.YynnnyY.', '..yYyYy..', '....g....', '....g.l..', '.l..gg...', '..g.g....', '...gg.l..', '....gg...', '....g....', '....g....']); sprite('rose', ['..rR...r..', '.rRrr.rRr.', '.grrg.grg.', 'grRgdgggr.', 'gggdrRgrRg', '.gdgrrggrg', 'g.gggdggg.', '..dggdgd..', '...ggdg...']);
  sprite('fern', ['.....l......', '..l..g..l...', '...g.g.g..l.', '.l..ggg.g...', '..gg.g.g..l.', 'l...ggggg...', '.gg..g...gl.', '...ggdgg....', 'gg..gdg..gg.', '..gggdggg...', '....dd......']); sprite('dead_bush', ['.n.....n...', '..n.N.n..n.', '...n.nn.n..', 'n...nN.n...', '.nn..nn....', '...n.n.nn..', '....nNn....', '.....n.....'], {});
  sprite('red_mushroom', ['..rRrr..', '.rwRrwr.', 'rRrrrrrr', '.Wwwwww.', '...wW...', '...wW...', '...wW...']); sprite('brown_mushroom', ['..NNn...', '.NNnnnn.', 'nnnnnnnn', '...wW...', '...wW...', '...wW...']); sprite('glow_mushroom', ['..cCc....', '.cCccc...', 'cccccbb..', '..CW..cC.', '..CW.cccb', '..CW..CW.', '..CWW.CW.', '...CW.CW.']);
  sprite('crystal_shard', ['....V.....', '...Vv.....', '...Vv...V.', '..VVvv.Vv.', '..Vvvv.Vv.', 'V.Vwvv.Vvv', 'Vv.VwvvVwv', 'Vvv.VvvVvv', '.Vvv.vvvv.']); sprite('lollipop', ['..prPw....', '.rwprPp...', 'pPrwwprw..', 'wprPpwpr..', '.pwrprw...', '..rpwp....', '....W.....', '....w.....', '....W.....', '....w.....', '....W.....', '....w.....']);
  sprite('star_flower', ['....w....', '...wCw...', '.wwCYCww.', '...CCC...', '..wC.Cw..', '..w.b.w..', '....b....', '.B..b....', '..b.b.B..', '...bbb...', '....b....']); sprite('reeds', ['.n.....n...', '.n..n..n...', '.n..n..n.l.', '.l..n..g.l.', '.g..n..g.g.', '.g.lg..g.g.', '.g.gg.lg.g.', '.g.gg.gg.g.', '.ggdg.gdgg.', '..gdggdgg..', '..gdgdgg...', '...gdgd....', '...gdgd....', '...ddgd....'], { n: '#8a5a40' });
  sprite('wheat', ['.y..Y..y..Y.', '.Y..y..Y..y.', 'yYy.yYy.yYy.', '.y..yy..y.y.', '.o..oY..oyYy', '.o.o.y.o..o.', '.o.o.o.o..o.', '..oo.oo..o..', '..oo.oo.oo..', '..o..oo.o...', '..o..o..o...', '..o..o..o...']); sprite('strawberry', ['...ll.......', '.lggggl..l..', 'lgdggwggll..', 'ggrRgdggrRg.', '.gRrgggdrrg.', 'gdrrgdggggd.', '.ggggdgrRg..', '..ddggdrrd..']);
  sprite('heart_flower', ['.pp.pp...', 'pPPpPpp..', 'pPpppmp..', '.ppppm...', '..ppm....', '...g.....', '.l.g.pp..', '..gg.pp..', '...g.g...', '...gg....', '...g.....']); sprite('ember_flower', ['...Y.....', '..oYo..Y.', '.oYyo.oo.', '.royr.ro.', '..rr..n..', '...n..n..', '.k.n.n...', '..kknn...', '...nn....']);
  sprite('sprout', ['..W....W..', '.WwW..WwW.', '.wwww.www.', '..Ww...w..', '...c...c..', '...c..c...', '.C..cc..C.', '..c.cc.c..', '...cccc...']); sprite('dry_grass', ['..Y....Y...', '..y..Y.y..Y', 'Y.y..y.y..y', 'y..y.y.y.y.', '.y.y.yy..y.', '.o.y.y.y.o.', '..oo.oyo.o.', '..oo.oo.o..', '...ooooo...'], { y: '#e0b850', o: '#b8903c' });
  sprite('sketch_flower', ['..kkk....', '.kwwwk...', 'kwwkwwk..', '.kwwwk...', '..kkk....', '...k.....', '.k.k..k..', '..kk.k...', '...kk....']);
  sprite('seagrass', ['..l....l....', '..g..l.g..l.', 'l.g..g.g..g.', 'g..g.g..g.g.', 'g..g.g..g.g.', '.g.g..g.gg..', '.g.dg.g.gd..', '.dg.dgd.gd..', '..gddgdggd..', '..dgddgdg...'], { g: '#2fa878', d: '#1f8068', l: '#7ae8a0' }); sprite('kelp', Array.from({ length: 16 }, (_, i) => ['..gl.d..', '.ggld...', '...dd.g.', '...dlgg.'][i % 4]), { g: '#3fa060', d: '#2a7a50', l: '#90d870' });
  sprite('coral_fan', ['..p...P..p..', '.pP.p.p.pP..', '..p.P.pp.p.p', 'p.pp.pp.pp.P', 'Pp.p.pppp.p.', '.pppppmpppp.', '...ppmmpp...', '....pmmp....', '.....mm.....']);

  // ---- caves, storms, old Japan
  buf.cobweb = Array(256).fill(null); { const w = '#e8ecf8', t = '#b8c0d8'; for (let i = 0; i < 16; i++) { put('cobweb', i, i, w); put('cobweb', i, 15 - i, w); put('cobweb', i, 8, t); put('cobweb', 8, i, t); } for (const r of [3, 6]) for (let a = 0; a < 40; a++) { const q = a / 40 * 6.283, k = r - Math.abs(Math.sin(q * 4)) * .9; put('cobweb', Math.round(7.7 + Math.cos(q) * k), Math.round(7.7 + Math.sin(q) * k), r === 3 ? w : t); } }
  each('silk', (x, y) => { const k = W(x + y * 2) % 8, j = W(x * 2 - y + 32) % 11; return k === 0 ? '#b8c0d8' : j === 0 ? '#ffffff' : k === 1 ? '#f6f8ff' : '#dfe4f2'; });
  each('spider_egg', (x, y) => { const d = Math.hypot(x - 7.5, y - 8), e = Math.hypot(x - 5.5, y - 5.5); return d > 8.2 ? '#4e3a5c' : d > 7 ? '#8fae5a' : e < 2 ? '#ffffff' : (x * 3 + y * 5) % 13 === 0 ? '#6e8a46' : d < 4 ? '#e8f0b0' : '#c4d88a'; });
  each('lodestone', (x, y) => { const m = Math.min(x, y, 15 - x, 15 - y), u = Math.abs(x - 7.5) + Math.abs(y - 7.5); return m === 0 ? '#38324a' : m === 1 ? '#6d6a88' : u < 3 ? '#c8a4ff' : u < 5 ? '#8a5ae0' : (x + y) % 5 === 0 ? '#5e5a78' : '#4c4864'; });
  ripple('quicksand', '#d0a860', '#c49a54', '#b48a48', '#a47c40'); for (const [x, y] of [[3, 3], [11, 6], [6, 12]]) { put('quicksand', x, y, '#8a6638'); put('quicksand', x + 1, y, '#8a6638'); put('quicksand', x, y - 1, '#e0bc78'); }
  buf.vine = Array(256).fill(null); buf.glow_vine = Array(256).fill(null); for (const n of ['vine', 'glow_vine']) for (const [x0, ph] of [[4, 0], [8, 2.2], [12, 4.1]]) for (let y = 0; y < 16; y++) { const x = Math.round(x0 + Math.sin(y * Math.PI / 8 + ph) * 1.2); put(n, x, y, '#2a8a4e'); if ((y + x0) % 4 === 0) { put(n, x + 1, y, '#5cc860'); put(n, x + 2, y, '#8fe070'); put(n, x + 1, y + 1, '#3ea854'); } if ((y + x0) % 4 === 2) { put(n, x - 1, y, '#5cc860'); put(n, x - 2, y, '#8fe070'); } if (n === 'glow_vine' && (y * 3 + x0) % 11 === 0) { put(n, x, y, '#fff6c8'); put(n, x + 1, y, '#ffd04a'); put(n, x, y + 1, '#ffb03a'); put(n, x + 1, y + 1, '#f08a2c'); } }
  each('glow_moss', blobs(5, 71, ['#2f9e62', '#48c274', '#74e08a', '#c4ffb0']));
  each('dripstone', (x, y) => { const k = W(x + Math.round(Math.sin(y * Math.PI / 8) * .9)) % 5; return ['#7a5a52', '#9a7464', '#b48c74', '#a88068', '#8c6858'][k]; });
  { const f = field(4, 73); each('amber', (x, y) => { const v = f(x, y); return Math.min(x, y) === 0 ? '#ffe08a' : v > .66 ? '#fff0b0' : v > .5 ? '#ffc84a' : v > .33 ? '#f79a2c' : '#d8701c'; }); for (const [x, y] of [[9, 7], [10, 7], [11, 8], [8, 8], [10, 9], [12, 7], [9, 10]]) put('amber', x, y, '#6a3a20'); }
  each('fossil', (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5), a = Math.atan2(y - 7.5, x - 7.5), sp = (d - a * .9 + 20) % 3.2; return d < 6.4 && sp < 1.3 ? '#f4ecd8' : d < 6.4 && sp < 1.9 ? '#cbbf9f' : (x * 5 + y * 3) % 17 === 0 ? '#6e6a78' : '#8a8494'; });
  gem('storm_crystal', '#b8902c', '#f0c840', '#ffee90', '#ffffff'); grass('thunder_grass', '#5a7a4a', '#c8d84a', 'dirt', undefined, 33);
  LEAF('lush_leaves', ramp('#1f8a4a', '#8fe070'), 'round'); for (const [x, y] of [[4, 4], [12, 2], [9, 11], [2, 12]]) for (const [i, j, c] of [[0, 0, '#ffe08a'], [1, 0, '#ff7ac0'], [-1, 0, '#ff7ac0'], [0, 1, '#e8509c'], [0, -1, '#ffb0dc']]) put('lush_leaves', x + i, y + j, c);
  sprite('giant_fern', ['.l....l....l....', 'lgl..lgl..lgl.l.', '.lgl.lgl.lgl.lgl', 'l.lgl.g.lgl.lgl.', 'gl.lglg.gl.lgl.l', '.gl.lgg.g.lgl.lg', '..ggl.gg.lgl.gg.', 'l..ggl.gggl.gg..', 'ggl.gglgdg.ggl.l', '..ggl.gdgggg..lg', '....gggdggl.lgg.', '.lgg..gdg..ggg..', 'lg..gggdgggg....', '.....gddg.......', '......dd........', '......dd........']);
  each('roof_tile', (x, y) => { const r = y >> 2, xx = W(x + (r & 1) * 4) % 8, v = y % 4; return v === 3 ? '#2a3a5c' : xx === 0 ? '#34486e' : xx === 7 ? '#3c5480' : v === 0 ? '#7a9ad0' : xx < 3 ? '#5c7cb4' : '#4a6698'; });
  each('shoji', (x, y) => x % 8 === 0 || y % 8 === 0 || x === 15 || y === 15 ? '#6a4638' : (x + y) % 9 === 0 ? '#fff6dc' : '#f6ead0'); each('gold_block', (x, y) => { const m = Math.min(x, y, 15 - x, 15 - y); return x === 0 || y === 0 ? '#fff6b0' : m === 0 ? '#c8862c' : (x + y) % 11 === 4 ? '#fff0a0' : x + y < 15 ? '#ffd23c' : '#f4b82c'; });
  { const f = field(3, 79); each('obsidian', (x, y) => { const v = f(x, y); return v > .72 ? '#6a4ab0' : v > .58 ? '#38285e' : v > .3 ? '#261c42' : '#1c1432'; }); }
  sprite('frost_flower', ['....w.....', '..w.C.w...', '...CCC....', '.wCCwCCw..', '...CCC....', '..w.C.w...', '....w.....', '....B.....', '.C..B..C..', '..B.B.B...', '...BBB....']); sprite('chili', ['...ggg...', '..glllg..', '.gl.g.lg.', '.g.rgr.g.', '.r.Rgr.r.', '.R.rgR.R.', '.r..gr.r.', '.r..g..r.', '....g....', '..l.g....', '...gg....']); sprite('mint', ['....l....', '..l.g.l..', '.gll.llg.', '...lgl...', '.l..g..l.', 'gllCgCllg', '..l.g.l..', '.C.lgl.C.', '.gll.llg.', '....g....', '....g....']);
  sprite('bone_pile', ['..........', '..N..N....', '..W..Wn.W.', '.wWWWWw.w.', '.WkWkWWww.', '.wWWWw.wwW', 'W.WWW.ww.w', 'wwwwwwwWWw', '.WwwWwww..'], { N: '#cbbf9f', n: '#cbbf9f', w: '#f4ecd8', W: '#d8ccae' }); sprite('grave', ['...dDDd...', '..dDDDDd..', '.dDDkDDDd.', '.dDkkkDDd.', '.dDDkDDDd.', '.dDDkDDDd.', '.dDDDDDDd.', '.dDDDDDDd.', '.dDDDDDDd.', '.dDDDDDDd.', 'gdDDDDDDdg', 'lgdDDDDdgl'], { D: '#99a1b7', d: '#6e7690' });
}
