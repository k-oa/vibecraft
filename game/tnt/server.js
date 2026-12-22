// TNT (server): anything whose material is `explosive` {fuse, power} (defaults in rules.json tnt), wherever it is: in the world, aboard a machine, falling.
// What sets it off is chemistry (reactions.json: fire, embers, electricity, lightning next to it -> effect 'prime').
// system:tnt.prime(x, y, z, fuse) and explode(x, y, z, power) can be used by other systems.
import { cellId, cellLiquid } from '../../shared/world/coords.js';

const tnt = {
  name: 'tnt', order: 53, deps: ['ecs', 'world', 'registry', 'events', 'entities', 'sessions', 'rules', 'system:chemistry', 'system:matter', 'system:fire', 'system:physicsWorld', 'system:players'],
  create({ ecs, world, registry, events, entities, sessions, rules, 'system:chemistry': chemistry, 'system:matter': matter, 'system:fire': fire, 'system:physicsWorld': physics, 'system:players': players }) {
    const c = ecs.c, R = rules.tnt, explosive = id => registry.props(id).explosive || null;
    const hop = () => ({ x: (Math.random() - .5) * 1.2, y: 4, z: (Math.random() - .5) * 1.2 });
    /** a target of any kind (system:chemistry) leaves its place as a hissing entity */
    function launch(t, fuse = null, vel = hop()) {
      const E = t.props.explosive, p = chemistry.where(t); if (!E || !p || t.kind === 'entity' && c.primed.has(t.e)) return false; chemistry.turn(t, 0);
      entities.spawn('primedTnt', p, { vel, components: { primed: { fuse: fuse ?? E.fuse ?? R.fuse, power: E.power ?? R.power } } }); return true;
    }
    const prime = (x, y, z, fuse = null, vel = undefined) => launch(chemistry.blockAt(x, y, z), fuse, vel);
    chemistry.effect('prime', t => launch(t));
    function explode(x, y, z, power = R.power) {
      const wet = !!cellLiquid(world.cell(Math.floor(x), Math.floor(y), Math.floor(z))), r = Math.ceil(power), X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), gone = [], ids = [];
      if (!wet) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
        const bx = X + i, by = Y + j, bz = Z + k, d = Math.hypot(bx + .5 - x, by + .5 - y, bz + .5 - z); if (d > power || by <= rules.bedrockY || !world.isLoaded(bx, bz)) continue;
        const id = world.id(bx, by, bz); if (!id) continue;
        if (explosive(id)) { prime(bx, by, bz, .12 + d * .09 + Math.random() * .15, { x: (bx + .5 - x) * 2.2, y: 5, z: (bz + .5 - z) * 2.2 }); continue; }
        if (d + registry.hardness[id] * R.resist + Math.random() * .9 < power) { gone.push(bx, by, bz); if (ids.length < 24 && Math.random() < .3) ids.push(id); }
      }
      for (let i = 0; i < gone.length; i += 3) world.set(gone[i], gone[i + 1], gone[i + 2], 0);
      if (!wet) for (let n = 0; n < 26; n++) { const a = Math.random() * 6.283, b = Math.random() * 3.14, q = power * (.9 + Math.random() * .5), bx = Math.floor(x + Math.cos(a) * Math.sin(b) * q), by = Math.floor(y + Math.cos(b) * q), bz = Math.floor(z + Math.sin(a) * Math.sin(b) * q); if (Math.random() < R.burn && !cellId(world.cell(bx, by + 1, bz))) fire.ignite(bx, by, bz, 2); }
      if (!wet) {   // machines and logs lose blocks like buildings do, and what can burn nearby may catch fire
        matter.grids.near(x, y, z, power, b => { if (explosive(b.id)) return launch(chemistry.gridAt(b), .12 + b.d * .09, { x: (b.x - x) * 2.2, y: 5, z: (b.z - z) * 2.2 }); if (b.d + registry.hardness[b.id] * R.resist + Math.random() * .9 < power) matter.grids.put(b.e, b.k, null); });
        fire.flash(x, y, z, power * 1.2, R.burn);
      }
      const throwAt = (p, k) => { const dx = p.x - x, dy = p.y - y + .4, dz = p.z - z, d = Math.hypot(dx, dy, dz) || .1, f = Math.max(0, 1 - d / (power * 2.4)) * k; return f > 0 ? { x: dx / d * f, y: (dy / d * .6 + .55) * f, z: dz / d * f } : null; };
      for (const s of sessions) { const p = sessions.pos(s), v = throwAt({ x: p.x, y: p.y + .8, z: p.z }, R.throwPlayers); if (v) players.push(s, v.x, v.y, v.z); }
      for (const [, b] of physics.bodies) { const t = b.body.translation(), v = throwAt(t, R.throwBodies); if (v) { const m = b.body.mass(); b.body.applyImpulse({ x: v.x * m, y: v.y * m, z: v.z * m }, true); } }
      for (const [e, p, v0] of ecs.query('pos', 'vel')) { if (!c.prefab.has(e) || c.grid.has(e) || c.rigid.has(e)) continue; const v = throwAt(p, R.throwBodies); if (v) { v0.x += v.x; v0.y += v.y; v0.z += v.z; } }
      events.emit('explosion', x, y, z, power);
      sessions.broadcast('explosion', { x, y, z, power, wet, ids: new Uint16Array(ids) });
    }
    return { prime, explode, update(dt) {
      for (const [e, p, pos] of [...ecs.query('primed', 'pos')]) if ((p.fuse -= dt) <= 0) { const at = { ...pos }; entities.remove(e); explode(at.x, at.y, at.z, p.power); }
    } };
  },
};
export default { systems: [tnt] };
