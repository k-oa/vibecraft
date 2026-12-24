// Shock (server). A wave runs breadth-first through what conducts, capped at rules.shock.maxCells (an ocean is one connected conductor): cells of the
// world (block or liquid material with "conducts") and blocks of machines, wherever they touch. Each becomes live rules.shock.stepDelay x its
// distance after the shock and stays so for glowSeconds. Bodies (entities that conduct: matter.conducts) that touch something live are shocked, stay live for a
// moment and pass the wave on to conductors they touch and to whoever touches them: a goblin with a foot on each of two iron plates joins them.
// The value of a live cell is the number of its wave: a wave never enters the same place twice, so nothing can feed itself.
//
// system:shock: shock(x, y, z) / shockBlock(e, k)  start a wave   discharge(...)  a bolt   chain(x, y, z, ...)  from body to body
//               zap(e, {by, power})  shock one body   isCharged(x, y, z)
import { cellKey, cellId, cellState, cellLiquid, liqType } from '../../shared/world/coords.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';
import { atFace, maskOf, partsOf, pieceBox, pieceMid, piecesMeet, piecesOf } from '../../shared/world/pieces.js';
const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], F = Math.floor, MID = { x: .5, y: .5, z: .5 };
const FACE_OF = new Map([[1, 0], [-1, 1], [256, 2], [-256, 3], [65536, 4], [-65536, 5]]);   // difference of two cell keys of a machine (x | y << 8 | z << 16) -> face

const shock = {
  name: 'shock', order: 55.6, deps: ['world', 'registry', 'liquids', 'rules', 'cellStates', 'actions', 'events', 'sessions', 'ecs', 'system:scheduler', 'system:chemistry', 'system:matter'],
  create({ world, registry, liquids, rules, cellStates, actions, events, sessions, ecs, 'system:scheduler': scheduler, 'system:chemistry': chemistry, 'system:matter': matter }) {
    const c = ecs.c, layer = cellStates.layer('charge'), R = rules.shock, waves = new Map(), rest = new Map(), eels = new Map(); let gen = 0, tick = 0;
    matter.element('charge', { layer: 'charge', body: 'charged', max: 1, fits: (e, x, y, z, v, margin) => !(v >> 8) || reaches(e, x, y, z, v >> 8, margin), holds: (b, s) => registry.shape[b.id] !== SHAPE.CHUNKS || holds(s.m || maskOf(b.state), b.point) });
    const conducts = (x, y, z) => { const v = world.cell(x, y, z), l = cellLiquid(v); return registry.conducts[cellId(v)] || (l && liquids.conducts[liqType(l)]); };
    const G = () => matter.grids;

    // ---- places a wave can be: {x, y, z, m} in the world, {e, k, m} on a machine. m = 0: the whole cell; else the pieces of small blocks (shape
    // chunks) that hang together: two wires in one cell are two places
    const small = id => registry.shape[id] === SHAPE.CHUNKS, wetCell = v => { const l = cellLiquid(v); return !!l && !!liquids.conducts[liqType(l)]; };
    const NONE = [], WHOLE = [0], masks = (id, state) => !registry.conducts[id] ? NONE : small(id) ? partsOf(maskOf(state)) : WHOLE;
    /** masks of the conducting places in a world cell (water fills the gaps: then it is one) */
    const placesIn = v => wetCell(v) ? WHOLE : masks(cellId(v), cellState(v));
    /** middles of what a place is made of, in the world, and half their size */
    function solids(n) {
      const at = n.m ? piecesOf(n.m).map(pieceMid) : [MID]; return { h: n.m ? .25 : .5, at: at.map(q => n.k === undefined ? { x: n.x + q.x, y: n.y + q.y, z: n.z + q.z } : G().spot(n.e, n.k, q)) };
    }
    /** do two places touch by a face, wherever they are? (small blocks against machines: neither lattice helps) */
    function meet(a, b) { const A = solids(a), B = solids(b), s = A.h + B.h; for (const p of A.at) for (const q of B.at) { const d = [Math.abs(p.x - q.x), Math.abs(p.y - q.y), Math.abs(p.z - q.z)]; if (d.every(v => v < s + .08) && d.filter(v => v < s - .06).length >= 2) return true; } return false; }

    const onGrid = b => masks(b.id, b.state).map(m => ({ e: b.e, k: b.k, m }));
    /** the conducting places that touch place n, in the world and on machines. dry: only through solid things, water does not count (the weak current, game/switches) */
    function around(n, fn, dry = false) {
      const wetAt = dry ? () => false : wetCell, places = dry ? v => masks(cellId(v), cellState(v)) : placesIn;
      if (n.k === undefined) {
        const here = wetAt(world.cell(n.x, n.y, n.z));
        for (let f = 0; f < 6; f++) { const x = n.x + N6[f][0], y = n.y + N6[f][1], z = n.z + N6[f][2], v = world.cell(x, y, z), wet = here || wetAt(v); for (const m of places(v)) if (wet || !n.m && !m || piecesMeet(n.m || 255, m || 255, f)) fn({ x, y, z, m }); }
        if (G().size) G().near(n.x + .5, n.y + .5, n.z + .5, 1.2, b => { for (const o of onGrid(b)) if (here || !n.m && !o.m || meet(n, o)) fn(o); });
      } else {
        const b = G().block(n.e, n.k); if (!b) return;
        for (const k of G().neighbours(n.e, n.k)) { const o = G().block(n.e, k), f = FACE_OF.get(k - n.k); if (o) for (const m of masks(o.id, o.state)) if (!n.m && !m || piecesMeet(n.m || 255, m || 255, f)) fn({ e: n.e, k, m }); }
        for (const d of [[0, 0, 0], ...N6]) { const x = F(b.x + d[0] * .7), y = F(b.y + d[1] * .7), z = F(b.z + d[2] * .7), v = world.cell(x, y, z); for (const m of places(v)) if (wetAt(v) || !n.m && !m || meet(n, { x, y, z, m })) fn({ x, y, z, m }); }
        G().near(b.x, b.y, b.z, 1.2, o => { if (o.e !== n.e) for (const a of onGrid(o)) if (!n.m && !a.m || meet(n, a)) fn(a); });
      }
    }
    /** chemistry of a live place reaches everything beside it; a thin wire only reaches what it touches */
    const reach = m => m ? d => { const f = N6.findIndex(q => q[0] === d[0] && q[1] === d[1] && q[2] === d[2]); return f < 0 || !!atFace(m, f); } : null;

    // ---- waves
    const newWave = by => { gen = gen % 255 + 1; const w = { gen, by, seen: new Set(), bodies: new Set(), n: 0, left: 0 }; waves.set(gen, w); return w; };
    /** a wave (or the one with this number) goes on from these places */
    function flow(nodes, w = null, by = null) {
      w ||= newWave(by); const q = [], push = (n, d) => { const key = (n.k === undefined ? cellKey(n.x, n.y, n.z) : n.e + ':' + n.k) + (n.m ? '/' + n.m : ''); if (w.seen.has(key)) return; w.seen.add(key); q.push({ ...n, d, sh: n.k === undefined ? 0 : G().shift(n.e) }); };
      for (const n of nodes) push(n, 0);
      for (let i = 0; i < q.length && w.n < (w.max || R.maxCells); i++) {
        const n = q[i], t = n.d * R.stepDelay; w.n++; w.left += 2;
        scheduler.schedule('charge', n.x | 0, n.y | 0, n.z | 0, t, { on: true, w, n }); scheduler.schedule('charge', n.x | 0, n.y | 0, n.z | 0, t + R.glowSeconds, { on: false, w, n });
        around(n, o => push(o, n.d + 1));
      }
      return w;
    }
    // what a live cell remembers: the number of its wave, and which pieces are live (0 = all): number | pieces << 8
    const add = (old, w, m) => (old & 255) === w ? !(old >> 8) || !m ? w : old | m << 8 : w | m << 8, off = (old, w, m) => (old & 255) !== w ? old : !m || !(old >> 8) || !(old >> 8 & ~m) ? 0 : w | (old >> 8 & ~m) << 8;
    scheduler.on('charge', (x, y, z, { on, w, n }) => {
      if (n.k !== undefined && G().shift(n.e) !== n.sh) n = { ...n, k: n.k + G().shift(n.e) - n.sh };   // the machine grew in the meantime: its cells have other keys
      if (--w.left <= 0 && waves.get(w.gen) === w) waves.delete(w.gen);
      if (n.k !== undefined) {
        const b = G().block(n.e, n.k), s = G().get(n.e, 'charge', n.k), old = s ? s.v | (s.m || 0) << 8 : 0; if (on && (!b || !registry.conducts[b.id])) return;
        const now = on ? add(old, w.gen, n.m) : off(old, w.gen, n.m); G().set(n.e, 'charge', n.k, now ? { v: now & 255, m: now >> 8 } : null); if (on) chemistry.emitAt('charge', b.x, b.y, b.z);
      } else if (on) {
        const v = world.cell(x, y, z); if (!placesIn(v).length) return; layer.set(x, y, z, add(layer.get(x, y, z), w.gen, n.m));
        chemistry.emit('charge', x, y, z, reach(n.m));
      } else layer.set(x, y, z, off(layer.get(x, y, z), w.gen, n.m));
    });
    /** places of a cell or a machine block; piece: only the one this small piece belongs to */
    const only = (list, piece) => piece === undefined || piece < 0 ? list : list.filter(n => !n.m || n.m >> piece & 1);
    const shockAt = (x, y, z, by = null, piece = -1) => { const l = only(placesIn(world.cell(x, y, z)).map(m => ({ x, y, z, m })), piece); return l.length > 0 && !!flow(l, null, by); };
    const shockBlock = (e, k, by = null, piece = -1) => { const b = G().block(e, k), l = b ? only(masks(b.id, b.state).map(m => ({ e, k, m })), piece) : []; return l.length > 0 && !!flow(l, null, by); };

    /** a source of electricity (a generator: a block of the world {x, y, z} or of a machine {e, k}) feeds the solid conductors that touch it: a wave of at most `max` blocks. Again
     *  and again before the glow of the last one ends, that is a steady current. Water beside it is not fed (it is only reached through wet metal) */
    function feed(n, max) {
      const to = [], me = { ...n, m: 0 }; if (n.k === undefined) {
        for (let f = 0; f < 6; f++) { const x = n.x + N6[f][0], y = n.y + N6[f][1], z = n.z + N6[f][2], v = world.cell(x, y, z); for (const m of masks(cellId(v), cellState(v))) if (!m || piecesMeet(255, m, f)) to.push({ x, y, z, m: wetCell(v) ? 0 : m }); }
        if (G().size) G().near(n.x + .5, n.y + .5, n.z + .5, 1.2, b => { for (const m of masks(b.id, b.state)) if (meet(me, { e: b.e, k: b.k, m })) to.push({ e: b.e, k: b.k, m }); });
      } else {
        const b = G().block(n.e, n.k); if (!b) return false;
        for (const k of G().neighbours(n.e, n.k)) { const o = G().block(n.e, k), f = FACE_OF.get(k - n.k); if (o) for (const m of masks(o.id, o.state)) if (!m || piecesMeet(255, m, f)) to.push({ e: n.e, k, m }); }
        for (const d of N6) { const x = F(b.x + d[0] * .7), y = F(b.y + d[1] * .7), z = F(b.z + d[2] * .7), v = world.cell(x, y, z); for (const m of masks(cellId(v), cellState(v))) if (meet(me, { x, y, z, m })) to.push({ x, y, z, m: wetCell(v) ? 0 : m }); }
      }
      if (!to.length) return false; const w = newWave(null); w.max = max; flow(to, w); return true;
    }

    // ---- bodies
    /** is one of these pieces of a cell at (or within margin of) a body? */
    function reaches(e, x, y, z, mask, margin) { const p = c.pos.get(e), m = c.matter.get(e), y0 = p.y + (m.y0 || 0), r = m.w + margin; return piecesOf(mask).some(i => { const b = pieceBox(i); return x + b[0] < p.x + r && x + b[3] > p.x - r && z + b[2] < p.z + r && z + b[5] > p.z - r && y + b[1] < y0 + m.h + margin && y + b[4] > y0 - Math.max(.15, margin); }); }
    /** which small pieces of a machine block hold a point (0..1 in the cell)? */
    const holds = (mask, q, slack = .14) => piecesOf(mask).some(i => { const b = pieceBox(i); return q.x > b[0] - slack && q.x < b[3] + slack && q.y > b[1] - slack && q.y < b[4] + slack && q.z > b[2] - slack && q.z < b[5] + slack; });
    /** conductors a body touches */
    function touched(e) {
      const out = []; matter.contact(e, .06, (x, y, z) => { for (const m of placesIn(world.cell(x, y, z))) if (!m || reaches(e, x, y, z, m, .06)) out.push({ x, y, z, m }); return false; });
      if (G().size) { const p = c.pos.get(e), m = c.matter.get(e), y = p.y + (m.y0 || 0); for (const [i, j, k] of [[0, -.2, 0], [m.w + .1, .1, 0], [-m.w - .1, .1, 0], [0, .1, m.w + .1], [0, .1, -m.w - .1]]) { const b = G().at(p.x + i, y + j, p.z + k); if (b) for (const q of masks(b.id, b.state)) if (!q || holds(q, b.point)) out.push({ e: b.e, k: b.k, m: q }); } }
      return out;
    }
    /** electricity goes through somebody. wave = the one that got there (none: a bolt; it starts one in what they stand on) */
    function zap(e, { by = null, power = 5, wave = null } = {}) {
      if (rest.get(e) > 0 || !c.pos.has(e) || c.anchor.has(e) || !matter.conducts(e) || matter.props(e).electric || wave && wave.bodies.has(e)) return false;
      const to = touched(e); wave ||= newWave(by);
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
    /** the conductor closest to a point, within r blocks: a place, and where that is */
    function nearestConductor(x, y, z, r) {
      let best = null, bd = r; const R0 = Math.ceil(r); for (let i = -R0; i <= R0; i++) for (let j = -R0; j <= R0; j++) for (let k = -R0; k <= R0; k++) { const X = F(x) + i, Y = F(y) + j, Z = F(z) + k; for (const m of placesIn(world.cell(X, Y, Z))) for (const q of m ? piecesOf(m).map(pieceMid) : [MID]) { const d = Math.hypot(X + q.x - x, Y + q.y - y, Z + q.z - z); if (d < bd) { bd = d; best = { x: X, y: Y, z: Z, m, at: [X + q.x, Y + q.y + (m ? .22 : .45), Z + q.z] }; } } }
      G().near(x, y, z, r, b => { if (b.d < bd && registry.conducts[b.id]) { bd = b.d; best = { e: b.e, k: b.k, m: masks(b.id, b.state)[0], at: [b.x, b.y + .5, b.z] }; } }); return best;
    }
    /**
     * A discharge that arrives at a point: runs into the conductor there (cell: [x, y, z, piece] or {e, k, sub}) or close by, and leaps on to bodies.
     * s: whose (session), entity: from whose hand, kind 1 = from the sky, skip: whom it spares. -> did it find a conductor?
     */
    function discharge(x, y, z, cell, s, entity, kind = 0, from = [], skip = []) {
      const pts = [x, y, z]; let live = cell && (Array.isArray(cell) ? shockAt(cell[0], cell[1], cell[2], s, cell[3]) : shockBlock(cell.e, cell.k, s, cell.sub));
      if (!live) { const n = nearestConductor(x, y, z, R.jump); if (n) { live = !!flow([n], null, s); pts.push(...n.at); } }
      chain(x, y, z, R.chain, s, entity ? [entity, ...skip] : skip, pts); sessions.broadcast('zap', { entity, from: Float32Array.from(from), pts: Float32Array.from(pts), kind }); return !!live;
    }
    actions.register('shock', (s, m) => {
      if (m.grid) { const b = G().block(m.grid.e, m.grid.k); return b && discharge(b.x, b.y + .55, b.z, m.grid, s, s.e); }
      if (m.target && m.target.length === 3) return discharge(m.target[0], m.target[1], m.target[2], null, s, s.e);
      if (m.liquidHit) { const q = m.liquidHit; return discharge(q.x + .5, q.y + .9, q.z + .5, [q.x, q.y, q.z], s, s.e); } if (!m.hit) return;
      const f = N6[m.hit.face] || N6[2], tiny = small(world.id(m.hit.x, m.hit.y, m.hit.z)), q = tiny ? pieceMid(m.hit.sub & 7) : MID, o = tiny ? .27 : .52; discharge(m.hit.x + q.x + f[0] * o, m.hit.y + q.y + f[1] * o, m.hit.z + q.z + f[2] * o, [m.hit.x, m.hit.y, m.hit.z, tiny ? m.hit.sub & 7 : -1], s, s.e);
    });

    /** what makes its own electricity (material property electric {every, reach}): a shock whenever somebody else is within reach */
    function electric(e, m, dt) {
      const E = m.props.electric, left = (eels.get(e) ?? 0) - dt; eels.set(e, left); if (left > 0) return; const q = chest(e);
      for (const [o, n] of c.matter) if (o !== e && n.alive && !n.props.electric && c.pos.has(o)) { const p = chest(o); if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > (E.reach ?? 5)) continue; eels.set(e, E.every ?? 3); const to = touched(e); discharge(q.x, q.y, q.z, to[0] ? to[0].k === undefined ? [to[0].x, to[0].y, to[0].z] : to[0] : null, null, e); return; }
      eels.set(e, .25);
    }
    return {
      shock: shockAt, shockBlock, feed, around, reach, discharge, chain, zap, nearestConductor, isCharged: (x, y, z) => layer.has(x, y, z), /** seconds until it can be shocked again */ resting: e => Math.max(0, rest.get(e) || 0),
      update(dt) {
        tick++; for (const [e, t] of rest) if (t > dt) rest.set(e, t - dt); else rest.delete(e);
        for (const [e, s] of [...c.charged]) if ((s.t -= dt) <= 0) c.charged.delete(e);
        const live = layer.size || c.charged.size || G().any('charge');
        for (const [e, m] of c.matter) {
          if (m.props.electric) electric(e, m, dt); if (!live || (e + tick) % 4 || rest.has(e) || !c.pos.has(e) || !matter.conducts(e)) continue;
          const v = matter.touching(e, 'charge', matter.wet(e) >= rules.wet.conducts ? .7 : .06); const w = v && waves.get(v & 255); if (w) zap(e, { by: w.by, wave: w });   // wet: it reaches further
        }
        // a machine that rolls onto something live carries it on
        if (layer.size && G().size && tick % 3 === 0) for (const [e, blocks] of G().bodies()) { let i = Math.random() * blocks.size | 0; for (const [k, blk] of blocks) { if (i-- > 0) continue; if (i < -4) break; if (!registry.conducts[blk.id] || G().get(e, 'charge', k)) continue; const b = G().block(e, k); if (!b) continue; for (const d of N6) { const x = F(b.x + d[0] * .7), y = F(b.y + d[1] * .7), z = F(b.z + d[2] * .7), v = layer.get(x, y, z), w = v && waves.get(v & 255); if (!w) continue; const on = masks(b.id, b.state).map(m => ({ e, k, m })).filter(n => !w.seen.has(e + ':' + k + (n.m ? '/' + n.m : '')) && (!n.m && !(v >> 8) || meet(n, { x, y, z, m: v >> 8 }))); if (on.length) { flow(on, w); break; } } } }
      },
    };
  },
};

export default { systems: [shock] };
