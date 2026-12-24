// Half a block. State bit 0: the top half.
// Placed as the upper half on the upper half of a side or below a ceiling; on its open side the same slab makes the block whole.
export default {
  id: 2, name: 'slab', low: true,
  boxes: st => [st & 1 ? [0, .5, 0, 1, 1, 1] : [0, 0, 0, 1, .5, 1]],
  grow({ def, blockId, hit }, cell, tapped) {
    if (cell.id !== blockId || def.fullBlockId === undefined || tapped && hit.face !== (cell.state & 1 ? 3 : 2)) return undefined;
    return { x: cell.x, y: cell.y, z: cell.z, id: def.fullBlockId, state: 0 };
  },
  place: q => q.upper ? 1 : 0,
  icon: ({ part, side }) => part(side, 0, 8, 16, 8),
};
