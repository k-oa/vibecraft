// The head of a piston that is out. State bits 0-2: the way it looks, bit 3: sticky. Never placed by hand.
import { along, turnFace } from './common.js';
export default { id: 11, name: 'piston_head', boxes(st) { const f = (st & 7) % 6; return [along(f, .75, 1, 0, 1, 1, st & 8 ? 1 : 0), along(f, 0, .75, .375, .625, 2)]; }, turn: (st, turns) => turnFace(st & 7, turns) | st & 8 };
