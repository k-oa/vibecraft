// Occlusion worker: which meshes are hidden behind the land, by sight lines over the generated heights (rust/src/far.rs Sight). Players' changes are left out; it stays careful
// because the lowest corner of each cell counts.   {eye: [x, y, z], boxes: [id, x0, y0, z0, x1, y1, z1]..., count}  ->  {hidden: ids, ms}
import { serve } from './native.js';

serve((W, data) => {
  const t0 = performance.now(), hidden = W.hidden(data.eye, data.boxes); self.postMessage({ hidden, ms: performance.now() - t0 }, [hidden.buffer]);
});
