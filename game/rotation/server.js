// Rotation (server). See module.js. Every rules.rotation.step seconds: what turns together is put together, the water turns it, generators feed the metal beside them.
import { cellKey, cellFromKey, cellLiquid, cellState, liqAmount, LIQ_FULL, COL } from '../../shared/world/coords.js';
import { kx, ky, kz, key, qrot } from '../physics/cells.js';
import { network, culprit, axleAt, TOUCH } from '../../shared/world/rotors.js';
import { AXLE, RING, toSpin } from './shared.js';
const F = Math.floor;

const rotation = {
  name: 'rotation', order: 55.55, deps: ['world', 'registry', 'liquids', 'rules', 'events', 'cellStates', 'current', 'sessions', 'system:fluids', 'system:matter', 'system:physicsWorld', 'system:shock'],
  create({ world, registry, rules, events, cellStates, current, sessions, 'system:fluids': fluids, 'system:matter': matter, 'system:physicsWorld': bodies, 'system:shock': shock }) {
    const R = rules.rotation, spin = cellStates.layer('spin'), kind = []; for (const d of registry.defs) if (d) kind[d.id] = d.rotor || null;
    // ---- where they are. World: cell keys; found again when a column comes back (they only exist as edits)
    const placed = new Set(), c3 = [0, 0, 0];
    events.on('blockChanged', (x, y, z, id, old) => { if (kind[id]) { const k = cellKey(x, y, z); if (id !== old) placed.delete(k); placed.add(k); } else if (kind[old]) { placed.delete(cellKey(x, y, z)); spin.set(x, y, z, 0); } });
    events.on('columnLoaded', col => { for (const i of col.changed) { const x = col.cx * COL + (i & 15), y = i >> 8, z = col.cz * COL + (i >> 4 & 15); if (kind[world.id(x, y, z)]) placed.add(cellKey(x, y, z)); } });
    events.on('columnUnloading', col => { for (const k of placed) { cellFromKey(k, c3); if (F(c3[0] / COL) === col.cx && F(c3[2] / COL) === col.cz) placed.delete(k); } });
    const seenCells = new WeakMap();   // a machine's cell map -> its rotors
    const onMachine = cells => { let l = seenCells.get(cells); if (!l) { l = []; for (const [k, b] of cells) if (kind[b.id]) l.push(k); seenCells.set(cells, l); } return l; };

    /** what else turns things (game/windmill): kind -> fn(node) -> {push: torque, hold: what it takes back for every rad/s, mass, limit: rad/s, stuck} or null; before(all) is called first */
    const drives = new Map(); let before = null;
    const speeds = new Map(); let acc = 0, now = 0;   // node id -> rad/s
    /** all rotors: id -> {id, kind, axis, x, y, z (own lattice), e, k, at (middle in the world), body} */
    function nodes() {
      const out = new Map();
      for (const k of placed) { cellFromKey(k, c3); const [x, y, z] = c3, v = world.cell(x, y, z), t = kind[v & 4095]; if (!t) { placed.delete(k); continue; } out.set('w' + x + ',' + y + ',' + z, { id: 'w' + x + ',' + y + ',' + z, kind: t, axis: cellState(v), x, y, z, pre: 'w', at: { x: x + .5, y: y + .5, z: z + .5 } }); }
      if (matter.grids.size) for (const [e, cells] of matter.grids.bodies()) {
        const l = onMachine(cells); if (!l.length) continue; const sh = matter.grids.shift(e), b = bodies.bodies.get(e), pre = 'g' + e + ':';   // ids count from where the machine's origin was at first
        for (const k of l) { const q = cells.get(k), x = kx(k), y = ky(k), z = kz(k), id = pre + [x - (sh & 255), y - (sh >> 8 & 255), z - (sh >> 16 & 255)]; out.set(id, { id, kind: kind[q.id], axis: q.state, x, y, z, e, k, pre, sh, at: bodies.cellWorld(b, k, { x: 0, y: 0, z: 0 }), body: b, cells }); }
      }
      return out;
    }
    const beside = (all, n, d) => all.get(n.pre + (n.e === undefined ? [n.x + d[0], n.y + d[1], n.z + d[2]] : [n.x + d[0] - (n.sh & 255), n.y + d[1] - (n.sh >> 8 & 255), n.z + d[2] - (n.sh >> 16 & 255)]));
    const turned = (n, d) => n.body ? qrot(n.body.body.rotation(), { x: d[0], y: d[1], z: d[2] }) : { x: d[0], y: d[1], z: d[2] };
    /** the 8 cells of a wheel's paddles: {x, y, z (cell), t: the way the paddle goes there when it turns forwards}; null = something solid is in the way */
    function ring(n) {
      const A = AXLE[n.axis], u = turned(n, A.u), w = turned(n, A.w), out = [];
      for (const [i, j] of RING) {
        const p = { x: n.at.x + u.x * i + w.x * j, y: n.at.y + u.y * i + w.y * j, z: n.at.z + u.z * i + w.z * j }, l = Math.hypot(i, j), x = F(p.x), y = F(p.y), z = F(p.z);
        if (registry.collision[world.id(x, y, z)]) return null;
        if (n.cells) { const a = n.x + A.u[0] * i + A.w[0] * j, b = n.y + A.u[1] * i + A.w[1] * j, c = n.z + A.u[2] * i + A.w[2] * j, q = a >= 0 && b >= 0 && c >= 0 && n.cells.get(key(a, b, c)); if (q && registry.collision[q.id]) return null; }
        out.push({ x, y, z, p, t: { x: (w.x * i - u.x * j) / l, y: (w.y * i - u.y * j) / l, z: (w.z * i - u.z * j) / l } });
      }
      return out;
    }
    const V = { x: 0, y: 0, z: 0 };
    /** wheels further up the river have taken some of it: 1 = nobody there */
    function lee(n, wheels, dir) { let f = 1; for (const o of wheels) { if (o === n) continue; const x = n.at.x - o.at.x, z = n.at.z - o.at.z, s = x * dir.x + z * dir.z; if (s < 1 || s > R.lee || Math.abs(x * dir.z - z * dir.x) > 2.2 || Math.abs(n.at.y - o.at.y) > 2.2) continue; f *= 1 - R.leeLoss * (1 - s / R.lee); } return f; }
    /** what the water does to a wheel: [push, hold]: torque = push - hold * speed */
    function water(n, cells, wheels, dt) {
      let push = 0, hold = 0; const own = n.body ? n.body.body.linvel() : null;
      for (const q of cells) {
        const key = cellKey(q.x, q.y, q.z), fell = fluids.fell.get(key) || 0;
        if (fell) { const m = fell / LIQ_FULL / dt * R.fall; push += m * R.fallSpeed * -q.t.y * R.radius; hold += m * R.radius * R.radius; continue; }
        if (fluids.streams.has(key)) continue;   // falling water that is finite: only what really comes down counts
        const full = Math.min(1, liqAmount(cellLiquid(world.cell(q.x, q.y, q.z))) / LIQ_FULL); if (!full) continue;
        current.at(q.p.x, q.p.y, q.p.z, V); const s = Math.hypot(V.x, V.z); if (s) { const f = lee(n, wheels, { x: V.x / s, z: V.z / s }); V.x *= f; V.z *= f; } if (own) { V.x -= own.x; V.y -= own.y; V.z -= own.z; }
        push += R.river * full * (V.x * q.t.x + V.y * q.t.y + V.z * q.t.z) * R.radius; hold += R.river * full * R.radius * R.radius;
      }
      return [push, hold];
    }

    // ---- hand cranks: whoever took hold of one turns it until they let go or walk away
    const hands = new Map();   // node id -> {s, way}
    sessions.on('crank', (s, m) => {
      for (const [id, h] of hands) if (h.s === s) hands.delete(id); if (!m.on) return; let id = 'w' + [m.x, m.y, m.z];
      if (m.e) { if (!bodies.bodies.has(m.e)) return; const sh = matter.grids.shift(m.e); id = 'g' + m.e + ':' + [m.x - (sh & 255), m.y - (sh >> 8 & 255), m.z - (sh >> 16 & 255)]; }
      hands.set(id, { s, way: m.back ? -1 : 1 });
    });
    events.on('leave', s => { for (const [id, h] of hands) if (h.s === s) hands.delete(id); });
    /** who does not hold on any more */
    function letGo(all) { for (const [id, h] of hands) { const n = all.get(id), p = sessions.pos(h.s); if (n?.kind === 'crank' && p && Math.hypot(p.x - n.at.x, p.y + 1 - n.at.y, p.z - n.at.z) <= R.crank.reach) continue; hands.delete(id); h.s.send('crank_off', {}); } }

    function snap(n) {
      for (const s of sessions) { const p = sessions.pos(s); if (Math.hypot(p.x - n.at.x, p.y - n.at.y, p.z - n.at.z) < 12) s.say('These parts turned against each other: the last one broke'); }
      if (n.e === undefined) world.set(n.x, n.y, n.z, 0); else { const map = new Map(n.cells); map.delete(n.k); bodies.setCells(n.e, map); }
    }

    function step(dt) {
      if (!placed.size && !matter.grids.size) { if (speeds.size) speeds.clear(); return; }
      const all = nodes(), wheels = [...all.values()].filter(n => n.kind === 'wheel'), done = new Set(), gens = new Map(), next = new Map(), near = (n, d) => beside(all, n, d); let watch = null; if (hands.size) letGo(all); before?.(all);
      for (const n0 of all.values()) {
        if (n0.kind === 'generator' || done.has(n0)) continue;
        // everything that turns together (shared/world/rotors.js), each with its own gear ratio r. The sums are seen from the first: a torque there counts r times, a mass or a brake r x r
        const { list, clash } = network(n0, near), ends = new Map(); let stuck = false, mass = 0, push = 0, hold = R.friction, p0 = 0, top = 0, limit = R.topSpeed; for (const n of list) done.add(n);
        for (const n of list) {
          const by = drives.get(n.kind)?.(n), m = (R.mass[n.kind] || .1) + (by?.mass || 0), r = Math.abs(n.r); mass += m * r * r; p0 += m * n.r * (speeds.get(n.id) || 0); top = Math.max(top, r);
          for (const d of TOUCH) { const a = axleAt(n.kind, n.axis, d), g = a && near(n, d); if (g?.kind === 'generator') ends.set(g.id, Math.abs(ends.get(g.id) || 0) > r ? ends.get(g.id) : n.r * a.s); }
          if (by) { push += by.push * n.r; hold += by.hold * r * r; limit = Math.min(limit, by.limit / r); if (by.stuck) stuck = true; continue; }
          if (n.kind === 'crank') { const h = hands.get(n.id); if (h) { push += R.crank.speed * R.crank.strength * h.way * (n.axis > 2 ? 1 : -1) * n.r; hold += R.crank.strength * r * r; } continue; }   // clockwise for whoever stands in front of it
          if (n.kind !== 'wheel') continue;
          const cells = ring(n); if (!cells) { stuck = true; continue; } watch ||= new Map(); for (const q of cells) watch.set(cellKey(q.x, q.y, q.z), 0);
          const [p, h] = water(n, cells, wheels, dt); push += p * n.r; hold += h * r * r; limit = Math.min(limit, R.maxSpeed / r);
        }
        for (const r of ends.values()) hold += R.load * r * r; limit = Math.min(limit, R.topSpeed / top);
        let w = p0 / mass; if (clash && (Math.abs(push) > .05 || Math.abs(w) > .05)) { snap(culprit([...all.values()].filter(n => list.includes(n)), near)); stuck = true; }   // cogs that turn against each other: the last one breaks
        w = stuck || clash ? 0 : (w * mass + push * dt) / (mass + hold * dt); w = Math.max(-limit, Math.min(limit, w)); if (Math.abs(w) * top < .04 && Math.abs(push) < .05) w = 0;
        for (const n of list) next.set(n.id, w * n.r); for (const [id, r] of ends) if (Math.abs(w * r) > Math.abs(gens.get(id) || 0)) gens.set(id, w * r);
      }
      fluids.fell = watch || new Map();   // the cells where the automaton counts what falls until the next step
      for (const n of all.values()) if (n.kind === 'generator') { if (n.e !== undefined && !bodies.bodies.has(n.e)) continue; const w = gens.get(n.id) || 0; next.set(n.id, w); if (Math.abs(w) >= R.minSpeed && (fed.get(n.id) || 0) <= now) { fed.set(n.id, now + R.every); shock.feed(n.e === undefined ? { x: n.x, y: n.y, z: n.z } : { e: n.e, k: n.k }, reach(w)); } }
      for (const id of fed.keys()) if (!all.has(id)) fed.delete(id);
      for (const [id, w] of next) {
        const n = all.get(id), old = shown.get(id) || 0, v = Math.abs(w - old) < (Math.abs(w) < .4 ? .06 : .13) && (w !== 0 || !old) ? old : w; if (v) shown.set(id, v); else shown.delete(id);   // small changes are not worth sending
        const q = toSpin(v); if (n.e === undefined) spin.set(n.x, n.y, n.z, q); else if (matter.grids.block(n.e, n.k) && (matter.grids.get(n.e, 'spin', n.k)?.v || 0) !== q) matter.grids.set(n.e, 'spin', n.k, q ? { v: q, m: q } : null);
      }
      for (const id of shown.keys()) if (!all.has(id)) shown.delete(id); speeds.clear(); for (const [id, w] of next) if (w) speeds.set(id, w);
    }
    const fed = new Map(), shown = new Map(), reach = w => Math.min(R.maxReach, Math.round(Math.abs(w) * R.reach));
    return {
      placed, reach, drives, set before(f) { before = f; }, turned, /** rad/s of a rotor in the world / on a machine */ speed: (x, y, z) => speeds.get('w' + [x, y, z]) || 0,
      speedOn: (e, k) => { const s = matter.grids.shift(e); return speeds.get('g' + e + ':' + [kx(k) - (s & 255), ky(k) - (s >> 8 & 255), kz(k) - (s >> 16 & 255)]) || 0; },
      update(dt) { now += dt; if ((acc += dt) < R.step - 1e-6) return; const t = acc; acc = 0; step(t); },
    };
  },
};
export default { systems: [rotation] };
