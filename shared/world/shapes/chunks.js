// Small blocks: 2 x 2 x 2 pieces to a cell, placed and mined one by one. State = one bit for each piece (../pieces.js).
// hit.sub = the piece under the finger: the new one goes in front of it. The eighth makes the cell its full block. `add` in the result = which piece is new.
import { maskOf, pieceAhead, pieceBox, piecesOf, turnPieces } from '../pieces.js';
/** piece i of blockId goes into a cell that holds (id, st) -> what the cell becomes, or null */
export function addPiece(reg, blockId, x, y, z, id, st, i) {
  const has = id === blockId ? maskOf(st) : 0; if (id !== blockId && !reg.replaceable[id] || has >> i & 1) return null;
  const state = has | 1 << i, full = reg.def(blockId).fullBlockId; return state === 255 && full !== undefined ? { x, y, z, id: full, state: 0, add: 1 << i } : { x, y, z, id: blockId, state, add: 1 << i };
}
export default {
  id: 9, name: 'chunks', shown: 1,
  boxes: st => piecesOf(maskOf(st)).map(pieceBox),
  resolve({ reg, blockId, hit, hid, hst, to: t }) { const to = pieceAhead(hit.sub & 7, hit.face); return to.out ? addPiece(reg, blockId, t.x, t.y, t.z, t.id, t.state, to.i) : addPiece(reg, blockId, hit.x, hit.y, hit.z, hid, hst, to.i); },
  turn: (st, turns) => turnPieces(maskOf(st), turns),
  icon: ({ cut, side }) => cut(side, 0, 0, 16, 16, 4, 4, 8, 8),
};
