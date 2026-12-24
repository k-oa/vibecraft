// The shape of the land (worldgen v2). Terrain comes first and biomes follow it (Terrain.js picks a biome from the
// numbers below), like Minecraft since 1.18 and Tectonic. Everything is 2D: one height per column, so far terrain,
// occlusion and sun shadows can ask "how high is it here?" cheaply.
//
// Slow maps (worldgen.json relief, all 0..1), sampled on a 16-block grid and blended:
//   c  continentalness: deep sea .. coast .. far inland. Continents are thousands of blocks across (relief.continent).
//   e  erosion: low = young, rugged land (mountains), high = worn flat land (plains, wide valleys)
//   w  weirdness: picks variants (plateaus where it is high) and bends ranges
//   t  temperature, m  humidity (biomes; temperature also falls with height, see Terrain.js)
// Height = sea level + coast curve(c) + hills (scaled by erosion) + mountains + plateaus, then:
//   mountains: a ridged multifractal whose octaves are damped where the slope is already steep (analytical erosion:
//              smooth valleys, sharp crests), plus gullies that run straight down the slopes (an erosion filter:
//              stripes aligned with the downhill direction, blended over a jittered grid, two octaves).
//   rivers:    lie along the contour where a slow noise is .5 (its stream function gives them a direction for currents);
//              they cut the low land down below the sea, so their water is the sea's: one level, nothing to drain.
//   lakes:     at most one per lake cell; a bowl dug below a level, with a rim raised around it so it is closed:
//              all water in one body stands at one height, and no generated water can run away.
//   ponds:     the same, small and shallow, in low wet flat land (marshes, bogs, swamps).
//   dunes:     long swells in hot, dry, low land.
//   spots:     rare landforms, at most one per spot cell: a volcano cone with a crater (lava or a crater lake), or a
//              lone dome of rock standing out of flat dry land (an inselberg). B.spot / OUT.spot tell which and how near.
//   v:         a slow variant noise: which of the biomes that fit a place it gets (Terrain.js).
import { createRivers } from './rivers.js';
export function createRelief({ cfg, hash, noise, step, SEA, H }) {
  const R = cfg.relief;
  // ---- noise with derivatives (value noise, smooth interpolation): returns n, writes dn/dx, dn/dz (per lattice unit) to D
  const D = [0, 0];
  function noiseD(x, z) {
    const X = Math.floor(x), Z = Math.floor(z), f = x - X, g = z - Z, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), du = 6 * f * (1 - f), dv = 6 * g * (1 - g);
    const a = hash(X, Z), b = hash(X + 1, Z), c = hash(X, Z + 1), d = hash(X + 1, Z + 1), k = a - b - c + d;
    D[0] = du * (b - a + k * v); D[1] = dv * (c - a + k * u); return a + (b - a) * u + (c - a) * v + k * u * v;
  }
  const fbm = (x, z, o) => { let s = 0, a = .5, n = 0; for (let i = 0; i < o; i++) { s += a * noise(x, z); n += a; x = x * 2.03 + 17.1; z = z * 2.03 - 9.7; a *= .5; } return s / n; };
  // value-noise fbm clusters around .5: spread it so the whole 0..1 range is used
  const spread = (v, k) => Math.max(0, Math.min(1, (v - .5) * k + .5));
  // ---- slow maps on a 16-block grid, cached (direct-mapped, no allocations)
  const G = 16, NC = 8, CN = 16384, CM = CN - 1, KX = new Int32Array(CN).fill(0x7fffffff), KZ = new Int32Array(CN), KV = new Float32Array(CN * NC);
  function slowAt(i, j) {
    const k = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & CM, b = k * NC; if (KX[k] === i && KZ[k] === j) return b; KX[k] = i; KZ[k] = j;
    const x0 = i * G, z0 = j * G, S = R.continent;
    // bent coordinates: coasts and ranges curve
    const x = x0 + (fbm(x0 / (S * .45) + 7.1, z0 / (S * .45), 3) - .5) * S * .5 + (noise(x0 / 260 - 3, z0 / 260 + 8) - .5) * 90;
    const z = z0 + (fbm(x0 / (S * .45) - 90, z0 / (S * .45) + 33, 3) - .5) * S * .5 + (noise(x0 / 260 + 61, z0 / 260) - .5) * 90;
    KV[b] = spread(fbm(x / S + 3.3, z / S - 5.5, 5), 2.1);                        // c
    KV[b + 1] = spread(fbm(x / R.erosion + 60, z / R.erosion + 11, 4), 2.2);       // e
    KV[b + 2] = spread(fbm(x / R.weird - 31, z / R.weird + 70, 3), 2.2);           // w
    KV[b + 3] = spread(fbm(x0 / R.climate + 101, z0 / R.climate - 47, 4), 2.3);    // t
    // m, humidity; rain shadow: the wind comes from the west, rains out on the mountains, and the land east of them is dry
    { let m = spread(fbm(x0 / (R.climate * .8) - 233, z0 / (R.climate * .8) + 19, 4), 2.3); const SH = R.shadow;
      if (SH) { const here = ranges(x0, z0, KV[b], KV[b + 1]); let up = 0; for (const d of SH.reach) up = Math.max(up, ranges(x0 - d, z0) * (1 - d / 1200)); m = Math.max(0, Math.min(1, m - SH.dry * Math.max(0, up - here) + SH.wet * here)); }
      KV[b + 4] = m; }
    KV[b + 5] = R.sky ? step(.7, .8, noise(x0 / 760 + 19, z0 / 760 - 44)) : 0;      // floating islands region (relief.sky: off)
    KV[b + 6] = 116 + noise(x0 / 330 - 8, z0 / 330 + 3) * 46;                     // rock bridge height
    KV[b + 7] = spread(fbm(x0 / R.variant + 77, z0 / R.variant - 140, 3), 2.4);     // v: which biome of those that fit
    return b;
  }
  /** how much a place is in high mountain ranges (0..1), from its own c and e when known, else worked out at (x0, z0) on the slow grid's own bent coordinates */
  function ranges(x0, z0, c, e) {
    if (c === undefined) { const S = R.continent, x = x0 + (fbm(x0 / (S * .45) + 7.1, z0 / (S * .45), 3) - .5) * S * .5 + (noise(x0 / 260 - 3, z0 / 260 + 8) - .5) * 90, z = z0 + (fbm(x0 / (S * .45) - 90, z0 / (S * .45) + 33, 3) - .5) * S * .5 + (noise(x0 / 260 + 61, z0 / 260) - .5) * 90;
      c = spread(fbm(x / S + 3.3, z / S - 5.5, 5), 2.1); e = spread(fbm(x / R.erosion + 60, z / R.erosion + 11, 4), 2.2); }
    return (1 - step(R.mountainErosion[0], R.mountainErosion[1], e)) * step(R.mountainCoast[0], R.mountainCoast[1], c);
  }
  const F = { c: 0, e: 0, w: 0, t: 0, m: 0, isle: 0, bridge: 0, v: 0 };
  /** the slow maps at a point (one object, reused) */
  function fields(x, z) {
    const tx = x / G, tz = z / G, i = Math.floor(tx), j = Math.floor(tz), fx = tx - i, fz = tz - j, a = slowAt(i, j), b = slowAt(i + 1, j), c = slowAt(i, j + 1), d = slowAt(i + 1, j + 1);
    const w0 = (1 - fx) * (1 - fz), w1 = fx * (1 - fz), w2 = (1 - fx) * fz, w3 = fx * fz, ch = n => KV[a + n] * w0 + KV[b + n] * w1 + KV[c + n] * w2 + KV[d + n] * w3;
    F.c = ch(0); F.e = ch(1); F.w = ch(2); F.t = ch(3); F.m = ch(4); F.isle = ch(5); F.bridge = ch(6); F.v = ch(7); return F;
  }
  // ---- coast curve: height above sea for a continentalness (piecewise linear, from relief.coast)
  const COAST = R.coast;
  const spline = (S, v) => { for (let i = 1; i < S.length; i++) if (v < S[i][0]) { const a = S[i - 1], b = S[i], t = (v - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t; } return S[S.length - 1][1]; };
  // ---- mountains: ridged multifractal with slope damping, then gullies along the slope. Writes the slope to MG.
  const MG = [0, 0];
  function mountains(x, z) {
    const wx = x + (noise(x / 170 + 5, z / 170) - .5) * 70, wz = z + (noise(x / 170, z / 170 + 50) - .5) * 70;
    let h = 0, a = .5, f = 1 / R.range, gx = 0, gz = 0, w = 1;
    for (let k = 0; k < 6; k++) {
      // soft |.|: the crest is rounded a hair, so the slope (and the gullies that follow it) has no jump there
      const n = noiseD(wx * f + k * 17.3, wz * f - k * 9.1), q = 2 * n - 1, aq = Math.sqrt(q * q + .004), r = 1.06 - aq, dr0 = -2 * q / aq * D[0] * f, dr1 = -2 * q / aq * D[1] * f;
      // sharper crests: r^2; each octave weighted by the one before (only on ridges) and damped by the slope so far
      const v = r * r * w, damp = 1 / (1 + (gx * gx + gz * gz) * R.range * R.range * R.erode);
      h += a * v * damp; gx += a * 2 * r * dr0 * w * damp; gz += a * 2 * r * dr1 * w * damp;
      w = Math.min(1, r * 1.8); a *= .5; f *= 2.05;
    }
    MG[0] = gx; MG[1] = gz; return h;
  }
  /** gullies: stripes across the slope (so they run downhill), each grid cell with its own offset, blended; one value -1..1 */
  function gullies(x, z, gx, gz, cell) {
    const g = Math.hypot(gx, gz); if (g < 1e-6) return 0; const px = -gz / g, pz = gx / g, ci = Math.floor(x / cell), cj = Math.floor(z / cell); let s = 0, ws = 0;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const ox = (i + hash(i * 7 + 3, j * 13 - 5)) * cell, oz = (j + hash(i * 11 - 9, j * 5 + 1)) * cell, dx = x - ox, dz = z - oz, d2 = (dx * dx + dz * dz) / (cell * cell); if (d2 >= 1) continue; const q = 1 - d2, w = q * q * q;   // reaches one cell: no seams
      s += w * Math.cos((dx * px + dz * pz) / cell * 6.2832 * 1.6); ws += w;
    }
    return s / Math.max(ws, .35);   /* fades to 0 where no point is near: continuous */
  }
  /** the non-empty cells of the 3x3 around cell (i, j) of a kind (lakes, ponds, spots), remembered for the last cell asked */
  function near3(get) { let li = 0x7fffffff, lj = 0, list = []; return (i, j) => { if (i !== li || j !== lj) { li = i; lj = j; list = []; for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) { const q = get(a, b); if (q) list.push(q); } } return list; }; }
  // ---- rare landforms: one spot per cell at most (volcano cone, or a dome of rock on flat dry land)
  const spots = new Map(), SC = R.spotCell;
  function spot(i, j) {
    const key = i * 67108864 + j; let S = spots.get(key); if (S !== undefined) return S; if (spots.size > 2000) spots.clear(); S = null;
    if (hash(i * 13 + 5, j * 29 - 11) < R.spotChance) {
      const x = Math.floor((i + .25 + .5 * hash(i * 7 - 3, j + 17)) * SC), z = Math.floor((j + .25 + .5 * hash(i + 23, j * 7 - 1)) * SC), f = fields(x, z);
      if (f.c > R.mountainCoast[0]) {
        const flatDry = f.e > .5 && f.m < .35 && f.t > .55, k = hash(i - 41, j + 63);
        if (flatDry && k < .5) S = { kind: 'dome', x, z, r: 34 + hash(i, j * 3) * 30, top: 38 + hash(i * 3, j) * 30 };
        else if (k < .9 || !flatDry) S = { kind: hash(i * 5 + 2, j - 9) < .3 ? 'caldera' : 'volcano', x, z, r: 110 + hash(i + 1, j - 1) * 90, top: 70 + hash(i - 2, j + 2) * 70 };
      }
    }
    spots.set(key, S); return S;
  }
  const spotsNear = near3((i, j) => spot(i, j));
  /** the spot that owns a point: writes SP {kind, d (distance in radii), s (the spot)} or returns null */
  const SP = { kind: '', d: 9, s: null };
  function spotAt(x, z) {
    for (const S of spotsNear(Math.floor(x / SC), Math.floor(z / SC))) { const d = Math.hypot(x - S.x, z - S.z) / S.r; if (d < 2.2) { SP.kind = S.kind; SP.d = d; SP.s = S; return SP; } }
    return null;
  }
  const B = { h: 0, mount: 0, slope: 0, plateau: 0, spot: '', spotD: 9, crater: 0 };
  /** the land before rivers and lakes (writes B) */
  function land(x, z) {
    const f = fields(x, z), c = f.c, e = f.e; let h = SEA + spline(COAST, c);
    const inland = step(R.mountainCoast[0], R.mountainCoast[1], c);
    // hills: low where erosion is high
    const hills = 1 - step(.35, .8, e);
    h += (fbm(x / 160, z / 160, 4) - .5) * (6 + 34 * hills) + (noise(x / 37, z / 37) - .5) * (2 + 5 * hills);
    // mountains where erosion is low, only inland
    const mt = (1 - step(R.mountainErosion[0], R.mountainErosion[1], e)) * inland; B.mount = mt; B.slope = 0;
    if (mt > 0) {
      const m = mountains(x, z), amp = R.peak * mt; let gx = MG[0] * amp, gz = MG[1] * amp; const g = Math.hypot(gx, gz); B.slope = g;
      // gullies, strongest on middling slopes; the second octave follows the first one's slope
      const k = Math.min(1, g * 1.3) * mt, g1 = gullies(x, z, gx, gz, 46);
      h += 6 + Math.pow(m, 1.3) * amp - k * (g1 + 1) * 5;
      h -= k * (gullies(x, z, gx - k * 3 * g1, gz, 19) + 1) * 2.2;
      // cliffs: in some ranges the rock lies in beds, and the slope breaks into steps (a steep riser, a gentle bench) with the beds
      const TR = R.terrace; if (TR && h > SEA + 24) { const tm = step(.45, .62, noise(x / TR.scale - 71, z / TR.scale + 23)) * mt * TR.strength * step(SEA + 24, SEA + 44, h);
        if (tm > 0) { const s = TR.step, tilt = (noise(x / 400 + 5, z / 400 - 9) - .5) * 14, n = (h + tilt) / s, i = Math.floor(n), f = n - i, g = f < TR.flat ? f * .22 / TR.flat : .22 + (f - TR.flat) / (1 - TR.flat) * .78; h += (( i + g) * s - tilt - h) * tm; } }
    }
    // plateaus: tablelands with cliff edges where weirdness is high and the land is not mountainous
    const pl = step(.66, .72, f.w) * inland * (1 - mt) * (1 - step(.55, .75, e)); B.plateau = pl;
    if (pl > 0) { const top = SEA + 40 + (noise(x / 90, z / 90) - .5) * 8 + step(.6, .64, noise(x / 70 + 12, z / 70)) * 18; h += Math.max(0, top - h) * pl; }
    // dunes: long swells where it is hot, dry and low (they lean with the wind: a sharp side and a gentle one)
    const dune = step(.72, .82, f.t) * (1 - step(.14, .26, f.m)) * (1 - mt) * (1 - pl) * step(.47, .52, c);
    if (dune > 0) { const q = noise(x / 60 + z / 140, z / 60 - x / 300) * .7 + noise(x / 23, z / 31) * .3, ridge = q - Math.floor(q * 3) / 3; h += dune * (ridge * 3 * 9 + (noise(x / 200, z / 200) - .5) * 6); }
    // rare landforms
    B.spot = ''; B.spotD = 9; B.crater = 0; const S = spotAt(x, z);
    if (S) {
      const s = S.s, d = S.d, base = h; B.spot = S.kind; B.spotD = d;
      if (S.kind === 'dome' && d < 1) { const u = Math.sqrt(1 - d * d); h = Math.max(h, base + s.top * Math.pow(u, .55) + (noise(x / 9, z / 9) - .5) * 4 * u); }
      else if (S.kind !== 'dome' && d < 1.6) {
        const cone = d < 1 ? Math.pow(1 - d, 1.25) : 0, apron = d < 1.6 ? (1 - step(.8, 1.6, d)) * 4 : 0, rim = s.top * Math.pow(1 - .22, 1.25), cr = .2;
        let v = base + s.top * cone + apron + (noise(x / 13, z / 13) - .5) * 5 * cone;
        if (d < cr) { const floor = base + rim - (S.kind === 'caldera' ? 26 : 14); v = Math.min(v, floor + (base + rim - floor) * Math.pow(d / cr, 3)); B.crater = 1 - d / cr; }
        else if (d < .26) v = Math.max(v, base + rim);   // the rim holds whatever is inside
        h = Math.max(h, v);
      }
    }
    if (h > 200) h = 200 + 40 * (1 - Math.exp((200 - h) / 60));   // summits eased in below the top of the world
    B.h = h; return B;
  }
  // ---- rivers: a drainage network from the mountains to the sea (rivers.js); they cut channels and valleys into the land
  const RIV = createRivers({ R: R.rivers, land: (x, z) => land(x, z), fields: (x, z) => fields(x, z), hash, SEA });
  // ---- lakes: one possible per cell, a bowl under a level and a closed rim
  const lakes = new Map(), LC = R.lakeCell;
  function lake(i, j) {
    const key = i * 67108864 + j; let L = lakes.get(key); if (L !== undefined) return L; if (lakes.size > 4000) lakes.clear(); L = null;
    if (hash(i * 31 + 7, j * 17 - 3) < R.lakeChance) {
      const x = Math.floor((i + .3 + .4 * hash(i * 3 + 1, j - 5)) * LC), z = Math.floor((j + .3 + .4 * hash(i - 7, j * 3 + 2)) * LC), r = R.lakeRadius[0] + hash(i + 9, j * 5) * (R.lakeRadius[1] - R.lakeRadius[0]);
      const c = land(x, z).h; let lo = c, hi = c, ok = B.mount < .35 && B.plateau < .2 && c > SEA + 6 && c < SEA + 100;
      for (let a = 0; a < 12 && ok; a++) { const q = land(x + Math.round(Math.cos(a * .5236) * r * 1.2), z + Math.round(Math.sin(a * .5236) * r * 1.2)).h; lo = Math.min(lo, q); hi = Math.max(hi, q); }
      if (ok && hi - lo < 16 && !RIV.near(x, z, r + 30)) L = { x, z, r, level: Math.floor(lo) - 1, depth: 3 + hash(i * 5, j + 3) * 6 };
    }
    lakes.set(key, L); return L;
  }
  /** the lake that owns a column: writes LK {level, d: distance in radii (<1 inside)}, or returns null */
  const LK = { level: 0, d: 0, depth: 0 }, lakesNear = near3((i, j) => lake(i, j));
  function lakeAt(x, z) {
    for (const L of lakesNear(Math.floor(x / LC), Math.floor(z / LC))) {
      const ang = Math.atan2(z - L.z, x - L.x), wob = 1 + (noise(ang * 1.3 + L.x * .01, L.z * .01) - .5) * .5 + (noise(x / 9, z / 9) - .5) * .12;
      const d = Math.hypot(x - L.x, z - L.z) / (L.r * wob); if (d < 1.35) { LK.level = L.level; LK.d = d; LK.depth = L.depth; return LK; }
    }
    return null;
  }
  // ---- ponds: small shallow lakes in low, wet, flat land; the same bowl and rim as a lake, so each is one level and closed
  const ponds = new Map(), PC = R.pondCell;
  function pond(i, j) {
    const key = i * 67108864 + j; let P = ponds.get(key); if (P !== undefined) return P; if (ponds.size > 20000) ponds.clear(); P = null;
    const x = Math.floor((i + .2 + .6 * hash(i * 3 - 7, j + 41)) * PC), z = Math.floor((j + .2 + .6 * hash(i + 13, j * 3 - 2)) * PC), f = fields(x, z);
    const wet = step(.55, .75, f.m) * step(.3, .5, f.t) + step(.45, .6, f.m) * step(.12, .3, f.t) * .6;   // cold wet land has bogs too
    if (hash(i * 17 + 3, j * 23 - 9) < wet * R.pondChance) {
      const r = R.pondRadius[0] + hash(i + 5, j * 7) * (R.pondRadius[1] - R.pondRadius[0]), c = land(x, z).h; let lo = c, hi = c, ok = B.mount < .1 && B.plateau < .1 && !B.spot && c > SEA + 1 && c < SEA + 14;
      for (let a = 0; a < 8 && ok; a++) { const q = land(x + Math.round(Math.cos(a * .785) * r * 1.3), z + Math.round(Math.sin(a * .785) * r * 1.3)).h; lo = Math.min(lo, q); hi = Math.max(hi, q); }
      if (ok && hi - lo < 4 && !RIV.near(x, z, r + 8)) P = { x, z, r, level: Math.floor(lo), depth: 1 + hash(i * 9, j + 1) * 2 };
    }
    ponds.set(key, P); return P;
  }
  const PK = { level: 0, d: 0, depth: 0 }, pondsNear = near3((i, j) => pond(i, j));
  function pondAt(x, z) {
    for (const P of pondsNear(Math.floor(x / PC), Math.floor(z / PC))) {
      const d = Math.hypot(x - P.x, z - P.z) / (P.r * (1 + (noise(x / 6 + P.x, z / 6) - .5) * .5));
      if (d < 1.4) { PK.level = P.level; PK.d = d; PK.depth = P.depth; return PK; }
    }
    return null;
  }
  /**
   * The finished height of a column and its water: writes OUT {h, water (level, 0 = dry), river (channel 0..1), lake}.
   * Water levels: SEA for the sea and the rivers (one body), a lake's own level inside its bowl.
   */
  const OUT = { h: 0, water: 0, river: 0, top: 0, fall: 0, bank: 0, lake: false, pond: false };
  function column(x, z) {
    let h = land(x, z).h; OUT.lake = false; OUT.pond = false; OUT.river = 0; OUT.top = 0; OUT.fall = 0; OUT.bank = 0;
    const b6 = h, b0 = B.mount, b1 = B.slope, b2 = B.plateau, b3 = B.spot, b4 = B.spotD, b5 = B.crater;   // lakes, ponds and craters ask land() elsewhere: B is put back at the end
    // a river: its valley walls slope down to the banks, the banks hold the water, the channel is a trough under its surface
    const inLake = lakeAt(x, z), rq = h >= SEA && !inLake ? RIV.query(x, z) : null;   // in the sea or a lake the river is that water: it ends there
    if (rq) {   // (rq is shared: everything needed is read now, before anything else asks for a river)
      const top = rq.top, rim = Math.ceil(top), d = rq.d, w = rq.w, fall = rq.fall;
      // (where the land dips below the river, a bank that slopes down to it holds the water: no wall)
      if (d >= w) { h = Math.min(h, rim + (d - w) * rq.wall); if (top > SEA + .35) h = Math.max(h, rim - Math.max(0, d - w - 1.2) * R.rivers.levee); if (d < w + 2.5 && top > SEA + .35 && !rq.pool) OUT.bank = 1; }
      else if (top > SEA + .35) { const depth = R.rivers.depth[0] + w * R.rivers.depth[1] + (fall ? 2 : 0); h = Math.min(h, Math.ceil(top) - 1 - Math.max(1, Math.round(depth * (1 - (d / w) ** 2)))); OUT.river = 1; OUT.top = top; OUT.fall = fall && fall.top; }
      else { h = Math.min(h, SEA - 1 - Math.floor(2 * (1 - (d / w) ** 2))); OUT.river = 1; }   // the mouth: one with the sea
    }
    const L = inLake;
    if (L) {
      if (L.d < 1) { h = Math.min(h, L.level - L.depth * (1 - L.d * L.d)); OUT.lake = true; }   // the bowl
      else if (h < L.level + 1) h = L.level + 1;   // the rim: never below the level + 1, so the lake is closed
    }
    // a crater lake: the crater is closed by its rim, its water stands a few blocks under the rim's lowest point
    let crater = 0; if (b5 > 0 && b3 === 'caldera' && !L) { spotAt(x, z); crater = Math.floor(spotRimLevel()); if (h >= crater) crater = 0; }
    const P = !L && !crater && !OUT.river && h > SEA ? pondAt(x, z) : null;
    if (P) {
      if (P.d < 1) { h = Math.min(h, P.level - P.depth * (1 - P.d * P.d) + .5); OUT.pond = true; }
      else if (h < P.level + 1) h = P.level + 1;
    }
    OUT.h = Math.max(4, Math.min(H - 10, Math.floor(h)));
    OUT.water = OUT.lake && OUT.h < L.level ? L.level : crater && OUT.h < crater ? crater : OUT.pond && OUT.h < P.level ? P.level : OUT.top ? Math.ceil(OUT.top) - 1 : OUT.h < SEA ? SEA : 0;
    if (OUT.water && OUT.water !== SEA && !OUT.lake) OUT.lake = !OUT.pond;   // a crater lake counts as a lake
    B.h = b6; B.mount = b0; B.slope = b1; B.plateau = b2; B.spot = b3; B.spotD = b4; B.crater = b5;
    return OUT;
  }
  /** the water level of the crater of the spot last found (the rim's height minus 3, the same for every column of it) */
  function spotRimLevel() { const s = SP.s; if (!s.level) { let lo = Infinity; for (let a = 0; a < 16; a++) { const d = .23 * s.r; lo = Math.min(lo, land(s.x + Math.round(Math.cos(a * .3927) * d), s.z + Math.round(Math.sin(a * .3927) * d)).h); } s.level = Math.floor(lo) - 3; } return s.level; }
  /** the rare landforms within r blocks of a point, nearest first: [{kind, x, z, r}] (/go uses it) */
  function spotsWithin(x, z, r) { const out = [], n = Math.ceil(r / SC); for (let j = Math.floor(z / SC) - n; j <= Math.floor(z / SC) + n; j++) for (let i = Math.floor(x / SC) - n; i <= Math.floor(x / SC) + n; i++) { const S = spot(i, j); if (S && Math.hypot(S.x - x, S.z - z) <= r) out.push(S); } return out.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)); }
  return { fields, land, column, lakeAt, spotAt, spotsWithin, rivers: RIV, B, OUT };
}
