// Belts (vanilla/belts), after the Create mod: a band over two axles that lie the same way. Every cell of it is a block of its own.
//   state = axis (0 y, 1 x, 2 z, as every rotor) + 3 * line + 12 * part
//   line    the way it runs, across the axle: 0, 1 = along the first / second of the two other directions, 2 = both at once (45 degrees up), 3 = the first up, the second down
//   part    start, middle, end (the start is where the line begins), pulley = an axle in the middle
// Everything about their shape is here: what they hold on to, their boxes, and how the band moves on top. It does carry what lies on it, except where it runs straight up or lies on its side.
export const RADIUS = 1 / Math.PI;      // of the band around its axle: eight ribs, four to a block, go exactly once round
export const PART = { START: 0, MIDDLE: 1, END: 2, PULLEY: 3 };
const COORD = [1, 0, 2], AXIS_AT = [1, 0, 2];
export const partOf = st => st / 12 | 0, beltState = (axis, line, part) => axis + 3 * line + 12 * part;
/** which way it runs: one step from the start to the end */
export function lineDir(st) { const c = COORD[st % 3], [i, j] = [0, 1, 2].filter(n => n !== c), l = (st / 3 | 0) % 4, d = [0, 0, 0]; if (l !== 1) d[i] = 1; if (l) d[j] = l === 3 ? -1 : 1; return d; }
/** is d the way to the next cell of the same belt? (b = the state of the block there) */
export function beltLinked(a, b, d) {
  if (a % 12 !== b % 12) return false; const l = lineDir(a), s = l.every((v, i) => v === d[i]) ? 1 : l.every((v, i) => v === -d[i]) ? -1 : 0; if (!s) return false;
  const [from, to] = s > 0 ? [a, b] : [b, a]; return partOf(from) !== PART.END && partOf(to) !== PART.START;
}
/** the steps to the cells it needs beside it: a belt with an end missing is none */
export function beltNeeds(st) { const d = lineDir(st), p = partOf(st), out = []; if (p !== PART.END) out.push(d); if (p !== PART.START) out.push(d.map(v => -v || 0)); return out; }
/** a belt from cell a to cell b around axles along `axis`: [{at, state}, ...] from its start on, or a string: why not. pulley(at) = there is an axle already */
export function beltBetween(a, b, axis, pulley, max) {
  const c = COORD[axis], d = [0, 1, 2].map(i => b[i] - a[i]), n = Math.max(...d.map(Math.abs)), [i, j] = [0, 1, 2].filter(q => q !== c);
  if (!n) return 'That is the same axle'; if (d[c]) return 'The two axles must be side by side'; if (d[i] && d[j] && Math.abs(d[i]) !== Math.abs(d[j]) || axis === 0 && d[i] && d[j]) return axis === 0 ? 'A belt runs straight' : 'A belt runs straight or at 45 degrees'; if (n >= max) return `Too far apart (at most ${max} blocks)`;
  const line = !d[j] ? 0 : !d[i] ? 1 : d[i] * d[j] > 0 ? 2 : 3, from = (line === 1 ? d[j] : d[i]) > 0 ? a : b, l = lineDir(beltState(axis, line, 0)), out = [];
  for (let k = 0; k <= n; k++) { const at = from.map((v, q) => v + l[q] * k); out.push({ at, state: beltState(axis, line, k === 0 ? PART.START : k === n ? PART.END : pulley(at) ? PART.PULLEY : PART.MIDDLE) }); }
  return out;
}
/** the same belt cell after a turn (turn(d) -> where a direction points then) */
export function turnBelt(st, turn) {
  const a = [0, 0, 0]; a[COORD[st % 3]] = 1; const axis = AXIS_AT[turn(a).findIndex(v => v)], d = turn(lineDir(st)), p = partOf(st);
  for (let line = 0; line < 4; line++) { const l = lineDir(beltState(axis, line, 0)); if (l.every((v, i) => v === d[i])) return beltState(axis, line, p); if (l.every((v, i) => v === -d[i])) return beltState(axis, line, p === PART.START ? PART.END : p === PART.END ? PART.START : p); }
  return st;
}

// ---- its shape
const W0 = 1 / 16, W1 = 15 / 16, STEPS = 8;
/** the part of the middle line in this cell: from u0 to u1 steps along the line, 0 = the middle of the cell */
const reach = st => [partOf(st) === PART.START ? 0 : -.5, partOf(st) === PART.END ? 0 : .5];
/** does it slope? -> {h: the level coordinate, up: +1 when it rises that way} or null */
function slope(st) { const d = lineDir(st); if (!d[1] || !(d[0] || d[2])) return null; const h = d[0] ? 0 : 2; return { h, up: d[1] * d[h], dir: d[h] }; }
/** height of its upper (s = 1) or lower side above the level coordinate t (0..1) of a sloping cell, or null */
function edge(st, t, s) {
  const { up, dir } = slope(st), [u0, u1] = reach(st), far = u => u ? u * 4 : 0, a = .5 + Math.min(far(u0) * dir, far(u1) * dir), b = .5 + Math.max(far(u0) * dir, far(u1) * dir), k = RADIUS * Math.SQRT1_2; let x = t + s * up * k;   // the point of the middle line right across from it
  x = Math.max(a, Math.min(b, x)); const dx = t - x; return Math.abs(dx) > RADIUS ? null : .5 + (x - .5) * up + s * Math.sqrt(RADIUS * RADIUS - dx * dx);
}
export function beltBoxes(st) {
  const c = COORD[st % 3], s = slope(st), out = [];
  if (!s) { const d = lineDir(st), i = d.findIndex(v => v), j = 3 - i - c, [u0, u1] = reach(st), b = [0, 0, 0, 0, 0, 0]; b[c] = W0; b[c + 3] = W1; b[j] = .5 - RADIUS; b[j + 3] = .5 + RADIUS; b[i] = u0 ? 0 : .5 - RADIUS; b[i + 3] = u1 ? 1 : .5 + RADIUS; return [b]; }
  for (let k = 0; k < STEPS; k++) { const t = (k + .5) / STEPS, hi = edge(st, t, 1), lo = edge(st, t, -1); if (hi === null || lo === null) continue; const b = [0, Math.max(0, lo), 0, 0, hi, 0]; b[c] = W0; b[c + 3] = W1; b[s.h] = k / STEPS; b[s.h + 3] = (k + 1) / STEPS; out.push(b); }   // a slope reaches into the cell above (up to 1.45)
  return out;
}
export const isSlope = st => !!slope(st);
/** does the band carry what lies on it? */
export const carries = st => { const d = lineDir(st); return st % 3 !== 0 && !!(d[0] || d[2]); };
/** height of the band at (x, z) (0..1 in the cell), or null beside it */
export function beltTop(st, x, z) {
  const c = COORD[st % 3], across = c === 0 ? x : z, t = c === 0 ? z : x; if (across < 0 || across > 1) return null;
  if (slope(st)) return edge(st, t, 1); const [u0, u1] = reach(st); return t < (u0 ? 0 : .5 - RADIUS) - 1e-6 || t > (u1 ? 1 : .5 + RADIUS) + 1e-6 ? null : .5 + RADIUS;
}
/** the way its upper side moves when the axle turns forwards (around +axis): a unit vector */
export function beltWay(st) {
  const d = lineDir(st), l = Math.hypot(...d), a = [0, 0, 0]; a[COORD[st % 3]] = 1; let n = [a[1] * d[2] - a[2] * d[1], a[2] * d[0] - a[0] * d[2], a[0] * d[1] - a[1] * d[0]]; if (n[1] < 0) n = n.map(v => -v);
  return { x: (a[1] * n[2] - a[2] * n[1]) / l, y: (a[2] * n[0] - a[0] * n[2]) / l, z: (a[0] * n[1] - a[1] * n[0]) / l };
}
