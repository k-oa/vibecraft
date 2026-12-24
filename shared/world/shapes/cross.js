// Plants: two diagonal planes. No collision, hides nothing, stands on a block with a whole top; tapping one that can be replaced builds in its place.
import { canHang } from './common.js';
export default {
  id: 8, name: 'cross', light: 'through', shadow: false,
  boxes: () => [[.15, 0, .15, .85, .8, .85]],   // only for the finger
  hang: q => q.hit.face === 2 && q.to.id !== q.blockId && canHang(q) ? 0 : null,
  icon: ({ all, side }) => all(side),
};
