// Places (server, system:places): a block is a block, whether it stands in the world or rides on a machine. Whoever works with blocks asks here and does not care which.
//   place = { e, x, y, z, k, id, state }   e = the machine (0 = the world), x, y, z = its cell there, k = that cell's key on a machine
//   at(e, x, y, z) -> the place or null (nothing there)      next(place, face) -> the one beside it      middle(place) -> its middle in the world
//   put(place, id, state)       change it (id 0: away). In the world at once, on a machine with the next tick
//   tag(e, x, y, z)             a word for the cell that stays the same while a machine grows (its cells are renumbered then); find(tag) -> [e, x, y, z] now
//   reach(session, place)       is the player close enough to use it?
import { cellId, cellState, DIRS } from '../../shared/world/coords.js';
const pack = (x, y, z) => x | y << 8 | z << 16, off = v => v < 0 || v > 255, MID = { x: .5, y: .5, z: .5 };

export default {
  name: 'places', order: 34.5, deps: ['world', 'sessions', 'rules', 'system:matter'],
  create({ world, sessions, rules, 'system:matter': matter }) {
    const G = () => matter.grids;
    const api = {
      at(e, x, y, z) {
        if (e) { if (off(x) || off(y) || off(z)) return null; const k = pack(x, y, z), b = G().cell(e, k); return b ? { e, x, y, z, k, id: b.id, state: b.state } : null; }
        const v = world.cell(x, y, z), id = cellId(v); return id ? { e: 0, x, y, z, k: undefined, id, state: cellState(v) } : null;
      },
      next: (p, f) => api.at(p.e, p.x + DIRS[f][0], p.y + DIRS[f][1], p.z + DIRS[f][2]),
      middle: p => p.e ? G().spot(p.e, pack(p.x, p.y, p.z), MID) : { x: p.x + .5, y: p.y + .5, z: p.z + .5 },
      put(p, id, state = 0) { if (p.e) G().put(p.e, p.k, id ? { id, state } : null); else world.set(p.x, p.y, p.z, id, state); },
      tag(e, x, y, z) { if (!e) return 'w' + x + ',' + y + ',' + z; const s = G().shift(e); return 'g' + e + ':' + (x - (s & 255)) + ',' + (y - (s >> 8 & 255)) + ',' + (z - (s >> 16 & 255)); },
      find(tag) { const g = tag[0] === 'g', i = tag.indexOf(':'), e = g ? +tag.slice(1, i) : 0, [x, y, z] = tag.slice(g ? i + 1 : 1).split(',').map(Number), s = g ? G().shift(e) : 0; return [e, x + (s & 255), y + (s >> 8 & 255), z + (s >> 16 & 255)]; },
      reach(s, p, more = 2) { const q = sessions.pos(s), m = api.middle(p); return Math.hypot(q.x - m.x, q.y + 1.5 - m.y, q.z - m.z) <= rules.player.reach + more; },
    };
    return api;
  },
};
