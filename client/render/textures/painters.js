import { paintYellow } from './yellow.js';
import { paintMore } from './painters2.js';

// Procedural 16x16 block textures: clean, soft and vibrant. Rules: big smooth shapes instead of single random pixels,
// 3-4 tones per material that sit close together (light from the top-left), one or two deliberate details per tile, and
// every tile repeats without a visible seam. Colours come from (or between) the Resurrect 64 palette (Kerrie Lake).
// paintTiles(names) -> { [name]: Array(256) of CSS colours }. A tile without a painter is drawn magenta.
const hx = n => '#' + n.toString(16).padStart(6, '0');
const mix = (a, b, t) => { let o = 0; for (const s of [16, 8, 0]) { const p = parseInt(a.slice(1), 16) >> s & 255, q = parseInt(b.slice(1), 16) >> s & 255; o |= Math.round(p + (q - p) * t) << s; } return hx(o); };

export function paintTiles(names) {
  const buf = {}, W = v => ((v % 16) + 16) % 16;
  const put = (t, x, y, col) => { buf[t][W(y) * 16 + W(x)] = col; }, get = (t, x, y) => buf[t][W(y) * 16 + W(x)];
  const each = (t, fn) => { buf[t] = buf[t] || Array(256).fill(null); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const c = fn(x, y); if (c !== undefined) buf[t][y * 16 + x] = c; } };
  /** smooth tiling noise 0..1: `n` lattice cells across the tile */
  const field = (n, seed) => {
    const h = (i, j) => { let v = Math.imul(((i % n) + n) % n + 1, 374761393) ^ Math.imul(((j % n) + n) % n + 1, 668265263) ^ Math.imul(seed, 2246822519); v = Math.imul(v ^ v >>> 13, 1274126177); return ((v ^ v >>> 16) >>> 0) / 4294967296; };
    return (x, y) => { const u = (x + .5) / 16 * n, v = (y + .5) / 16 * n, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
  };
  /** soft blobs: a smooth field cut into the tones of a ramp (equal shares), so patches are rounded, never speckled */
  const blobs = (n, seed, ramp) => { const f = field(n, seed), all = []; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) all.push(f(x, y)); const s = [...all].sort((a, b) => a - b); return (x, y) => ramp[Math.min(ramp.length - 1, Math.floor(s.indexOf(all[y * 16 + x]) / 256 * ramp.length))]; };
  /** rounded cells (pebbles, clods): seeds -> edge / lit / body / shaded colour */
  const cells = (seeds, tones, gap, flat = 1) => (x, y) => {
    const d = seeds.map(([sx, sy], i) => { let dx = x + .5 - sx, dy = (y + .5 - sy) * flat; if (dx > 8) dx -= 16; if (dx < -8) dx += 16; if (dy > 8 * flat) dy -= 16 * flat; if (dy < -8 * flat) dy += 16 * flat; return [Math.hypot(dx, dy), dx, dy, i]; }).sort((a, b) => a[0] - b[0]);
    const [r, dx, dy, i] = d[0], edge = d[1][0] - r, T = tones[i % tones.length]; if (edge < gap) return T[0]; const l = -(dx + dy); return l > 2.1 ? T[3] : l < -2.6 ? T[1] : T[2];
  };

  // grass: a soft lawn in two close greens with a few bright blade tufts
  const G = { dark: '#35a35c', mid: '#4dbb5f', base: '#5cc862', light: '#7ad667', tip: '#a4e36c' };
  each('grass_top', blobs(4, 11, [G.mid, G.base, G.base, mix(G.base, G.light, .45)]));
  for (const [x, y] of [[2, 3], [9, 1], [13, 6], [5, 8], [11, 11], [1, 13], [7, 14]]) { put('grass_top', x, y, G.tip); put('grass_top', x, y + 1, G.light); put('grass_top', x + 1, y + 1, G.light); put('grass_top', x + 1, y + 2, G.mid); }
  // dirt: rounded clods with soft seams and three pebbles
  const D = [['#8c5040', '#99593f', '#a7684b', '#b47755'], ['#8c5040', '#9d5e44', '#ad6e50', '#b97c5a']];
  each('dirt', cells([[3, 3], [9.5, 2], [14.5, 6], [6, 8], [12, 10.5], [2, 12], [8, 14]], D, .95));
  for (const [x, y] of [[5, 4], [13, 13], [10, 7]]) { put('dirt', x, y, '#d9b08c'); put('dirt', x + 1, y, '#c39474'); }
  // grass side: long blades hang far down over the dirt, so a hillside of steps still reads as one green slope
  buf.grass_side = buf.dirt.slice();
  const drip = [11, 13, 14, 12, 10, 11, 13, 15, 14, 12, 10, 11, 13, 14, 12, 10];
  for (let x = 0; x < 16; x++) { const h = drip[x]; for (let y = 0; y < h; y++) put('grass_side', x, y, y === 0 ? G.tip : y === 1 ? G.light : y > h - 3 ? G.mid : (x * 5 + (y >> 2) * 7) % 6 === 0 ? G.light : (x * 3 + (y >> 2) * 5) % 7 === 0 ? G.mid : G.base); if (h < 16) put('grass_side', x, h, '#6d3a35'); }
  // log: long soft ridges, bark lit from the left, two knots
  const B = ['#5c3038', '#7a4538', '#95593f', '#ab6e4a'];
  each('wood_side', (x, y) => { const u = W(x + Math.round(Math.sin(y * Math.PI / 8) * .8)) % 5; return W(x) === 15 && u === 0 ? B[1] : [B[0], B[3], B[2], B[2], B[1]][u]; });
  for (const [x, y] of [[6, 4], [12, 11]]) { for (const [i, j, c] of [[0, -1, 3], [-1, 0, 3], [0, 0, 0], [1, 0, 1], [0, 1, 1], [1, -1, 2], [-1, 1, 2]]) put('wood_side', x + i, y + j, B[c]); }
  // log end: calm growth rings in a bark rim
  each('wood_top', (x, y) => { const ax = Math.abs(x - 7.5), ay = Math.abs(y - 7.5), m = Math.max(ax, ay), d = .55 * m + .45 * Math.hypot(ax, ay); return m > 7 ? B[0] : m > 6 ? B[2] : d < 1.3 ? '#c98a55' : Math.floor(d * .62) % 2 ? '#e0a86c' : '#edbd80'; });
  // iron: one smooth plate with a bevel, a diagonal sheen and four rivets
  each('iron', (x, y) => { const e = Math.min(x, y), f = Math.min(15 - x, 15 - y); return e === 0 ? '#ffffff' : f === 0 ? '#8e9cb0' : e === 1 ? '#e8f0f2' : f === 1 ? '#aab8c6' : [6, 7, 8, 13].includes((x + y) % 16) ? '#dbe6ea' : '#cbd8e0'; });
  for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) { put('iron', x, y, '#f7fbfc'); put('iron', x + 1, y + 1, '#93a1b5'); }
  // water: smooth bands of blue with a few bright, curved crests
  each('water', (x, y) => { const w = Math.sin((x + Math.sin(y * Math.PI / 8) * 3) * Math.PI / 8) + Math.sin(y * Math.PI / 4 + x * Math.PI / 8); return w > .9 ? '#56b4f2' : w > -.6 ? '#46a2ec' : '#3d92e2'; });
  for (const [x, y, n] of [[2, 3, 5], [10, 7, 4], [4, 12, 5]]) for (let i = 0; i < n; i++) put('water', x + i, y - (i > 0 && i < n - 1 ? 1 : 0), '#9fe0ff');
  // leaves: overlapping round clumps, each lit from the top-left; the gaps between them are see-through
  buf.leaves = Array(256).fill(null);
  const L = ['#22895f', '#2a9c66', '#37b169', '#52c46b', '#7ad66c'];
  for (const [cx, cy, r] of [[3, 2, 3.1], [11, 1, 3.2], [7, 6, 3.3], [15, 7, 3.1], [2, 10, 3.2], [10, 11, 3.4], [6, 14.5, 2.9], [14.5, 14, 2.8]])
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.hypot(x, y + .2); if (d > r) continue; const l = -(x * .7 + y) / r; put('leaves', Math.floor(cx + x), Math.floor(cy + y), d > r - .75 && l < .1 ? L[0] : l > .74 ? L[4] : l > .2 ? L[3] : l > -.45 ? L[2] : L[1]); }
  // tall grass: a fan of clean tapering blades, rooted in the green of the lawn and brighter towards the tips: meadows look soft
  buf.tall_grass = Array(256).fill(null);
  for (const [x0, len, lean] of [[2, 8, -1.2], [4, 13, -.8], [7, 15, .3], [9, 11, -.5], [11, 14, 1.1], [13, 9, 1.5], [6, 9, .8]])
    for (let j = 0; j < len; j++) { const f = j / len, x = Math.round(x0 + lean * f * f * 2.4), y = 15 - j; if (x < 0 || x > 15) break; const c = f > .85 ? '#e2f7a0' : f > .6 ? '#c0f088' : f > .3 ? '#9de57c' : '#7ddb74'; put('tall_grass', x, y, c); if (f < .45 && x < 15 && !get('tall_grass', x + 1, y)) put('tall_grass', x + 1, y, f > .22 ? '#8adf78' : '#74d670'); }
  // ice: clear pale blue, two wide sheens
  each('ice', (x, y) => { const k = W(x + y); return k === 3 || k === 4 || k === 5 ? '#d3f4ff' : k === 7 ? '#c2ecff' : k > 10 && k < 13 ? '#96d3fb' : '#a9defd'; });
  for (const [x, y] of [[2, 1], [9, 10]]) { put('ice', x, y, '#ffffff'); put('ice', x + 1, y, '#ffffff'); put('ice', x, y + 1, '#ffffff'); }
  // sand: smooth ripples
  each('sand', (x, y) => { const w = W(y * 1 + Math.round(Math.sin(x * Math.PI / 8) * 1.4)) % 8; return w === 0 ? '#fbe6a6' : w === 1 ? '#f7dc98' : w === 4 ? '#e9c680' : w === 5 ? '#efcf8a' : '#f3d690'; });
  // stone: large rounded slabs, cool grey-violet, soft seams
  const S = [['#757c97', '#828aa3', '#8d95ac', '#99a1b7'], ['#757c97', '#868ea7', '#929ab1', '#9da5ba']];
  each('stone', cells([[4, 3], [12.5, 2.5], [8.5, 8], [1, 9.5], [14, 11], [6, 14]], S, .8, 1.25));
  // snow: soft drifts
  each('snow', blobs(3, 5, ['#dcebfb', '#eaf4fd', '#f5fafe', '#ffffff']));
  // beam: planed timber, clean edge, long straight grain
  each('beam', (x, y) => { const e = x === 0 || x === 15 || y === 0 || y === 15; return e ? '#9e5a42' : x === 1 || y === 1 ? '#f2c088' : x === 14 || y === 14 ? '#c98a5a' : x === 5 || (x === 10 && (y < 6 || y > 9)) ? '#d29762' : '#e2ab72'; });
  // wheel: iron tyre, wooden rim, six spokes, hub
  each('wheel_face', (x, y) => { const dx = x - 7.5, dy = y - 7.5, r = Math.hypot(dx, dy), spoke = Math.abs(Math.sin(Math.atan2(dy, dx) * 3)) * r < 2.2; return r > 7.7 ? '#3e2a3c' : r > 6.6 ? '#7f8ba6' : r > 6.0 ? '#a8b4c8' : r > 4.7 ? '#cd8250' : r < 1.5 ? '#f9c22b' : r < 2.6 ? '#9e4539' : spoke ? '#e2a066' : '#4c2f3c'; });
  // balloon cloth: wide coral and cream panels, soft folds, stitched seams
  each('balloon', (x, y) => { const p = x % 8, red = x < 8, k = p === 0 ? 0 : p < 3 ? 3 : p < 6 ? 2 : 1; return red ? ['#b33850', '#e0494f', '#f0605a', '#fb7d6c'][k] : ['#dcb48e', '#f5dcb8', '#fdebcb', '#fff7e2'][k]; });
  // water wheel (its icon; the block itself is a model, client/render/models/rotors.js), shaft, generator: copper coils behind an iron frame, a socket for the axle at every end
  each('water_wheel', (x, y) => { const dx = x - 7.5, dy = y - 7.5, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx), s = Math.abs(Math.sin(a * 4)) * r; return r > 8.2 ? null : r > 6.4 ? (Math.abs(Math.sin(a * 4 + Math.PI / 2)) > .62 ? '#c88a5a' : null) : r > 5.2 ? '#8a5a44' : r < 1.6 ? '#f7fbfc' : r < 2.5 ? '#6c7398' : s < 1.3 ? '#e2ab72' : null; });
  { const icon = (n, r, hub, spokes) => each(n, (x, y) => { const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx), t = Math.cos(a * (n === 'cog' ? 8 : 12)); return d > r + 2 ? null : d > r ? (t > 0 ? '#e2ab72' : null) : d < hub ? (d < 1.2 ? '#f7fbfc' : '#8b93b8') : spokes && d < r - 2 ? (Math.abs(Math.sin(a * 2)) * d < 1.5 ? '#cf9362' : null) : x + y < 14 ? '#a86e4c' : '#8a5a44'; }); icon('cog', 4.9, 2.4, false); icon('large_cog', 6.2, 1.9, true); }
  // gearboxes (icons too), as one stands in front of a new one: a solid box, one cog looks at us, the other one lies on the side next to it: right (flat) or on top (vertical)
  { const box = (n, at) => each(n, (X, Y) => { const [x, y] = at(X, Y), t = x - 13, w = Math.abs(y - 7.5); if (t >= 0) return w > 6 ? null : t === 2 ? (w < 1 ? '#cf9362' : null) : w < 2 ? '#8b93b8' : (y + 1) % 3 ? (t ? '#cf9362' : '#f2c088') : t ? null : '#6e4236';   // the other cog, from its side
      const dx = x - 6, dy = y - 7.5, r = Math.hypot(dx, dy), k = Math.cos(Math.atan2(dy, dx) * 8); if (r < 1) return '#f7fbfc'; if (r < 2.1) return '#8b93b8'; if (r < 3.7) return '#e2ab72'; if (r < 5.1 && k > .1) return '#f2c088'; if (y < 1 || y > 14) return null;
      const a = Math.min(x, 12 - x), b = Math.min(y - 1, 14 - y); return a < 2 && b < 2 ? '#8b93b8' : Math.min(a, b) < 1 ? '#4c2f3c' : '#6e4236'; }); box('gearbox', (x, y) => [x, y]); box('vertical_gearbox', (x, y) => [15 - y, x]); }
  // belt: dark leather, stitched along both edges. Hand crank (icon): a foot, an arm, a handle
  each('belt', (x, y) => { const e = Math.min(y, 15 - y); return e === 0 ? '#3a2a30' : e === 2 && x % 4 < 2 ? '#a8745a' : (x * 7 + y * 5) % 23 === 0 ? '#6a4a44' : (x + (y >> 2) * 3) % 8 < 4 ? '#553c3c' : '#4d3638'; });
  each('hand_crank', (x, y) => { const a = (x0, x1, y0, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1; return a(1, 8, 13, 14) ? (y === 13 ? '#8a5a44' : '#6e4236') : a(2, 7, 12, 12) ? '#8b93b8' : a(4, 5, 7, 11) ? (x === 4 ? '#e2ab72' : '#b87a50') : a(3, 6, 5, 7) && !a(7, 12, 5, 7) ? '#aab8c6' : a(7, 13, 5, 6) ? (y === 5 ? '#f2c088' : '#cf9362') : a(11, 13, 7, 7) ? '#8b93b8' : a(11, 13, 0, 4) ? (x === 11 ? '#8a5a44' : x === 12 ? '#a86e4c' : '#6e4236') : null; });
  // windmill (icon): the end that stands, seen from the front, the turned sides behind it
  each('windmill', (x, y) => { const X = x - 7.5, Y = y - 7.5, e = Math.max(Math.abs(X), Math.abs(Y)), r = Math.hypot(X, Y), c = .966, s = .259, t = Math.max(Math.abs(X * c + Y * s), Math.abs(Y * c - X * s)); if (r < 1.2) return '#e2ab72'; if (r < 2.6) return '#8b93b8'; if (e < 5.6) return e > 4.4 ? (Math.min(Math.abs(X), Math.abs(Y)) > 4.4 ? '#aab8c6' : '#4c2f3c') : (y % 3 ? '#8a5a44' : '#6e4236'); return t < 7.7 ? (t > 6.7 ? '#a86e4c' : '#f2c088') : null; });
  // lever, button (icons). Electric lamp: glass in an iron frame, with a filament that is dark or glows
  each('lever', (x, y) => { if (y >= 12 && y <= 14 && x >= 2 && x <= 13) return y === 12 ? '#8a5a44' : '#6e4236'; if (y >= 10 && y < 12 && x >= 5 && x <= 10) return '#8b93b8'; const t = 10 - y, X = x - (7.5 + t * .55); return t > 0 && t < 5 && Math.abs(X) < 1 ? '#aab8c6' : t >= 5 && t < 9 && Math.abs(X) < 1.6 ? (X < 0 ? '#e0594a' : '#b03a34') : null; });
  each('button', (x, y) => { const e = Math.max(Math.abs(x - 7.5) - 6, Math.abs(y - 7.5) - 5); if (e > 0) return null; if (e > -1.1) return '#6e4236'; if (e > -2.1) return '#8b93b8'; return y < 6 ? '#ef7c66' : y > 9 ? '#a83630' : '#d84c40'; });
  const bulb = (x, y, on) => { const e = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), r = Math.hypot(x - 7.5, y - 7.5); if (e > 6.6) return Math.min(Math.abs(x - 7.5), Math.abs(y - 7.5)) > 5.6 ? '#aab8c6' : '#6b7391'; const w = Math.abs(y - 7.5 - (x % 4 < 2 ? 1 : -1)) < .8 && Math.abs(x - 7.5) < 4; return on ? w ? '#ffffff' : r < 3.4 ? '#fff3b8' : r < 5.6 ? '#ffd873' : '#f2b04a' : w ? '#9a6a54' : r < 5.2 ? (x + y < 11 ? '#59607c' : '#464c68') : '#3b4059'; };
  each('electric_lamp', (x, y) => bulb(x, y, false)); each('electric_lamp_on', (x, y) => bulb(x, y, true));
  each('shaft', (x, y) => y === 1 || y === 14 ? '#8b93b8' : y === 0 || y === 15 ? '#6c7398' : ['#e2ab72', '#cf9362', '#d89f69', '#b87a50'][(x + (y >> 3)) & 3]);
  each('generator_side', (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y); if (e === 0) return x === 0 || y === 0 ? '#8b93b8' : '#3b3f5c'; if (e === 1) return '#575d82'; return e === 2 ? '#33364f' : y % 3 === 2 ? '#7a3f34' : y % 3 === 0 ? '#ffb070' : (x + y) % 5 === 0 ? '#e08a50' : '#cd6f42'; });
  each('generator_end', (x, y) => { const e = Math.min(x, y, 15 - x, 15 - y), r = Math.hypot(x - 7.5, y - 7.5); if (e === 0) return x === 0 || y === 0 ? '#8b93b8' : '#3b3f5c'; return r < 2 ? '#22243a' : r < 3.2 ? '#fbd05c' : r < 4.4 ? '#8b93b8' : r < 5.6 ? '#cd6f42' : '#575d82'; });
  // piston: a dark steel box with a brass rim and bolts, a plate of planks bound in iron, a steel rod; the sticky one wears slime
  each('piston_body', (x, y) => { const e = Math.min(x, y), f = Math.min(15 - x, 15 - y); return e === 0 ? '#8b93b8' : f === 0 ? '#3b3f5c' : e === 1 ? '#6c7398' : f === 1 ? '#474c6c' : x === 7 || x === 8 ? (y % 4 === 0 ? '#474c6c' : '#626990') : '#575d82'; });
  for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) { put('piston_body', x, y, '#fbd05c'); put('piston_body', x + 1, y + 1, '#33364f'); }
  each('piston_plate', (x, y) => y % 4 === 0 ? '#f2c088' : y % 4 === 3 ? '#b87a50' : (x + (y >> 2) * 5) % 9 === 4 ? '#cf9362' : '#e2ab72');
  each('piston_front', (x, y) => { const r = Math.min(x, y, 15 - x, 15 - y); return r === 0 ? '#aab8c6' : r === 1 ? '#7d8aa3' : y % 4 === 1 ? '#b87a50' : y % 4 === 2 ? '#f2c088' : '#e2ab72'; });
  for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]]) put('piston_front', x, y, '#f7fbfc');
  buf.piston_front_sticky = buf.piston_front.slice(); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) { const d = Math.hypot(x - 7.5, y - 7.5) + (Math.sin(Math.atan2(y - 7.5, x - 7.5) * 5) * .9); if (d < 5.6) put('piston_front_sticky', x, y, d < 2 ? '#a4e36c' : x + y < 13 ? '#8fdc6a' : d > 4.6 ? '#3f9e52' : '#5cc862'); }
  each('piston_arm', (x, y) => x === 0 || y === 0 ? '#ffffff' : ['#dbe6ea', '#c3d0da', '#aab8c6', '#93a1b5'][(x + y) >> 1 & 3]);
  // burner: a dark brass-banded brazier; the top is a grate over glowing coals
  each('burner_side', (x, y) => { const band = y < 3 || y > 12; return band ? (y === 0 || y === 13 ? '#fbd05c' : y === 2 || y === 15 ? '#c07a24' : x % 5 === 2 ? '#fff0a0' : '#eea62e') : y === 3 ? '#38304a' : x === 0 || x === 15 ? '#453c5c' : x > 2 && x < 6 ? '#6a6288' : '#574e74'; });
  for (let y = 6; y < 11; y++) for (let x = 6; x < 10; x++) put('burner_side', x, y, y === 6 ? '#38304a' : y > 8 ? '#ffb03a' : '#f56a2c');
  each('burner_top', (x, y) => { const rim = Math.min(x, y, 15 - x, 15 - y); if (rim === 0) return '#fbd05c'; if (rim === 1) return '#c07a24'; if (x % 4 === 3 || y % 4 === 3) return '#4a4062'; const d = Math.hypot(x - 7.5, y - 7.5); return d < 3.4 ? '#fff08a' : d < 5.6 ? '#ffb03a' : '#f56a2c'; });

  paintMore({ each, put, get, buf, blobs, cells, field, mix, W });
  paintYellow(each);

  const T = {}; for (const n of names) T[n] = buf[n] || Array(256).fill('#ff00ff');   // iron_ore: Atlas draws it over the stone tile (oreOverlay)
  return T;
}

/** iron ore: a few faceted peach-copper nuggets over a stone tile, on a 2D canvas context at (ox, 0) */
export function oreOverlay(g, ox) {
  const N = ['.dd.', 'dlmd', 'dmmk', '.kk.'], C = { d: '#a85a4a', l: '#ffd9b0', m: '#f0a070', k: '#8a4444' };
  for (const [x, y] of [[2, 2], [9, 1], [6, 7], [12, 8], [2, 11], [9, 12]]) N.forEach((r, j) => [...r].forEach((c, i) => { if (C[c]) { g.fillStyle = C[c]; g.fillRect(ox + ((x + i) & 15), (y + j) & 15, 1, 1); } }));
}
