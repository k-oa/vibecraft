// Which way the water runs around the camera, as a small smooth picture for the terrain shader (TerrainPass: flowTex): N x N cells of CELL blocks, each the current in its middle
// (x, z in blocks per second). It wraps round, so that only cells which come into reach are worked out, some every frame. Because the picture is smoothed, the pattern on a river
// bends without seams, whatever pieces its surface is made of.
export const N = 128, CELL = 2, SPAN = N * CELL, MOST = 5;   // MOST: the fastest water that can be written down
export class FlowMap {
  /** at(x, z): {x, z} or null */
  constructor(at) { this.at = at; this.data = new Uint8Array(N * N * 2).fill(128); this.X = new Int32Array(N * N).fill(0x7fffffff); this.Z = new Int32Array(N * N); this.version = 0; this.i = 0; }
  update(cx, cz, most = 260) {
    const ox = Math.floor(cx / CELL) - N / 2, oz = Math.floor(cz / CELL) - N / 2; let did = 0;
    for (let n = 0; n < 4096 && did < most; n++) {
      const i = this.i = (this.i + 1) % (N * N), a = i % N, b = (i - a) / N, X = ox + ((a - ox) % N + N) % N, Z = oz + ((b - oz) % N + N) % N; if (this.X[i] === X && this.Z[i] === Z) continue;
      this.X[i] = X; this.Z[i] = Z; const r = this.at(X * CELL + 1, Z * CELL + 1), w = v => Math.max(0, Math.min(255, Math.round(128 + v / MOST * 127))); this.data[i * 2] = r ? w(r.x) : 128; this.data[i * 2 + 1] = r ? w(r.z) : 128; did++;
    }
    if (did) this.version++; return did;
  }
}
