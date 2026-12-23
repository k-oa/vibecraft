// What a fight leaves behind for a while: cracks where something heavy came down, burnt ground where lightning struck or a fire went out (decals kinds 5 and 3).
// Anybody: events.emit('crack', x, y, z, size) with y near the ground; it looks for the ground itself.
import { cellId } from '../../../shared/world/coords.js';
export default {
  name: 'marks', order: 86, deps: ['events', 'decals', 'physics', 'world', 'registry', 'particles', 'net', 'cellStates', 'renderer'],
  create({ events, decals, physics, world, registry, particles: P, net, cellStates, renderer }) {
    const soft = new Set(['sand', 'snow', 'foliage']), cam = renderer.cam, ground = (x, y, z) => { for (let h = y + .6; h > y - 1.6; h -= .1) if (physics.pointSolid(x, h, z)) return Math.round((h + .1) * 8) / 8; return null; };
    function crack(x, y, z, size) { if (Math.hypot(x - cam.position.x, z - cam.position.z) > 60) return; const g = ground(x, y, z); if (g === null) return; const m = registry.def(cellId(world.cell(Math.floor(x), Math.floor(g - .1), Math.floor(z))))?.material; if (soft.has(m)) { decals.add({ x, y: g + .013, z, size: size * .7, life: 16, a: .28, color: 0x3e3546, kind: 3 }); return; } decals.add({ x, y: g + .014, z, yaw: Math.random() * 6.28, size: size * .5, size2: size, life: 22, a: .62, color: 0x2e222f, kind: 5 }); }
    const burnt = (x, y, z, size, life) => { const g = ground(x, y, z); if (g !== null) decals.add({ x, y: g + .012, z, yaw: Math.random() * 6.28, size, life, a: .5, color: 0x2e222f, kind: 3 }); };
    events.on('crack', crack); net.on('lightning', m => { if (m && Number.isFinite(m.x)) burnt(m.x + .5, m.y + 1.2, m.z + .5, 2.6, 60); }); const lit = new Map();
    cellStates.layer('fire').onChange((x, y, z, v) => { const k = x + ',' + y + ',' + z; if (v) { if (lit.size < 500) lit.set(k, 1); return; } if (!lit.delete(k) || lit.size > 120 && Math.random() < .7) return; if (cellId(world.cell(x, y, z)) && !cellId(world.cell(x, y + 1, z))) burnt(x + .5, y + 1.1, z + .5, .95, 40); });
    void P; return { crack, update() {} };
  },
};
