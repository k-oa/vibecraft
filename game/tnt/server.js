// TNT (server). system:tnt.prime(x, y, z, fuse) and explode(x, y, z, power) can be used by other systems.
import { cellId, cellLiquid } from '../../shared/world/coords.js';
const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

const tnt = {
  name: 'tnt', order: 53, deps: ['ecs', 'world', 'registry', 'events', 'entities', 'sessions', 'cellStates', 'rules', 'system:fire', 'system:physicsWorld', 'system:players'],
  create({ ecs, world, registry, events, entities, sessions, cellStates, rules, 'system:fire': fire, 'system:physicsWorld': physics, 'system:players': players }) {
    const c = ecs.c, ID = registry.id('tnt'), R = rules.tnt, wake = [];
    function prime(x, y, z, fuse = R.fuse, vel = null) {
      if (world.id(x, y, z) !== ID) return false; world.set(x, y, z, 0);
      entities.spawn('primedTnt', { x: x + .5, y: y + .5, z: z + .5 }, { vel: vel || { x: (Math.random() - .5) * 1.2, y: 4, z: (Math.random() - .5) * 1.2 }, components: { primed: { fuse } } }); return true;
    }
    events.on('prime', (x, y, z) => prime(x, y, z));
    events.on('primeFree', (p, vel) => entities.spawn('primedTnt', p, { vel, components: { primed: { fuse: R.fuse } } }));   // TNT aboard a machine (game/physics)
    for (const n of ['fire', 'charge']) cellStates.layer(n).onChange((x, y, z, v) => { if (v) for (const d of N6) if (world.id(x + d[0], y + d[1], z + d[2]) === ID) wake.push(x + d[0], y + d[1], z + d[2]); if (v && world.id(x, y, z) === ID) wake.push(x, y, z); });
    events.on('lightning', (x, y, z) => { for (const d of [[0, 0, 0], ...N6]) wake.push(x + d[0], y + d[1], z + d[2]); });
    function explode(x, y, z, power = R.power) {
      const wet = !!cellLiquid(world.cell(Math.floor(x), Math.floor(y), Math.floor(z))), r = Math.ceil(power), X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), gone = [], ids = [];
      if (!wet) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
        const bx = X + i, by = Y + j, bz = Z + k, d = Math.hypot(bx + .5 - x, by + .5 - y, bz + .5 - z); if (d > power || by <= rules.bedrockY || !world.isLoaded(bx, bz)) continue;
        const id = world.id(bx, by, bz); if (!id) continue;
        if (id === ID) { prime(bx, by, bz, .12 + d * .09 + Math.random() * .15, { x: (bx + .5 - x) * 2.2, y: 5, z: (bz + .5 - z) * 2.2 }); continue; }
        if (d + registry.hardness[id] * R.resist + Math.random() * .9 < power) { gone.push(bx, by, bz); if (ids.length < 24 && Math.random() < .3) ids.push(id); }
      }
      for (let i = 0; i < gone.length; i += 3) world.set(gone[i], gone[i + 1], gone[i + 2], 0);
      if (!wet) for (let n = 0; n < 26; n++) { const a = Math.random() * 6.283, b = Math.random() * 3.14, q = power * (.9 + Math.random() * .5), bx = Math.floor(x + Math.cos(a) * Math.sin(b) * q), by = Math.floor(y + Math.cos(b) * q), bz = Math.floor(z + Math.sin(a) * Math.sin(b) * q); if (Math.random() < R.burn && !cellId(world.cell(bx, by + 1, bz))) fire.ignite(bx, by, bz, 2); }
      const throwAt = (p, k) => { const dx = p.x - x, dy = p.y - y + .4, dz = p.z - z, d = Math.hypot(dx, dy, dz) || .1, f = Math.max(0, 1 - d / (power * 2.4)) * k; return f > 0 ? { x: dx / d * f, y: (dy / d * .6 + .55) * f, z: dz / d * f } : null; };
      for (const s of sessions) { const p = sessions.pos(s), v = throwAt({ x: p.x, y: p.y + .8, z: p.z }, R.throwPlayers); if (v) players.push(s, v.x, v.y, v.z); }
      for (const [, b] of physics.bodies) { const t = b.body.translation(), v = throwAt(t, R.throwBodies); if (v) { const m = b.body.mass(); b.body.applyImpulse({ x: v.x * m, y: v.y * m, z: v.z * m }, true); } }
      for (const [e, p, v0] of ecs.query('pos', 'vel')) { if (!c.prefab.has(e) || c.grid.has(e) || c.rigid.has(e)) continue; const v = throwAt(p, R.throwBodies); if (v) { v0.x += v.x; v0.y += v.y; v0.z += v.z; } }
      events.emit('explosion', x, y, z, power);
      sessions.broadcast('explosion', { x, y, z, power, wet, ids: new Uint16Array(ids) });
    }
    return { prime, explode, update(dt) {
      for (let i = 0; i < wake.length; i += 3) prime(wake[i], wake[i + 1], wake[i + 2]); wake.length = 0;
      for (const [e, p, pos] of [...ecs.query('primed', 'pos')]) if ((p.fuse -= dt) <= 0) { const at = { ...pos }; entities.remove(e); explode(at.x, at.y, at.z); }
    } };
  },
};
export default { systems: [tnt] };
