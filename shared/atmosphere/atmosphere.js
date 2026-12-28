// Sky maths shared by the server and clients (no DOM, no three.js): the sun's path, the wind and the cloud map.
// Everything is a pure function of replicated numbers (vanilla/time, vanilla/weather), so every player sees the same sun,
// feels the same wind and glides through the same clouds.

/** Day fraction (0 = noon, .25 = 18:00, .5 = midnight, .75 = 06:00) -> sun angle in turns. The sun slows down near the
 *  horizon and hurries through noon and midnight, so dawn and sunset last about 1.8x longer than a steady sun's. */
export const SUN_LINGER = .45;
export const sunAngle = u => { u = ((u % 1) + 1) % 1; return u + SUN_LINGER * Math.sin(4 * Math.PI * u) / (4 * Math.PI); };

/** Wind at sea level (blocks/s) at weather time t: a breeze that turns and swells over minutes. out = {x, z}. */
export function breeze(t, strength, cfg, out) {
  const dir = cfg.heading + .55 * Math.sin(t * .011) + .35 * Math.sin(t * .0263 + 1.7);
  const v = cfg.speed * strength * (1 + .35 * Math.sin(t * .037 + .6) + .2 * Math.sin(t * .11));
  out.x = Math.cos(dir) * v; out.z = Math.sin(dir) * v;
  return out;
}
/** the wind is stronger higher up: 0.5x at the sea, 1.5x at the clouds */
export const altitudeFactor = (y, sea = 64, top = 200) => .5 + Math.max(0, Math.min(1, (y - sea) / (top - sea)));

// ---- clouds: a tileable map of N x N cells. rank[c] is uniform in 0..1 (histogram-equalised), so "covered when
// rank > 1 - cover" gives exactly that share of the sky; puff[c] makes the tops bumpy.
export const CLOUD = { N: 256, cell: 12, level: 7, levels: 8, base: 204 };
let map = null;
export function cloudMap() {
  if (map) return map;
  const N = CLOUD.N, hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2246822519); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const noise = (x, y, per, s) => {   // value noise with period `per` lattice cells
    const X = Math.floor(x), Y = Math.floor(y), f = x - X, g = y - Y, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), m = i => ((i % per) + per) % per;
    const a = hash(m(X), m(Y), s), b = hash(m(X + 1), m(Y), s), c = hash(m(X), m(Y + 1), s), d = hash(m(X + 1), m(Y + 1), s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const worley = (x, y, per, s) => { let best = 9; const X = Math.floor(x), Y = Math.floor(y), m = i => ((i % per) + per) % per; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = X + i, cy = Y + j, dx = cx + hash(m(cx), m(cy), s) - x, dy = cy + hash(m(cx), m(cy), s + 1) - y; best = Math.min(best, dx * dx + dy * dy); } return Math.max(0, 1 - Math.sqrt(best)); };
  const raw = new Float32Array(N * N), puff = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = y * N + x;
    const big = noise(u * 9, v * 9, 9, 1), blob = worley(u * 19, v * 19, 19, 5), small = worley(u * 44, v * 44, 44, 9);
    raw[i] = big * .62 + blob * .5 + small * .16 + noise(u * 64, v * 64, 64, 3) * .06;
    puff[i] = .55 * small + .45 * blob;
  }
  const order = Array.from(raw.keys()).sort((a, b) => raw[a] - raw[b]), rank = new Float32Array(N * N);
  order.forEach((c, i) => { rank[c] = (i + .5) / (N * N); });
  return map = { rank, puff };
}
/** one cell's cloud: number of levels (0 = clear sky) for a cover of 0..1. The cloud starts `cloudFoot` levels up. */
export function cloudLevels(c, cover) {
  const { rank, puff } = cloudMap(), t = rank[c] - (1 - cover); if (t <= 0) return 0;
  return Math.max(1, Math.min(CLOUD.levels, Math.round(1 + Math.min(1, t / .34) * (CLOUD.levels - 1) * (.35 + .9 * puff[c]))));
}
export function cloudFoot(c, cover) {   // rounded rims and a softly bumpy underside
  const { rank, puff } = cloudMap(); return (rank[c] - (1 - cover) < .035 && cover < .97 ? 1 : 0) + (puff[c] < .27 ? 1 : 0);
}
/** map cell under a world position, given how far the clouds have drifted */
export function cloudCell(x, z, ox, oz) { const N = CLOUD.N, m = i => ((i % N) + N) % N; return m(Math.floor((z - oz) / CLOUD.cell)) * N + m(Math.floor((x - ox) / CLOUD.cell)); }
