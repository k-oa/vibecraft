// Courses: rivers that go downhill. Their water rests (it is finite, as all water: game/fluids), but not level: a course says for every column how high it stands there, and river
// water keeps to that height instead of to its neighbours. Service `courses`, the same on both sides.
//   courses.at(x, z) -> {x, z: the way it runs (length 1), k: how hard, top: height of its surface, part: number of the stretch, source, mouth: it begins / ends here,
//                        fall: {top, x, z} below an edge: the height of the river above, and the step up to it; key: which fall it belongs to} or null
// Today a course is made by the command /testriver (testRiver); the generator can fill the same table later.
const F = Math.floor, K = (x, z) => x * 67108864 + z;
export class Courses {
  constructor() { this.cols = new Map(); this.defs = []; this.version = 0; this.running = () => true; }
  get size() { return this.cols.size; }
  at(x, z) { return this.cols.get(K(x, z)) || null; }
  add(def) { const r = testRiver(def); this.defs.push(def); for (const q of r.cells) if (q.top !== undefined) this.cols.set(K(q.X, q.Z), q); this.version++; return r; }
}
const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const LENGTH = 112;
/** height of the surface s blocks from the source, against the source; stretches are parted by falls */
const drop = s => (s < 0 ? 0 : s < 40 ? -s / 10 : s < 52 ? -4 : s < 66 ? -11 : s < 96 ? -11 - (s - 66) / 10 : -14) - .3;
const middle = s => 3.4 * Math.sin(s / 9) * Math.min(1, Math.max(0, s / 14)) * Math.min(1, Math.max(0, (98 - s) / 14)), half = s => s < 0 ? 4.6 : s < 52 ? 2.4 : s < 60 ? 4 : s < 96 ? 3 : 7;
/**
 * A small river from a pond on a hill to a lake at its foot: 40 blocks of slope, a level stretch, a fall of 7 blocks, a pool, 30 more blocks of slope.
 * def {x, y, z, dir}: the source; y = its surface (top of the water). -> {cells: every column of it and of its banks: {X, Z, top?, bed, land: height of the ground, ...}}
 */
export function testRiver({ x, y, z, dir }) {
  const [a, b] = DIR[dir & 3], cells = [];
  for (let s = -10; s <= LENGTH; s++) for (let t = -20; t <= 20; t++) {
    const X = x + a * s - b * t, Z = z + b * s + a * t, off = t - middle(s), lake = s < 0 ? Math.hypot(s + 1, off) - 4.6 : s > 95 ? Math.hypot(Math.max(0, s - 101), off) - 6.6 : Math.abs(off) - half(s), top = y + drop(s), c = { X, Z, s };
    if (lake <= 0) {
      const g = middle(s + .5) - middle(s - .5), l = Math.hypot(1, g), dx = (a - b * g) / l, dz = (b + a * g) / l, quiet = s < 0 || s > 97, edge = 1 - Math.min(1, Math.max(0, lake + 1.2) / 1.6);
      Object.assign(c, { top, x: dx, z: dz, k: quiet ? 0 : (s >= 52 && s < 60 ? .5 : 1.15) * edge, part: s < 52 ? 0 : 1, source: s <= 0, mouth: s >= 97, fall: s === 52 && Math.abs(t - middle(51)) <= half(51) ? { key: x + ',' + z, top: y - 4.3, x: -a, z: -b } : null });
      c.bed = F(top - .001) - (s >= 52 && s < 58 ? 3 : lake > -1 ? 1 : 2) + (quiet ? 0 : 0);   // the lowest cell of water
    } else c.land = Math.ceil(top + .299) + Math.max(0, Math.min(3, F((lake - 3) / 3))) - Math.max(0, F((lake - 9) / 1.5));
    cells.push(c);
  }
  return { cells };
}
