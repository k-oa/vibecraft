// The world under the world: one wide layer of halls joined by passages, below all land and shallow sea (about y 5 to 57).
// It is made of columns, like the surface: every column has a floor and a ceiling (nothing where they meet), so the halls
// are big and open, generating them is cheap, and all sides agree. Pillars, arches, vines and buildings come from features.
//   Halls: a low-frequency noise opened further around the middle of every cave biome cell, so each biome has a large hall and
//   the passages between halls follow the noise (more than half of the plane is open: everything is connected).
//   Biomes: biomes.json "caves": floor, wall and ceiling blocks, things on the floor (trees), hanging things (hang), marks...
//   Water stands up to CW everywhere; biomes with "lava" have magma there, "sunken" ones a deeper floor.
//   Entrances (biomes.json caveEntrances): round shafts with a spiral ledge, and stairways down; both cut through the ground.
const N = 65536, M = N - 1, NONE = 0x7fffffff;

export function createCaves({ cfg, reg, noise, hash, step, height, SEA, H, TREES_F, MARKS_F, expand, pack, liq, AQUA, stateOf }) {
  const E = cfg.caveEntrances, CW = cfg.caveWater, CELL = cfg.caveCell, TC = 7, HC = 6, MC = 52, EC = E.cell, id = n => n ? reg.id(n) : 0;
  const list = cfg.caves.map((b, i) => {
    const w = (b.plants || []).map(p => ({ id: id(p.b), p: p.p }));
    return { ...b, index: i, cave: true, topId: id(b.top), soilId: id(b.soil) || reg.id('stone'), wallId: id(b.wall) || reg.id('stone'), ceilId: id(b.ceil || b.wall) || reg.id('stone'), plantList: w, treeList: expand(b.trees || [], TREES_F), hangList: expand(b.hang || [], TREES_F), markList: b.marks || [] };
  });
  const total = list.reduce((t, b) => t + (b.w || 1), 0), cells = new Map(), MAG = reg.id('magma'), STONE = reg.id('stone'), BED = reg.idOr('gravel', STONE);
  function cellAt(i, j) {
    const k = i * 67108864 + j; let c = cells.get(k); if (c) return c; if (cells.size > 8000) cells.clear();
    let r = hash(i * 19 + 401, j * 31 - 77) * total, b = list[0]; for (const q of list) { r -= q.w || 1; if (r <= 0) { b = q; break; } }
    c = { px: (i + .2 + .6 * hash(i * 7 + 113, j * 3 - 221)) * CELL, pz: (j + .2 + .6 * hash(i * 5 - 131, j * 9 + 117)) * CELL, b }; cells.set(k, c); return c;
  }
  // ---- entrances: one possible per big cell, kept well inside it, so a column only looks at its own cell
  const ents = new Map();
  function entrance(ci, cj) {
    const k = ci * 67108864 + cj; let e = ents.get(k); if (e !== undefined) return e; if (ents.size > 4000) ents.clear(); e = null;
    if (hash(ci * 41 + 7, cj * 43 - 3) < E.chance) for (let t = 0; t < 7 && !e; t++) {
      const x = Math.floor((ci + .3 + .4 * hash(ci * 3 + t * 91, cj + 5)) * EC), z = Math.floor((cj + .3 + .4 * hash(ci - 9, cj * 3 + t * 57)) * EC), h = height(x, z); if (h < SEA + 4 || h > 118) continue;
      const g = halls(x, z); if (!g || g.k - g.f < 11 || g.f < CW) continue; const f = g.f, k2 = g.k; let ok = true; const R = 6 + Math.floor(hash(ci + 77, cj - 31) * 4);
      if (hash(ci * 5 - 1, cj * 7 + 2) < E.shafts) { for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]]) { const q = height(Math.round(x + a * (R + 4)), Math.round(z + b * (R + 4))); if (q < SEA + 3 || Math.abs(q - h) > 9) { ok = false; break; } } if (ok) e = { shaft: true, x, z, R, f, k: k2, h, reach: R + 3 }; }
      else {   // a stairway: from the hall's floor up to wherever it meets the surface
        const a = hash(ci * 9 + t, cj * 9) * 6.283, dx = Math.cos(a), dz = Math.sin(a); let L = 0; for (let s = 10; s < 100; s++) { const q = height(Math.round(x + dx * s), Math.round(z + dz * s)); if (q < SEA + 2 || Math.floor((x + dx * (s + 6)) / EC) !== ci || Math.floor((z + dz * (s + 6)) / EC) !== cj) break; if (f + s * .8 >= q) { L = s; break; } } if (!L) continue;
        e = { shaft: false, x, z, dx, dz, L, f, h, reach: L + 6, ex: x + dx * L, ez: z + dz * L };
      }
    }
    ents.set(k, e); return e;
  }
  /** true where the ground is cut (or about to be): no trees or buildings here */
  function mouthNear(x, z, r) {
    const e = entrance(Math.floor(x / EC), Math.floor(z / EC)); if (!e) return false; if (e.shaft) return Math.hypot(x - e.x, z - e.z) < e.R + 2 + r;
    const t = Math.max(0, Math.min(e.L + 3, (x - e.x) * e.dx + (z - e.z) * e.dz)); return t > e.L * .55 && Math.hypot(x - e.x - e.dx * t, z - e.z - e.dz * t) < 4 + r;
  }
  // ---- the halls: floor f and ceiling k (first solid blocks), without entrances
  const near = new Array(9), nd = new Float64Array(9), G = { f: 0, k: 0, b: null, w: 0 };
  function halls(x, z) {
    const wx = x + (noise(x / 41 + 19.7, z / 41) - .5) * 36, wz = z + (noise(x / 41 - 31, z / 41 + 57.7) - .5) * 36, ci = Math.floor(wx / CELL), cj = Math.floor(wz / CELL); let m = 0, m2 = -1;
    for (let q = 0; q < 9; q++) { const c = near[q] = cellAt(ci + q % 3 - 1, cj + (q / 3 | 0) - 1); nd[q] = Math.hypot(c.px - wx, c.pz - wz); if (nd[q] < nd[m]) m = q; } for (let q = 0; q < 9; q++) if (q !== m && (m2 < 0 || nd[q] < nd[m2])) m2 = q;
    const b = near[m].b, w = near[m2].b === b ? 1 : Math.min(1, (nd[m2] - nd[m]) / 26); G.b = b; G.w = w; G.f = G.k = 0;
    const o = noise(x / 104 - 7, z / 104 + 3) * .6 + noise(x / 43 + 19, z / 43 - 5) * .28 + noise(x / 15, z / 15 + 71) * .12 + .2 * Math.max(0, 1 - nd[m] / 80), t = step(.42, .49, o); if (t <= 0) return null;
    const big = step(.46, .66, o), mid = 28 + (noise(x / 150 + 40, z / 150) - .5) * 12; let f = mid - t * (3 + 13 * big) + (noise(x / 12, z / 12 + 9) - .5) * 5 - (b.sunken || 0) * w, k = mid + t * (5 + 19 * big) + (noise(x / 13 + 5, z / 13) - .5) * 8 * t + (noise(x / 5, z / 5 + 40) - .5) * 3;
    if (b.steps) f = Math.floor(f / b.steps + noise(x / 9, z / 9) * .8) * b.steps;
    f = Math.max(4, Math.round(f)); k = Math.min(Math.round(k), height(x, z) - 9); if (k - f < 4) return null;
    if (b.lava && f < CW) f = CW; G.f = f; G.k = k; return G;
  }
  // ---- columns, cached: F floor, K ceiling (0 = closed), B biome, S0..S1 the entrance's open part, LD spiral ledge phase + 1
  const CX = new Int32Array(N).fill(NONE), CZ = new Int32Array(N), F = new Uint8Array(N), K = new Uint8Array(N), B = new Uint8Array(N), S0 = new Uint8Array(N), S1 = new Uint8Array(N), LD = new Uint8Array(N), LAVA = new Uint8Array(N), RIM = new Uint8Array(N), PITCH = 10;
  function col(x, z) {
    const i = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) & M; if (CX[i] === x && CZ[i] === z) return i;
    const e = entrance(Math.floor(x / EC), Math.floor(z / EC)), h = height(x, z), g = halls(x, z); let rim = 0, s0 = 0, s1 = 0, ld = 0; const f = g ? G.f : 0, k = g ? G.k : 0, b = G.b;
    if (e && Math.abs(x - e.x) <= e.reach && Math.abs(z - e.z) <= e.reach) {
      if (e.shaft) { const dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz) + (noise(x / 3, z / 3) - .5) * 1.4; if (d < e.R + 1.7) rim = 1; if (d < e.R) { s0 = e.f + 1; s1 = h; if (d > e.R - 2.7) ld = 1 + ((Math.floor((Math.atan2(dz, dx) / 6.28319 + 1) * PITCH) + e.f) % PITCH); } }
      else { const t = (x - e.x) * e.dx + (z - e.z) * e.dz, w = Math.abs(-(x - e.x) * e.dz + (z - e.z) * e.dx); if (t > -1 && t < e.L + 5 && w < 4.6 && t > e.L * .6 && t < e.L + 4) rim = 1; if (t > -1 && t < e.L + 5 && w < 3.2 + (noise(x / 4, z / 4) - .5) * 1.2) { const y = e.f + Math.floor(Math.max(0, t) * .8); if (y < h) { s0 = y + 1; s1 = Math.min(h, y + 7); if (h - s1 < 3) s1 = h; } } }
    }
    RIM[i] = rim; CX[i] = x; CZ[i] = z; F[i] = f; K[i] = k; B[i] = b.index; S0[i] = s0; S1[i] = s1; LD[i] = ld; LAVA[i] = b.lava && f === CW ? 1 : 0; return i;
  }
  const ledge = (i, y) => LD[i] && y > S0[i] && y < S1[i] && (y + 1 - LD[i]) % PITCH === 0;   // the spiral goes on through the hall, down to its floor
  const open = (i, y) => !ledge(i, y) && ((K[i] && y > F[i] && y < K[i]) || (S1[i] && y >= S0[i] && y <= S1[i]));
  const bandTop = h => Math.min(58, h - 9);
  /** the rock of a column at height y <= surface: undefined = leave the surface generator's block, 0 = open */
  function rock(i, y, h) {
    if (open(i, y)) return 0; const b = list[B[i]];
    if (ledge(i, y)) return reg.id('mossy_stone');
    if (K[i]) { if (y === F[i]) return LAVA[i] ? MAG : F[i] < CW ? BED : b.topId; if (y < F[i] && y > F[i] - 4) return b.soilId; if (y === K[i] || y === K[i] + 1) return b.ceilId; }
    if (S1[i] && y >= S0[i] - 1 && y <= S1[i]) return LD[i] && y >= S0[i] ? reg.id('mossy_stone') : reg.id('cobblestone');
    if (RIM[i] && y === h) return reg.id((CX[i] * 7 + CZ[i] * 13 & 7) < 3 ? 'mossy_stone' : 'cobblestone');   // worn stone around the way down
    return y > 2 && y < bandTop(h) && b.wallId !== STONE ? b.wallId : undefined;
  }
  // ---- features: trees on the floor, hanging things, buildings, plants
  const tC = new Map(), hC = new Map(), mC = new Map(), memo = (map, cap, i, j, fn) => { const k = i * 67108864 + j; let v = map.get(k); if (v === undefined) { if (map.size > cap) map.clear(); v = fn(i, j); map.set(k, v); } return v; };
  const pickOf = (L, r) => (L.find(e => r < e[1]) || L[L.length - 1])[0];
  const mark = (ci, cj) => memo(mC, 3000, ci, cj, () => {
    const x = ci * MC + 17 + Math.floor(hash(ci * 3 - 808, cj * 5 + 902) * (MC - 34)), z = cj * MC + 17 + Math.floor(hash(ci * 7 + 704, cj * 11 - 606) * (MC - 34)), i = col(x, z), b = list[B[i]]; if (!K[i] || !b.markList.length || F[i] < CW - (b.sunken ? 6 : 0) || S1[i] || hash(ci * 13 + 303, cj * 17 + 505) > .8) return null;
    const f = F[i], gap = K[i] - f, n = b.markList.length; let v = null, name; for (let t = 0; t < 4 && !v; t++) { name = b.markList[(Math.floor(hash(ci + 5, cj + 9) * 97) + ci * 2 + cj * 3 + t + 9000) % n]; const V = MARKS_F(name), q = V[Math.floor(hash(ci + 501, cj - 77) * V.length)]; if (q.top < gap - 1) v = q; } if (!v) return null;
    const R = Math.min(6, v.radius); for (const [a, c] of [[R, 0], [-R, 0], [0, R], [0, -R]]) { const j = col(x + a, z + c); if (!K[j] || Math.abs(F[j] - f) > 6) return null; } if (mouthNear(x, z, v.radius)) return null; return { x, z, h: f, v, name };
  });
  const tree = (ci, cj) => memo(tC, 40000, ci, cj, () => {
    const x = ci * TC + 1 + Math.floor(hash(ci + 1000, cj + 99) * 5), z = cj * TC + 1 + Math.floor(hash(ci + 1057, cj) * 5), i = col(x, z), b = list[B[i]]; if (!K[i] || S1[i] || LAVA[i] || !b.treeList.length || (F[i] < CW && !b.sunken) || hash(ci * 7 + 1001, cj * 13 + 5) >= b.density) return null;
    const m = mark(Math.floor(x / MC), Math.floor(z / MC)); if (m && Math.max(Math.abs(m.x - x), Math.abs(m.z - z)) <= m.v.radius + 1) return null;
    const V = TREES_F(pickOf(b.treeList, hash(ci * 31 + 1009, cj * 37 - 3))), gap = K[i] - F[i] - 1; for (let t = 0; t < 4; t++) { const v = V[Math.floor(hash(ci - 91 + t * 7, cj + 1043) * V.length)]; if (v.top <= gap || v.name === 'cave_pillar') return { x, z, h: F[i], v }; } return null;
  });
  const hang = (ci, cj) => memo(hC, 40000, ci, cj, () => {
    const x = ci * HC + 1 + Math.floor(hash(ci + 2000, cj + 99) * 4), z = cj * HC + 1 + Math.floor(hash(ci + 2057, cj) * 4), i = col(x, z), b = list[B[i]]; if (!K[i] || S1[i] || !b.hangList.length || hash(ci * 7 + 2001, cj * 13 + 5) >= (b.hangDensity ?? .4)) return null;
    const V = TREES_F(pickOf(b.hangList, hash(ci * 31 + 2009, cj * 37 - 3))), gap = K[i] - F[i] - 3; for (let t = 0; t < 4; t++) { const v = V[Math.floor(hash(ci - 91 + t * 7, cj + 2043) * V.length)]; if (-v.low <= gap) return { x, z, h: K[i], v }; } return null;
  });
  function plant(x, z, i) {
    const b = list[B[i]]; if (!K[i] || !b.plantList.length || S1[i] || LAVA[i]) return 0; if (F[i] < CW) { if (!b.sunken) return 0; }
    let r = hash(x + 51711, z - 21337) / (.3 + 1.4 * step(.35, .7, noise(x / 11 + 211.7, z / 11 - 57.3))); for (const p of b.plantList) { if (r < p.p) return F[i] < CW && !AQUA[p.id] ? 0 : p.id; r -= p.p; } return 0;
  }
  const at = (t, x, y, z) => t.v.at.get(x - t.x + 64 + (z - t.z + 64) * 128 + (y - t.h + 40) * 16384), RT = 9;
  const wet = (i, y) => y <= CW && K[i] && y > F[i] && y < K[i];
  /** what stands in an open cell (packed) */
  function inside(x, y, z, i) {
    let v; const m = mark(Math.floor(x / MC), Math.floor(z / MC)); if (m && Math.abs(x - m.x) <= m.v.radius && Math.abs(z - m.z) <= m.v.radius) { v = at(m, x, y, z); if (v === undefined && m.v.down) { const c = m.v.cols.get(x - m.x + 64 + (z - m.z + 64) * 128); if (c && c[0] <= 1 && y < m.h + c[0]) v = c[3]; } }
    if (v === undefined) search: for (let cj = Math.floor((z - RT - 6) / TC); cj <= Math.floor((z + RT) / TC); cj++) for (let ci = Math.floor((x - RT - 6) / TC); ci <= Math.floor((x + RT) / TC); ci++) { const t = tree(ci, cj); if (t && Math.abs(x - t.x) <= t.v.radius && Math.abs(z - t.z) <= t.v.radius && (v = at(t, x, y, z)) !== undefined) break search; }
    if (v === undefined) search: for (let cj = Math.floor((z - 8) / HC); cj <= Math.floor((z + 4) / HC); cj++) for (let ci = Math.floor((x - 8) / HC); ci <= Math.floor((x + 4) / HC); ci++) { const t = hang(ci, cj); if (t && Math.abs(x - t.x) <= t.v.radius && Math.abs(z - t.z) <= t.v.radius && (v = at(t, x, y, z)) !== undefined) break search; }
    if (v === undefined && y === F[i] + 1) { const p = plant(x, z, i); if (p) v = p; }
    const w = wet(i, y); if (v === undefined) return w ? pack(0, 0, liq) : 0; return w && AQUA[v & 4095] ? pack(v & 4095, 0, liq) : v;
  }
  /** a cell at or below the surface: undefined = the surface generator decides */
  function cell(x, y, z, h) { const i = col(x, z), r = rock(i, y, h); return r === undefined ? undefined : r ? pack(r, stateOf(r), 0) : inside(x, y, z, i); }
  /** cut the columns of a box out of the filled terrain and furnish them; returns the lowest floor */
  function fill(x0, z0, x1, z1, ids, sts, lq, ox, oz, sx, sz, sy) {
    let low = 255; const at0 = (x, z) => (x - ox) * sx + (z - oz) * sz;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = col(x, z), h = height(x, z), b = list[B[i]], o = at0(x, z), top = Math.max(bandTop(h) - 1, S1[i], K[i] + 1); if (K[i] && F[i] < low) low = F[i]; if (S1[i] && S0[i] < low) low = S0[i];
      if (!K[i] && !S1[i] && !RIM[i]) { if (b.wallId !== STONE) for (let y = 3; y < bandTop(h); y++) ids[o + y * sy] = b.wallId; continue; }
      for (let y = 0; y <= h; y = y === top ? Math.max(y + 1, h) : y + 1) { const r = rock(i, y, h); if (r === undefined) continue; const n = o + y * sy; ids[n] = r; sts[n] = r ? stateOf(r) : 0; if (!r && wet(i, y)) lq[n] = liq; }
    }
    const put = (x, y, z, v) => { if (y < 1 || y >= H) return; const i = col(x, z); if (!open(i, y)) return; const n = at0(x, z) + y * sy; if (ids[n]) return; const q = v & 4095, w = wet(i, y); if (!q && (v >>> 20) === 0) return; ids[n] = q; sts[n] = v >>> 12 & 255; lq[n] = w && (AQUA[q] || !q) ? liq : v >>> 20; };
    const each = (fn, C, R, off, extra) => { for (let cj = Math.floor((z0 - R - off) / C); cj <= Math.floor((z1 + R) / C); cj++) for (let ci = Math.floor((x0 - R - off) / C); ci <= Math.floor((x1 + R) / C); ci++) { const t = fn(ci, cj); if (!t || t.x + t.v.radius < x0 || t.x - t.v.radius > x1 || t.z + t.v.radius < z0 || t.z - t.v.radius > z1) continue; const a = t.v.list; for (let n = 0; n < a.length; n += 4) { const x = t.x + a[n], z = t.z + a[n + 2]; if (x >= x0 && x <= x1 && z >= z0 && z <= z1) put(x, t.h + a[n + 1], z, a[n + 3]); } if (extra) extra(t); } };
    each(mark, MC, 0, 0, t => { if (t.v.down) for (const [key, c] of t.v.cols) { if (c[0] > 1) continue; const x = t.x + key % 128 - 64, z = t.z + (key >> 7) - 64; if (x < x0 || x > x1 || z < z0 || z > z1) continue; for (let y = t.h + c[0] - 1; y > 0 && y > F[col(x, z)]; y--) put(x, y, z, c[3]); } });
    each(tree, TC, RT, 6); each(hang, HC, 4, 4);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const i = col(x, z), p = plant(x, z, i); if (p) put(x, F[i] + 1, z, p); }
    return low;
  }
  return {
    list, cell, fill, entrance, entranceCell: EC, mouthNear, waterLevel: CW,
    /** is the surface block of this column gone? */
    holed: (x, z, h) => { const i = col(x, z); return (S1[i] === h && h > 0) || RIM[i] === 1; },
    /** floor and ceiling of the hall under a column ({f, k, b}: first solid blocks and the biome), or null */
    at: (x, z) => { const i = col(x, z); return K[i] ? { f: F[i], k: K[i], b: list[B[i]] } : null; },
    biome: (x, z) => list[B[col(x, z)]],
  };
}
