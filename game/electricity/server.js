// Shock (server). A wave runs breadth-first through what conducts, capped at rules.shock.maxCells (an ocean is one connected conductor): cells of the
// world (block or liquid material with "conducts") and blocks of machines, wherever they touch. Each becomes live rules.shock.stepDelay x its
// distance after the shock and stays so for glowSeconds. Bodies (entities that conduct: matter.conducts) that touch something live are shocked, stay live for a
// moment and pass the wave on to conductors they touch and to whoever touches them: a goblin with a foot on each of two iron plates joins them.
// The value of a live cell is the number of its wave: a wave never enters the same place twice, so nothing can feed itself.
//
// system:shock: shock(x, y, z) / shockBlock(e, k)  start a wave   discharge(...)  a bolt   chain(x, y, z, ...)  from body to body
//               zap(e, {by, power})  shock one body   isCharged(x, y, z)
import { cellKey, DIRS, cellId, cellLiquid, liqType } from '../../shared/world/coords.js';
const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], F = Math.floor;

const shock = {
  name: 'shock', order: 55.6, deps: ['world', 'registry', 'liquids', 'rules', 'cellStates', 'actions', 'events', 'sessions', 'ecs', 'system:scheduler', 'system:chemistry', 'system:matter'],
  create({ world, registry, liquids, rules, cellStates, actions, events, sessions, ecs, 'system:scheduler': scheduler, 'system:chemistry': chemistry, 'system:matter': matter }) {
    const c = ecs.c, layer = cellStates.layer('charge'), R = rules.shock, waves = new Map(), rest = new Map(), eels = new Map(); let gen = 0, tick = 0;
    matter.element('charge', { layer: 'charge', body: 'charged', max: 1 });
    const conducts = (x, y, z) => { const v = world.cell(x, y, z), l = cellLiquid(v); return registry.conducts[cellId(v)] || (l && liquids.conducts[liqType(l)]); };
    const G = () => matter.grids;

    // ---- waves
    /** a wave (or the one with this number) goes on from these nodes: {x, y, z} world cells, {e, k} blocks of bodies */
    function flow(nodes, w = null, by = null) {
      if (!w) { gen = gen % 255 + 1; waves.set(gen, w = { gen, by, seen: new Set(), bodies: new Set(), n: 0, left: 0 }); }
      const q = [], push = (n, d) => { const key = n.k === undefined ? cellKey(n.x, n.y, n.z) : n.e + ':' + n.k; if (w.seen.has(key)) return; w.seen.add(key); q.push({ ...n, d }); };
      for (const n of nodes) push(n, 0);
      for (let i = 0; i < q.length && w.n < R.maxCells; i++) {
        const n = q[i], t = n.d * R.stepDelay; w.n++; w.left += 2;
        scheduler.schedule('charge', n.x | 0, n.y | 0, n.z | 0, t, { on: true, w, n }); scheduler.schedule('charge', n.x | 0, n.y | 0, n.z | 0, t + R.glowSeconds, { on: false, w, n });
        if (n.k === undefined) {
          for (const d of DIRS) if (conducts(n.x + d[0], n.y + d[1], n.z + d[2])) push({ x: n.x + d[0], y: n.y + d[1], z: n.z + d[2] }, n.d + 1);
          if (G().size) G().near(n.x + .5, n.y + .5, n.z + .5, 1.2, b => { if (registry.conducts[b.id]) push({ e: b.e, k: b.k }, n.d + 1); });
        } else {
          for (const k of G().neighbours(n.e, n.k)) if (registry.conducts[G().block(n.e, k)?.id]) push({ e: n.e, k }, n.d + 1);
          const b = G().block(n.e, n.k); if (!b) continue;
          for (const d of [[0, 0, 0], ...N6]) { const x = F(b.x + d[0] * .7), y = F(b.y + d[1] * .7), z = F(b.z + d[2] * .7); if (conducts(x, y, z)) push({ x, y, z }, n.d + 1); }
          G().near(b.x, b.y, b.z, 1.2, o => { if (o.e !== n.e && registry.conducts[o.id]) push({ e: o.e, k: o.k }, n.d + 1); });
        }
      }
      return w;
    }
    scheduler.on('charge', (x, y, z, { on, w, n }) => {
      if (--w.left <= 0 && waves.get(w.gen) === w) waves.delete(w.gen);
      if (n.k !== undefined) {
        const b = G().block(n.e, n.k); if (on) { if (!b || !registry.conducts[b.id]) return; G().set(n.e, 'charge', n.k, { v: w.gen }); chemistry.emitAt('charge', b.x, b.y, b.z); } else if (G().get(n.e, 'charge', n.k)?.v === w.gen) G().set(n.e, 'charge', n.k, null);
      } else if (on) { if (conducts(x, y, z)) { layer.set(x, y, z, w.gen); chemistry.emit('charge', x, y, z); } }
      else if (layer.get(x, y, z) === w.gen) layer.set(x, y, z, 0);
    });
    const shockAt = (x, y, z, by = null) => !!conducts(x, y, z) && !!flow([{ x, y, z }], null, by);
    const shockBlock = (e, k, by = null) => !!registry.conducts[G().block(e, k)?.id] && !!flow([{ e, k }], null, by);

    // ---- bodies
    /** conductors a body touches */
    function touched(e) {
      const out = []; matter.contact(e, .06, (x, y, z) => { if (conducts(x, y, z)) out.push({ x, y, z }); return false; });
      if (G().size) { const p = c.pos.get(e), m = c.matter.get(e), y = p.y + (m.y0 || 0); for (const [i, j, k] of [[0, -.2, 0], [m.w + .1, .1, 0], [-m.w - .1, .1, 0], [0, .1, m.w + .1], [0, .1, -m.w - .1]]) { const b = G().at(p.x + i, y + j, p.z + k); if (b && registry.conducts[b.id]) out.push({ e: b.e, k: b.k }); } }
      return out;
    }
    /** electricity goes through somebody. wave = the one that got there (none: a bolt; it starts one in what they stand on) */
    function zap(e, { by = null, power = 5, wave = null } = {}) {
      if (rest.get(e) > 0 || !c.pos.has(e) || c.anchor.has(e) || !matter.conducts(e) || matter.props(e).electric || wave && wave.bodies.has(e)) return false;
      const to = touched(e); if (!wave) { gen = gen % 255 + 1; waves.set(gen, wave = { gen, by, seen: new Set(), bodies: new Set(), n: 0, left: 0 }); }
      wave.bodies.add(e); rest.set(e, R.again); c.charged.set(e, { v: wave.gen, t: R.body });
      events.emit('shocked', e, { by, power }); if (!c.pos.has(e)) return true;
      chemistry.emitTo('charge', chemistry.entity(e)); if (to.length && c.pos.has(e)) flow(to, wave); return true;
    }
    ecs.onRemove('matter', e => { rest.delete(e); eels.delete(e); });
    const chest = e => { const p = c.pos.get(e), m = c.matter.get(e); return { x: p.x, y: p.y + (m.y0 || 0) + m.h * .55, z: p.z }; };
    /** a bolt jumps from body to body: further when they are wet or carry metal. skip: entities it leaves alone. -> the points it went through */
    function chain(x, y, z, r = R.chain, by = null, skip = [], pts = []) {
      let at = { x, y, z }; const hit = new Set(skip), all = [...c.matter];   // (not what somebody drops because of it)
      for (let hop = 0; hop < R.hops; hop++) {
        let best = null, bd = 9; for (const [e, m] of all) { if (hit.has(e) || !c.pos.has(e) || !m.alive && !m.props.conducts || !matter.conducts(e)) continue; const q = chest(e), d = Math.hypot(q.x - at.x, q.y - at.y, q.z - at.z) - m.w; if (d >= bd || d >= (hop ? r * .6 : 1.5) * R.wetReach || d >= (hop ? r * .6 : 1.5) * (matter.wet(e) >= rules.wet.conducts || matter.rainOn(e) > .4 || matter.metal(e) ? R.wetReach : 1)) continue; bd = d; best = e; }
        if (best === null) break; hit.add(best); at = chest(best); pts.push(at.x, at.y, at.z); zap(best, { by, power: hop ? 4 : 6 });
      }
      return pts;
    }

    // ---- bolts
    /** the conductor closest to a point, within r blocks: {x, y, z} or {e, k}, and where that is */
    function nearestConductor(x, y, z, r) {
      let best = null, bd = r; const R0 = Math.ceil(r); for (let i = -R0; i <= R0; i++) for (let j = -R0; j <= R0; j++) for (let k = -R0; k <= R0; k++) { const X = F(x) + i, Y = F(y) + j, Z = F(z) + k, d = Math.hypot(X + .5 - x, Y + .5 - y, Z + .5 - z); if (d < bd && conducts(X, Y, Z)) { bd = d; best = { x: X, y: Y, z: Z, at: [X + .5, Y + .95, Z + .5] }; } }
      G().near(x, y, z, r, b => { if (b.d < bd && registry.conducts[b.id]) { bd = b.d; best = { e: b.e, k: b.k, at: [b.x, b.y + .5, b.z] }; } }); return best;
    }
    /**
     * A discharge that arrives at a point: runs into the conductor there (cell: [x, y, z] or {e, k}) or close by, and leaps on to bodies.
     * s: whose (session), entity: from whose hand, kind 1 = from the sky, skip: whom it spares. -> did it find a conductor?
     */
    function discharge(x, y, z, cell, s, entity, kind = 0, from = [], skip = []) {
      const pts = [x, y, z]; let live = cell && (Array.isArray(cell) ? shockAt(...cell, s) : shockBlock(cell.e, cell.k, s));
      if (!live) { const n = nearestConductor(x, y, z, R.jump); if (n) { live = !!flow([n], null, s); pts.push(...n.at); } }
      chain(x, y, z, R.chain, s, entity ? [entity, ...skip] : skip, pts); sessions.broadcast('zap', { entity, from: Float32Array.from(from), pts: Float32Array.from(pts), kind }); return !!live;
    }
    actions.register('shock', (s, m) => {
      if (m.grid) { const b = G().block(m.grid.e, m.grid.k); return b && discharge(b.x, b.y + .55, b.z, m.grid, s, s.e); }
      if (m.target && m.target.length === 3) return discharge(m.target[0], m.target[1], m.target[2], null, s, s.e);
      if (m.liquidHit) { const q = m.liquidHit; return discharge(q.x + .5, q.y + .9, q.z + .5, [q.x, q.y, q.z], s, s.e); } if (!m.hit) return;
      const f = N6[m.hit.face] || N6[2]; discharge(m.hit.x + .5 + f[0] * .52, m.hit.y + .5 + f[1] * .52, m.hit.z + .5 + f[2] * .52, [m.hit.x, m.hit.y, m.hit.z], s, s.e);
    });

    /** what makes its own electricity (material property electric {every, reach}): a shock whenever somebody else is within reach */
    function electric(e, m, dt) {
      const E = m.props.electric, left = (eels.get(e) ?? 0) - dt; eels.set(e, left); if (left > 0) return; const q = chest(e);
      for (const [o, n] of c.matter) if (o !== e && n.alive && !n.props.electric && c.pos.has(o)) { const p = chest(o); if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > (E.reach ?? 5)) continue; eels.set(e, E.every ?? 3); const to = touched(e); discharge(q.x, q.y, q.z, to[0] ? to[0].k === undefined ? [to[0].x, to[0].y, to[0].z] : to[0] : null, null, e); return; }
      eels.set(e, .25);
    }
    return {
      shock: shockAt, shockBlock, discharge, chain, zap, nearestConductor, isCharged: (x, y, z) => layer.has(x, y, z), /** seconds until it can be shocked again */ resting: e => Math.max(0, rest.get(e) || 0),
      update(dt) {
        tick++; for (const [e, t] of rest) if (t > dt) rest.set(e, t - dt); else rest.delete(e);
        for (const [e, s] of [...c.charged]) if ((s.t -= dt) <= 0) c.charged.delete(e);
        const live = layer.size || c.charged.size || G().any('charge');
        for (const [e, m] of c.matter) {
          if (m.props.electric) electric(e, m, dt); if (!live || (e + tick) % 4 || rest.has(e) || !c.pos.has(e) || !matter.conducts(e)) continue;
          const v = matter.touching(e, 'charge', matter.wet(e) >= rules.wet.conducts ? .7 : .06); const w = v && waves.get(v); if (w) zap(e, { by: w.by, wave: w });   // wet: it reaches further
        }
        // a machine that rolls onto something live carries it on
        if (layer.size && G().size && tick % 3 === 0) for (const [e, blocks] of G().bodies()) { let i = Math.random() * blocks.size | 0; for (const [k, blk] of blocks) { if (i-- > 0) continue; if (i < -4) break; if (!registry.conducts[blk.id] || G().get(e, 'charge', k)) continue; const b = G().block(e, k); if (!b) continue; for (const d of N6) { const w = waves.get(layer.get(F(b.x + d[0] * .7), F(b.y + d[1] * .7), F(b.z + d[2] * .7))); if (w && !w.seen.has(e + ':' + k)) { flow([{ e, k }], w); break; } } } }
      },
    };
  },
};

export default { systems: [shock] };
