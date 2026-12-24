// Light engine: Minecraft's flood-fill lighting with RGB block light.
//
// Two light fields per cell, exactly Minecraft's rules:
//   sky light   0..15  - 15 above the ground; going straight DOWN at 15 through clear cells it stays 15
//   block light 0..15 per channel (r, g, b) - from emitting blocks (a Minecraft torch is 14)
// Light entering a cell drops by max(1, opacity of that cell) (air 0 -> 1 per block, leaves / water 1, opaque cubes block).
// Shaped blocks (slabs, stairs, layers, partial sand) block light only through faces they fill completely - Minecraft's
// "use shape for light occlusion": a bottom slab stops light going down, not sideways.
// The three colour channels propagate independently, so a red and a blue torch mix to magenta where both reach.
//
// Like Starlight, light is computed for a whole region at once instead of with Minecraft's incremental add/remove queues:
// the client rebuilds a chunk's mesh after every edit anyway, and a full BFS over a fresh region is simpler and has no
// removal pass. Starlight ideas used here: sky light initialised per column from the top (no BFS above the ground),
// BFS seeded only where a lit column meets a darker neighbour, flat typed arrays + an int ring queue (no objects, no
// hash sets), per-cell opacity / face masks precomputed once per region instead of shape lookups in the inner loop.
//
// Layout: index i = y + sX * x + sZ * z (sX = HY, sZ = HY * WX), the same as the mesher's buffers.
import { packRGB } from '../registry/BlockRegistry.js';
import { SHAPE } from '../registry/BlockRegistry.js';

export { packRGB };
export const OPAQUE = 64;            // M bit: light never enters the cell
const OPP = [1, 0, 3, 2, 5, 4];
const QN = 1 << 20, QM = QN - 1;     // ring queue (indices)

export function createLightEngine(reg, liquids, shapes) {
  // face mask per (id, state): bit f = face f is completely filled (light cannot cross it), OPAQUE = full opaque cube
  const maskLUT = new Int16Array(256 * 256 * 2).fill(-1);
  function maskOf(id, st, aboveSame) {
    const k = (id * 256 + st) * 2 + (aboveSame ? 1 : 0); let m = maskLUT[k];
    if (m < 0) {
      if (reg.lightOpacity[id] >= 15) m = OPAQUE | 63;
      else if (reg.shape[id] === SHAPE.CUBE || reg.shape[id] === SHAPE.NONE || reg.shape[id] === SHAPE.TORCH || reg.shape[id] === SHAPE.SWITCH || reg.shape[id] === SHAPE.CROSS) m = 0;
      else { const f = shapes.info(id, st, aboveSame).full; m = 0; for (let i = 0; i < 6; i++) if (f[i]) m |= 1 << i; if (m === 63) m |= OPAQUE; }   // full sand, 8 snow layers: a cube
      maskLUT[k] = m;
    }
    return m;
  }
  const isFluid = new Uint8Array(256); for (let id = 1; id < 256; id++) if (reg.def(id) && reg.shape[id] === SHAPE.FLUID) isFluid[id] = 1;
  let Q = new Int32Array(QN);

  /**
   * Per-cell masks and opacities for cells yLow <= y < top (above top: air; below R.yLow, default 0: treated as solid -
   * the generator makes no caves, so the caller passes the lowest surface / edit there and the deep stone is skipped).
   * Emitting cells are listed in R.emitters (Int32Array, grown when needed), R.ne of them.
   */
  function prepare(R) {
    const { a, st, lq, WX, WZ, HY, top, M, OP } = R, sX = HY, sZ = HY * WX, lo = liquids.lightOpacity, yLow = Math.max(0, Math.min(R.yLow || 0, top));
    let ne = 0, em = R.emitters || (R.emitters = new Int32Array(256));
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const b = sX * x + sZ * z;
      M.fill(0, b + top, b + HY); OP.fill(0, b + top, b + HY);
      if (yLow) { M.fill(OPAQUE | 63, b, b + yLow); OP.fill(15, b, b + yLow); }
      for (let y = yLow; y < top; y++) {
        const i = b + y, id = a[i];
        if (!id) { const l = lq[i]; M[i] = 0; OP[i] = l ? lo[l >> 8] : 0; continue; }
        const m = maskOf(id, st[i], isFluid[id] && y + 1 < HY && a[i + 1] === id);
        M[i] = m;
        if (m & OPAQUE) { OP[i] = 15; continue; }
        const l = lq[i]; let o = reg.lightOpacity[id]; if (l && lo[l >> 8] > o) o = lo[l >> 8]; OP[i] = o;
        if (reg.lightEmit[id]) { if (ne === em.length) { const g = new Int32Array(ne * 2); g.set(em); em = R.emitters = g; } em[ne++] = i; }
      }
    }
    R.ne = ne;
  }

  /** sky light: columns from the top, then BFS from where a lit column meets a darker cell */
  function sky(R) {
    const { WX, WZ, HY, M, OP, sky } = R, sX = HY, sZ = HY * WX, top = Math.min(HY, R.top ?? HY);
    const floor = R.floor && R.floor.length >= WX * WZ ? R.floor : (R.floor = new Int16Array(WX * WZ));
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const b = sX * x + sZ * z; let y = top - 1;   // everything above `top` is air
      // 15 continues down while the cell is clear and no full face separates it from the cell above
      while (y >= 0 && OP[b + y] === 0 && !(M[b + y] & 4) && !(y + 1 < HY && (M[b + y + 1] & 8))) y--;
      // y = first cell that does not get 15 (or -1)
      const f = y + 1; floor[x + z * WX] = f;
      sky.fill(0, b, b + f); sky.fill(15, b + f, b + HY);
    }
    let qh = 0, qt = 0;
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const f = floor[x + z * WX], b = sX * x + sZ * z;
      let hi = f;   // cells f..hi-1 border a neighbour column that is darker there
      if (x > 0) hi = Math.max(hi, floor[x - 1 + z * WX]); if (x + 1 < WX) hi = Math.max(hi, floor[x + 1 + z * WX]);
      if (z > 0) hi = Math.max(hi, floor[x + (z - 1) * WX]); if (z + 1 < WZ) hi = Math.max(hi, floor[x + (z + 1) * WX]);
      if (f >= HY) continue;
      Q[qt++ & QM] = b + f;                                // the lowest 15: light goes down (and sideways) from it
      for (let y = f + 1; y < hi && y < HY; y++) Q[qt++ & QM] = b + y;
    }
    // BFS
    while (qh !== qt) {
      const i = Q[qh++ & QM], L = sky[i]; if (L <= 1) continue;
      const y = i % HY, t = (i - y) / HY, x = t % WX, z = (t - x) / WX, mi = M[i];
      for (let f = 0; f < 6; f++) {
        let j;
        if (f === 0) { if (x + 1 >= WX) continue; j = i + sX; } else if (f === 1) { if (x === 0) continue; j = i - sX; }
        else if (f === 2) { if (y + 1 >= HY) continue; j = i + 1; } else if (f === 3) { if (y === 0) continue; j = i - 1; }
        else if (f === 4) { if (z + 1 >= WZ) continue; j = i + sZ; } else { if (z === 0) continue; j = i - sZ; }
        if ((mi >> f) & 1) continue; const mj = M[j]; if ((mj & OPAQUE) || ((mj >> OPP[f]) & 1)) continue;
        const o = OP[j], nl = L - (f === 3 && L === 15 && o === 0 ? 0 : o || 1);
        if (nl > sky[j]) { sky[j] = nl; Q[qt++ & QM] = j; }
      }
    }
  }

  /** RGB block light from the emitters found by prepare() */
  function block(R) {
    const { a, WX, WZ, HY, M, OP, blk, emitters, ne } = R, sX = HY, sZ = HY * WX;
    blk.fill(0, 0, WX * WZ * HY);
    let qh = 0, qt = 0;
    for (let k = 0; k < ne; k++) { const i = emitters[k]; blk[i] = reg.lightEmit[a[i]]; Q[qt++ & QM] = i; }
    while (qh !== qt) {
      const i = Q[qh++ & QM], L = blk[i]; if (!(L & 0xEEE)) continue;   // every channel <= 1: nothing to give
      const r = L >> 8, g = (L >> 4) & 15, b = L & 15;
      const y = i % HY, t = (i - y) / HY, x = t % WX, z = (t - x) / WX, mi = M[i];
      for (let f = 0; f < 6; f++) {
        let j;
        if (f === 0) { if (x + 1 >= WX) continue; j = i + sX; } else if (f === 1) { if (x === 0) continue; j = i - sX; }
        else if (f === 2) { if (y + 1 >= HY) continue; j = i + 1; } else if (f === 3) { if (y === 0) continue; j = i - 1; }
        else if (f === 4) { if (z + 1 >= WZ) continue; j = i + sZ; } else { if (z === 0) continue; j = i - sZ; }
        if ((mi >> f) & 1) continue; const mj = M[j]; if ((mj & OPAQUE) || ((mj >> OPP[f]) & 1)) continue;
        const d = OP[j] || 1, cur = blk[j];
        const nr = r - d, ng = g - d, nb = b - d, cr = cur >> 8, cg = (cur >> 4) & 15, cb = cur & 15;
        if (nr > cr || ng > cg || nb > cb) {
          blk[j] = (nr > cr ? nr : cr) << 8 | (ng > cg ? ng : cg) << 4 | (nb > cb ? nb : cb);
          Q[qt++ & QM] = j;
        }
      }
    }
  }

  /**
   * Dynamic light (held torches) in a small box: levels in 1/16 steps, so a source between cell centres gives smooth
   * values; seeds = [index, r16, g16, b16]... Same occlusion rules as block light. Output rgb: Uint8Array(3 * cells).
   */
  function dynamic(R, seeds, out) {
    const { WX, WZ, HY, M, OP } = R, sX = HY, sZ = HY * WX, n = WX * WZ * HY;
    out.fill(0, 0, n * 3);
    let qh = 0, qt = 0;
    for (let k = 0; k < seeds.length; k += 4) {
      const i = seeds[k]; if (i < 0 || i >= n || (M[i] & OPAQUE)) continue;
      let ch = false; for (let c = 0; c < 3; c++) if (seeds[k + 1 + c] > out[i * 3 + c]) { out[i * 3 + c] = seeds[k + 1 + c]; ch = true; }
      if (ch) Q[qt++ & QM] = i;
    }
    while (qh !== qt) {
      const i = Q[qh++ & QM], r = out[i * 3], g = out[i * 3 + 1], b = out[i * 3 + 2];
      if (r <= 16 && g <= 16 && b <= 16) continue;
      const y = i % HY, t = (i - y) / HY, x = t % WX, z = (t - x) / WX, mi = M[i];
      for (let f = 0; f < 6; f++) {
        let j;
        if (f === 0) { if (x + 1 >= WX) continue; j = i + sX; } else if (f === 1) { if (x === 0) continue; j = i - sX; }
        else if (f === 2) { if (y + 1 >= HY) continue; j = i + 1; } else if (f === 3) { if (y === 0) continue; j = i - 1; }
        else if (f === 4) { if (z + 1 >= WZ) continue; j = i + sZ; } else { if (z === 0) continue; j = i - sZ; }
        if ((mi >> f) & 1) continue; const mj = M[j]; if ((mj & OPAQUE) || ((mj >> OPP[f]) & 1)) continue;
        const d = (OP[j] || 1) * 16, o = j * 3; let ch = false;
        const nr = r - d, ng = g - d, nb = b - d;
        if (nr > out[o]) { out[o] = nr; ch = true; } if (ng > out[o + 1]) { out[o + 1] = ng; ch = true; } if (nb > out[o + 2]) { out[o + 2] = nb; ch = true; }
        if (ch) Q[qt++ & QM] = j;
      }
    }
  }

  return { prepare, sky, block, dynamic, maskOf };
}

/** allocate the per-region arrays for a region of WX x WZ columns of HY cells */
export function lightRegion(WX, WZ, HY, old) {
  const n = WX * WZ * HY;
  if (old && old.cap >= n) { Object.assign(old, { WX, WZ, HY }); return old; }
  return { WX, WZ, HY, cap: n, M: new Uint8Array(n), OP: new Uint8Array(n), sky: new Uint8Array(n), blk: new Uint16Array(n), emitters: null, ne: 0, floor: null };
}
