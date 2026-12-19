// Random ticks (Minecraft style), on the physics tick (20/s): every tick, rules.randomTick.perSection random cells of
// every loaded 16x16x16 section get a tick. Slow, irregular world changes use this instead of per-frame timers:
// fire, ice melting, and future things (grass spreading, crops, leaf decay...).
//
// Register a handler for a block id:   randomTick.onBlock(id, (x, y, z, cell) => ...)   (one per id: chain with handler(id))
// Register a handler for cells marked by a system (fire lives on cells, not on block ids):
//                                      randomTick.onCell({ has: key => bool, tick: (x, y, z, cell, key) => ... })
// Uniform sections (all air, all stone, open sea) are skipped unless their one block has a handler.
import { cellKey, cellId } from '../../shared/world/coords.js';

export default {
  name: 'randomTick', order: 20, deps: ['world', 'rules'],
  create({ world, rules }) {
    const byBlock = new Map(), cellHooks = [];
    let perSection = rules.randomTick.perSection, ticks = 0;
    return {
      onBlock(id, fn) { byBlock.set(id, fn); },
      /** the handler registered for a block id (to chain another one) */
      handler(id) { return byBlock.get(id); },
      onCell(hook) { cellHooks.push(hook); },
      setSpeed(n) { perSection = Math.max(0, n | 0); },
      get speed() { return perSection; },
      get count() { return ticks; },
      update() {
        if (!perSection) return;
        const hooks = cellHooks.filter(h => h.active());
        for (const col of world.columns.values()) {
          const x0 = col.cx * 16, z0 = col.cz * 16;
          for (let s = 0; s < 16; s++) {
            if (col.isUniform(s) && !byBlock.has(cellId(col.uniform[s])) && !hooks.length) continue;
            for (let n = 0; n < perSection; n++) {
              const j = Math.random() * 4096 | 0, i = s << 12 | j, x = x0 + (i & 15), y = i >> 8, z = z0 + ((i >> 4) & 15);
              const v = col.cell(i);
              if (hooks.length) { const k = cellKey(x, y, z); for (const h of hooks) if (h.has(k)) h.tick(x, y, z, v, k); }
              const fn = byBlock.get(cellId(v)); if (fn) fn(x, y, z, v);
              ticks++;
            }
          }
        }
      },
    };
  },
};
