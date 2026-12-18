// Electricity (Project 2): a shock spreads as a breadth-first wave through connected cells that conduct: a block with
// "conducts" (iron) or a liquid with "conducts" (water).
// It is only visual today, so the server just computes the wave and sends it (CHARGE: x,y,z,delay per cell); clients
// animate the glow. rules.shock.maxCells caps the wave (an ocean is one connected conductor).
import { cellKey, DIRS, cellId, cellLiquid, liqType } from '../../shared/world/coords.js';

export default {
  name: 'shock', order: 50, deps: ['world', 'registry', 'liquids', 'rules'],
  create({ world, registry, liquids, rules }) {
    const waves = [];
    const conducts = (x, y, z) => { const v = world.cell(x, y, z), l = cellLiquid(v); return registry.conducts[cellId(v)] || (l && liquids.conducts[liqType(l)]); };
    function shock(x, y, z) {
      if (!conducts(x, y, z)) return false;
      const R = rules.shock, q = [[x, y, z, 0]], seen = new Set([cellKey(x, y, z)]), out = [];
      for (let i = 0; i < q.length && out.length < R.maxCells * 4; i++) {
        const [a, b, c, n] = q[i]; out.push(a, b, c, n * R.stepDelay);
        for (const d of DIRS) {
          const p = a + d[0], r = b + d[1], s = c + d[2], k = cellKey(p, r, s);
          if (!seen.has(k) && conducts(p, r, s)) { seen.add(k); q.push([p, r, s, n + 1]); }
        }
      }
      waves.push({ x, z, cells: new Float32Array(out) });
      return true;
    }
    return { shock, drain: () => waves.splice(0), update() {} };
  },
};
