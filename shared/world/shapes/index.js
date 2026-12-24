// Every shape a block can have (blocks.json "shape"), one file each with all its rules. A new shape = a file here, a line in LIST, and the block in blocks.json;
// only something drawn by itself ("render": "model") also needs a view. Pure functions, no browser: client, workers and server share them.
//   id, name       the number in registry.shape (SHAPE.NAME) and the name in blocks.json. Never change them
//   boxes(state)   what it is made of, 0..1 in its cell: drawing, collision, tapping, light, room for water all follow from these
//   light          'through': light passes on every side (else: through the sides its boxes leave open). shadow: false = casts none
//   placing (../placement.js; q = { reg, access, hit, blockId, def, look, shapes, hid, hst: the tapped block, to: { x, y, z, id, state, liquid }: the cell in front, upper })
//     hang(q)      for what sits on the tapped face: its state, or null when it cannot
//     resolve(q)   its own way altogether: the cell { x, y, z, id, state }, or null
//     grow(q, cell, tapped)   it may go on in a cell that holds the same (the tapped one, then the one in front): the cell, null = no, undefined = as usual
//     place(q)     the state of a new one
//   hangs          { to(state): offset to the block that holds it, face(state): that block's face }; without: on the block below
//   turn(state, turns)      its state after quarter turns around y (a machine that becomes part of the world again)
//   icon(paint)    its picture in the bag: all(tile) · part(tile, x, y, w, h) keeps a part where it is · cut(tile, 8 numbers) as drawImage · fill(colour, x, y, w, h) · top, side: tiles
//   shown          the state it is shown in (hand, icon); low = lies a little higher in the hand
import none from './none.js'; import cube from './cube.js'; import slab from './slab.js'; import stairs from './stairs.js'; import layer from './layer.js'; import fluid from './fluid.js';
import torch from './torch.js'; import post from './post.js'; import cross from './cross.js'; import chunks from './chunks.js'; import piston from './piston.js'; import piston_head from './piston_head.js';
import cog from './cog.js'; import belt from './belt.js'; import crank from './crank.js'; import switch_ from './switch.js';
const LIST = [none, cube, slab, stairs, layer, fluid, torch, post, cross, chunks, piston, piston_head, cog, belt, crank, switch_];

/** by number, by name, and the numbers by NAME (SHAPE.SLAB) */
export const BY_ID = [], SHAPES = {}, SHAPE = {};
for (const s of LIST) { if (BY_ID[s.id] || SHAPES[s.name]) throw new Error('two shapes ' + s.name + ' / ' + s.id); BY_ID[s.id] = SHAPES[s.name] = s; SHAPE[s.name.toUpperCase()] = s.id; }
const BELOW = { to: () => [0, -1, 0], face: () => 2 };
/** for whatever hangs on one block (torches, switches, plants): offset to that block, and its face */
export const hangsOn = (shape, st) => (BY_ID[shape].hangs || BELOW).to(st);
export const hangFace = (shape, st) => (BY_ID[shape].hangs || BELOW).face(st);
/** boxes of a shape (not fluids) */
export const shapeBoxes = (shape, st) => BY_ID[shape].boxes(st);
