// Keeps the columns around every player loaded (simulated) and unloads the rest. Loading is spread over ticks
// (genColumnsPerTick), nearest columns first. With a helper thread (world/Generator.js) the columns are made there and only put in their place here.
import { COL, colKey, colFromKey } from '../../shared/world/coords.js';

export default {
  name: 'chunkLoader', order: 10, deps: ['world', 'sessions', 'serverConfig', 'generator'],
  create({ world, sessions, serverConfig, generator }) {
    const R = serverConfig.simRadius, budget = serverConfig.genColumnsPerTick; let tick = 0;
    function centers() { return [...sessions].map(s => { const p = sessions.pos(s); return [Math.floor(p.x / COL), Math.floor(p.z / COL)]; }); }
    /** load everything within r columns of (x,z) right away (used for the spawn area) */
    function loadAround(x, z, r = R) { const cx = Math.floor(x / COL), cz = Math.floor(z / COL); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (a * a + b * b <= r * r) world.loadColumn(cx + a, cz + b); }
    return {
      loadAround,
      update() {
        generator.tiles.own(); const cs = centers(); if (!cs.length) return;
        const need = [];
        for (const [cx, cz] of cs) for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
          const d = a * a + b * b; if (d > R * R) continue;
          if (!world.columns.has(colKey(cx + a, cz + b))) need.push([d, cx + a, cz + b]);
        }
        need.sort((p, q) => p[0] - q[0]);
        if (generator.threaded) { let n = 0; for (const [, cx, cz] of need) { const p = n < budget * 2 && generator.take(cx, cz); if (p) { world.loadColumn(cx, cz, p); n++; } else generator.ask(cx, cz); } }
        else for (let i = 0; i < Math.min(budget, need.length); i++) world.loadColumn(need[i][1], need[i][2]);
        if (++tick % 20) return; for (const s of sessions) { const p = sessions.pos(s); generator.ahead(p.x, p.z); }
        const c = [0, 0];
        for (const key of [...world.columns.keys()]) {
          colFromKey(key, c);
          if (!cs.some(([cx, cz]) => (c[0] - cx) ** 2 + (c[1] - cz) ** 2 <= (R + 1.5) ** 2)) world.unloadColumn(key);
        }
      },
    };
  },
};
