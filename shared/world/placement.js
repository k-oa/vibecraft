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
import { SHAPE, } from '../registry/BlockRegistry.js';
import { LEVELS } from './shapes.js';
import { rotorPlace, fits, boxState } from './rotors.js';
import { partOf, PART } from './belts.js';
import { maskOf, pieceAhead } from './pieces.js';
import { cellId, cellState, cellLiquid } from './coords.js';

// tapped face -> torch state (the tapped block is the support): +x face -> support at -x = state 2, ...
export const TORCH_STATE_OF_FACE = [2, 1, 0, -1, 4, 3];
// tapped face -> axis state (0 y, 1 x, 2 z): beams and wheels point along the face's normal
export const AXIS_OF_FACE = [1, 1, 0, 0, 2, 2];

/** the face that looks back at somebody who looks along (x, y, z) */
/** a water wheel put on the ground turns like one that stands there: its axle lies, along the way one looks */
export const axleFor = (def, axis, { x = 0, z = 0 } = {}) => def.rotor === 'wheel' && axis === 0 ? Math.abs(x) > Math.abs(z) ? 1 : 2 : axis;
export function faceBack({ x = 0, y = 0, z = 0 }) { const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z); return b > a && b > c ? (y > 0 ? 3 : 2) : a > c ? (x > 0 ? 1 : 0) : z > 0 ? 5 : 4; }
export function facingFromLook(lx, lz) { return Math.abs(lx) > Math.abs(lz) ? (lx > 0 ? 1 : 3) : (lz > 0 ? 0 : 2); }

/** hit: raycast result (x,y,z, face, py, prev); look: horizontal look direction {x,z} */
export function resolvePlacement(reg, access, hit, blockId, look, shapes) {
  // tapping a plant builds in its place, as if the ground under it had been tapped
  const tapped = cellId(access.cell(hit.x, hit.y, hit.z));
  if (reg.shape[tapped] === SHAPE.CROSS && reg.replaceable[tapped]) hit = { ...hit, y: hit.y - 1, face: 2, py: hit.y, prev: [hit.x, hit.y, hit.z] };
  const shape = reg.shape[blockId], def = reg.def(blockId);
  const hv = access.cell(hit.x, hit.y, hit.z), hid = cellId(hv), hst = cellState(hv);
  if (shape === SHAPE.TORCH) {
    const state = TORCH_STATE_OF_FACE[hit.face]; if (state < 0 || !hid || !shapes) return null;
    if (!supports(reg, shapes, hid, hst, hit.face)) return null;
    const [x, y, z] = hit.prev, tv = access.cell(x, y, z);
    if (!reg.replaceable[cellId(tv)] || cellLiquid(tv)) return null;
    return { x, y, z, id: blockId, state };
  }
  if (shape === SHAPE.SWITCH) {   // levers and buttons: on any side of a block, also below a ceiling
    if (!hid || !shapes || !supports(reg, shapes, hid, hst, hit.face)) return null; const [x, y, z] = hit.prev, tv = access.cell(x, y, z);
    return !reg.replaceable[cellId(tv)] || cellLiquid(tv) ? null : { x, y, z, id: blockId, state: switchState(hit.face, look) };
  }
  if (shape === SHAPE.CROSS) {   // plants: only on top of a block with a full top face
    if (hit.face !== 2 || !hid || !shapes || !supports(reg, shapes, hid, hst, 2)) return null;
    const [x, y, z] = hit.prev, tv = access.cell(x, y, z);
    if (!reg.replaceable[cellId(tv)] || cellId(tv) === blockId || cellLiquid(tv)) return null;
    return { x, y, z, id: blockId, state: 0 };
  }
  if (shape === SHAPE.CHUNKS) {
    const to = pieceAhead(hit.sub & 7, hit.face), [x, y, z] = to.out ? hit.prev : [hit.x, hit.y, hit.z], v = access.cell(x, y, z), id = cellId(v);
    return addPiece(reg, blockId, x, y, z, id, cellState(v), to.i);
  }
  if (def.rotor === 'shaft' && reg.def(hid)?.rotor === 'belt' && partOf(hst) === PART.MIDDLE) return { x: hit.x, y: hit.y, z: hit.z, id: hid, state: hst + 12 * (PART.PULLEY - PART.MIDDLE) };   // an axle in the middle of a belt
  if (def.rotor) {
    const spot = rotorPlace(def.rotor, d => { const v = access.cell(hit.x + d[0], hit.y + d[1], hit.z + d[2]), id = cellId(v), o = reg.def(id); return { kind: o?.rotor, axis: cellState(v), free: !id || reg.replaceable[id] }; }, hit.face, [(hit.px ?? hit.x + .5) - hit.x - .5, hit.py - hit.y - .5, (hit.pz ?? hit.z + .5) - hit.z - .5], { upright: def.upright, look });
    if (spot === false) return null; if (spot) return { x: hit.x + spot.d[0], y: hit.y + spot.d[1], z: hit.z + spot.d[2], id: blockId, state: def.axis ? spot.axis : 0 };
  }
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
  else if (shape === SHAPE.PISTON) state = faceBack(look);
  else if (shape === SHAPE.FLUID) state = LEVELS;
  else if (def.rotor === 'gearbox') state = boxState(d => { const v = access.cell(x + d[0], y + d[1], z + d[2]); return { kind: reg.def(cellId(v))?.rotor, axis: cellState(v) }; }, def.upright, look);
  else if (shape === SHAPE.POST || def.axis) state = axleFor(def, AXIS_OF_FACE[hit.face], look);   // along the tapped face's axis
  if (def.rotor && !fits(def.rotor, state, d => { const v = access.cell(x + d[0], y + d[1], z + d[2]), o = reg.def(cellId(v)); return o?.rotor ? { kind: o.rotor, axis: cellState(v) } : null; })) return null;   // no room beside a large cog
  return { x, y, z, id: blockId, state };
}

/** a switch on a face, seen by somebody who looks along (x, z): on a floor or ceiling its handle swings towards and away from them */
export const switchState = (face, { x = 0, z = 0 } = {}) => face | (face >> 1 === 1 && Math.abs(x) > Math.abs(z) ? 16 : 0);

/** piece i of blockId goes into a cell that holds (id, st) -> what the cell becomes, or null */
export function addPiece(reg, blockId, x, y, z, id, st, i) {
  const has = id === blockId ? maskOf(st) : 0; if (id !== blockId && !reg.replaceable[id] || has >> i & 1) return null;
  const state = has | 1 << i, full = reg.def(blockId).fullBlockId; return state === 255 && full !== undefined ? { x, y, z, id: full, state: 0, add: 1 << i } : { x, y, z, id: blockId, state, add: 1 << i };
}

/** does block (id, st) hold an attached block (torch) on its face f? (an opaque-ish block whose face f is completely filled) */
export function supports(reg, shapes, id, st, f) {
  if (!id || !reg.collision[id] || reg.render[id] === 3) return false;   // no torches on torches, air, models
  return !!shapes.info(id, st, false).full[f];
}
