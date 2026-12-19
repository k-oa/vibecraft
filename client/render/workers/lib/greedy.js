// Binary greedy mesher (Project 1) for full opaque cubes only. kd[i] === 1 marks an opaque cube; everything else
// (air, water, slabs, stairs, layers, partial sand) does not hide a cube's face, and is meshed by shapeMesher.js.
// Buffer layout: i = y + H*(x+o) + H*W*(z+o), x and z from -o..n+o-1 (o border cells on each side; the light engine needs
// a wide border, the mesher only reads one).
// With lighting (lit = true) each visible face gets its corner light + AO (lib/lighting.js); only faces whose 4 corners
// are equal can merge, and only with faces of the same light (Minecraft-style smooth lighting stays exact).
import { quad } from './buffers.js';
import { faceLight, lightFromKey } from './lighting.js';

const ctz = x => 31 - Math.clz32(x & -x);
let gN = 0, full0, full1, full2, planePool = [], planeUsed = [];
function ensure(n) { if (gN === n) return; gN = n; const nn = n * n; full0 = new Int32Array(nn); full1 = new Int32Array(nn); full2 = new Int32Array(nn); planePool = []; planeUsed = []; }

/** tileOf(id, face) -> tile index. merge=false disables rectangle merging (debug option). */
export function greedy(a, kd, W, H, n, cOff, tileOf, merge, o = 1, lit = false) {
  ensure(n); full0.fill(0); full1.fill(0); full2.fill(0);
  let any = 0;
  const sX = H, sZ = H * W, base0 = cOff + o * sX + o * sZ;
  for (let z = 0; z < n; z++) {
    const bz = base0 + z * sZ;
    for (let x = 0; x < n; x++) {
      const bx = bz + x * sX, bitX = 1 << x, bitZ = 1 << z, yOff = z * n, zOff = x * n;
      for (let y = 0; y < n; y++) { if (kd[bx + y] !== 1) continue; any = 1; full0[y + yOff] |= bitX; full1[z + zOff] |= 1 << y; full2[x + y * n] |= bitZ; }
    }
  }
  if (!any) return;
  const full = [full0, full1, full2], mask = n < 32 ? (1 << n) - 1 : -1;
  for (let d = 0; d < 3; d++) {
    const fd = full[d];
    for (let si = 0; si < 2; si++) {
      const s = si ? -1 : 1, pos = s > 0, face = d * 2 + si;
      planeUsed.length = 0; const planes = new Map();
      // 1. visible faces a whole column at a time, sorted into one bit plane per tile and depth
      for (let j = 0; j < n; j++) {
        const jn = j * n;
        for (let i = 0; i < n; i++) {
          const F = fd[i + jn]; if (!F) continue;
          let px, py, pz;
          if (d === 0) { px = pos ? n : -1; py = i; pz = j; } else if (d === 1) { px = j; py = pos ? n : -1; pz = i; } else { px = i; py = j; pz = pos ? n : -1; }
          const Y = py + cOff, nk = Y < 0 ? 1 : Y >= H ? 0 : kd[Y + sX * (px + o) + sZ * (pz + o)], f = nk === 1 ? 1 : 0;
          const nF = pos ? (F >>> 1) | (f << (n - 1)) : (F << 1) | f;
          let open = F & ~nF; if (n < 32) open &= mask;
          while (open) {
            const k = ctz(open); open &= open - 1;
            let vx, vy, vz;
            if (d === 0) { vx = k; vy = i; vz = j; } else if (d === 1) { vx = j; vy = k; vz = i; } else { vx = i; vy = j; vz = k; }
            const ci = cOff + vy + sX * (vx + o) + sZ * (vz + o), t = tileOf(a[ci], face);
            let key = t * n + k;
            if (lit) {
              const fy = cOff + vy + (d === 1 ? s : 0), lk = faceLight(ci + (d === 0 ? s * sX : d === 1 ? s : s * sZ), fy, d);
              if (lk < 0 || !merge) { emit(d, s, pos, i, j, k, 1, 1, t, cOff); continue; }   // corners differ: a quad of its own
              key += lk * 512 * n;
            }
            let pl = planes.get(key);
            if (!pl) { pl = planePool.pop() || new Int32Array(n); pl.fill(0); planes.set(key, pl); planeUsed.push(pl); }
            pl[j] |= 1 << i;
          }
        }
      }
      // 2. merge each plane into rectangles
      planes.forEach((m, key) => {
        const k = key % n, tk = (key - k) / n, t = tk % 512;
        if (lit) lightFromKey((tk - t) / 512);
        for (let j = 0; j < n; j++) {
          while (m[j]) {
            const i = ctz(m[j]); let w = 1, h = 1;
            if (merge) { const inv = ~(m[j] >>> i); w = inv ? ctz(inv) : 32; }
            const bits = w === 32 ? -1 : ((1 << w) - 1) << i; m[j] &= ~bits;
            if (merge) while (j + h < n && (m[j + h] & bits) === bits) { m[j + h] &= ~bits; h++; }
            emit(d, s, pos, i, j, k, w, h, t, cOff);
          }
        }
      });
      for (let p = 0; p < planeUsed.length; p++) planePool.push(planeUsed[p]);
    }
  }
}
function emit(d, s, pos, i, j, k, w, h, t, cOff) {
  const od = k + (pos ? 1 : 0);
  if (d === 0) quad(od, i + cOff, j, 0, 1, 0, 0, 0, 1, w, h, t, 0, s, false);
  else if (d === 1) quad(j, od + cOff, i, 0, 0, 1, 1, 0, 0, w, h, t, 1, s, false);
  else quad(i, j + cOff, od, 1, 0, 0, 0, 1, 0, w, h, t, 2, s, false);
}
