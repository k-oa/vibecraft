// Light of the full-detail chunks around the player, kept on the main thread for things that are not terrain (players,
// apples, held items): the mesher worker sends each chunk's light with its mesh (render/workers/mesher.worker.js probe).
// get() returns sky << 12 | r << 8 | g << 4 | b, or -1 when the chunk is not loaded (callers assume open sky).
export class LightField {
  constructor(N) { this.N = N; this.chunks = new Map(); }
  set(cx, cz, p) { this.chunks.set(cx + ',' + cz, p); }
  delete(cx, cz) { this.chunks.delete(cx + ',' + cz); }
  clear() { this.chunks.clear(); }
  get(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    const N = this.N, cx = Math.floor(x / N), cz = Math.floor(z / N), p = this.chunks.get(cx + ',' + cz);
    if (!p) return -1;
    if (y > p.y1) return 0xF000; if (y < p.y0) return 0;
    const h = p.y1 - p.y0 + 1; return p.d[y - p.y0 + h * (x - cx * N + N * (z - cz * N))];
  }
  /** highest light level (any channel, sky included) at the cell and its 6 neighbours; 15 when unknown */
  maxNear(x, y, z) {
    let m = 0;
    for (const [dx, dy, dz] of NB) {
      const v = this.get(x + dx, y + dy, z + dz); if (v < 0) return 15;
      m = Math.max(m, v >> 12, (v >> 8) & 15, (v >> 4) & 15, v & 15);
    }
    return m;
  }
}
const NB = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
