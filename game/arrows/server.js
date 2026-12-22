// Bow (server): 'shoot' item action. Arrows fly with gravity and stick into the first block shape they enter
// (game/entities bodies), and disappear after their lifetime.
const bow = {
  name: 'bow', order: 65, deps: ['entities', 'sessions', 'actions', 'rules'],
  create({ entities, sessions, actions, rules }) {
    const A = rules.arrows;
    /** from: [x,y,z], target: [x,y,z], power 0..1 */
    function shoot(from, target, power) {
      let dx = target[0] - from[0], dy = target[1] - from[1], dz = target[2] - from[2]; const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      const sp = A.speedMin + (A.speedMax - A.speedMin) * Math.max(0, Math.min(1, power));
      return entities.spawn('arrow', { x: from[0] + dx * .4, y: from[1] + dy * .4, z: from[2] + dz * .4 }, { vel: { x: dx * sp, y: dy * sp, z: dz * sp } });
    }
    actions.register('shoot', (s, m) => { if (!m.target || m.target.length !== 3) return; const p = sessions.pos(s); shoot([p.x, p.y + 1.4, p.z], m.target, m.power); });
    return { shoot, update() {} };
  },
};

// Fire arrows: whatever flies through a burning cell or over embers catches fire; it lights the block it ends up in, water puts it out.
const hot = {
  name: 'hotArrows', order: 55.5, deps: ['ecs', 'world', 'registry', 'cellStates', 'system:fire'],
  create({ ecs, world, registry, cellStates, 'system:fire': fire }) {
    const c = ecs.c, burning = cellStates.layer('fire'), done = new Set(), last = new Map(), KINDS = new Set(['arrow', 'goblin_arrow']);
    ecs.onRemove('prefab', e => { done.delete(e); last.delete(e); });
    return {
      update() {
        for (const [e, pf] of c.prefab) {
          if (!KINDS.has(pf.name)) continue; const p = c.pos.get(e), v = c.vel.get(e), X = Math.floor(p.x), Y = Math.floor(p.y), Z = Math.floor(p.z); if (!world.isLoaded(p.x, p.z)) continue;
          if (world.liquid(X, Y, Z)) { if (c.flame.has(e)) c.flame.delete(e); continue; }
          if (!c.flame.has(e) && !c.stuck.has(e)) { const o = last.get(e) || p, n = Math.max(1, Math.ceil(Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) / .5)); for (let i = 0; i <= n; i++) { const x = Math.floor(o.x + (p.x - o.x) * i / n), y = Math.floor(o.y + (p.y - o.y) * i / n), z = Math.floor(o.z + (p.z - o.z) * i / n); if ((burning.size && (burning.has(x, y, z) || burning.has(x, y - 1, z))) || registry.hot[world.id(x, y - 1, z)] || registry.hot[world.id(x, y, z)]) { c.flame.set(e, {}); break; } } }
          last.set(e, { x: p.x, y: p.y, z: p.z }); if (!c.flame.has(e) || !c.stuck.has(e) || done.has(e)) continue;
          done.add(e); let lit = false; for (const [x, y, z] of [[X, Y, Z], [X, Y - 1, Z], [X, Y + 1, Z], [X + 1, Y, Z], [X - 1, Y, Z], [X, Y, Z + 1], [X, Y, Z - 1]]) { for (let f = 0; f < 6 && !lit; f++) lit = fire.ignite(x, y, z, f); if (lit) break; } void v;
        }
      },
    };
  },
};

export default { systems: [bow, hot] };
