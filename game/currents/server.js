import { riverSource } from './river.js';
import { makeLiq, LIQ_FULL } from '../../shared/world/coords.js';
import { testRiver } from '../../shared/physics/Courses.js';
const currents = {
  name: 'currents', order: 4.5, deps: ['world', 'terrain', 'registry', 'liquids', 'rules', 'current', 'courses', 'sessions', 'events', 'commands', 'system:structure'],
  create(d) {
    const { world, terrain, registry, liquids, courses, sessions, events, commands, 'system:structure': structure } = d, river = riverSource(d); if (terrain.course) { courses.gen = terrain.course; courses.genFalls = terrain.courseFalls; }   /* the generator's rivers */ d.current.addSource(river.at); courses.running = river.arrives;
    const tell = (s, c) => s.send('river_course', c); events.on('join', s => { for (const c of courses.defs) tell(s, c); });
    /** a river to try things out (shared/physics/Courses.js testRiver), on a hill of its own */
    function make(def) {
      const { cells } = courses.add(def), on = structure.enabled, id = n => registry.id(n), [G, E, S, SAND] = ['grass', 'dirt', 'stone', 'gravel'].map(id); structure.enabled = false; for (const s of sessions) tell(s, def);
      for (const c of cells) if (!world.isLoaded(c.X, c.Z)) { structure.enabled = on; throw new Error('some of that place is not loaded yet, try again in a moment'); }
      for (const c of cells) {
        const low = terrain.height(c.X, c.Z), land = c.top === undefined ? c.land : c.bed; if (c.top === undefined && land <= low) { continue; }
        for (let y = Math.min(low, land) - 1; y < land; y++) world.setCell(c.X, y, c.Z, c.top !== undefined ? y === land - 1 ? SAND : S : y === land - 1 ? G : y > land - 4 ? E : S, 0, 0);
        for (let y = land; y < def.y + 14; y++) { const n = c.top === undefined ? 0 : Math.max(0, Math.min(LIQ_FULL, Math.round((c.top - y) * LIQ_FULL))); if (n || world.cell(c.X, y, c.Z)) world.setCell(c.X, y, c.Z, 0, 0, n ? makeLiq(liquids.WATER, n) : 0); }
      }
      structure.enabled = on;
    }
    commands.register('testriver', { usage: '/testriver [0-3]', help: 'a small river that goes downhill, with a waterfall, on a hill of its own, to try things out. The number is the way it runs', op: true, run(s, a) {
      const p = sessions.pos(s), X = Math.floor(p.x), Z = Math.floor(p.z); let best = null;   // where the hill for it is smallest, somewhere around
      for (let dir = 0; dir < 4; dir++) if (a[0] === undefined || (+a[0] & 3) === dir) { const { cells } = testRiver({ x: 0, y: 0, z: 0, dir }), some = cells.filter((c, i) => c.top !== undefined ? i % 7 === 0 : i % 13 === 0);
        for (let i = -128; i <= 128; i += 16) for (let j = -128; j <= 128; j += 16) { let y = -1e9, low = 1e9; for (const c of some) { const h = terrain.height(X + i + c.X, Z + j + c.Z); y = Math.max(y, c.top !== undefined ? h - c.bed + 1 : h - c.land); low = Math.min(low, h); } const score = y - low; if ((!best || score < best.score) && some.every(c => world.isLoaded(X + i + c.X, Z + j + c.Z))) best = { x: X + i, y, z: Z + j, dir, score }; } }
      if (!best) throw new Error('no place for it here is loaded yet, try again in a moment'); const { x, y, z, dir } = best; make({ x, y, z, dir }); return `River from ${x} ${y} ${z}, way ${dir}`;
    } });
    return { river, make, update: dt => river.tick(dt) };
  },
};
export default { systems: [currents] };
