// Plants give way: the eight nearest bodies are handed to the terrain shader (air.bodies: place and width), where grass and flowers lean away from them. Walking through
// them rustles; leaves that are brushed, or a trunk that is struck, let some leaves go.
import { cellId } from '../../../shared/world/coords.js';
import { SHAPE } from '../../../shared/registry/BlockRegistry.js';
export default {
  name: 'plants', order: 17.2, deps: ['ecs', 'player', 'world', 'registry', 'atlas', 'particles', 'sound', 'events', 'system:air', 'resources', 'renderer'],
  create({ ecs, player, world, registry, atlas, particles: P, sound, events, 'system:air': air, resources, renderer }) {
    const c = ecs.c, K = resources.critters.kinds, cam = renderer.cam, near = Array.from({ length: 8 }, () => ({ x: 0, y: -1e5, z: 0, r: 0 })), last = new Map(), R = (a, b) => a + Math.random() * (b - a); let t = 0;
    const leafy = id => id && registry.def(id)?.material === 'foliage' && registry.shape[id] !== SHAPE.CROSS, fall = (x, y, z, id, n, v = 1) => { const pal = atlas.palette(id); for (let i = 0; i < n; i++) P.add({ x: x + R(-.5, .5), y: y + R(-.3, .5), z: z + R(-.5, .5), vx: R(-v, v), vy: R(-.2, v), vz: R(-v, v), color: pal[Math.random() * pal.length | 0], size: R(.1, .17), life: R(1.4, 2.8), g: .7, drag: 1.2, sway: .6, wind: .6, spin: R(-3, 3), kind: 3, lit: true, floor: true }); };
    /** a blow at (x, y, z): foliage there bursts into leaves; under a crown they come down from above */
    events.on('blade', (x, y, z) => { let hit = 0; for (const h of [0, 1]) for (const [i, j] of [[0, 0], [.7, 0], [-.7, 0], [0, .7], [0, -.7]]) { const X = Math.floor(x + i), Y = Math.floor(y + h), Z = Math.floor(z + j), id = cellId(world.cell(X, Y, Z)); if (!id || hit > 2) continue; if (leafy(id)) { hit++; fall(X + .5, Y + .5, Z + .5, id, 7, 1.8); sound.play('rustle', { x, y, z, gap: 60 }); } else if (registry.def(id).material === 'wood') { hit += 2; for (let u = 2; u < 9; u++) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = cellId(world.cell(X + a, Y + u, Z + b)); if (leafy(q)) fall(X + a + .5, Y + u - .1, Z + b + .5, q, 2, .5); } sound.play('rustle', { x, y: y + 2, z, vol: .7, gap: 60 }); } } });
    return {
      update(dt) {
        const e0 = cam.position, L = []; const add = (e, p, v, r, h) => { const d = (p.x - e0.x) ** 2 + (p.z - e0.z) ** 2; if (d < 700) L.push({ e, p, v, r, h, d }); };
        for (const [e, t] of c.transform) if (c.model.has(e) && !c.studio?.has(e)) { const b = c.body.get(e); add(e, t.pos, b ? Math.hypot(b.vx, b.vz) : 0, .75, 1.7); } for (const [e, cr] of c.critter) { const k = K[cr.kind], p = c.rpos.get(e); if (p && !c.transform.has(e) && !k.sky && k.move !== 'fly' && k.move !== 'swim') add(e, p, Math.hypot(p.vx || 0, p.vz || 0), k.w + .45, k.h); }
        L.sort((a, b) => a.d - b.d); for (let i = 0; i < 8; i++) { const q = L[i], o = near[i]; if (q) { o.x = q.p.x; o.y = q.p.y; o.z = q.p.z; o.r = q.r; } else { o.y = -1e5; o.r = 0; } } air.air.bodies = near;
        if ((t -= dt) > 0) return; t = .05;
        for (const q of L.slice(0, 8)) { const X = Math.floor(q.p.x), Y = Math.floor(q.p.y + .1), Z = Math.floor(q.p.z), key = X + ',' + Y + ',' + Z; if (q.v < .8 || last.get(q.e) === key) continue; last.set(q.e, key); if (last.size > 60) last.clear(); const id = cellId(world.cell(X, Y, Z)); if (id && registry.shape[id] === SHAPE.CROSS && registry.def(id).material === 'foliage') { sound.play('rustle', { x: q.p.x, y: q.p.y, z: q.p.z, vol: Math.min(1, .25 + q.v * .08) * (q.r > 1 ? 1.6 : 1), pitch: q.r > 1 ? .7 : 1.1, gap: 90 }); if (q.v > 3) fall(X + .5, Y + .5, Z + .5, id, q.r > 1 ? 5 : 2, .8); }
          for (const h of q.h > 2.5 ? [2, 3.6] : [.6, 1.5]) for (const [i, j] of [[q.r, 0], [-q.r, 0], [0, q.r], [0, -q.r]]) { const x = q.p.x + i * .72, y = q.p.y + h, z = q.p.z + j * .72, d = cellId(world.cell(Math.floor(x), Math.floor(y), Math.floor(z))); if (leafy(d) && Math.random() < .5) { fall(x, y, z, d, 2, .6); sound.play('rustle', { x, y, z, vol: .5, gap: 160 }); } } }
      },
    };
  },
};
