// Wind: the air's velocity at a point, summed from sources that modules register (both sides, same code, so prediction
// matches the server): the natural breeze (vanilla/weather) and updrafts over heat (vanilla/fire/updraft.js). Everything
// that moves through the air asks here: the paraglider, balloons and the airflow strings.
//   wind.addSource((x, y, z, out) => { out.y += ... })   wind.at(x, y, z, out) -> out {x, y, z} in blocks/second
// Heat that moves (a burner aboard a balloon, a burning log) is not in the world's cells: vanilla/physics lists it in `hot`
// (id -> {x, y, z, n}, n = burning blocks) every tick, and the updraft source treats it like any other fire.
export class Wind {
  constructor() { this.sources = []; this.hot = new Map(); }
  addSource(fn) { this.sources.push(fn); return () => { const i = this.sources.indexOf(fn); if (i >= 0) this.sources.splice(i, 1); }; }
  at(x, y, z, out = { x: 0, y: 0, z: 0 }) {
    out.x = out.y = out.z = 0;
    for (const s of this.sources) s(x, y, z, out);
    return out;
  }
}
