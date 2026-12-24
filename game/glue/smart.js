// The slimeball knows things that turn: whoever taps a wheel, a cog or a shaft (anywhere on it) wants it on the mechanism, the way it works. Pure rules (glue.test.mjs).
//   axle to axle     the free end of one line of rotors goes on the free end of the other (a wheel on a shaft, a cog on a wheel...)
//   cog to cog       their teeth mesh, unless both were tapped on their axles
//   gearbox          any of its four axles is an end; on a plain block it is a plain block
//   axle to a block  the end of the axle goes on the tapped side (of a generator: on any side)
// Every way it could go is listed, the one with the least to move and turn first; the server takes the first there is room for.
import { N6, qrot, rotQ } from '../physics/cells.js';
import { TEETH, COORD, AXIS_AT, TOUCH, axleAt, mesh } from '../../shared/world/rotors.js';
const turns = r => !!r && r.kind !== 'generator', add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], faceOf = d => N6.findIndex(n => n.every((v, i) => v === d[i]));
const turned = (q, d) => { const v = qrot(q, { x: d[0], y: d[1], z: d[2] }); return [Math.round(v.x), Math.round(v.y), Math.round(v.z)]; }, axisDir = x => { const d = [0, 0, 0]; d[COORD[x]] = 1; return d; };
const spot = (c, f) => [0, 1, 2].map(i => c[i] + .5 + N6[f][i] / 2), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), minus = d => d.map(v => -v || 0);
/** which axis state an axle has after turn n */
export const axisAfter = (axis, n) => AXIS_AT[turned(rotQ(n), axisDir(axis)).findIndex(v => v)];
/** both ends of the line of rotors through a cell, or the four of a gearbox: [{cell, dir}] */
export function ends(side) {
  const r = side.rotor(side.cell); if (r.kind === 'gearbox') return TOUCH.filter(d => axleAt(r.kind, r.axis, d)).map(dir => ({ cell: side.cell, dir })); return [1, -1].map(s => { const dir = axisDir(r.axis).map(v => v * s || 0); let cell = side.cell; for (let i = 0; i < 64; i++) { const o = side.rotor(add(cell, dir)); if (!turns(o) || o.kind === 'gearbox' || o.axis !== r.axis) break; cell = add(cell, dir); } return { cell, dir }; });
}
/** the side of a tapped rotor a blob of slime belongs on: the free end of its line (the nearer one if both are, or none). side.taken(cell) = something is there */
export function endFace(side) { const r = side.rotor(side.cell); if (!turns(r) || r.kind === 'gearbox') return null; const l = ends(side).map(e => ({ cell: e.cell, face: faceOf(e.dir) })); const [x, y] = l.map(e => !!side.taken?.(add(e.cell, N6[e.face]))); if (x !== y) return x ? l[1] : l[0]; return far(spot(l[0].cell, l[0].face), side.p) <= far(spot(l[1].cell, l[1].face), side.p) ? l[0] : l[1]; }
/**
 * a = the side that moves, b = the one that stays: {cell, face, p: where it was tapped (own lattice), rotor(cell) -> {kind, axis} or null}; now = how a is turned, seen from b;
 * upright: only turns around y (it has blocks that cannot lie on their side).
 * -> [{turns, at, a: {cell, face}, b: {cell, face}, cost}, ...], the likeliest first; null when neither of them turns
 */
export function ways(a, b, now, upright) {
  const ra = a.rotor(a.cell), rb = b.rotor(b.cell), ta = turns(ra) && (ra.kind !== 'gearbox' || !!rb), tb = turns(rb) && (rb.kind !== 'gearbox' || !!ra), out = []; if (!ta && !tb) return null;
  const off = (s, r) => { const c = COORD[r.axis]; return Math.hypot(...s.p.map((v, i) => i === c ? 0 : v - s.cell[i] - .5)); }, teeth = ta && tb && TEETH[ra.kind] && TEETH[rb.kind], axles = teeth && off(a, ra) < .22 && off(b, rb) < .22;
  const ea = ta ? ends(a) : null, eb = tb ? ends(b) : null, all = [0, 1, 2, 3, 4, 5];
  for (let n = 0; n < (upright ? 4 : 24); n++) {
    const q = rotQ(n), turn = 1.2 * Math.acos(Math.min(1, Math.abs(q.x * now.x + q.y * now.y + q.z * now.z + q.w * now.w))) + (n > 3 ? .5 : 0);
    const put = (cell, to, sa, sb, cost) => { const w = qrot(q, { x: cell[0] + .5, y: cell[1] + .5, z: cell[2] + .5 }); out.push({ turns: n, at: { x: to[0] + .5 - w.x, y: to[1] + .5 - w.y, z: to[2] + .5 - w.z }, a: sa, b: sb, cost: cost + turn }); };
    const touch = (ca, fa, cb, fb, more) => put(ca, add(cb, N6[fb]), { cell: ca, face: fa }, { cell: cb, face: fb }, far(spot(ca, fa), a.p) + far(spot(cb, fb), b.p) + more);
    const A = ta ? ea.map(e => [e.cell, faceOf(e.dir)]) : (ra ? all : [a.face]).map(f => [a.cell, f]), B = tb ? eb.map(e => [e.cell, faceOf(e.dir)]) : (rb ? all : [b.face]).map(f => [b.cell, f]);
    for (const [ca, fa] of A) for (const [cb, fb] of B) { const d = turned(q, N6[fa]), g = minus(N6[fb]); if (d.every((v, i) => v === g[i])) touch(ca, fa, cb, fb, teeth && !axles ? 6 : 0); }
    if (teeth) { const xa = axisAfter(ra.axis, n); for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) { const d = [x, y, z], m = mesh(rb.kind, rb.axis, ra.kind, xa, d); if (m?.teeth) put(a.cell, add(b.cell, d), { cell: a.cell, face: a.face }, { cell: b.cell, face: b.face }, far([0, 1, 2].map(i => b.cell[i] + .5 + d[i] / 2), b.p) + (axles ? 6 : 0)); } }
  }
  return out.sort((x, y) => x.cost - y.cost);
}
