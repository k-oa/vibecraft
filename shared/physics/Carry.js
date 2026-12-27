// Carry: ground that moves under you (belts, vanilla/belts), the same idea as Current.js: modules register where it is, whoever stands or lies on something asks here,
// with the same code on both sides: players, animals, things, machines.
//   carry.addSource((x, y, z, out) => bool)   carry.under(x, y, z, out) -> true when the ground at the feet (x, y, z) moves: out {x, y, z} in blocks/second and
//   out.top, how high it is there (a slope goes on rising in front of you), out.h = how far above it the feet are, out.slope
export class Carry {
  constructor() { this.sources = []; }
  addSource(fn) { this.sources.push(fn); return () => { const i = this.sources.indexOf(fn); if (i >= 0) this.sources.splice(i, 1); }; }
  under(x, y, z, out) { for (const s of this.sources) if (s(x, y, z, out)) return true; return false; }
}
