// Binary greedy mesher (Project 1) for full cubes. kd[i] === 1 marks an opaque cube; everything else (air, water, slabs,
// stairs, layers, partial sand) does not hide a cube's face, and is meshed by shapeMesher.js. kd[i] === 4 marks a cutout
// cube (see-through leaves): a second pass meshes those, hidden only by opaque cubes, so faces between two leaf blocks
// are kept (you look through one leaf block into the next, like Minecraft's fancy leaves).
// Buffer layout: i = y + H*(x+o) + H*W*(z+o), x and z from -o..n+o-1 (o border cells on each side; the light engine needs
// a wide border, the mesher only reads one).
// With lighting (lit = true) each visible face gets its corner light + AO (lib/lighting.js); only faces whose 4 corners
// are equal can merge, and only with faces of the same light (Minecraft-style smooth lighting stays exact).
import { quad } from './buffers.js';
import { faceLight, lightFromKey } from './lighting.js';

const ctz = x => 31 - Math.clz32(x & -x);
let gN = 0, full0, full1, full2, cut0, cut1, cut2, planePool = [], planeUsed = [];
function ensure(n) { if (gN === n) return; gN = n; const nn = n * n; full0 = new Int32Array(nn); full1 = new Int32Array(nn); full2 = new Int32Array(nn); cut0 = new Int32Array(nn); cut1 = new Int32Array(nn); cut2 = new Int32Array(nn); planePool = []; planeUsed = []; }

/** tileOf(id, face) -> tile index. merge=false disables rectangle merging (debug option). */
export function greedy(a, kd, W, H, n, cOff, tileOf, merge, o = 1, lit = false) {
  ensure(n); full0.fill(0); full1.fill(0); full2.fill(0);
  let any = 0, anyCut = 0;
  const sX = H, sZ = H * W, base0 = cOff + o * sX + o * sZ;
  for (let z = 0; z < n; z++) {
    const bz = base0 + z * sZ;
    for (let x = 0; x < n; x++) {
      const bx = bz + x * sX, bitX = 1 << x, bitZ = 1 << z, yOff = z * n, zOff = x * n;
      for (let y = 0; y < n; y++) {
        const k = kd[bx + y]; if (k !== 1 && k !== 4) continue;
        if (k === 4 && !anyCut) { anyCut = 1; cut0.fill(0); cut1.fill(0); cut2.fill(0); }
        const A = k === 1 ? (any = 1, full0) : cut0, B = k === 1 ? full1 : cut1, C = k === 1 ? full2 : cut2;
        A[y + yOff] |= bitX; B[z + zOff] |= 1 << y; C[x + y * n] |= bitZ;
      }
    }
  }
  if (!any && !anyCut) return;
  const full = [full0, full1, full2], cut = [cut0, cut1, cut2], mask = n < 32 ? (1 << n) - 1 : -1;
  for (let pass = 0; pass < 2; pass++) for (let d = 0; d < 3; d++) {
    if (pass === 0 ? !any : !anyCut) break;
    const fd = pass ? cut[d] : full[d], od = full[d];   // own cells, and the cells that hide their faces (opaque cubes)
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
          const O = od[i + jn], nF = pos ? (O >>> 1) | (f << (n - 1)) : (O << 1) | f;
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
