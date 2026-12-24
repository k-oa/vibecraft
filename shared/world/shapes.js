// What follows from the boxes a block is made of: which faces are drawn and which are hidden, what a neighbour sees, how much liquid fits beside it.
// The shapes themselves (boxes, states, placing, turning, icons) are in shapes/, one file each.
// Coordinates are block-local, 0..1. A shape depends only on (id, state), except flowing blocks, which are full under more of the same.
import { SHAPE, shapeBoxes } from './shapes/index.js';
import { LEVELS } from './shapes/common.js';
import { LIQ_FULL } from './coords.js';
export { LEVELS };
export { hangsOn, hangFace, shapeBoxes } from './shapes/index.js';
export { STAIR_FACING } from './shapes/stairs.js';
export { TORCH_WALL, torchSupport, torchSupportFace, turnTorch } from './shapes/torch.js';

const OPP = [1, 0, 3, 2, 5, 4];
// per face: axis, sign, the two in-plane axes (u, v)
const FACE_AXIS = [0, 0, 1, 1, 2, 2], FACE_POS = [1, 0, 1, 0, 1, 0], FACE_UV = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]];
const EPS = 1e-6;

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
