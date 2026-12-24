// Blocks that hang on a neighbour or fear liquids (torches): Minecraft's rules.
//   - attached (blocks.json "attached"): when the block it hangs on is removed or no longer offers a full face, it breaks
//     (plants, shape cross: the block below)
//   - breaksInLiquid: when a liquid flows into its cell, it breaks (water washes torches away)
// Block changes are collected from the world's 'block' events and checked once per tick (never inside another system's
// world write).
import { hangFace, hangsOn, torchSupport, torchSupportFace } from '../../shared/world/shapes.js';
import { supports } from '../../shared/world/placement.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';

const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export default {
  name: 'attachments', order: 46, deps: ['world', 'registry', 'shapes', 'events'],
  create({ world, registry, shapes, events }) {
    let todo = [], washed = [];
    // a liquid entering the cell breaks the block, even if the liquid has flowed on by the time this system runs
    events.on('block', (x, y, z, id, st, liq) => { todo.push(x, y, z); if (liq && registry.breaksInLiquid[id]) washed.push(x, y, z, id); });
    function check(x, y, z) {
      const id = world.id(x, y, z); if (!id) return;
      if (registry.breaksInLiquid[id] && world.liquid(x, y, z)) return world.set(x, y, z, 0);
      if (!registry.attached[id]) return;
      const sh = registry.shape[id]; if (sh !== SHAPE.TORCH && sh !== SHAPE.CROSS && sh !== SHAPE.SWITCH) return;
      const st = world.state(x, y, z), d = hangsOn(sh, st), sx = x + d[0], sy = y + d[1], sz = z + d[2];
      if (!world.isLoaded(sx, sz)) return;
      const sv = world.cell(sx, sy, sz);
      if (!supports(registry, shapes, sv & 4095, (sv >>> 12) & 255, hangFace(sh, st))) world.set(x, y, z, 0);
    }
    return {
      /** would a torch with this state at (x,y,z) be held? (placement already checks; exposed for tests) */
      supported(x, y, z, st) { const d = torchSupport(st), v = world.cell(x + d[0], y + d[1], z + d[2]); return supports(registry, shapes, v & 4095, (v >>> 12) & 255, torchSupportFace(st)); },
      update() {
        if (washed.length) { const w = washed; washed = []; for (let i = 0; i < w.length; i += 4) if (world.id(w[i], w[i + 1], w[i + 2]) === w[i + 3]) world.set(w[i], w[i + 1], w[i + 2], 0); }
        if (!todo.length) return;
        const t = todo; todo = [];
        for (let i = 0; i < t.length; i += 3) { const x = t[i], y = t[i + 1], z = t[i + 2]; check(x, y, z); for (const n of N6) check(x + n[0], y + n[1], z + n[2]); }
      },
    };
  },
};
