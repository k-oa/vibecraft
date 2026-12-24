// Minecraft-style placement rules for shaped blocks. Pure function: the server decides with it; a client may also use it
// to predict. Returns the cell to write {x,y,z,id,state} or null.
//   Slabs:  top or bottom half by where the face was tapped (upper half of a side face / bottom face = top slab);
//           a slab tapped on its open side (or a slab in the target cell) with the same slab merges into its full block.
//   Stairs: the tall half points away from the player; tapping the upper half of a side face or a bottom face = upside-down.
//   Layers: tapping the top of a layer (or a layer in the target cell) adds one level, up to 8.
//   Beams (post) and axis blocks (wheels): along the normal of the tapped face.
//   Chunks: one small piece (hit.sub = the piece of the tapped cell under the finger) in front of the tapped face; the eighth
//           makes the cell its full block. The result says which piece is new (`add`).
//   Things that turn (shafts, cogs, wheels, gearboxes, generators): on another one they go where they join it (rotors.js), at the end of its axle or into its teeth.
//   Pistons: look at whoever places them (up when one looks down at the ground).
//   Levers and buttons: on a full face, also upside down.
//   Flowing blocks are placed full (level 8). Other blocks go into the cell in front of the tapped face.
//   Torches: on the top of a block (standing) or on its side (on the wall); never on a ceiling, never into a liquid, and
//            only on a face the block fills completely (Minecraft: no torch on a bottom slab's top or a snow layer).
import { SHAPE } from '../registry/BlockRegistry.js';
import { AXIS_OF_FACE, axleFor } from './shapes/common.js';
import { rotorPlace, fits, boxState } from './rotors.js';
import { partOf, PART } from './belts.js';
import { cellId, cellState, cellLiquid } from './coords.js';
export { AXIS_OF_FACE, axleFor, faceBack, supports } from './shapes/common.js';
export { TORCH_STATE_OF_FACE } from './shapes/torch.js';
export { switchState } from './shapes/switch.js';
export { facingFromLook } from './shapes/stairs.js';
export { addPiece } from './shapes/chunks.js';

/** hit: raycast result (x,y,z, face, py, prev); look: horizontal look direction {x,z} */
export function resolvePlacement(reg, access, hit, blockId, look, shapes) {
  // tapping a plant builds in its place, as if the ground under it had been tapped
  const tapped = cellId(access.cell(hit.x, hit.y, hit.z));
  if (reg.shape[tapped] === SHAPE.CROSS && reg.replaceable[tapped]) hit = { ...hit, y: hit.y - 1, face: 2, py: hit.y, prev: [hit.x, hit.y, hit.z] };
  const rules = reg.shapeOf(blockId), def = reg.def(blockId), hv = access.cell(hit.x, hit.y, hit.z), hid = cellId(hv), hst = cellState(hv);
  const [x, y, z] = hit.prev, tv = access.cell(x, y, z), to = { x, y, z, id: cellId(tv), state: cellState(tv), liquid: cellLiquid(tv) };
  const side = hit.face !== 2 && hit.face !== 3, q = { reg, access, hit, blockId, def, look, shapes, hid, hst, to, upper: hit.face === 3 || side && hit.py - hit.y > .5 };
  if (rules.hang) { const state = rules.hang(q); return state === null ? null : { x, y, z, id: blockId, state }; }
  if (rules.resolve) return rules.resolve(q);
  if (def.rotor === 'shaft' && reg.def(hid)?.rotor === 'belt' && partOf(hst) === PART.MIDDLE) return { x: hit.x, y: hit.y, z: hit.z, id: hid, state: hst + 12 * (PART.PULLEY - PART.MIDDLE) };   // an axle in the middle of a belt
  if (def.rotor) {
    const spot = rotorPlace(def.rotor, d => { const v = access.cell(hit.x + d[0], hit.y + d[1], hit.z + d[2]), id = cellId(v), o = reg.def(id); return { kind: o?.rotor, axis: cellState(v), free: !id || reg.replaceable[id] }; }, hit.face, [(hit.px ?? hit.x + .5) - hit.x - .5, hit.py - hit.y - .5, (hit.pz ?? hit.z + .5) - hit.z - .5], { upright: def.upright, look });
    if (spot === false) return null; if (spot) return { x: hit.x + spot.d[0], y: hit.y + spot.d[1], z: hit.z + spot.d[2], id: blockId, state: def.axis ? spot.axis : 0 };
  }
  // more of the same: in the tapped cell, else in the one in front of the tapped face
  if (rules.grow) { const r = rules.grow(q, { x: hit.x, y: hit.y, z: hit.z, id: hid, state: hst }, true) ?? rules.grow(q, to, false); if (r !== undefined) return r; }
  if (!reg.replaceable[to.id]) return null;
  let state = 0;
  if (def.rotor === 'gearbox') state = boxState(d => { const v = access.cell(x + d[0], y + d[1], z + d[2]); return { kind: reg.def(cellId(v))?.rotor, axis: cellState(v) }; }, def.upright, look);
  else if (rules.place) state = rules.place(q);
  else if (def.axis) state = axleFor(def, AXIS_OF_FACE[hit.face], look);   // along the tapped face's axis
  if (def.rotor && !fits(def.rotor, state, d => { const v = access.cell(x + d[0], y + d[1], z + d[2]), o = reg.def(cellId(v)); return o?.rotor ? { kind: o.rotor, axis: cellState(v) } : null; })) return null;   // no room beside a large cog
  return { x, y, z, id: blockId, state };
}
