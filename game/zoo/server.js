// Builds the hall (layout.js) once, on the flattest dry piece of land around, and takes visitors there and back: /zoo.
import { blocks, plan, HALF, ENTRY, TOP } from './layout.js';
import { makeLiq, LIQ_FULL } from '../../shared/world/coords.js';
const zoo = {
  name: 'zoo', order: 4.6, deps: ['world', 'terrain', 'registry', 'liquids', 'sessions', 'system:players', 'events', 'commands', 'system:structure'],
  create({ world, terrain, registry, liquids, sessions, 'system:players': players, events, commands, 'system:structure': structure }) {
    let at = null; const from = new Map(), { length } = plan(); events.on('join', s => { if (at) s.send('zoo_place', at); }); events.on('leave', s => { from.delete(s); due.delete(s); });
    function site(p) {
      let best = null; const X = Math.floor(p.x), Z = Math.floor(p.z);
      for (let i = -96; i <= 96; i += 16) for (let j = -160; j <= 64; j += 8) { let lo = 1e9, hi = -1e9, ok = [-HALF, HALF].every(x => [0, length].every(z => world.isLoaded(X + i + x, Z + j + z))); for (let x = -HALF; ok && x <= HALF; x += 5) for (let z = 0; z <= length; z += 4) { if (!world.isLoaded(X + i + x, Z + j + z)) { ok = false; break; } const h = terrain.height(X + i + x, Z + j + z); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (!ok) continue; const s = hi - lo + (lo <= terrain.SEA ? 40 : 0) + Math.hypot(i, j) * .02; if (!best || s < best.s) best = { s, x: X + i, y: Math.max(hi, terrain.SEA) + 1, z: Z + j }; }
      if (!best) throw new Error('no place for it is loaded yet, try again in a moment'); return best;
    }
    function build(p) {
      const { x: X, y: Y, z: Z } = site(p), on = structure.enabled, ids = new Map(), id = n => { if (!ids.has(n)) ids.set(n, registry.id(n)); return ids.get(n); }; structure.enabled = false;
      try {
        blocks((x, y, z, n) => { if (n === 'water') return world.setCell(X + x, Y + y, Z + z, 0, 0, makeLiq(liquids.WATER, LIQ_FULL)); const b = n === 'air' ? 0 : id(n); if (b || world.cell(X + x, Y + y, Z + z)) world.setCell(X + x, Y + y, Z + z, b, 0, 0); });
        const under = id('stone_bricks'); for (let x = -HALF; x < HALF; x++) for (let z = 0; z < length; z++) { const edge = x === -HALF || x === HALF - 1 || z === 0 || z === length - 1; if (edge || x % 6 === 0 && z % 6 === 0) for (let y = terrain.height(X + x, Z + z) - 1; y < Y - 4; y++) world.setCell(X + x, y, Z + z, under, 0, 0); for (let y = TOP; y < TOP + 14; y++) if (world.cell(X + x, Y + y, Z + z)) world.setCell(X + x, Y + y, Z + z, 0, 0, 0); }   // legs down to the ground; no treetops in it
      } finally { structure.enabled = on; }
      at = { x: X, y: Y, z: Z }; for (const s of sessions) s.send('zoo_place', at);
    }
    const due = new Map(), enter = s => players.teleport(s, at.x + ENTRY.x, at.y + .1, at.z + ENTRY.z + .5);   // due: the floor has to be on the visitor's screen before he stands on it
    commands.register('zoo', { usage: '/zoo', help: 'to the hall where every animation is shown, and back', op: true, run(s) {
      const p = sessions.pos(s); if (at && Math.abs(p.x - at.x) < HALF + 1 && p.z > at.z - 1 && p.z < at.z + length + 1 && Math.abs(p.y - at.y) < 20) { const b = from.get(s); if (!b) throw new Error('you did not come here with /zoo'); from.delete(s); players.teleport(s, b.x, b.y, b.z); return 'Back again'; }
      const fresh = !at; if (fresh) build(p); from.set(s, { x: p.x, y: p.y, z: p.z }); if (fresh) due.set(s, 1); else enter(s); return 'The zoo: tap a figure. /zoo takes you back';
    } });
    return { get at() { return at; }, update(dt) { for (const [s, t] of due) if (t > dt) due.set(s, t - dt); else { due.delete(s); enter(s); } } };
  },
};
export default { systems: [zoo] };
