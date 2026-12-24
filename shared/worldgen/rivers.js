// Rivers of the generator (worldgen v2): from the mountains to the sea, wider downstream, joining, with waterfalls.
// The land is made first (relief.js land()); rivers only cut into it. Numbers: worldgen.json relief.rivers.
//
// Drainage: on a grid of nodes (`grid` blocks apart, each nudged a little off the grid so rivers do not run in straight
// lines), every node flows to its lowest neighbour on the land smoothed over a few nodes; out of a hollow straight to the
// nearest lower node up to `escape` nodes away (the river cuts a gorge through the rim), and where there is none it ends in
// a pool, a small lake of its own. Only nearby land decides, so tiles agree. Rain (more where it is wet) gathers
// downstream; where enough has gathered (`min`) there is a river, as wide as the square root of what it carries.
// All of this follows from the land alone, worked out in tiles of `tile` nodes with a margin of `margin` nodes
// around (so a river crossing a tile edge is the same on both sides; how much water it carries is counted only inside
// the margin, which is why the width stops growing at `widest`).
//
// Shape: each river node owns a piece of the river from halfway after the node upstream to halfway before the node
// downstream (a quadratic curve through the node, so the river bends smoothly). The surface never rises downstream: it
// stands `incision` below the ground at each node, or lower if a node upstream was lower. Within a piece it slopes evenly,
// at most `slope` per block; where it would have to drop faster, it slopes as far as it may and then falls at the end of
// the piece: a waterfall (shared/physics/Courses.js `fall`), which also starts a new stretch (`part`) of the river.
//
// query(x, z) -> the nearest piece within reach of a column: {d distance to the middle, w half width, top surface height,
// dx dz way it runs, k how hard, part, source, mouth, fall: {top, x, z, key} or null, wall: how steep its valley sides are}
// course(x, z) -> the column as Courses wants it (only inside the channel), fallColumns(x, z, r) -> [X, Z] of the falls near.
export function createRivers({ R, land, fields, hash, SEA }) {
  const G = R.grid, TN = R.tile, M = R.margin, WN = TN + 2 * M, SPAN = TN * G, REACH = Math.max(R.widest, R.pool[1] * 1.5) + R.valley;
  const tiles = new Map();
  const nx = (i, j) => (i + .5 + (hash(i * 7 + 3, j * 11 - 5) - .5) * .5) * G, nz = (i, j) => (j + .5 + (hash(i * 13 - 9, j * 5 + 7) - .5) * .5) * G;
  // heights and rain of the nodes, kept (tiles overlap by their margins: each node is worked out once)
  const NC = 1 << 18, NI = new Int32Array(NC).fill(0x7fffffff), NJ = new Int32Array(NC), NH = new Float32Array(NC), NR = new Float32Array(NC);
  function node(i, j) {
    const k = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & (NC - 1); if (NI[k] === i && NJ[k] === j) return k;
    const x = nx(i, j), z = nz(i, j), h = land(x, z).h; NI[k] = i; NJ[k] = j; NH[k] = h; NR[k] = .2 + 1.3 * fields(x, z).m + R.highRain * Math.min(1, Math.max(0, (h - SEA - 40) / 100)); return k;   // mountains catch more rain
  }
  const width = acc => Math.min(R.widest, R.narrowest + R.widen * Math.sqrt(Math.max(0, acc - R.min)));

  function build(ti, tj) {
    const i0 = ti * TN - M, j0 = tj * TN - M, n = WN * WN, h = new Float32Array(n), rain = new Float32Array(n), down = new Int32Array(n).fill(-1);
    for (let b = 0; b < WN; b++) for (let a = 0; a < WN; a++) { const q = node(i0 + a, j0 + b), k = a + b * WN; h[k] = NH[q]; rain[k] = NR[q]; }
    // where each node runs to (-2 = it is in the sea, -1 = nowhere). Routed on the land smoothed over 5 x 5 nodes (few hollows are left in it):
    // to the lowest neighbour, or out of a hollow straight to the nearest lower node up to `escape` nodes away (the river cuts a
    // gorge through the rim). Only the land around a node decides, so every tile routes it the same way.
    const hs = new Float32Array(n), E = R.escape;
    for (let b = 0; b < WN; b++) for (let a = 0; a < WN; a++) { let t = 0, c = 0; for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) { const A = a + p, Bq = b + q; if (A < 0 || Bq < 0 || A >= WN || Bq >= WN) continue; t += h[A + Bq * WN]; c++; } hs[a + b * WN] = t / c; }
    for (let b = 0; b < WN; b++) for (let a = 0; a < WN; a++) {
      const k = a + b * WN; if (h[k] < SEA) { down[k] = -2; continue; } let best = -1, bs = 0;
      for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { if (!p && !q) continue; const A = a + p, Bq = b + q; if (A < 0 || Bq < 0 || A >= WN || Bq >= WN) continue; const o = A + Bq * WN, s = (hs[k] - hs[o]) / (p && q ? 1.414 : 1); if (s > bs) { bs = s; best = o; } }
      if (best < 0) {   // a hollow
        let lo = Infinity, to = -1;
        for (let q = -E; q <= E; q++) for (let p = -E; p <= E; p++) { if (Math.max(Math.abs(p), Math.abs(q)) < 2) continue; const A = a + p, Bq = b + q; if (A < 0 || Bq < 0 || A >= WN || Bq >= WN) continue; const o = A + Bq * WN; if (hs[o] >= hs[k] - .5) continue; const v = Math.hypot(p, q) + (hs[o] - hs[k]) * .02; if (v < lo) { lo = v; to = o; } }   // the nearest lower one: the shortest gorge
        best = to;   // straight there, through the rim: it is lower, so no river ever runs in a circle
      }
      down[k] = best;
    }
    for (let k = 0; k < n; k++) { const d = down[k]; if (d >= 0 && down[d] === k) down[k] = hs[k] < hs[d] ? -1 : down[k]; }   // two that would run into each other: the lower is the end
    // rain gathers downstream (Kahn's order: every node after all that run into it)
    const indeg = new Int32Array(n), acc = rain.slice(), order = new Int32Array(n); let head = 0, tail = 0;
    for (let k = 0; k < n; k++) if (down[k] >= 0) indeg[down[k]]++;
    for (let k = 0; k < n; k++) if (!indeg[k]) order[tail++] = k;
    while (head < tail) { const k = order[head++], d = down[k]; if (d >= 0) { acc[d] += acc[k]; if (--indeg[d] === 0) order[tail++] = d; } }
    // surfaces, the biggest stream into each node, stretches
    const S = new Float32Array(n).fill(Infinity), up = new Int32Array(n).fill(-1), part = new Float64Array(n), fallIn = new Uint8Array(n), riv = k => k >= 0 && acc[k] >= R.min && h[k] >= SEA - 1;
    for (let t = 0; t < tail; t++) { const k = order[t]; if (!riv(k)) continue; S[k] = Math.max(SEA, Math.min(S[k], h[k] - R.incision)); const d = down[k]; if (riv(d)) { S[d] = Math.min(S[d], S[k]); if (up[d] < 0 || acc[k] > acc[up[d]]) up[d] = k; } }
    const pieces = [];
    const P = k => { const a = k % WN, b = Math.floor(k / WN); return [nx(i0 + a, j0 + b), nz(i0 + a, j0 + b)]; };
    const id = k => { const a = k % WN, b = Math.floor(k / WN); return (i0 + a) * 1048576 + (j0 + b); };
    // the profile of node k's piece: start and end surface, and whether it falls at its end
    const ends = k => {
      const u = up[k], d = down[k], p = P(k), s0 = u >= 0 ? (S[u] + S[k]) / 2 : S[k];
      const on = u >= 0 ? [p[0] - P(u)[0], p[1] - P(u)[1]] : [G, 0];   // the way it came: on along it where it has nowhere to go
      let e, s1; if (riv(d)) { const q = P(d); if (up[d] === k) { e = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; s1 = (S[k] + S[d]) / 2; } else { e = q; s1 = S[d]; } }
      else if (d >= 0) { const q = P(d); e = [q[0] + (q[0] - p[0]) * .9, q[1] + (q[1] - p[1]) * .9]; s1 = SEA; }   // into the sea: on past the node, which may still stand on the beach
      else { e = [p[0] + on[0] * (d === -2 ? 1.6 : 1), p[1] + on[1] * (d === -2 ? 1.6 : 1)]; s1 = d === -2 ? SEA : S[k]; }
      const st = u >= 0 ? [(P(u)[0] + p[0]) / 2, (P(u)[1] + p[1]) / 2] : p, L = Math.hypot(e[0] - p[0], e[1] - p[1]) + Math.hypot(p[0] - st[0], p[1] - st[1]), drop = s0 - s1, falls = drop > R.slope * L + R.fall;
      return { st, e, s0, s1, L, falls, slope: falls ? R.slope : Math.max(0, drop / Math.max(L, 1)), end: falls ? s0 - R.slope * L : s1 };
    };
    for (let t = 0; t < tail; t++) { const k = order[t]; if (!riv(k)) continue; const u = up[k]; fallIn[k] = u >= 0 && ends(u).falls ? 1 : 0; part[k] = u < 0 || fallIn[k] ? id(k) : part[u]; }
    const x0 = ti * SPAN - REACH - G, x1 = (ti + 1) * SPAN + REACH + G, z0 = tj * SPAN - REACH - G, z1 = (tj + 1) * SPAN + REACH + G;
    for (let k = 0; k < n; k++) {
      if (!riv(k)) continue; const p = P(k), f = ends(k);   // every piece that reaches the tile (one that cuts out of a hollow can come from far)
      if (Math.max(p[0], f.st[0], f.e[0]) < x0 || Math.min(p[0], f.st[0], f.e[0]) > x1 || Math.max(p[1], f.st[1], f.e[1]) < z0 || Math.min(p[1], f.st[1], f.e[1]) > z1) continue;
      const u = up[k], d = down[k], pts = [];
      // the curve, with a meander across it: whole waves (zero at both ends and in the middle, where side rivers come in), bigger on long
      // pieces, so no river runs dead straight, not even where it cuts through a ridge
      const mw = Math.max(1, Math.min(6, Math.round(f.L / R.meander[1]))), N = Math.max(6, Math.min(40, 6 * mw + 2 * Math.round(f.L / 32))), cx = f.e[0] - f.st[0], cz = f.e[1] - f.st[1], cl = Math.hypot(cx, cz) || 1,
        ma = Math.min(f.L * R.meander[0], R.meander[2] + f.L * R.meander[3]) * (.45 + .55 * hash(id(k) % 65521, 17)) * (hash(id(k) % 65519, 3) < .5 ? -1 : 1);
      for (let s = 0; s <= N; s++) { const t = s / N, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t, m = ma * Math.sin(6.283 * mw * t); pts.push([a * f.st[0] + b * p[0] + c * f.e[0] - cz / cl * m, a * f.st[1] + b * p[1] + c * f.e[1] + cx / cl * m]); }
      let pl = 0; for (let s = 0; s < N; s++) pl += Math.hypot(pts[s + 1][0] - pts[s][0], pts[s + 1][1] - pts[s][1]);
      const wk = width(acc[k]), w0 = u >= 0 ? (width(acc[u]) + wk) / 2 : wk * .7, w1 = riv(d) && up[d] === k ? (wk + width(acc[d])) / 2 : wk, fu = fallIn[k] ? ends(u) : null;
      if (d === -1) {   // it ends in a hollow of the land: there it stands as a lake (no rain escapes it)
        const on = [f.e[0] - p[0], f.e[1] - p[1]], l = Math.hypot(on[0], on[1]) || 1, r = Math.min(R.pool[1], R.pool[0] + wk * R.pool[2]), c = [f.e[0] + on[0] / l * r * .45, f.e[1] + on[1] / l * r * .45], lp = [];   // as big as what flows in: a whole river system makes a real lake
        for (let s = 0; s <= 6; s++) { const t = s / 6 - .5, side = Math.sin(t * 6.283) * r * .25 * (hash(id(k) % 65521, 29) - .5); lp.push([c[0] + on[0] / l * t * r * .9 - on[1] / l * side, c[1] + on[1] / l * t * r * .9 + on[0] / l * side]); }   // long, a little bent
        pieces.push({ pts: lp, len: 1, s0: f.end, slope: 0, w0: r * .7, w1: r * .7, part: part[k], key: id(k) + .5, source: false, mouth: false, fallTop: 0, k: .2, wall: R.wall[0], pool: true });
      }
      pieces.push({ pts, len: pl, s0: f.s0, slope: f.slope * f.L / Math.max(pl, 1), w0, w1, part: part[k], key: id(k), source: u < 0, mouth: (d >= 0 && !riv(d)) || d === -2 || f.s1 <= SEA + .3, fallTop: fu ? fu.end : 0, k: Math.min(1.3, .35 + f.slope * 9), wall: R.wall[0] + (R.wall[1] - R.wall[0]) * Math.min(1, Math.max(0, (h[k] - SEA - 30) / 70)) });
    }
    // which pieces reach each cell of the tile (cells of `grid` blocks)
    const cells = new Map();
    pieces.forEach((q, n_) => {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity; for (const [x, z] of q.pts) { a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, z); b1 = Math.max(b1, z); }
      const r = Math.max(q.w0, q.w1) + R.valley + 2;
      for (let cz = Math.floor((b0 - r) / G); cz <= Math.floor((b1 + r) / G); cz++) for (let cx = Math.floor((a0 - r) / G); cx <= Math.floor((a1 + r) / G); cx++) { const c = cx * 1048576 + cz; let L = cells.get(c); if (!L) cells.set(c, L = []); L.push(n_); }
    });
    return { pieces, cells };
  }
  function tileOf(x, z) { const ti = Math.floor(x / SPAN), tj = Math.floor(z / SPAN), key = ti * 65536 + tj; let T = tiles.get(key); if (!T) { if (tiles.size > 24) tiles.delete(tiles.keys().next().value); tiles.set(key, T = build(ti, tj)); } else { tiles.delete(key); tiles.set(key, T); } return T; }

  const Q = { d: 0, w: 0, top: 0, dx: 0, dz: 0, k: 0, part: 0, source: false, mouth: false, fall: null, wall: 1, arc: 0, pool: false };
  /** the piece of river nearest to a column, or null when none is near enough to shape it */
  function query(x, z) {
    const T = tileOf(x, z), L = T.cells.get(Math.floor(x / G) * 1048576 + Math.floor(z / G)); if (!L) return null;
    let best = null, bv = Infinity, bd = 0, bu = 0, bs = 0, bx = 0, bz = 0;
    const px = x + .5, pz = z + .5;
    for (const n of L) {
      const q = T.pieces[n]; let arc = 0;
      for (let s = 0; s < q.pts.length - 1; s++) {
        const [ax, az] = q.pts[s], [cx, cz] = q.pts[s + 1], vx = cx - ax, vz = cz - az, l2 = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2)), d = Math.hypot(px - ax - vx * t, pz - az - vz * t), l = Math.sqrt(l2);
        const u = (arc + t * l) / Math.max(q.len, 1), w = q.w0 + (q.w1 - q.w0) * u, v = d - w - (q.pool && d < w ? 1e3 : 0);   // inside a pool, the pool (level) and not the river running into it
        if (v < bv) { bv = v; best = q; bd = d; bu = u; bs = arc + t * l; bx = vx / l; bz = vz / l; }
        arc += l;
      }
    }
    if (!best || bv > R.valley) return null;
    const q = best; Q.d = bd; Q.w = q.w0 + (q.w1 - q.w0) * bu; Q.top = q.s0 - q.slope * Math.min(bs, q.len); Q.dx = bx; Q.dz = bz; Q.k = q.k; Q.part = q.part; Q.source = q.source && bs < 3; Q.mouth = q.mouth && bu > .9; Q.wall = q.wall; Q.arc = bs; Q.pool = !!q.pool;
    Q.fall = q.fallTop && bs < 1.25 ? { top: q.fallTop, x: Math.abs(bx) >= Math.abs(bz) ? -Math.sign(bx) : 0, z: Math.abs(bx) >= Math.abs(bz) ? 0 : -Math.sign(bz), key: q.key } : null;
    return Q;
  }
  /** columns below the edge of a fall within r blocks of a point */
  function fallColumns(x, z, r) {
    const out = [], seen = new Set();
    for (let tz = Math.floor((z - r) / SPAN); tz <= Math.floor((z + r) / SPAN); tz++) for (let tx = Math.floor((x - r) / SPAN); tx <= Math.floor((x + r) / SPAN); tx++) {
      const T = tileOf(tx * SPAN + 1, tz * SPAN + 1);
      for (const q of T.pieces) {
        if (!q.fallTop || seen.has(q.key)) continue; const [sx, sz] = q.pts[0]; if (Math.hypot(sx - x, sz - z) > r) continue; seen.add(q.key);
        const e = Math.ceil(Math.max(q.w0, q.w1)) + 2; for (let b = Math.floor(sz) - e; b <= Math.floor(sz) + e; b++) for (let a = Math.floor(sx) - e; a <= Math.floor(sx) + e; a++) { const c = query(a, b); if (c && c.fall && c.d < c.w) out.push([a, b]); }
      }
    }
    return out;
  }
  /** is any river (its channel and banks) within r blocks? (lakes and ponds keep away) */
  function near(x, z, r) { const T = tileOf(x, z); for (let b = Math.floor((z - r) / G); b <= Math.floor((z + r) / G); b++) for (let a = Math.floor((x - r) / G); a <= Math.floor((x + r) / G); a++) if (T.cells.has(a * 1048576 + b)) { const q = query(a * G + G / 2, b * G + G / 2); if (q && q.d - q.w < r) return true; } return false; }
  if (R.off) return { query: () => null, fallColumns: () => [], near: () => false, Q };   // a world without rivers (tools that look at the whole map)
  return { query, fallColumns, near, Q };
}
