// Belts (server). See module.js. The action `belt` puts them up; whatever takes a cell out of one takes the rest down.
import { cellId, cellState, cellKey, cellFromKey, COL } from '../../shared/world/coords.js';
import { PART, partOf, beltNeeds, beltBetween, beltLinked } from '../../shared/world/belts.js';
import { kx, ky, kz, key } from '../physics/cells.js';
import { beltField } from './shared.js';

const belts = {
  name: 'belts', order: 55.5, deps: ['world', 'registry', 'physics', 'rules', 'events', 'cellStates', 'carry', 'sessions', 'actions', 'system:rotation', 'system:physicsWorld'],
  create({ world, registry, physics, rules, events, cellStates, carry, sessions, actions, 'system:physicsWorld': bodies }) {
    const B = rules.belts, field = beltField({ world, physics, registry, spin: cellStates.layer('spin'), carry, rules }), { ID } = field, SHAFT = registry.id('shaft'), F = Math.floor, c3 = [0, 0, 0];
    let broken = new Set();
    events.on('blockChanged', (x, y, z, id, old) => {
      if (id === ID || old === ID) field.set(x, y, z, id, id === ID ? world.state(x, y, z) : 0);
      if (old === ID && id !== ID) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) if (world.id(x + i, y + j, z + k) === ID) broken.add(cellKey(x + i, y + j, z + k));
    });
    events.on('columnLoaded', col => { for (const i of col.changed) { const x = col.cx * COL + (i & 15), y = i >> 8, z = col.cz * COL + (i >> 4 & 15), v = world.cell(x, y, z); if (cellId(v) === ID) field.set(x, y, z, ID, cellState(v)); } });
    events.on('columnUnloading', col => { for (const k of field.all) { cellFromKey(k, c3); if (F(c3[0] / COL) === col.cx && F(c3[2] / COL) === col.cz) field.all.delete(k); } });
    /** has a belt cell lost one it needs? at(d) -> {id, state} of the cell d away, or null */
    const lost = (st, at) => beltNeeds(st).some(d => { const o = at(d); return !o || o.id !== ID || !beltLinked(st, o.state, d); });
    const left = st => partOf(st) === PART.MIDDLE ? null : { id: SHAFT, state: st % 3 };   // its axles stay
    const ok = new WeakSet();   // cells of machines that have been looked at
    function mend(e, b) {
      if (ok.has(b.cells)) return; ok.add(b.cells); let map = null;
      for (let again = true; again;) { again = false; for (const [k, q] of map || b.cells) { if (q.id !== ID) continue; const at = d => { const x = kx(k) + d[0], y = ky(k) + d[1], z = kz(k) + d[2]; return x < 0 || y < 0 || z < 0 || x > 255 || y > 255 || z > 255 ? null : (map || b.cells).get(key(x, y, z)); }; if (!lost(q.state, at)) continue; map ||= new Map(b.cells); const l = left(q.state); if (l) map.set(k, l); else map.delete(k); again = true; } }
      if (map) bodies.setCells(e, map);
    }
    // ---- putting one up
    const picks = new Map();   // session id -> {e, cell: from where the machine's origin was at first}
    const pick = (s, p) => { if (p) picks.set(s.id, p); else picks.delete(s.id); s.send('belt_pick', p ? { on: true, e: p.e, x: p.cell[0], y: p.cell[1], z: p.cell[2] } : { on: false, e: 0, x: 0, y: 0, z: 0 }); };
    const shift = e => { const s = e ? bodies.grids.shift(e) : 0; return [s & 255, s >> 8 & 255, s >> 16 & 255]; };
    const blockAt = (e, [x, y, z]) => { if (e) return x < 0 || y < 0 || z < 0 || x > 255 || y > 255 || z > 255 ? null : bodies.bodies.get(e)?.cells.get(key(x, y, z)) || null; const v = world.cell(x, y, z); return cellId(v) ? { id: cellId(v), state: cellState(v) } : null; };
    const shaftAt = (e, c) => { const q = blockAt(e, c); return q && q.id === SHAFT ? q : null; };
    actions.register('belt', (s, m) => {
      const g = m.grid, h = m.hit; if (!g && !h) return pick(s, null); const e = g ? g.e : 0, cell = g ? [kx(g.k), ky(g.k), kz(g.k)] : [h.x, h.y, h.z], q = shaftAt(e, cell);
      if (!q) { const o = blockAt(e, cell); return s.say(o && registry.def(o.id).rotor ? 'A belt goes over a shaft: put one here first' : 'Tap a shaft'); }
      let a = picks.get(s.id); if (a) { const sh = shift(a.e); a = { e: a.e, cell: a.cell.map((v, i) => v + sh[i]) }; if (a.e && !bodies.bodies.has(a.e) || !shaftAt(a.e, a.cell)) a = null; }
      const first = () => { const sh = shift(e); pick(s, { e, cell: cell.map((v, i) => v - sh[i]) }); };
      if (!a) { first(); return s.say('Now tap the shaft it runs to'); }
      if (a.e === e && a.cell.every((v, i) => v === cell[i])) return pick(s, null);   // the same one again: never mind
      if (a.e !== e) { first(); return s.say('A belt does not run from one machine to another. Now tap the shaft it runs to'); }
      const axis = q.state % 3; if (shaftAt(e, a.cell).state % 3 !== axis) return s.say('The two shafts must lie the same way');
      const list = beltBetween(a.cell, cell, axis, at => shaftAt(e, at)?.state % 3 === axis, B.max); if (typeof list === 'string') return s.say(list);
      const way = list.slice(1, -1).find(({ at }) => { const o = blockAt(e, at); return o && !registry.replaceable[o.id] && !(o.id === SHAFT && o.state % 3 === axis); }); if (way) return s.say('Something is in the way of the belt');
      if (!e) for (const o of sessions) { const p = sessions.pos(o), w = rules.player.halfWidth; if (p && list.slice(1, -1).some(({ at: [x, y, z] }) => p.x + w > x && p.x - w < x + 1 && p.z + w > z && p.z - w < z + 1 && p.y + rules.player.height > y && p.y < y + .8)) return s.say('Somebody is in the way'); }
      pick(s, null);
      if (e) { const map = new Map(bodies.bodies.get(e).cells); for (const { at, state } of list) map.set(key(...at), { id: ID, state }); bodies.setCells(e, map); }
      else for (const { at, state } of list) world.set(...at, ID, state);
    });
    events.on('leave', s => picks.delete(s.id));
    return {
      field,
      update() {
        while (broken.size) { const todo = broken; broken = new Set(); for (const k of todo) { cellFromKey(k, c3); const [x, y, z] = c3, v = world.cell(x, y, z); if (cellId(v) !== ID) continue; const st = cellState(v); if (!lost(st, d => { const o = world.cell(x + d[0], y + d[1], z + d[2]); return { id: cellId(o), state: cellState(o) }; })) continue; const l = left(st); world.set(x, y, z, l ? l.id : 0, l ? l.state : 0); } }
        for (const [e, b] of bodies.bodies) if (b.kind === 'grid') mend(e, b);
      },
    };
  },
};
export default { systems: [belts] };
