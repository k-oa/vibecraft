// Shared by both sides of the piston: the boxes of what moves, and pushing a box out of them.
import { FACE_N } from '../../shared/physics/VoxelPhysics.js';
export const DIR = FACE_N;
/** world boxes (at the start of the move) of blocks [[x, y, z, id, state], ...] that collide. b[6] = 1: it flings (slime) */
export function boxesOf(blocks, registry, shapes) {
  const out = []; for (const [x, y, z, id, st] of blocks) if (registry.collision[id]) for (const b of shapes.info(id, st).boxes) out.push([x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5], registry.bounce[id] > .85 ? 1 : 0]);
  return out;
}
/** how far a body (min, max corners) has to go in direction d to be out of the boxes, which have gone `k` of their block that way. {by, fling} */
export function shove(boxes, d, k, min, max) {
  let by = 0, fling = false; const a = d[0] ? 0 : d[1] ? 1 : 2, s = d[a];
  for (const b of boxes) {
    let hit = true; for (let i = 0; i < 3 && hit; i++) if (max[i] <= b[i] + d[i] * k + .001 || min[i] >= b[i + 3] + d[i] * k - .001) hit = false; if (!hit) continue;
    const g = s > 0 ? b[a + 3] + k - min[a] : max[a] - (b[a] - k); if (g > 1.15) continue; if (g > by) by = g; if (b[6]) fling = true;
  }
  return { by, fling };
}
