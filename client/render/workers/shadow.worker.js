// Sun shadows as a horizon map: for every column of a heightmap around the camera, the height S above which a point sees the sun. One sweep from the sun's side computes it:
//     S(p) = max(top(p), S(p + one step towards the sun) - step length * tan(sun elevation))
// so a mountain's shadow reaches as far as the mountain is high, trees cast small ones, and the shader needs one texel fetch per pixel (render/terrain/TerrainPass.js).
// Two levels: 512 x 512 columns of 1 block around the camera (trees, buildings) inside 512 x 512 cells of 4 blocks (mountains up to ~1 km away); the fine level's border
// continues the coarse level's shadows. The work is done in Rust (rust/src/far.rs Level).
//   {type:'hm', level, x0, z0, N, cell, cols: Float32Array [x, z, top]...}   heightmap (cols: columns that players changed, top = first y above them)
//   {type:'sweep', id, dir: [x, y, z]}  ->  {sweep: id, levels: [{level, x0, z0, N, cell, S: Float32Array}], ms}
import { serve } from './native.js';

const L = [null, null];
serve((W, data) => {
  if (data.type === 'hm') { const { level, x0, z0, N, cell } = data; W.shadeHeights(data); L[level] = { level, x0, z0, N, cell }; return; }
  if (data.type === 'sweep') { const t0 = performance.now(), out = []; for (const l of [1, 0]) if (L[l]) out.unshift({ ...L[l], S: W.shade(l, data.dir, L[l].N) }); self.postMessage({ sweep: data.id, levels: out, ms: performance.now() - t0 }, out.map(l => l.S.buffer)); }
});
