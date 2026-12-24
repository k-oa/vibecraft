// Small things several shapes share. Faces everywhere: 0 +x, 1 -x, 2 +y (top), 3 -y (bottom), 4 +z, 5 -z.
export const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** layers and flowing blocks have 8 heights */
export const LEVELS = 8;
/** tapped face -> axis state (0 y, 1 x, 2 z): beams and wheels point along the face's normal */
export const AXIS_OF_FACE = [1, 1, 0, 0, 2, 2];
/** axis state -> which coordinate it runs along */
export const COORD_OF_AXIS = [1, 0, 2];
/** the face a block looks at after quarter turns around y */
export const turnFace = (f, turns) => { for (let t = (turns % 4 + 4) % 4; t > 0; t--) f = [5, 4, 2, 3, 0, 1][f]; return f; };
/** the face that looks back at somebody who looks along (x, y, z) */
export function faceBack({ x = 0, y = 0, z = 0 }) { const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z); return b > a && b > c ? (y > 0 ? 3 : 2) : a > c ? (x > 0 ? 1 : 0) : z > 0 ? 5 : 4; }
/** a water wheel put on the ground turns like one that stands there: its axle lies, along the way one looks */
export const axleFor = (def, axis, { x = 0, z = 0 } = {}) => def.rotor === 'wheel' && axis === 0 ? Math.abs(x) > Math.abs(z) ? 1 : 2 : axis;
/** an axis state after quarter turns around y */
export const turnAxis = (st, turns) => turns & 1 && st % 3 ? (st % 3 === 1 ? 2 : 1) | st & ~3 : st;
/** a box that reaches from a0 to a1 along face f's direction and from c0 to c1 across it, with its part (BlockRegistry.boxTile) */
export function along(f, a0, a1, c0, c1, part, sticky = 0) { const b = [c0, c0, c0, c1, c1, c1, part, f, sticky], a = f >> 1; b[a] = f & 1 ? 1 - a1 : a0; b[a + 3] = f & 1 ? 1 - a0 : a1; return b; }
/** does block (id, st) hold an attached block (torch) on its face f? (an opaque-ish block whose face f is completely filled) */
export function supports(reg, shapes, id, st, f) {
  if (!id || !reg.collision[id] || reg.render[id] === 3) return false;   // no torches on torches, air, models
  return !!shapes.info(id, st, false).full[f];
}
/** placing something that hangs on the tapped face: is there a face that holds it, and room without water in front of it? */
export const canHang = q => !!q.hid && !!q.shapes && supports(q.reg, q.shapes, q.hid, q.hst, q.hit.face) && !!q.reg.replaceable[q.to.id] && !q.to.liquid;
