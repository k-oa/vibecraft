// Snow and the like, 1..8 eighths high (the state). Another one on top makes it one higher.
import { LEVELS } from './common.js';
export default {
  id: 4, name: 'layer', low: true, shown: 4,
  boxes: st => [[0, 0, 0, 1, Math.max(1, Math.min(LEVELS, st || 1)) / LEVELS, 1]],
  grow({ blockId, hit }, cell, tapped) {
    if (cell.id !== blockId) return undefined; const room = (cell.state || 1) < LEVELS;
    if (tapped && (hit.face !== 2 || !room)) return undefined;
    return room ? { x: cell.x, y: cell.y, z: cell.z, id: blockId, state: (cell.state || 1) + 1 } : null;
  },
  place: () => 1,
  icon: ({ part, top }) => part(top, 0, 12, 16, 4),
};
