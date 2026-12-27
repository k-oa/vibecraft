// How two sides come together: pure geometry (tools/tests/glue.test.mjs).
import { N6, qrot } from '../physics/cells.js';
export const turnQ = t => ({ x: 0, y: Math.sin(t * Math.PI / 4), z: 0, w: Math.cos(t * Math.PI / 4) });   // t quarter turns around y
/**
 * How the mover has to stand, seen from the base, so that side `face` of its cell `cell` lies against side `onFace` of the base's cell `onCell`. Upright stays upright:
 * a wall goes to a wall, a top to an underside. now = how it is turned now, seen from the base (picks the nearest quarter for tops and undersides).
 * -> {turns, at: where the mover's origin goes} or null when these two sides cannot meet
 */
export function join(cell, face, onCell, onFace, now) {
  const f = N6[face], g = N6[onFace]; if (!f || !g || !!f[1] !== !!g[1]) return null; let turns = -1;
  if (f[1]) { if (f[1] === g[1]) return null; let best = -1; for (let t = 0; t < 4; t++) { const q = turnQ(t), s = Math.abs(q.x * now.x + q.y * now.y + q.z * now.z + q.w * now.w); if (s > best + 1e-9) { best = s; turns = t; } } }
  else for (let t = 0; t < 4; t++) { const v = qrot(turnQ(t), { x: f[0], y: 0, z: f[2] }); if (Math.abs(v.x + g[0]) < .1 && Math.abs(v.z + g[2]) < .1) turns = t; }
  const w = qrot(turnQ(turns), { x: cell[0] + .5, y: cell[1] + .5, z: cell[2] + .5 });
  return { turns, at: { x: onCell[0] + g[0] + .5 - w.x, y: onCell[1] + g[1] + .5 - w.y, z: onCell[2] + g[2] + .5 - w.z } };
}
/** shortest way from one rotation to another */
export function slerp(a, b, k) {
  let d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w, s = d < 0 ? -1 : 1; d = Math.min(1, Math.abs(d)); const w = Math.acos(d), n = Math.sin(w), i = n < 1e-4 ? 1 - k : Math.sin((1 - k) * w) / n, j = (n < 1e-4 ? k : Math.sin(k * w) / n) * s;
  const q = { x: a.x * i + b.x * j, y: a.y * i + b.y * j, z: a.z * i + b.z * j, w: a.w * i + b.w * j }, l = Math.hypot(q.x, q.y, q.z, q.w); return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}
