// Apples (server). Generated apples are spawned when their column loads, anchored to their leaf block and `transient`
// (they come back from the generator, so they are not saved). A generated apple that fell or was taken is
// remembered in `removed`, so it does not grow back when its column reloads; once fallen it is an ordinary apple
// entity (saved with its column).
import { COL } from '../../shared/world/coords.js';

const apples = {
  name: 'apples', order: 60,
  deps: ['world', 'ecs', 'events', 'terrain', 'registry', 'entities', 'sessions', 'actions', 'rules', 'system:players'],
  create({ world, ecs, events, terrain, registry, entities, sessions, actions, rules, 'system:players': players }) {
    const LEAVES = registry.id('leaves'), removed = new Set(), c = ecs.c;
    const inCol = (x, z, col) => Math.floor(x / COL) === col.cx && Math.floor(z / COL) === col.cz;
    events.on('columnLoaded', col => {
      const x0 = col.cx * COL, z0 = col.cz * COL, TC = terrain.treeCell;
      for (let tz = Math.floor((z0 - 7) / TC); tz <= Math.floor((z0 + COL + 7) / TC); tz++)
        for (let tx = Math.floor((x0 - 7) / TC); tx <= Math.floor((x0 + COL + 7) / TC); tx++)
          for (const a of terrain.treeApples(tx, tz)) {
            const [hx, hy, hz] = a.hang;
            if (!inCol(hx, hz, col) || removed.has(a.key) || world.id(hx, hy, hz) !== LEAVES) continue;
            entities.spawn('apple', { x: a.pos[0], y: a.pos[1], z: a.pos[2] }, { components: { anchor: { x: hx, y: hy, z: hz, id: LEAVES }, transient: {}, genApple: { key: a.key } } });
          }
    });
    const forget = e => { const g = c.genApple.get(e); if (g) { removed.add(g.key); c.genApple.delete(e); c.transient.delete(e); } };
    events.on('unanchored', forget);
    events.on('pickedUp', forget);
    // food that has cooked pops towards the nearest player
    events.on('cooked', e => {
      if (!c.pickup.get(e)?.cookedItem) return;
      const p = c.pos.get(e), v = c.vel.get(e), near = sessions.nearest(p.x, p.y, p.z); if (!near) return;
      const q = sessions.pos(near.session); v.x = (q.x - p.x) * .4; v.y = 4; v.z = (q.z - p.z) * .4;
      if (c.pickup.has(e)) c.pickup.get(e).age = 0;
      near.session.say(c.prefab.get(e).name === 'apple' ? 'The apple is baked!' : 'It is cooked!');
    });
    actions.register('throw', (s, m) => {
      if (!m.dir || m.dir.length !== 3 || !players.take(s, 'apple')) return;
      const p = sessions.pos(s), l = Math.hypot(m.dir[0], m.dir[1], m.dir[2]) || 1, d = [m.dir[0] / l, m.dir[1] / l, m.dir[2] / l];
      const T = rules.throw, sp = T.speedMin + (T.speedMax - T.speedMin) * Math.max(0, Math.min(1, m.power));
      entities.spawn('apple', { x: p.x + d[0] * .6, y: p.y + 1.5 + d[1] * .6, z: p.z + d[2] * .6 }, { vel: { x: d[0] * sp, y: d[1] * sp + T.lift, z: d[2] * sp } });
    });
    return { removed, update() {} };
  },
};

export default { systems: [apples] };
