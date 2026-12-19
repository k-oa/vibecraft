// Shock (server). shock(x,y,z) runs a breadth-first wave through conducting cells (block material or liquid material
// with "conducts"), capped at rules.shock.maxCells (an ocean is one connected conductor). Each cell is charged
// rules.shock.stepDelay x its distance after the shock and stays charged rules.shock.glowSeconds; the value is a
// generation number so a newer wave is not switched off by an older one.
import { cellKey, DIRS, cellId, cellLiquid, liqType } from '../../shared/world/coords.js';

const shock = {
  name: 'shock', order: 50, deps: ['world', 'registry', 'liquids', 'rules', 'cellStates', 'actions', 'system:scheduler', 'system:chemistry'],
  create({ world, registry, liquids, rules, cellStates, actions, 'system:scheduler': scheduler, 'system:chemistry': chemistry }) {
    const layer = cellStates.layer('charge'), R = rules.shock; let gen = 0;
    const conducts = (x, y, z) => { const v = world.cell(x, y, z), l = cellLiquid(v); return registry.conducts[cellId(v)] || (l && liquids.conducts[liqType(l)]); };
    scheduler.on('charge', (x, y, z, d) => {
      if (d.on) { if (conducts(x, y, z)) { layer.set(x, y, z, d.gen); chemistry.emit('charge', x, y, z); } }
      else if (layer.get(x, y, z) === d.gen) layer.set(x, y, z, 0);
    });
    function shockAt(x, y, z) {
      if (!conducts(x, y, z)) return false;
      gen = gen % 255 + 1;
      const q = [[x, y, z, 0]], seen = new Set([cellKey(x, y, z)]);
      for (let i = 0; i < q.length && i < R.maxCells; i++) {
        const [a, b, c, n] = q[i], t = n * R.stepDelay;
        scheduler.schedule('charge', a, b, c, t, { on: true, gen });
        scheduler.schedule('charge', a, b, c, t + R.glowSeconds, { on: false, gen });
        for (const d of DIRS) {
          const p = a + d[0], r = b + d[1], s = c + d[2], k = cellKey(p, r, s);
          if (!seen.has(k) && conducts(p, r, s)) { seen.add(k); q.push([p, r, s, n + 1]); }
        }
      }
      return true;
    }
    actions.register('shock', (s, m) => { if (!m.hit || !shockAt(m.hit.x, m.hit.y, m.hit.z)) s.say('Only water and iron conduct'); });
    return { shock: shockAt, isCharged: (x, y, z) => layer.has(x, y, z), update() {} };
  },
};

export default { systems: [shock] };
