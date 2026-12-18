// Melting: a block with "melts" (ice) turns into air plus melts.level eighths of melts.liquid (a full cell of water for
// ice) when any cell in the 3x3x3 cube around it is burning (26 neighbours, diagonals and above/below included).
// Every fire tick schedules a check melts.after seconds later for the meltable blocks around it; random ticks also check
// (catches ice that was placed next to a fire).
import { cellKey, makeLiq, LIQ_EIGHTH } from '../../shared/world/coords.js';

const CUBE = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (a || b || c) CUBE.push([a, b, c]);

export default {
  name: 'melt', order: 45, deps: ['world', 'registry', 'liquids', 'events', 'system:fire', 'system:randomTick', 'system:scheduler'],
  create({ world, registry, liquids, events, 'system:fire': fire, 'system:randomTick': randomTick, 'system:scheduler': scheduler }) {
    const pending = new Set();
    const nearFire = (x, y, z) => CUBE.some(d => fire.isBurning(x + d[0], y + d[1], z + d[2]));
    const meltsOf = id => registry.def(id)?.melts;
    function melt(x, y, z) {
      const m = meltsOf(world.id(x, y, z)); if (!m || (m.nearFire && !nearFire(x, y, z))) return;
      world.setCell(x, y, z, 0, 0, makeLiq(liquids.id(m.liquid), m.level * LIQ_EIGHTH));   // melts.level is in eighths
    }
    scheduler.on('melt', (x, y, z) => { pending.delete(cellKey(x, y, z)); melt(x, y, z); });
    events.on('fireTick', (x, y, z) => {
      for (const d of CUBE) {
        const a = x + d[0], b = y + d[1], c = z + d[2], m = meltsOf(world.id(a, b, c)), k = cellKey(a, b, c);
        if (m && !pending.has(k)) { pending.add(k); scheduler.schedule('melt', a, b, c, m.after ?? 1.5); }
      }
    });
    for (const def of registry.defs) if (def && def.melts) randomTick.onBlock(def.id, melt);
    return { update() {} };
  },
};
