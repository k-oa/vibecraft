// The slimeball (server). See module.js.
import { cellId } from '../../shared/world/coords.js';
import { key, kx, ky, kz, N6, qrot, qinv, qmul } from '../physics/cells.js';
import { join, slerp, turnQ } from './join.js';
const HOME = { t: { x: 0, y: 0, z: 0 }, q: { x: 0, y: 0, z: 0, w: 1 } };

const glue = {
  name: 'glue', order: 51.9, deps: ['world', 'registry', 'rules', 'events', 'actions', 'sessions', 'cellStates', 'system:structure', 'system:physicsWorld'],
  create({ world, registry, rules, events, actions, sessions, cellStates, 'system:structure': structure, 'system:physicsWorld': ph }) {
    const R = rules.glue, P = rules.physics, layer = cellStates.layer('glue'), picks = new Map(), pulls = new Set();   // picks: session id -> side; side = {e: machine or 0, cell, face, shift}
    structure.sticky = (x, y, z) => layer.has(x, y, z);
    events.on('blockChanged', (x, y, z, id, old) => { if (id !== old) layer.set(x, y, z, 0); });
    events.on('leave', s => picks.delete(s.id));
    const shift = e => e ? ph.grids.shift(e) : 0, pose = e => { if (!e) return HOME; const b = ph.bodies.get(e).body; return { t: b.translation(), q: b.rotation() }; };
    /** is the side still there? A machine that grew has moved its cells up */
    function fresh(p) {
      if (!p.e) return registry.collision[world.id(...p.cell)] ? p : null; const b = ph.bodies.get(p.e); if (!b?.cells) return null;
      const now = shift(p.e), d = now - p.shift; if (d) { p.cell = [p.cell[0] + (d & 255), p.cell[1] + (d >> 8 & 255), p.cell[2] + (d >> 16 & 255)]; p.shift = now; } return registry.collision[b.cells.get(key(...p.cell))?.id] ? p : null;
    }
    const middle = p => { const n = N6[p.face], o = pose(p.e), w = qrot(o.q, { x: p.cell[0] + .5 + n[0] / 2, y: p.cell[1] + .5 + n[1] / 2, z: p.cell[2] + .5 + n[2] / 2 }); return { x: w.x + o.t.x, y: w.y + o.t.y, z: w.z + o.t.z }; };
    const pick = (s, p) => { if (p) picks.set(s.id, p); else picks.delete(s.id); s.send('glue_pick', { on: !!p, e: p?.e || 0, x: p?.cell[0] || 0, y: p?.cell[1] || 0, z: p?.cell[2] || 0, face: p?.face || 0 }); };
    const busy = e => [...pulls].some(q => q.a.e === e || q.b.e === e);

    /** what keeps the blocks of machine a from being where they would go (text), or null */
    function trouble(cells, on) {
      if (on) { const b = ph.bodies.get(on); if (cells.length + b.cells.size > P.maxGridCells) return `Too big for a machine (more than ${P.maxGridCells} blocks)`; const lo = [0, 0, 0], hi = [0, 0, 0]; for (const k of b.cells.keys()) [kx(k), ky(k), kz(k)].forEach((v, i) => { hi[i] = Math.max(hi[i], v); }); for (const c of cells) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c[i]); hi[i] = Math.max(hi[i], c[i]); } if (lo.some((v, i) => hi[i] - v > 255)) return 'Too big for a machine'; if (cells.some(([x, y, z]) => x >= 0 && y >= 0 && z >= 0 && b.cells.has(key(x, y, z)))) return 'No room for it there'; return null; }
      for (const [x, y, z] of cells) { if (y < 0 || y >= world.H || !world.isLoaded(x, z)) return 'It cannot go there'; const id = cellId(world.cell(x, y, z)); if (id && !registry.replaceable[id]) return 'No room for it there'; }
      for (const s of sessions) { const p = sessions.pos(s), w = rules.player.halfWidth; if (p && cells.some(([x, y, z, id]) => registry.collision[id] && p.x + w > x && p.x - w < x + 1 && p.z + w > z && p.z - w < z + 1 && p.y + rules.player.height > y && p.y < y + 1)) return 'Somebody is in the way'; }
      return null;
    }

    actions.register('glue', (s, m) => {
      const h = m.hit; if (!m.grid && !h) return pick(s, null);
      const p = fresh(m.grid ? { e: m.grid.e, cell: [kx(m.grid.k), ky(m.grid.k), kz(m.grid.k)], face: h.face, shift: shift(m.grid.e) } : { e: 0, cell: [h.x, h.y, h.z], face: h.face, shift: 0 }); if (!p || !N6[p.face]) return;
      const was = picks.get(s.id), o = was && fresh(was);
      if (o && o.e === p.e && o.face === p.face && o.cell.every((v, i) => v === p.cell[i])) return pick(s, null);   // the same side again: never mind
      if (!o) { pick(s, p); return s.say('Now tap what it should stick to'); }
      if (o.e === p.e) { pick(s, p); return s.say(p.e ? 'That is the same machine: tap another one, or the world' : 'Blocks of the world stay where they are: tap a machine'); }
      const A = middle(o), B = middle(p); if (Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z) > R.range) return s.say(`Too far apart (at most ${R.range} blocks)`);
      if (busy(o.e || p.e) || busy(p.e || o.e)) return;
      // the lighter one goes to the heavier one, a machine to the world
      const mass = q => q.e ? ph.bodies.get(q.e).body.mass() : Infinity, [a, b] = mass(o) < mass(p) ? [o, p] : [p, o], body = ph.bodies.get(a.e);
      if (body.slides.length || b.e && ph.bodies.get(b.e).slides.length) return s.say('Wait until it stands still');
      const from = pose(a.e), base = pose(b.e), iq = qinv(base.q), q0 = qmul(iq, from.q), t0 = qrot(iq, { x: from.t.x - base.t.x, y: from.t.y - base.t.y, z: from.t.z - base.t.z }), j = join(a.cell, a.face, b.cell, b.face, q0);
      if (!j) return s.say(N6[a.face][1] && N6[b.face][1] ? 'A top only sticks to an underside' : 'A wall only sticks to a wall, a top to an underside');
      const no = trouble(ph.moved(body, j.turns, j.at), b.e); if (no) return s.say(no);
      pick(s, null); pulls.add({ s, a, b, j, q0, t0, t: 0, late: 0 });
      sessions.broadcast('glue_pull', { a: [a.e, ...a.cell, a.face], b: [b.e, ...b.cell, b.face], t: R.time });
    });

    function finish(q, ok) { pulls.delete(q); const body = ph.bodies.get(q.a.e), p = q.at || { x: 0, y: 0, z: 0 }; if (!ok && body) ph.ghost(body, false); sessions.broadcast('glue_done', { ...p, ok }); }
    return {
      layer, picks, pulls,
      update(dt) {
        for (const q of pulls) {
          const sa = q.a.shift, sb = q.b.shift; if (!fresh(q.a) || !fresh(q.b) || q.a.shift !== sa || q.b.shift !== sb) { finish(q, false); continue; }
          const body = ph.bodies.get(q.a.e), base = pose(q.b.e); q.at = middle(q.b); q.t += dt;
          if (q.t >= R.time) {
            const cells = ph.moved(body, q.j.turns, q.j.at), no = trouble(cells, q.b.e);
            if (no) { if ((q.late += dt) > R.wait) { q.s.say(no); finish(q, false); continue; } }   // somebody walked in between: a moment to step aside
            else { if (q.b.e) ph.intoGrid(body, q.j.turns, q.j.at, q.b.e); else { ph.intoWorld(body, cells); for (const [x, y, z] of cells) layer.set(x, y, z, 1); } finish(q, true); continue; }
          }
          // on its way it goes through everything: it cannot get caught on an edge of the hole it is made for
          const k = Math.min(1, q.t / R.time) ** 3, turn = slerp(q.q0, turnQ(q.j.turns), Math.min(1, k * 2)), end = q.j.at, c = q.a.cell, h = N6[q.a.face];
          // the side it is glued by goes straight to the other one, the rest turns around it
          const mid = { x: c[0] + .5 + h[0] / 2, y: c[1] + .5 + h[1] / 2, z: c[2] + .5 + h[2] / 2 }, m0 = qrot(q.q0, mid), m1 = qrot(turnQ(q.j.turns), mid), r = qrot(turn, mid), go = i => q.t0[i] + m0[i] + (end[i] + m1[i] - q.t0[i] - m0[i]) * k - r[i], l = qrot(base.q, { x: go('x'), y: go('y'), z: go('z') });
          ph.ghost(body, true); ph.put(body, { x: base.t.x + l.x, y: base.t.y + l.y, z: base.t.z + l.z }, qmul(base.q, turn));
        }
      },
    };
  },
};
export default { systems: [glue] };
