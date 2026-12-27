// Current: the water's velocity at a point, the same idea as Wind.js: summed from sources that modules register, on both sides with the same code. The water of the
// world does not move for it (it is a finite thing that settles, vanilla/fluids); this is the push one feels in it. Whatever is in water asks here: swimmers,
// animals, dropped things, machines, water wheels.
//   current.addSource((x, y, z, out) => { out.x += ... })   current.at(x, y, z, out) -> out {x, y, z} in blocks/second (nothing where there is no water)
export class Current {
  constructor() { this.sources = []; }
  addSource(fn) { this.sources.push(fn); return () => { const i = this.sources.indexOf(fn); if (i >= 0) this.sources.splice(i, 1); }; }
  at(x, y, z, out = { x: 0, y: 0, z: 0 }) { out.x = out.y = out.z = 0; for (const s of this.sources) s(x, y, z, out); return out; }
}
