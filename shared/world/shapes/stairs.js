// Stairs. State bits 0-1: where the tall half is (STAIR_FACING), bit 2: upside down.
// Placed with the tall half away from the player; upside down on the upper half of a side or below a ceiling.
export const STAIR_FACING = [[0, 1], [1, 0], [0, -1], [-1, 0]];   // (dx,dz) of the tall half: +z, +x, -z, -x
export function facingFromLook(lx, lz) { return Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 1 : 3) : (lz > 0 ? 0 : 2); }

function rotBox(b, f) {   // rotate a box authored for facing +z (f=0) around the cell's vertical centre line
  const tr = (x, z) => f === 0 ? [x, z] : f === 1 ? [z, 1 - x] : f === 2 ? [1 - x, 1 - z] : [1 - z, x];
  const a = tr(b[0], b[2]), c = tr(b[3], b[5]);
  return [Math.min(a[0], c[0]), b[1], Math.min(a[1], c[1]), Math.max(a[0], c[0]), b[4], Math.max(a[1], c[1])];
}
const flipY = b => [b[0], 1 - b[4], b[2], b[3], 1 - b[1], b[5]];

export default {
  id: 3, name: 'stairs',
  boxes(st) {   // three boxes so every internal face is matched exactly by its opposite (internal faces are not drawn: analyse, shapes.js)
    const bs = [[0, 0, 0, 1, .5, .5], [0, 0, .5, 1, .5, 1], [0, .5, .5, 1, 1, 1]].map(b => rotBox(b, st & 3));
    return st & 4 ? bs.map(flipY) : bs;
  },
  place: ({ look, upper }) => facingFromLook(look.x, look.z) | (upper ? 4 : 0),
  icon({ part, side }) { part(side, 0, 8, 16, 8); part(side, 8, 0, 8, 8); },
};
