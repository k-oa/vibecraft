// Small blocks (shape "chunks"): a cell cut into 2 x 2 x 2 pieces. The block state is the set of pieces that are there: bit i = piece i,
// i = x | y << 1 | z << 2 (0 = all eight, so that a block put down without a state is whole). All pieces of a cell are the same block.
export const maskOf = state => state & 255 || 255;
export const pieceBox = i => { const x = (i & 1) / 2, y = (i >> 1 & 1) / 2, z = (i >> 2 & 1) / 2; return [x, y, z, x + .5, y + .5, z + .5]; };
/** middle of a piece inside its cell */
export const pieceMid = i => ({ x: (i & 1) / 2 + .25, y: (i >> 1 & 1) / 2 + .25, z: (i >> 2 & 1) / 2 + .25 });
export const piecesOf = mask => { const out = []; for (let i = 0; i < 8; i++) if (mask >> i & 1) out.push(i); return out; };
const AX = [1, 1, 2, 2, 4, 4];   // the bit of a piece's index that a face looks along (+x -x +y -y +z -z)
/** the piece under a point on a face: (lx, ly, lz) inside the cell, seen from outside face f */
export function pieceAt(lx, ly, lz, f) { const n = [0, 0, 0]; n[f >> 1] = f & 1 ? .01 : -.01; return (lx + n[0] >= .5 ? 1 : 0) | (ly + n[1] >= .5 ? 2 : 0) | (lz + n[2] >= .5 ? 4 : 0); }
/** the place in front of face f of piece i: {i, out} (out = it lies in the next cell) */
export function pieceAhead(i, f) { const up = !(f & 1), out = !!(i & AX[f]) === up; return { i: i ^ AX[f], out }; }
/** pieces of a mask that lie at face f of the cell */
export const atFace = (mask, f) => { let m = 0; for (let i = 0; i < 8; i++) if (mask >> i & 1 && !!(i & AX[f]) === !(f & 1)) m |= 1 << i; return m; };
/** do pieces `a` of a cell touch pieces `b` of the cell in front of its face f? (255 = a whole block) */
export function piecesMeet(a, b, f) { for (let i = 0; i < 8; i++) if (atFace(a, f) >> i & 1 && b >> (i ^ AX[f]) & 1) return true; return false; }
const groups = new Map();
/** the parts of a mask that hang together by their faces: [mask, ...]. Two wires can run through one cell without touching */
export function partsOf(mask) {
  let g = groups.get(mask); if (g) return g; g = []; let left = mask;
  while (left) { let part = left & -left, was = 0; while (part !== was) { was = part; for (let i = 0; i < 8; i++) if (part >> i & 1) for (const b of [1, 2, 4]) part |= 1 << (i ^ b) & mask; } g.push(part); left &= ~part; }
  groups.set(mask, g); return g;
}
/** a mask after quarter turns around y (a machine that becomes part of the world again) */
export function turnPieces(mask, turns) { for (let t = (turns % 4 + 4) % 4; t > 0; t--) { let m = 0; for (let i = 0; i < 8; i++) if (mask >> i & 1) m |= 1 << ((i >> 2 & 1) | (i & 2) | (i & 1 ? 0 : 4)); mask = m; } return mask; }
