// Block shapes: the boxes a block is made of, for rendering, collision, raycasts and face culling.
// Coordinates are block-local, 0..1. Shapes depend only on (id, state) except fluids, whose height also depends on
// whether the same fluid is directly above (then the cell is full).
//
// Block state byte per shape:
//   slab   bit0: 1 = top half
//   stairs bits0-1: facing = side of the tall back half (STAIR_FACING), bit2: upside-down
//   chunks the pieces that are there, one bit each (pieces.js)
//   piston bits0-2: the face it looks at (0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z), bit3: extended. Its head: the same, bit3 = sticky
//   layer  1..8 = height in eighths (snow layers)
//   switch bits0-2: the face of the block it sits on (0 +x, 1 -x, 2 +y...: the way it looks), bit3: on, bit4: on a floor or ceiling it lies along x (else z)
//   fluid  1..8 = level (eighths); full height when the same fluid is above
//   torch  0 = standing on the block below, 1..4 = on a wall: the supporting block is at TORCH_WALL[state - 1]
//          (boxes = the selection box; torches have no collision)
import { beltBoxes } from './belts.js';
import { SHAPE } from '../registry/BlockRegistry.js';
import { LIQ_FULL } from './coords.js';
import { maskOf, pieceBox, piecesOf } from './pieces.js';

export const STAIR_FACING = [[0, 1], [1, 0], [0, -1], [-1, 0]];   // (dx,dz) of the tall half: +z, +x, -z, -x
export const LEVELS = 8;
export const TORCH_WALL = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];   // support offset of a wall torch (state 1..4)
/** offset to the block a torch (state) hangs on */
export const torchSupport = st => st ? TORCH_WALL[st - 1] : [0, -1, 0];
/** the same for whatever hangs on one block (torches, switches, plants): offset to that block, and its face */
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const hangsOn = (shape, st) => shape === SHAPE.SWITCH ? DIRS[((st & 7) % 6) ^ 1] : torchSupport(shape === SHAPE.TORCH ? st : 0);
export const hangFace = (shape, st) => shape === SHAPE.SWITCH ? (st & 7) % 6 : torchSupportFace(shape === SHAPE.TORCH ? st : 0);
/** face of the supporting block the torch touches (0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z) */
/** a wall torch after quarter turns around y (a machine that becomes part of the world again) */
export const turnTorch = (st, turns) => { for (let t = (turns % 4 + 4) % 4; st && t > 0; t--) st = [0, 4, 3, 1, 2][st]; return st; };
export const torchSupportFace = st => st ? [1, 0, 5, 4][st - 1] : 2;
const OPP = [1, 0, 3, 2, 5, 4];
// per face: axis, sign, the two in-plane axes (u, v)
const FACE_AXIS = [0, 0, 1, 1, 2, 2], FACE_POS = [1, 0, 1, 0, 1, 0], FACE_UV = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]];
const EPS = 1e-6;

function rotBox(b, f) {   // rotate a box authored for facing +z (f=0) around the cell's vertical centre line
  const tr = (x, z) => f === 0 ? [x, z] : f === 1 ? [z, 1 - x] : f === 2 ? [1 - x, 1 - z] : [1 - z, x];
  const a = tr(b[0], b[2]), c = tr(b[3], b[5]);
  return [Math.min(a[0], c[0]), b[1], Math.min(a[1], c[1]), Math.max(a[0], c[0]), b[4], Math.max(a[1], c[1])];
}
const flipY = b => [b[0], 1 - b[4], b[2], b[3], 1 - b[1], b[5]];

/** a box that reaches from a0 to a1 along face f's direction and from c0 to c1 across it, with its part (BlockRegistry.boxTile) */
function along(f, a0, a1, c0, c1, part, sticky = 0) { const b = [c0, c0, c0, c1, c1, c1, part, f, sticky], a = f >> 1; b[a] = f & 1 ? 1 - a1 : a0; b[a + 3] = f & 1 ? 1 - a0 : a1; return b; }

/** boxes of a shape (not fluids) */
export function shapeBoxes(shape, state) {
  switch (shape) {
    case SHAPE.NONE: return [];
    case SHAPE.CUBE: return [[0, 0, 0, 1, 1, 1]];
    case SHAPE.SLAB: return [(state & 1) ? [0, .5, 0, 1, 1, 1] : [0, 0, 0, 1, .5, 1]];
    case SHAPE.STAIRS: {
      // three boxes so every internal face is matched exactly by its opposite (see internal-face culling below)
      let bs = [[0, 0, 0, 1, .5, .5], [0, 0, .5, 1, .5, 1], [0, .5, .5, 1, 1, 1]].map(b => rotBox(b, state & 3));
      if (state & 4) bs = bs.map(flipY);
      return bs;
    }
    case SHAPE.LAYER: { const n = Math.max(1, Math.min(LEVELS, state || 1)); return [[0, 0, 0, 1, n / LEVELS, 1]]; }
    case SHAPE.TORCH: {   // Minecraft's torch hit boxes: 4/16 wide, 10/16 tall standing; on a wall raised and leaning out
      if (!state) return [[6 / 16, 0, 6 / 16, 10 / 16, 10 / 16, 10 / 16]];
      const [dx, , dz] = TORCH_WALL[(state - 1) & 3], b = [5.5 / 16, 3 / 16, 5.5 / 16, 10.5 / 16, 13 / 16, 10.5 / 16];
      if (dx) { b[0] = dx > 0 ? 11 / 16 : 0; b[3] = dx > 0 ? 1 : 5 / 16; } else { b[2] = dz > 0 ? 11 / 16 : 0; b[5] = dz > 0 ? 1 : 5 / 16; }
      return [b];
    }
    case SHAPE.POST: {   // a beam 6/16 thick along its axis (state: 0 y, 1 x, 2 z)
      const lo = 5 / 16, hi = 11 / 16, ax = [1, 0, 2][state % 3] ?? 1, b = [lo, lo, lo, hi, hi, hi]; b[ax] = 0; b[ax + 3] = 1;
      return [b];
    }
    case SHAPE.COG: {   // a disc 6/16 thick across its axis (state as a post), and the axle through it
      const ax = [1, 0, 2][state % 3] ?? 1, disc = [0, 0, 0, 1, 1, 1], end = s => { const b = [5 / 16, 5 / 16, 5 / 16, 11 / 16, 11 / 16, 11 / 16]; b[ax] = s ? 11 / 16 : 0; b[ax + 3] = s ? 1 : 5 / 16; return b; }; disc[ax] = 5 / 16; disc[ax + 3] = 11 / 16;
      return [disc, end(0), end(1)];
    }
    case SHAPE.BELT: return beltBoxes(state);
    case SHAPE.CRANK: { const ax = [1, 0, 2][state % 3], lo = state > 2, b = [3 / 16, 3 / 16, 3 / 16, 13 / 16, 13 / 16, 13 / 16]; b[ax] = lo ? 6 / 16 : 0; b[ax + 3] = lo ? 1 : 10 / 16; return [b]; }   // its axle goes into the block it is fixed to; the handle reaches further
    case SHAPE.CHUNKS: return piecesOf(maskOf(state)).map(pieceBox);
    case SHAPE.PISTON: { const f = (state & 7) % 6; return [along(f, 0, .75, 0, 1, 0), state & 8 ? along(f, .75, 1, .375, .625, 2) : along(f, .75, 1, 0, 1, 1)]; }
    case SHAPE.PISTON_HEAD: { const f = (state & 7) % 6; return [along(f, .75, 1, 0, 1, 1, state & 8 ? 1 : 0), along(f, 0, .75, .375, .625, 2)]; }
    case SHAPE.SWITCH: return [along((state & 7) % 6, 0, .5, .2, .8, 0).slice(0, 6)];   // hit box only
    case SHAPE.CROSS: return [[.15, 0, .15, .85, .8, .85]];   // plants: hit box only (no collision, hides nothing)
    default: throw new Error('shapeBoxes: fluids use fluidBoxes');
  }
}
export const fluidHeightOf = (level, aboveSame) => aboveSame ? 1 : Math.max(0, Math.min(LEVELS, level)) / LEVELS;

function faceRect(b, f) { const [u, v] = FACE_UV[f]; return [b[u], b[v], b[u + 3], b[v + 3]]; }
function onBoundary(b, f) { const a = FACE_AXIS[f]; return FACE_POS[f] ? b[a + 3] >= 1 - EPS : b[a] <= EPS; }
function facePlane(b, f) { const a = FACE_AXIS[f]; return FACE_POS[f] ? b[a + 3] : b[a]; }
export const rectInside = (r, o) => r[0] >= o[0] - EPS && r[1] >= o[1] - EPS && r[2] <= o[2] + EPS && r[3] <= o[3] + EPS;
/** is rect r completely covered by the union of rects? (exact: tests every sub-cell between the rects' edges) */
export function rectCovered(r, rects) {
  if (!rects.length) return false;
  for (let i = 0; i < rects.length; i++) if (rectInside(r, rects[i])) return true;
  if (rects.length === 1) return false;
  const us = [r[0], r[2]], vs = [r[1], r[3]];
  for (const o of rects) { if (o[0] > r[0] && o[0] < r[2]) us.push(o[0]); if (o[2] > r[0] && o[2] < r[2]) us.push(o[2]); if (o[1] > r[1] && o[1] < r[3]) vs.push(o[1]); if (o[3] > r[1] && o[3] < r[3]) vs.push(o[3]); }
  us.sort((a, b) => a - b); vs.sort((a, b) => a - b);
  for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < vs.length; j++) {
    if (us[i + 1] - us[i] < EPS || vs[j + 1] - vs[j] < EPS) continue;
    const cu = (us[i] + us[i + 1]) / 2, cv = (vs[j] + vs[j + 1]) / 2;
    let inside = false;
    for (const o of rects) if (cu > o[0] && cu < o[2] && cv > o[1] && cv < o[3]) { inside = true; break; }
    if (!inside) return false;
  }
  return true;
}

/**
 * Analyse a list of boxes once: cover[f] = rects the shape fills on the cell boundary at face f (what a neighbour sees),
 * full[f] = that face is completely filled, faces = renderable box faces left after removing faces that lie inside
 * the shape (matched by an opposite face of another box at the same plane).
 */
export function analyse(boxes) {
  const cover = [[], [], [], [], [], []], full = new Uint8Array(6), faces = [], open = new Uint8Array(6);
  for (const b of boxes) for (let f = 0; f < 6; f++) if (onBoundary(b, f)) cover[f].push(faceRect(b, f));
  for (let f = 0; f < 6; f++) full[f] = rectCovered([0, 0, 1, 1], cover[f]) ? 1 : 0;
  // open[f]: bit k set = the side face lets things through somewhere at heights k/8..(k+1)/8 (liquids use it: water
  // only passes a bottom slab's side above its half, a stair's sides above the step, a snow layer above its top)
  for (let f = 0; f < 6; f++) { let m = 0; if (f !== 2 && f !== 3) { for (let k = 0; k < 8; k++) if (!rectCovered([0, k / 8, 1, (k + 1) / 8], cover[f])) m |= 1 << k; } else m = full[f] ? 0 : 255; open[f] = m; }
  for (const b of boxes) for (let f = 0; f < 6; f++) {
    const r = faceRect(b, f), boundary = onBoundary(b, f);
    if (!boundary) {
      const pl = facePlane(b, f), o = OPP[f];
      let hidden = false;
      for (const c of boxes) if (c !== b && Math.abs(facePlane(c, o) - pl) < EPS && rectInside(r, faceRect(c, o))) { hidden = true; break; }
      if (hidden) continue;
    }
    faces.push({ f, box: b, rect: r, boundary });
  }
  let top = 0; for (const b of boxes) top = Math.max(top, b[4]);
  return { boxes, cover, full, faces, top, open };
}

/**
 * How a liquid fits around a block: the block's boxes are cut into 8 horizontal slices; the free area of each slice is
 * the room for liquid there. cap = amount that fits (LIQ_FULL units = a whole cell); height(a) = liquid surface (0..1)
 * holding `a` units, filling the lowest free slices first; areaAt(h) = free area at height h.
 * Air: cap 240, height(a) = a/240. Bottom slab: cap 120, surface .5 + a/240.
 */
export function liquidFit(boxes) {
  const area = new Float32Array(8);
  for (let k = 0; k < 8; k++) {
    const y = (k + .5) / 8; let solid = 0; const rects = [];
    for (const b of boxes) if (y > b[1] && y < b[4]) rects.push([b[0], b[2], b[3], b[5]]);
    // union area of the rects (boxes of one shape never overlap, so a sum is exact)
    for (const r of rects) solid += (r[2] - r[0]) * (r[3] - r[1]);
    area[k] = Math.max(0, 1 - solid);
  }
  let total = 0; for (let k = 0; k < 8; k++) total += area[k];
  const cap = Math.round(total / 8 * LIQ_FULL);
  function height(amount) {   // in units of LIQ_FULL
    let rest = Math.min(amount / LIQ_FULL * 8, total), h = 0;   // rest in "slice volumes"
    for (let k = 0; k < 8 && rest > 1e-9; k++) {
      const a = area[k]; if (a < 1e-6) continue;
      if (rest >= a) { rest -= a; h = (k + 1) / 8; } else { h = k / 8 + rest / a / 8; rest = 0; }
    }
    return h;
  }
  const areaAt = h => area[Math.max(0, Math.min(7, Math.floor(h * 8 - 1e-6)))] || 1;
  /** units of liquid needed to reach surface h (inverse of height) */
  function amountAt(h) {
    let v = 0; for (let k = 0; k < 8; k++) { const lo = k / 8, hi = (k + 1) / 8; if (h <= lo) break; v += area[k] * (Math.min(h, hi) - lo); }
    return Math.min(cap, v * LIQ_FULL);
  }
  return { cap, height, amountAt, areaAt, area };
}

/** Cached shape info per (block id, state, fluid-above flag). */
export class Shapes {
  constructor(registry) { this.reg = registry; this.cache = new Map(); this.AIR = { boxes: [], cover: [[], [], [], [], [], []], full: new Uint8Array(6), faces: [], top: 0, open: new Uint8Array(6).fill(255), collides: false, liquid: liquidFit([]) }; }
  /** room for liquid in a cell holding block (id, state): {cap, height(amount), areaAt(h)} */
  liquidFit(id, state) { return id ? this.info(id, state).liquid : this.AIR.liquid; }
  info(id, state, aboveSame = false) {
    if (!id) return this.AIR;
    const shape = this.reg.shape[id], fluid = shape === SHAPE.FLUID;
    const key = id * 512 + (state & 255) * 2 + (fluid && aboveSame ? 1 : 0);
    let v = this.cache.get(key);
    if (!v) {
      const boxes = fluid ? [[0, 0, 0, 1, fluidHeightOf(state, aboveSame), 1]] : shapeBoxes(shape, state);
      v = analyse(boxes.filter(b => b[4] - b[1] > EPS));
      v.collides = this.reg.hasCollision(id);
      // liquids: a flowing block (sand) fills `level` eighths from the bottom regardless of what is above it
      // blocks that a liquid washes away (torches, plants) leave the whole cell to it
      v.liquid = liquidFit(fluid ? [[0, 0, 0, 1, fluidHeightOf(state, false), 1]] : this.reg.breaksInLiquid[id] ? [] : v.boxes);
      this.cache.set(key, v);
    }
    return v;
  }
}
export { OPP, FACE_AXIS, FACE_POS };
