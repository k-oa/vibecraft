// Procedural 16x16 block textures (Project 2's painters, unchanged): soft clustered shapes, 3-5 tone ramps, light from
// the top-left, dark seams between shapes. paintTiles(names) -> { [name]: Array(256) of CSS colours }.
// A tile without a painter here is drawn magenta so a missing texture is obvious.
export function paintTiles(names) {
  const T = {}, idx = n => n;
  let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, ri = n => rnd() * n | 0;
  const buf = {};
  const put = (t, x, y, col) => { buf[t][((y % 16 + 16) % 16) * 16 + ((x % 16 + 16) % 16)] = col; };
  const get = (t, x, y) => buf[t][((y % 16 + 16) % 16) * 16 + ((x % 16 + 16) % 16)];
  const fill = (t, col) => { buf[t] = Array(256).fill(col); };
  const wrapD = (a, b) => { const d = Math.abs(a - b) % 16; return Math.min(d, 16 - d); };

  // dirt: rounded clods (tiling Voronoi cells) with dark seams, lit top-left, a few pebbles
  seed = 11; fill('dirt', '#86573a');
  const seeds = [...Array(9)].map(() => [rnd() * 16, rnd() * 16]);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = seeds.map(([sx, sy]) => [Math.hypot(wrapD(x + .5, sx), wrapD(y + .5, sy)), sx, sy]).sort((a, b) => a[0] - b[0]);
    const [d1, sx, sy] = d[0], edge = d[1][0] - d1;
    let dx = x + .5 - sx, dy = y + .5 - sy; if (dx > 8) dx -= 16; if (dx < -8) dx += 16; if (dy > 8) dy -= 16; if (dy < -8) dy += 16;
    const lit = -(dx + dy) / Math.max(1, d1 * 2);
    put('dirt', x, y, edge < .9 ? '#5c3a22' : lit > .35 ? '#a06c42' : lit < -.4 ? '#704529' : '#86573a');
  }
  for (let k = 0; k < 4; k++) { const x = ri(16), y = ri(16); put('dirt', x, y, '#a89482'); put('dirt', x + 1, y, '#8d7a69'); }

  // grass top: leaf tufts, each a small lit-to-shadow diagonal cluster on a two-tone base
  seed = 23; fill('grass_top', '#5fa33a');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x * 7 + y * 13 + ri(5)) % 9 < 3) put('grass_top', x, y, '#549634');
  for (let k = 0; k < 22; k++) {
    const x = ri(16), y = ri(16);
    put('grass_top', x, y, '#8fcb52'); put('grass_top', x + 1, y, '#76b844'); put('grass_top', x, y + 1, '#76b844'); put('grass_top', x + 1, y + 1, '#4e8c30'); put('grass_top', x + 2, y + 1, '#447d2b');
  }
  // grass side: dirt below, grass cap with uneven drips and a dark lip under each drip
  buf.grass_side = buf.dirt.slice(); seed = 31;
  for (let x = 0; x < 16; x++) {
    const len = 2 + [0, 1, 1, 2, 3, 1, 0, 2, 4, 1, 1, 3, 0, 2, 1, 2][x];
    for (let y = 0; y < len; y++) put('grass_side', x, y, y === 0 ? '#8fcb52' : y === 1 ? '#6fb042' : (y + x) % 3 ? '#5fa33a' : '#549634');
    put('grass_side', x, len, '#3f7428');
  }
  // log side (bark): wavy vertical grooves, each ridge lit on the left
  seed = 41; fill('wood_side', '#74502d');
  const grooves = [1, 5, 10, 13], off = [...Array(16)].map((_, y) => Math.round(Math.sin(y * .7) * .6 + Math.sin(y * 1.9 + 1) * .5));
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const gx = grooves.map(g0 => ((x - g0 - off[y]) % 16 + 16) % 16), d = Math.min(...gx);
    put('wood_side', x, y, d === 0 ? '#3e2716' : d === 1 ? '#916238' : d === 2 ? '#7d5530' : '#674526');
  }
  for (let k = 0; k < 5; k++) { const x = ri(16), y = ri(16); if (get('wood_side', x, y) !== '#3e2716') put('wood_side', x, y, '#5a3c22'); }
  // log top: rounded-square growth rings inside a bark rim
  seed = 53; fill('wood_top', '#b0824a');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const ax = Math.abs(x - 7.5), ay = Math.abs(y - 7.5), d = .65 * Math.max(ax, ay) + .35 * Math.hypot(ax, ay);
    put('wood_top', x, y, Math.max(ax, ay) > 7 ? '#4e331d' : Math.max(ax, ay) > 6 ? '#6e4a2a' : d < 1.2 ? '#9c6d3b' : (d | 0) % 2 ? '#c39558' : '#b0824a');
  }
  for (let k = 0; k < 6; k++) { const x = 2 + ri(12), y = 2 + ri(12); if (get('wood_top', x, y) === '#c39558') put('wood_top', x, y, '#cfa266'); }
  // iron: stacked horizontal sheets (lit top edge, shaded bottom edge), faint brushed streaks
  seed = 59; fill('iron', '#d3d6db');
  for (let band = 0; band < 4; band++) {
    const y0 = band * 4;
    for (let x = 0; x < 16; x++) { put('iron', x, y0, '#f0f2f4'); put('iron', x, y0 + 1, '#e0e3e7'); put('iron', x, y0 + 3, '#a9aeb6'); }
    for (let k = 0; k < 3; k++) { const x = ri(14), y = y0 + 1 + ri(2); put('iron', x, y, '#c6cad0'); put('iron', x + 1, y, '#c6cad0'); put('iron', x + 2, y, '#cdd0d5'); }
  }
  // water: calm surface with soft wave crests
  fill('water', '#3a78d8');
  for (let r = 0; r < 16; r += 4) for (let x = 0; x < 16; x++) {
    const y = r + Math.round(Math.sin((x + r * 1.7) * Math.PI / 8) * 1.2);
    put('water', x, y, '#5d98ec'); if (x % 4 === 1) put('water', x, y, '#86b9f5'); put('water', x, y + 1, '#336cc6');
  }
  // leaves: shaded leaf clusters with see-through gaps (null = transparent texel: blocks.json render "cutout")
  seed = 67; fill('leaves', null);
  for (let k = 0; k < 34; k++) {
    const x = ri(16), y = ri(16);
    put('leaves', x, y, '#5aa43a'); put('leaves', x + 1, y, '#468f31'); put('leaves', x, y + 1, '#468f31'); put('leaves', x + 1, y + 1, '#357828'); put('leaves', x - 1, y + 1, '#357828'); put('leaves', x, y + 2, '#2c6a24');
  }
  for (let k = 0; k < 14; k++) { const x = ri(16), y = ri(16); if (get('leaves', x, y)) put('leaves', x, y, k & 1 ? '#173a14' : '#255c20'); }
  // tall grass: blades from the bottom row, darker at the root, leaning a little; the rest transparent
  seed = 71; fill('tall_grass', null);
  for (let k = 0; k < 11; k++) {
    const x0 = 1 + ri(14), len = 6 + ri(10), lean = (rnd() - .5) * .5;
    for (let j = 0; j < len; j++) {
      const f = j / len, x = Math.round(x0 + lean * j * j / 6), y = 15 - j;
      if (x < 0 || x > 15) break;
      put('tall_grass', x, y, f > .8 ? '#9ad45c' : f > .55 ? '#78bd48' : f > .25 ? '#5fa33a' : '#3f7a28');
      if (j < len * .4 && x + 1 < 16 && k % 3 === 0) put('tall_grass', x + 1, y, '#4e8c30');
    }
  }
  // ice: pale blue with diagonal light streaks and a few darker cracks
  seed = 79; fill('ice', '#a7d3f4');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x + 2 * y) % 11 < 2) put('ice', x, y, '#9bcaf0');
  for (const [x0, y0, n] of [[1, 2, 6], [7, 0, 5], [10, 6, 6], [2, 10, 5], [12, 12, 4]]) for (let i = 0; i < n; i++) put('ice', x0 + i, y0 + i, i === 0 ? '#ffffff' : '#d9efff');
  for (const [x0, y0] of [[5, 13], [13, 3]]) for (let i = 0; i < 3; i++) put('ice', x0 + i, y0 - i, '#7fb1e2');
  // sand / stone / snow: simple fallbacks (the placeholder atlas replaces them)
  seed = 83; fill('sand', '#dcc78f'); for (let k = 0; k < 40; k++) put('sand', ri(16), ri(16), rnd() < .5 ? '#e8d6a2' : '#c9b27a');
  seed = 89; fill('stone', '#7d7d7d'); for (let k = 0; k < 50; k++) put('stone', ri(16), ri(16), rnd() < .5 ? '#8e8e8e' : '#6b6b6b');
  seed = 97; fill('snow', '#f2f6fa'); for (let k = 0; k < 30; k++) put('snow', ri(16), ri(16), rnd() < .5 ? '#ffffff' : '#dfe7ef');
  // beam: a squared timber post, light planed wood with long grain lines and darker chamfered edges
  seed = 103; fill('beam', '#c49a62');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const edge = x === 0 || x === 15 || y === 0 || y === 15, grain = (x * 3 + Math.round(Math.sin(y * .45 + x) * 1.2)) % 5 === 0;
    put('beam', x, y, edge ? '#7a5631' : (x === 1 || y === 1) ? '#d8b27a' : grain ? '#a97f4c' : '#c49a62');
  }
  for (let k = 0; k < 3; k++) { const x = 3 + ri(10), y = 3 + ri(10); put('beam', x, y, '#5e4127'); put('beam', x + 1, y, '#8a643b'); }
  // wheel face: a spoked cart wheel (iron tyre, wooden rim, six spokes, hub) on a dark backing
  seed = 107; fill('wheel_face', '#3b2a1c');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const dx = x - 7.5, dy = y - 7.5, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx), spoke = Math.abs(Math.sin(a * 3)) < .17;
    put('wheel_face', x, y, r > 7.6 ? '#2a1d13' : r > 6.6 ? '#5d6066' : r > 5.4 ? '#9a6a3a' : r < 1.8 ? '#4f3520' : r < 2.6 ? '#b07f48' : spoke ? '#a8773f' : '#3b2a1c');
  }
  // balloon: cream and red cloth panels with seams and a soft sheen
  seed = 109; fill('balloon', '#f2e2c4');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const red = (x >> 2) % 2 === 1, seam = x % 4 === 0;
    put('balloon', x, y, seam ? (red ? '#8c2f24' : '#c9b18c') : red ? (y < 4 ? '#d8574a' : '#c4473b') : (y < 4 ? '#fff3dc' : '#f2e2c4'));
  }
  // burner: a riveted iron brazier; the top is a grate over embers
  seed = 113; fill('burner_side', '#55585e');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const band = y < 2 || y > 13, rivet = (y === 1 || y === 14) && x % 4 === 1;
    put('burner_side', x, y, rivet ? '#c7c9cd' : band ? '#3d3f44' : (x + y) % 7 === 0 ? '#4a4d52' : '#5f6268');
  }
  fill('burner_top', '#2b2b2e');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const rim = x < 1 || x > 14 || y < 1 || y > 14, bar = x % 3 === 1;
    put('burner_top', x, y, rim ? '#3d3f44' : bar ? '#6a6d73' : ri(3) ? '#b8401c' : '#f08a2a');
  }
  // iron ore (new): drawn over the stone tile by oreOverlay(), so it matches whichever stone texture is active
  for (const n of names) T[idx(n)] = buf[n] || Array(256).fill('#ff00ff');
  return T;
}

/** iron ore specks (rust-beige clusters with a dark rim) painted over a stone tile, on a 2D canvas context at (ox,0) */
export function oreOverlay(g, ox) {
  let seed = 101; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, ri = n => rnd() * n | 0;
  for (let k = 0; k < 6; k++) {
    const x = 1 + ri(12), y = 1 + ri(12);
    for (const [dx, dy, c] of [[0, 0, '#d8a77a'], [1, 0, '#c58a5e'], [0, 1, '#b07850'], [1, 1, '#8f5c3a'], [2, 1, '#6b4a3a'], [1, 2, '#6b4a3a'], [-1, 0, '#e9c39a']]) {
      g.fillStyle = c; g.fillRect(ox + ((x + dx) & 15), (y + dy) & 15, 1, 1);
    }
  }
}
