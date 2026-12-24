// The rivers of a tile of land (2 km) are the dearest thing in the world generator: some 20,000 heights. One thread works a tile out, everybody else gets the result (50 KB).
// The page has one share (TerrainRenderer: its workers, the page itself, the server), the server another (its helper, the page). Threads tell what they found with
//   {type:'tile', i, j, nums: Float64Array}      and are told the same way; a pool worker is asked with {type:'make', i, j} and answers with the tile, then {done:true}
// Whoever needs a tile that has not come yet works it out by itself: nothing depends on this, it only saves time.
export class TileShare {
  constructor(terrain) {
    this.T = terrain.tiles; this.members = new Set(); this.asked = new Set(); this.listeners = new Set(); if (!this.T) return;
    this.span = this.T.span; this.own();
  }
  /** a thread to be told about every tile; it gets those that are known. post(message): defaults to port.postMessage */
  join(port, post = m => port.postMessage(m)) { if (!this.T) return; this.members.add(post); for (const [i, j] of this.T.all()) post({ type: 'tile', i, j, nums: this.T.numbers(i, j) }); return () => this.members.delete(post); }
  /** a tile has arrived (from: the `post` of who sent it) */
  add({ i, j, nums }, from) { const k = i + ',' + j; this.asked.delete(k); if (!this.T || this.T.has(i, j)) return; this.T.keep(i, j, nums); for (const p of this.members) if (p !== from) p({ type: 'tile', i, j, nums }); for (const f of this.listeners) f(); }
  /** pass on what this thread worked out itself */
  own() { if (!this.T) return; let m; while ((m = this.T.made())) { const [i, j] = m, nums = this.T.numbers(i, j); for (const p of this.members) p({ type: 'tile', i, j, nums }); } }
  /** the tiles that generating x0..x1, z0..z1 may need (lakes look for rivers around them) and that are not there: [[i, j], ...] */
  lacks(x0, z0, x1, z1) {
    const out = []; if (!this.T) return out; const S = this.span, r = this.T.reach;
    for (let j = Math.floor((z0 - r) / S); j <= Math.floor((z1 + r) / S); j++) for (let i = Math.floor((x0 - r) / S); i <= Math.floor((x1 + r) / S); i++) if (!this.T.has(i, j)) out.push([i, j]);
    return out;
  }
  covers(x0, z0, x1, z1) { return !this.lacks(x0, z0, x1, z1).length; }
  /** ask for a tile unless somebody is at it already */
  ask([i, j], post) { const k = i + ',' + j; if (this.asked.has(k)) return false; this.asked.add(k); post({ type: 'make', i, j }); return true; }
}
/** in a worker, around its own messages: handles 'tile' and 'make' and passes on what was worked out here. f(message) does the rest */
export function shareTiles(port, terrain, f) {
  return m => {
    const T = terrain().tiles; if (m.type === 'tile') { if (T && !T.has(m.i, m.j)) T.keep(m.i, m.j, m.nums); return; }
    if (m.type === 'make') { const t0 = performance.now(); if (T) T.make(m.i, m.j); told(port, T, [m.i, m.j]); port.postMessage({ done: true, ms: performance.now() - t0 }); return; }
    f(m); told(port, T);
  };
}
function told(port, T, also) { if (!T) return; const send = (i, j) => { const nums = T.numbers(i, j); port.postMessage({ type: 'tile', i, j, nums }, [nums.buffer]); }; let m, sent = false; while ((m = T.made())) { send(...m); if (also && m[0] === also[0] && m[1] === also[1]) sent = true; } if (also && !sent) send(...also); }
