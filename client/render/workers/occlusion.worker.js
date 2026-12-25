// What of the land can be seen from the eye: a fan of sight lines over the generated ground and its trees (rust/src/far.rs, Sight). What players changed comes with the question.
//   {eye: [x, y, z], chunk, far, edits: Int32Array [chunk x, chunk z, lowest, highest cell changed]...}  ->  {bits, eye, far, ms}
// bits: for each of the 7 levels 64 x 64 nodes, one bit each, wrapped round (Uint32Array, 2 numbers a row): the nodes up to 24 of their widths away. Read by TerrainRenderer.sees
import { serve } from './native.js';

serve((W, data) => {
  const t0 = performance.now(), l = W.look(data.eye, data.chunk, data.far, data.edits), bits = new Uint32Array(7 * 128);
  for (let k = 0; k < l.length; k += 3) { const i = l[k + 1] & 63, j = l[k + 2] & 63; bits[l[k] * 128 + j * 2 + (i >> 5)] |= 1 << (i & 31); }
  self.postMessage({ bits, eye: data.eye, far: data.far, ms: performance.now() - t0 }, [bits.buffer]);
});
