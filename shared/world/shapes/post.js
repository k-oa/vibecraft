// A beam 6/16 thick along its axis (state 0 y, 1 x, 2 z): along the normal of the tapped face.
import { AXIS_OF_FACE, COORD_OF_AXIS, axleFor, turnAxis } from './common.js';
export default {
  id: 7, name: 'post',
  boxes(st) { const lo = 5 / 16, hi = 11 / 16, ax = COORD_OF_AXIS[st % 3] ?? 1, b = [lo, lo, lo, hi, hi, hi]; b[ax] = 0; b[ax + 3] = 1; return [b]; },
  place: ({ def, hit, look }) => axleFor(def, AXIS_OF_FACE[hit.face], look),
  turn: turnAxis,
  icon({ cut, fill, side }) { cut(side, 4, 0, 8, 16, 4, 0, 8, 16); fill('#9e5a42', 4, 0, 1, 16); fill('#9e5a42', 11, 0, 1, 16); },
};
