// Apples (Project 2): hang under a leaf block until it is gone, then fall and bounce. Near fire they bake and pop towards
// the nearest player. Picked up by walking close (after pickupDelay) or by tapping (PICK_ENTITY). Thrown with the Throw item.
// Components: apple {baked, age, genKey}, pos, vel, hang [x,y,z].
// Generated trees get 0-3 apples (Terrain.treeApples). A generated apple that fell or was taken is remembered in
// `removed` so it does not grow back when its column reloads; fallen apples are saved with their column.
import { COL } from '../../shared/world/coords.js';

export default {
  name: 'apples', order: 60, deps: ['world', 'ecs', 'events', 'terrain', 'rules', 'physics', 'tracker', 'sessions', 'system:fire', 'registry'],
  create({ world, ecs, events, terrain, rules, physics, tracker, sessions, 'system:fire': fire, registry }) {
    const R = rules.apples, LEAVES = registry.id('leaves'), removed = new Set(), c = ecs.c;
    function spawn(x, y, z, { hang = null, vel = null, baked = false, genKey = null } = {}) {
      const e = ecs.spawn();
      c.apple.set(e, { baked, age: 0, genKey });
      if (hang) c.hang.set(e, hang);
      return tracker.add(e, 'apple', { x, y, z }, vel || { x: 0, y: 0, z: 0 }, { baked, hanging: !!hang, rot: Math.random() * 6.3 });
    }
    function take(e, session) {
      const a = c.apple.get(e); if (!a) return false;
      const inv = c.inventory.get(session.e); inv[a.baked ? 'baked' : 'raw']++;
      if (a.genKey) removed.add(a.genKey);
      tracker.remove(e); sessions.sendInventory(session); return true;
    }
    const inCol = (x, z, col) => Math.floor(x / COL) === col.cx && Math.floor(z / COL) === col.cz;
    events.on('columnLoaded', (col, extra) => {
      const x0 = col.cx * COL, z0 = col.cz * COL, TC = terrain.treeCell;
      for (let tz = Math.floor((z0 - 7) / TC); tz <= Math.floor((z0 + COL + 7) / TC); tz++)
        for (let tx = Math.floor((x0 - 7) / TC); tx <= Math.floor((x0 + COL + 7) / TC); tx++)
          for (const a of terrain.treeApples(tx, tz)) {
            if (!inCol(a.hang[0], a.hang[2], col) || removed.has(a.key) || world.id(...a.hang) !== LEAVES) continue;
            spawn(a.pos[0], a.pos[1], a.pos[2], { hang: a.hang, genKey: a.key });
          }
      for (const a of extra.apples || []) spawn(a.x, a.y, a.z, { baked: a.baked });
    });
    events.on('columnUnloading', (col, extra) => {
      for (const [e, a] of c.apple) {
        const p = c.pos.get(e); if (!inCol(p.x, p.z, col)) continue;
        if (!c.hang.has(e)) (extra.apples ||= []).push({ x: p.x, y: p.y, z: p.z, baked: a.baked });
        tracker.remove(e);
      }
    });
    const nearFire = p => [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
      .some(d => fire.isBurning(Math.floor(p.x + d[0] * .35), Math.floor(p.y + d[1] * .35), Math.floor(p.z + d[2] * .35)));
    return {
      spawn, take, removed,
      update(dt) {
        for (const [e, a] of c.apple) {
          const p = c.pos.get(e), h = c.hang.get(e);
          if (!world.isLoaded(p.x, p.z)) continue;
          if (h) {
            if (world.id(h[0], h[1], h[2]) === LEAVES) continue;
            c.hang.delete(e); if (a.genKey) { removed.add(a.genKey); a.genKey = null; } tracker.setData(e, { hanging: false });   // leaf gone -> falls
          }
          const v = c.vel.get(e), ox = p.x, oy = p.y, oz = p.z; a.age += dt;
          const near = sessions.nearest(p.x, p.y, p.z);
          if (!a.baked && nearFire(p)) {
            a.baked = true; a.age = 0; tracker.setData(e, { baked: true });
            if (near) { const pp = sessions.pos(near.session); v.x = (pp.x - p.x) * .4; v.y = 4; v.z = (pp.z - p.z) * .4; near.session.say('The apple is baked!'); }
          }
          v.y -= R.gravity * dt;
          for (const ax of ['x', 'y', 'z']) {
            const old = p[ax]; p[ax] += v[ax] * dt;
            const q = { x: p.x, y: p.y, z: p.z }; q[ax] += Math.sign(v[ax]) * R.radius;
            if (physics.pointSolid(q.x, q.y, q.z)) { p[ax] = old; if (ax === 'y') { v.x *= .7; v.z *= .7; } v[ax] *= -.25; }
          }
          if (p.x !== ox || p.y !== oy || p.z !== oz) tracker.markMoved(e);
          if (p.y < -5) { tracker.remove(e); continue; }
          if (near && a.age > R.pickupDelay) {
            const pp = sessions.pos(near.session);
            if (Math.hypot(p.x - pp.x, p.y - pp.y - .8, p.z - pp.z) < R.pickupDistance) take(e, near.session);
          }
        }
      },
    };
  },
};
