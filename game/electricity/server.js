// Shock (server). shock(x,y,z) runs a breadth-first wave through conducting cells (block material or liquid material
// with "conducts"), capped at rules.shock.maxCells (an ocean is one connected conductor). Each cell is charged
// rules.shock.stepDelay x its distance after the shock and stays charged rules.shock.glowSeconds; the value is a
// generation number so a newer wave is not switched off by an older one.
import { cellKey, DIRS, cellId, cellLiquid, liqType } from '../../shared/world/coords.js';

const shock = {
  name: 'shock', order: 50, deps: ['world', 'registry', 'liquids', 'rules', 'cellStates', 'actions', 'events', 'sessions', 'system:scheduler', 'system:chemistry'],
  create({ world, registry, liquids, rules, cellStates, actions, events, sessions, 'system:scheduler': scheduler, 'system:chemistry': chemistry }) {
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
    /** the conducting cell closest to a point, within r blocks */
    function nearestConductor(x, y, z, r) {
      let best = null, bd = r; const R0 = Math.ceil(r); for (let i = -R0; i <= R0; i++) for (let j = -R0; j <= R0; j++) for (let k = -R0; k <= R0; k++) { const X = Math.floor(x) + i, Y = Math.floor(y) + j, Z = Math.floor(z) + k, d = Math.hypot(X + .5 - x, Y + .5 - y, Z + .5 - z); if (d < bd && conducts(X, Y, Z)) { bd = d; best = [X, Y, Z]; } }
      return best;
    }
    /** a discharge that arrives at a point: runs into metal or water there or close by, and leaps on to bodies. -> did it find a conductor? */
    function discharge(x, y, z, cell, s, entity, kind = 0, from = []) {
      const pts = [x, y, z]; let live = cell && shockAt(...cell); if (!live) { const n = nearestConductor(x, y, z, R.jump); if (n) { live = shockAt(...n); pts.push(n[0] + .5, n[1] + .95, n[2] + .5); } }
      events.emit('zap', x, y, z, R.chain, s, pts); sessions.broadcast('zap', { entity, from: Float32Array.from(from), pts: Float32Array.from(pts), kind }); return live;
    }
    const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    actions.register('shock', (s, m) => {
      if (m.target && m.target.length === 3) return discharge(m.target[0], m.target[1], m.target[2], null, s, s.e);
      if (m.liquidHit) { const q = m.liquidHit; return discharge(q.x + .5, q.y + .9, q.z + .5, [q.x, q.y, q.z], s, s.e); } if (!m.hit) return;
      const f = N6[m.hit.face] || N6[2]; discharge(m.hit.x + .5 + f[0] * .52, m.hit.y + .5 + f[1] * .52, m.hit.z + .5 + f[2] * .52, [m.hit.x, m.hit.y, m.hit.z], s, s.e);
    });
    return { shock: shockAt, discharge, nearestConductor, isCharged: (x, y, z) => layer.has(x, y, z), update() {} };
  },
};

export default { systems: [shock] };
