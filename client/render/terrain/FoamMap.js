// Where water comes down around the camera, as a small picture for the terrain shader (TerrainPass: foamTex), which draws the foam: N x N cells of one block, wrapping round like
// FlowMap. Per cell: how far the nearest foot of a fall is (smoothed by the texture, so the foam has no seams), how high the water stands there, and how high the fall is.
export const N = 64, REACH = 6;   // REACH: blocks; as far as foam can get
export class FoamMap {
  constructor() { this.data = new Uint8Array(N * N * 4); this.dist = new Float32Array(N * N); this.version = 0; this.any = false; }
  /** feet: [{X, Z, y: surface, high: blocks, grow: 0..1 while it begins or ends}] */
  draw(feet) {
    const { data, dist } = this; dist.fill(REACH); this.any = false;
    for (let i = 0; i < N * N; i++) data[i * 4] = 255;
    for (const f of feet) {
      const late = (1 - f.grow) * REACH + Math.max(0, 1 - f.high / 4) * 1.6; this.any = true;   // a small step in a stream only foams a little
      for (let a = 1 - REACH; a < REACH; a++) for (let b = 1 - REACH; b < REACH; b++) {
        const v = Math.max(0, Math.hypot(a, b) - .5) + late, i = ((f.X + a) % N + N) % N + (((f.Z + b) % N + N) % N) * N; if (v >= dist[i]) continue; dist[i] = v;
        data[i * 4] = Math.round(v / REACH * 255); const y = Math.floor(f.y); data[i * 4 + 1] = y & 255; data[i * 4 + 2] = Math.round((f.y - y) * 255); data[i * 4 + 3] = Math.min(255, Math.round(f.high * 4));
      }
    }
    this.version++;
  }
}
