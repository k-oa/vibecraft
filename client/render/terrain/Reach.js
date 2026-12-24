// What cannot be seen because no way leads there through open cells ("cave culling", after Minecraft and Sodium): for each section of a full-detail chunk the mesher tells which
// of its six faces are connected (rust/src/mesh.rs `link`; players' changes count). From the section of the eye this is followed from face to face. A line of sight never turns
// round, so each of the eight diagonal directions is walked by itself, with three steps to choose from. What no walk comes to is hidden: the land above a cave, the caves under
// one's feet, a closed cellar. Chunks that are not there (or far ones, without this) count as open.
const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1], OPP = [1, 0, 3, 2, 5, 4], SPAN = 256;   // blocks around the eye
export class Reach {
  constructor(N) { this.N = N; this.Q = 256 / N; this.R = Math.ceil(SPAN / N); this.W = 2 * this.R + 1; const n = this.W * this.W * this.Q; this.links = new Map(); this.seen = new Uint8Array(n); this.been = new Uint8Array(n); this.stack = new Int32Array(n * 8); this.at = null; this.dirty = true; this.t = -1e9; this.ms = 0; }
  key(cx, cz) { return (cx + 1048576) * 2097152 + cz + 1048576; }
  /** links: Uint8Array, six per section from below, or null when the chunk goes */
  set(cx, cz, links) { const k = this.key(cx, cz); if (links) this.links.set(k, links); else this.links.delete(k); this.dirty = true; }
  /** once per frame; works something out only when the eye entered another section or chunks have changed */
  update(x, y, z) {
    const N = this.N, a = Math.floor(x / N), b = Math.floor(y / N), c = Math.floor(z / N), moved = !this.at || this.at[0] !== a || this.at[1] !== b || this.at[2] !== c, t = performance.now(); if (!moved && (!this.dirty || t - this.t < 100)) return;
    this.dirty = false; this.t = t; this.at = [a, b, c]; this.off = b < 0 || b >= this.Q; if (this.off) return; const { R, W, Q, seen, been, stack } = this; seen.fill(0);
    const near = new Array(W * W); for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) near[i + j * W] = this.links.get(this.key(a + i - R, c + j - R));
    for (let o = 0; o < 8; o++) {
      const D = [o & 1, 2 + (o >> 1 & 1), 4 + (o >> 2 & 1)]; been.fill(0); let n = 0; stack[n++] = (R + R * W + b * W * W) * 8 + 7;
      while (n) {
        const s = stack[--n], from = s & 7, i = s >> 3, bit = 1 << from; if (been[i] & bit) continue; been[i] |= bit; seen[i] = 1; const q = i % (W * W), X = q % W, Z = (q - X) / W, Y = (i - q) / (W * W), L = near[q], open = from === 7 || !L ? 63 : L[Y * 6 + from];
        for (const d of D) { if (!(open >> d & 1)) continue; const u = X + DX[d], v = Y + DY[d], w = Z + DZ[d]; if (u < 0 || w < 0 || v < 0 || u >= W || w >= W || v >= Q) continue; stack[n++] = (u + w * W + v * W * W) * 8 + OPP[d]; }
      }
    }
    this.ms = performance.now() - t;
  }
  /** can section s of chunk (cx, cz) be seen, as far as this knows? */
  has(cx, s, cz) { if (!this.at || this.off) return true; const i = cx - this.at[0] + this.R, j = cz - this.at[2] + this.R; return i < 0 || j < 0 || i >= this.W || j >= this.W || s < 0 || s >= this.Q || this.seen[i + j * this.W + s * this.W * this.W] === 1; }
  /** is no part of a box (blocks) to be seen? */
  hides(x0, y0, z0, x1, y1, z1) { const N = this.N, f = Math.floor; for (let a = f(x0 / N); a <= f(x1 / N); a++) for (let c = f(z0 / N); c <= f(z1 / N); c++) for (let b = f(y0 / N); b <= f(y1 / N); b++) if (this.has(a, b, c)) return false; return true; }
}
