// Levers and buttons, on any side of a block, also below a ceiling. State bits 0-2: the face it sits on (the way it looks), bit 3: on,
// bit 4: on a floor or ceiling it lies along x (else z): its handle swings towards and away from whoever put it.
import { DIRS, along, canHang, turnFace } from './common.js';
export const switchState = (face, { x = 0, z = 0 } = {}) => face | (face >> 1 === 1 && Math.abs(x) > Math.abs(z) ? 16 : 0);
export default {
  id: 15, name: 'switch', light: 'through',
  boxes: st => [along((st & 7) % 6, 0, .5, .2, .8, 0).slice(0, 6)],   // only for the finger
  hangs: { to: st => DIRS[((st & 7) % 6) ^ 1], face: st => (st & 7) % 6 },
  hang: q => canHang(q) ? switchState(q.hit.face, q.look) : null,
  turn(st, turns) { const f = turnFace((st & 7) % 6, turns); return f | st & 8 | (st & 16) ^ (f >> 1 === 1 && turns & 1 ? 16 : 0); },
  icon: ({ all, side }) => all(side),
};
