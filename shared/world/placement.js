// Minecraft-style placement rules for shaped blocks. Pure function: the server decides with it; a client may also use it
// to predict. Returns the cell to write {x,y,z,id,state} or null.
//   Slabs:  top or bottom half by where the face was tapped (upper half of a side face / bottom face = top slab);
//           a slab tapped on its open side (or a slab in the target cell) with the same slab merges into its full block.
//   Stairs: the tall half points away from the player; tapping the upper half of a side face or a bottom face = upside-down.
//   Layers: tapping the top of a layer (or a layer in the target cell) adds one level, up to 8.
//   Flowing blocks are placed full (level 8). Other blocks go into the cell in front of the tapped face.
import { SHAPE, } from '../registry/BlockRegistry.js';
import { LEVELS } from './shapes.js';
import { cellId, cellState } from './coords.js';

export function facingFromLook(lx, lz) { return Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 1 : 3) : (lz > 0 ? 0 : 2); }

/** hit: raycast result (x,y,z, face, py, prev); look: horizontal look direction {x,z} */
export function resolvePlacement(reg, access, hit, blockId, look) {
  const shape = reg.shape[blockId], def = reg.def(blockId);
  const hv = access.cell(hit.x, hit.y, hit.z), hid = cellId(hv), hst = cellState(hv);
  // 1. grow the tapped block itself
  if (shape === SHAPE.SLAB && hid === blockId && def.fullBlockId !== undefined) {
    const top = hst & 1;
    if ((!top && hit.face === 2) || (top && hit.face === 3)) return { x: hit.x, y: hit.y, z: hit.z, id: def.fullBlockId, state: 0 };
  }
  if (shape === SHAPE.LAYER && hid === blockId && hit.face === 2 && (hst || 1) < LEVELS) return { x: hit.x, y: hit.y, z: hit.z, id: blockId, state: (hst || 1) + 1 };
  // 2. the cell in front of the tapped face
  const [x, y, z] = hit.prev, tv = access.cell(x, y, z), tid = cellId(tv), tst = cellState(tv);
  if (shape === SHAPE.SLAB && tid === blockId && def.fullBlockId !== undefined) return { x, y, z, id: def.fullBlockId, state: 0 };
  if (shape === SHAPE.LAYER && tid === blockId) return (tst || 1) < LEVELS ? { x, y, z, id: blockId, state: (tst || 1) + 1 } : null;
  if (!reg.replaceable[tid]) return null;
  const side = hit.face !== 2 && hit.face !== 3, upper = hit.face === 3 || (side && hit.py - hit.y > .5);
  let state = 0;
  if (shape === SHAPE.SLAB) state = upper ? 1 : 0;
  else if (shape === SHAPE.STAIRS) state = facingFromLook(look.x, look.z) | (upper ? 4 : 0);
  else if (shape === SHAPE.LAYER) state = 1;
  else if (shape === SHAPE.FLUID) state = LEVELS;
  return { x, y, z, id: blockId, state };
}
