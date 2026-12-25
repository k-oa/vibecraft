// Mesher worker: meshes of full-detail chunks (scale 1) and far terrain (scale 2..64), and the light of things held in the hand. The work is done in Rust (native.js, rust/src).
// The terrain is generated here from the seed; only edits (cells that players changed) come with each job.
//   {type:'init', blocks, liquids, worldgen, seed, native}, {type:'tile'...}, {type:'make'...} (shared/worldgen/TileShare.js)
//   {key, x0, z0, sc, edits: Int32Array [x,y,z,packed]..., N, merge, trees, smooth, fancy, leafDepth}  ->  {key, out:[{p, gr, bb, tr, lit, cave, sec}], probe, links, ms}
//   {type:'dyn', id, x0, y0, z0, S, edits, src: [x,y,z, r,g,b]..., same}                    ->  {dyn: id, x0, y0, z0, S, rgb: Uint8Array(S^3 * 4), ms}
import { serve } from './native.js';

serve((W, data) => {
  const t0 = performance.now();
  if (data.type === 'dyn') { const rgb = W.held(data); self.postMessage({ dyn: data.id, x0: data.x0, y0: data.y0, z0: data.z0, S: data.S, rgb, ms: performance.now() - t0 }, [rgb.buffer]); return; }
  const { out, probe, links, wooded } = W.mesh(data), tr = out.map(g => g.p.buffer); if (probe) tr.push(probe.d.buffer);
  self.postMessage({ key: data.key, out, probe, links, wooded, ms: performance.now() - t0 }, tr);
});
