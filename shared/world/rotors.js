// How things that turn fit together (vanilla/rotation): which blocks drive which, how fast, where their teeth are, and where a new one goes when one taps another.
// Blocks have "rotor" in blocks.json: wheel, shaft, cog, large_cog, gearbox, belt, crank (state % 3 = axis: 0 y, 1 x, 2 z) or generator. The rules of meshing are those of the Create mod:
//   - everything in one line along its axle turns together
//   - two small cogs side by side: the other way round, the same speed
//   - a small and a large cog, diagonal to each other: the other way round, the small one twice as fast
//   - two large cogs at a right angle, one block off along each other's axle: round the corner, the same speed
//   - a belt: all its axles the same way, the same speed, however far (belts.js)
//   - a hand crank: an axle on one side only, the one it is fixed to (state = axis + 3 when that is the positive one)
//   - a windmill: a piece of axle in a box; what turns it is in vanilla/windmill
//   - a gearbox: four small cogs in a ring, each on an axle that comes out of one side. Neighbours in the ring turn against each other, so what goes in on one side comes
//     out the other way round opposite, and round the corner on the two other sides. The two sides across the ring (state % 3 = that axis) are closed. Two of the four cogs are to be
//     seen (boxSides). "upright" (blocks.json): it is put with one of its axles up and one down
import { beltLinked, partOf, PART, turnBelt } from './belts.js';
const per = a => Array.from({ length: 48 }, (_, i) => a[i % 3]);   // by axis, for any state
export const AXLE = per([   // axis state -> the axle and the two directions across it: axle = u x w
  { a: [0, 1, 0], u: [0, 0, 1], w: [1, 0, 0] },
  { a: [1, 0, 0], u: [0, 1, 0], w: [0, 0, 1] },
  { a: [0, 0, 1], u: [1, 0, 0], w: [0, 1, 0] },
]);
export const TEETH = { cog: 8, large_cog: 16 }, COORD = per([1, 0, 2]), AXIS_AT = [1, 0, 2];   // axis state <-> which coordinate it runs along
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], angle = (ax, d) => Math.atan2(dot(d, AXLE[ax].w), dot(d, AXLE[ax].u)), turns = k => !!k && k !== 'generator' && k !== 'sails';   // sails: the part of a windmill that turns with its blocks (vanilla/windmill); it is not in the line itself
/** the axle that comes out of side d (a unit vector) of a rotor: {s: its speed around +axis for one of the rotor, f: its angle when the rotor is at 0}; null = none there */
export function axleAt(kind, axis, d) {
  if (!turns(kind)) return null; const i = d.findIndex(v => v), c = COORD[axis]; if (kind === 'crank' && d[i] !== (axis > 2 ? 1 : -1) || kind === 'belt' && partOf(axis) === PART.MIDDLE) return null; if (kind !== 'gearbox') return i === c ? { s: 1, f: 0 } : null;
  if (i === c) return null; const first = i === (c ? 0 : 1); return { s: first ? d[i] : -d[i], f: first ? 0 : Math.PI / TEETH.cog };   // half a tooth further: teeth go into gaps
}
/** does it hold on to others of its kind that it does not touch: cogs by their teeth, the cells of a belt? */
export const linksOn = kind => !!TEETH[kind] || kind === 'belt';
/** does a (kind, axis) drive b, which is d = [x, y, z] away? -> {s: speed of b for one of a, off: angle of b when a is at 0, teeth: null or [angle of the contact on a, on b]} or null */
export function mesh(ka, xa, kb, xb, d) {
  if (!turns(ka) || !turns(kb)) return null; const ca = COORD[xa], cb = COORD[xb], n = Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]);
  if (n === 1) { const p = axleAt(ka, xa, d), q = p && axleAt(kb, xb, d.map(v => -v)); if (q) return { s: p.s * q.s, off: q.s * (p.f - q.f), teeth: null }; }   // axle to axle
  if (ka === 'belt' && kb === 'belt') return beltLinked(xa, xb, d) ? { s: 1, off: 0, teeth: null } : null;
  if (!TEETH[ka] || !TEETH[kb]) return null;
  if (xa === xb) {
    if (d[ca]) return null; const big = (ka === 'large_cog') + (kb === 'large_cog'); if (big === 0 ? n !== 1 : big === 2 || n !== 2 || d.some(v => Math.abs(v) > 1)) return null;
    return { s: -TEETH[ka] / TEETH[kb], teeth: [angle(xa, d), angle(xb, d.map(v => -v))] };
  }
  if (ka !== 'large_cog' || kb !== 'large_cog' || Math.abs(d[ca]) !== 1 || Math.abs(d[cb]) !== 1 || n !== 2) return null;
  const da = [0, 0, 0], db = [0, 0, 0]; da[cb] = d[cb]; db[ca] = -d[ca]; return { s: d[ca] * d[cb], teeth: [angle(xa, da), angle(xb, db)] };
}
// everywhere something it drives can be
const NEAR = []; for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) { const n = Math.abs(x) + Math.abs(y) + Math.abs(z); if (n === 1 || n === 2) NEAR.push([x, y, z]); }
export const TOUCH = NEAR.filter(d => Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) === 1), SKEW = NEAR.filter(d => !TOUCH.includes(d));
/** cogs that hold each other by their teeth, and cells of a sloping belt, although their blocks do not touch. at(d) -> {kind, axis} of the block d away, or null. -> [d, ...] */
export function toothed(kind, axis, at) { const out = []; if (linksOn(kind)) for (const d of SKEW) { const o = at(d); if (o && mesh(kind, axis, o.kind, o.axis, d)) out.push(d); } return out; }

/**
 * Everything that turns together with `first`: gives each of them r (its speed for one of `first`) and f (its angle when the first is at 0, so that teeth go
 * into gaps), and returns {list, clash}: clash = a node reached twice with different speeds (such a ring of cogs cannot turn), or null.
 * beside(node, d) -> the node d away or null; nodes have kind and axis. only: a Set of the nodes to look at (all when missing).
 */
export function network(first, beside, only = null) {
  first.r = 1; first.f = 0; const list = [first], seen = new Set(list); let clash = null;
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    for (const d of linksOn(n.kind) ? NEAR : TOUCH) {
      const o = beside(n, d); if (!o || only && !only.has(o)) continue; const m = mesh(n.kind, n.axis, o.kind, o.axis, d); if (!m) continue; const r = n.r * m.s;
      if (seen.has(o)) { if (Math.abs(o.r - r) > 1e-6 * Math.abs(r)) clash ||= o; continue; }
      seen.add(o); list.push(o); o.r = r; if (!m.teeth) o.f = m.s * n.f + m.off; else { const [a, b] = m.teeth; o.f = b + Math.sign(m.s) * (TEETH[n.kind] * (n.f - a) / (2 * Math.PI) + .5) * 2 * Math.PI / TEETH[o.kind]; }
    }
  }
  return { list, clash };
}
/** the one that has to go when a ring of cogs cannot turn: the youngest that closes such a ring (list in order of age) */
export function culprit(list, beside) { const only = new Set(); for (const n of list) { only.add(n); if (only.size > 2) { const keep = list.map(o => [o.r, o.f]), bad = network(n, beside, only).clash; list.forEach((o, i) => { [o.r, o.f] = keep[i]; }); if (bad) return n; } } return list[list.length - 1]; }

// ---- building
/** a large cog has no room for another cog right beside it (one that lies across its rim is fine) */
export function fits(kind, axis, at) {
  if (TEETH[kind]) for (const d of TOUCH) { if (d[COORD[axis]]) continue; const o = at(d); if (o && TEETH[o.kind] && !d[COORD[o.axis]] && (o.kind === 'large_cog' || kind === 'large_cog')) return false; }
  return true;
}
/** the two sides of a gearbox where one sees its cogs, neighbours in the ring: [d, d]. state = axis + 3 * (1: the first one is on the negative side, 2: the second one) */
export function boxSides(state) { const c = COORD[state % 3], n = state / 3 | 0; return [0, 1, 2].filter(i => i !== c).map((i, k) => { const d = [0, 0, 0]; d[i] = n >> k & 1 ? -1 : 1; return d; }); }
/** the state of a gearbox with its cogs on these two sides */
export function boxOf(p, q) { const a = p.findIndex(v => v), b = q.findIndex(v => v), [f, g] = a < b ? [p[a], q[b]] : [q[b], p[a]]; return AXIS_AT[3 - a - b] + 3 * ((f < 0 ? 1 : 0) + (g < 0 ? 2 : 0)); }
/** the state of a hand crank whose axle goes into the block on side d */
export const crankOn = d => { const i = d.findIndex(v => v); return AXIS_AT[i] + (d[i] > 0 ? 3 : 0); };
/** the state of a rotor after a turn (turn(d) -> where a unit vector points then) */
export function turnRotor(kind, state, turn) {
  if (kind === 'gearbox') return boxOf(...boxSides(state).map(turn)); if (kind === 'belt') return turnBelt(state, turn);
  const d = [0, 0, 0]; d[COORD[state]] = kind === 'crank' && state < 3 ? -1 : 1; const e = turn(d); return kind === 'crank' ? crankOn(e) : AXIS_AT[e.findIndex(v => v)];
}
/** Which way round a gearbox stands in a cell (its state): so that most axles beside it go in, else lying flat, or upright. Its cogs are on top and towards whoever puts it. at(d) as below; look = {x, z} */
export function boxState(at, upright, look = {}) {
  const l = [look.x || 0, -1, look.z || 0], v = Math.abs(l[0]) > Math.abs(l[2]) ? 1 : 2; let best = 0, most = -1;
  for (const axis of upright ? [3 - v, v, 0] : [0, 3 - v, v]) { const n = TOUCH.filter(d => { const o = at(d); return o && axleAt('gearbox', axis, d) && (o.kind === 'generator' || axleAt(o.kind, o.axis, d.map(v => -v))); }).length; if (n > most) { most = n; best = axis; } }
  return boxOf(...boxSides(best).map(d => { const i = d.findIndex(v => v); d[i] = l[i] > 0 ? -1 : 1; return d; }));
}
/**
 * Where a rotor of this kind goes when it is put on another block. at(d) -> {kind, axis, free} of the cell d away from the tapped one; face = the tapped face;
 * p = where it was tapped, from the middle of the cell; how = {upright, look} for a gearbox. -> {d, axis} (for a gearbox its whole state); null = nothing special about it; false = there is no room.
 */
export function rotorPlace(kind, at, face, p, how = {}) {
  const me = at([0, 0, 0]), add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], box = kind === 'gearbox', good = (d, axis) => !at(d)?.free ? null : box ? { d, axis: boxState(e => at(add(d, e)), how.upright, how.look) } : fits(kind, axis, e => at(add(d, e))) ? { d, axis } : null;
  const out = [0, 0, 0]; out[face >> 1] = face & 1 ? -1 : 1; const gear = me?.kind === 'gearbox';
  if (!turns(me?.kind) || me.kind === 'crank' || me.kind === 'belt' && partOf(me.axis) === PART.MIDDLE || gear && !axleAt('gearbox', me.axis, out)) {   // on anything else: an axle that ends there goes on, or it stands out from the face
    const front = out; if (box) return good(front) || false; let axis = -1; for (const d of TOUCH) { const o = at(add(front, d)); if (o && axleAt(o.kind, o.axis, d.map(v => -v))) { const x = AXIS_AT[d.findIndex(v => v)]; axis = axis === -1 || axis === x ? x : -2; } }
    if (kind === 'crank') { const on = TOUCH.find(d => { const o = at(add(front, d)); return o && axleAt(o.kind, o.axis, d.map(v => -v)); }) || out.map(v => -v || 0); return good(front, crankOn(on)) || false; }   // on the axle that ends there, else on the side that was tapped
    return axis < 0 || kind === 'generator' ? null : good(front, axis) || false;
  }
  const c = gear ? face >> 1 : COORD[me.axis], along = AXIS_AT[c], across = [0, 1, 2].filter(i => i !== c), unit = (i, s) => { const d = [0, 0, 0]; d[i] = s; return d; };
  if (TEETH[kind] && TEETH[me.kind] && !across.every(i => Math.abs(p[i]) < .2)) {
    // on the teeth of another cog (its axle is left for what goes on the axle): the nearest place where the two mesh
    const dirs = across.flatMap(i => [unit(i, 1), unit(i, -1)]).sort((a, b) => dot(b, p) - dot(a, p));
    if (kind === 'cog' && me.kind === 'cog') { for (const d of dirs) { const q = good(d, me.axis); if (q) return q; } return false; }
    if (kind !== me.kind) { for (const a of dirs) for (const b of dirs) if (!dot(a, b)) { const q = good(add(a, b), me.axis); if (q) return q; } return false; }
    for (const s of p[c] < 0 ? [-1, 1] : [1, -1]) for (const a of dirs) { const q = good(add(a, unit(c, s)), AXIS_AT[a.findIndex(v => v)]); if (q) return q; } return false;
  }
  // along the axle: at the tapped end, else at the nearer one, after what is already there
  for (const s of face >> 1 === c ? [face & 1 ? -1 : 1] : p[c] < 0 ? [-1, 1] : [1, -1]) for (let i = 1; i < 32; i++) { const d = unit(c, s * i), o = at(d); if (o && turns(o.kind) && !['gearbox', 'crank', 'belt'].includes(o.kind) && o.axis === along) continue; const q = good(d, kind === 'generator' ? 0 : kind === 'crank' ? crankOn(unit(c, -s)) : along); if (q) return q; break; }
  return false;
}
