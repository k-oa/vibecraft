// Wind: the air's velocity at a point, summed from sources that modules register (both sides, same code, so prediction
// matches the server). Today: updrafts over fire (game/fire/updraft.js). Anything that moves through the air can ask
// for it: the paraglider rides it now; balloons, propellers, light items and particles can later.
//   wind.addSource((x, y, z, out) => { out.y += ... })   wind.at(x, y, z, out) -> out {x, y, z} in blocks/second
export class Wind {
  constructor() { this.sources = []; }
  addSource(fn) { this.sources.push(fn); return () => { const i = this.sources.indexOf(fn); if (i >= 0) this.sources.splice(i, 1); }; }
  at(x, y, z, out = { x: 0, y: 0, z: 0 }) {
    out.x = out.y = out.z = 0;
    for (const s of this.sources) s(x, y, z, out);
    return out;
  }
}
