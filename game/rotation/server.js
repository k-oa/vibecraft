// Rotation (server). See module.js. Every rules.rotation.step seconds: lines of rotors are put together, the water turns them, generators feed the metal beside them.
import { cellKey, cellFromKey, cellLiquid, cellState, liqAmount, LIQ_FULL, COL } from '../../shared/world/coords.js';
import { kx, ky, kz, key, qrot } from '../physics/cells.js';
import { AXLE, RING, toSpin } from './shared.js';
const F = Math.floor;

const rotation = {
  name: 'rotation', order: 55.55, deps: ['world', 'registry', 'liquids', 'rules', 'events', 'cellStates', 'current', 'system:fluids', 'system:matter', 'system:physicsWorld', 'system:shock'],
  create({ world, registry, rules, events, cellStates, current, 'system:fluids': fluids, 'system:matter': matter, 'system:physicsWorld': bodies, 'system:shock': shock }) {
    const R = rules.rotation, spin = cellStates.layer('spin'), kind = []; for (const d of registry.defs) if (d) kind[d.id] = d.rotor || null;
    // ---- where they are. World: cell keys; found again when a column comes back (they only exist as edits)
    const placed = new Set(), c3 = [0, 0, 0];
    events.on('blockChanged', (x, y, z, id, old) => { if (kind[id]) placed.add(cellKey(x, y, z)); else if (kind[old]) { placed.delete(cellKey(x, y, z)); spin.set(x, y, z, 0); } });
    events.on('columnLoaded', col => { for (const i of col.changed) { const x = col.cx * COL + (i & 15), y = i >> 8, z = col.cz * COL + (i >> 4 & 15); if (kind[world.id(x, y, z)]) placed.add(cellKey(x, y, z)); } });
    events.on('columnUnloading', col => { for (const k of placed) { cellFromKey(k, c3); if (F(c3[0] / COL) === col.cx && F(c3[2] / COL) === col.cz) placed.delete(k); } });
    const seenCells = new WeakMap();   // a machine's cell map -> its rotors
    const onMachine = cells => { let l = seenCells.get(cells); if (!l) { l = []; for (const [k, b] of cells) if (kind[b.id]) l.push(k); seenCells.set(cells, l); } return l; };

    const speeds = new Map(); let acc = 0, now = 0;   // node id -> rad/s
    /** all rotors: id -> {id, kind, axis, x, y, z (own lattice), e, k, at (middle in the world), body} */
    function nodes() {
      const out = new Map();
      for (const k of placed) { cellFromKey(k, c3); const [x, y, z] = c3, v = world.cell(x, y, z), t = kind[v & 4095]; if (!t) { placed.delete(k); continue; } out.set('w' + x + ',' + y + ',' + z, { id: 'w' + x + ',' + y + ',' + z, kind: t, axis: cellState(v) % 3, x, y, z, pre: 'w', at: { x: x + .5, y: y + .5, z: z + .5 } }); }
      if (matter.grids.size) for (const [e, cells] of matter.grids.bodies()) {
        const l = onMachine(cells); if (!l.length) continue; const sh = matter.grids.shift(e), b = bodies.bodies.get(e), pre = 'g' + e + ':';   // ids count from where the machine's origin was at first
        for (const k of l) { const q = cells.get(k), x = kx(k), y = ky(k), z = kz(k), id = pre + [x - (sh & 255), y - (sh >> 8 & 255), z - (sh >> 16 & 255)]; out.set(id, { id, kind: kind[q.id], axis: q.state % 3, x, y, z, e, k, pre, sh, at: bodies.cellWorld(b, k, { x: 0, y: 0, z: 0 }), body: b, cells }); }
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
        const fell = fluids.fell.get(cellKey(q.x, q.y, q.z)) || 0;
        if (fell) { const m = fell / LIQ_FULL / dt * R.fall; push += m * R.fallSpeed * -q.t.y * R.radius; hold += m * R.radius * R.radius; continue; }
        const full = Math.min(1, liqAmount(cellLiquid(world.cell(q.x, q.y, q.z))) / LIQ_FULL); if (!full) continue;
        current.at(q.p.x, q.p.y, q.p.z, V); const s = Math.hypot(V.x, V.z); if (s) { const f = lee(n, wheels, { x: V.x / s, z: V.z / s }); V.x *= f; V.z *= f; } if (own) { V.x -= own.x; V.y -= own.y; V.z -= own.z; }
        push += R.river * full * (V.x * q.t.x + V.y * q.t.y + V.z * q.t.z) * R.radius; hold += R.river * full * R.radius * R.radius;
      }
      return [push, hold];
    }

    function step(dt) {
      if (!placed.size && !matter.grids.size) { if (speeds.size) speeds.clear(); return; }
      const all = nodes(), wheels = [...all.values()].filter(n => n.kind === 'wheel'), done = new Set(), gens = new Map(), next = new Map(); let watch = null;
      for (const n0 of all.values()) {
        if (n0.kind === 'generator' || done.has(n0.id)) continue;
        // the line along the axle, and the generators at its two ends
        const line = [n0], ends = [], a = AXLE[n0.axis].a; done.add(n0.id);
        for (const s of [1, -1]) for (let n = n0; ;) { const o = beside(all, n, a.map(v => v * s)); if (!o) break; if (o.kind === 'generator') { ends.push(o); break; } if (o.axis !== n0.axis) break; line.push(o); done.add(o.id); n = o; }
        let w = line.reduce((t, n) => t + (speeds.get(n.id) || 0) * (n.kind === 'wheel' ? 1 : .02), 0) / line.reduce((t, n) => t + (n.kind === 'wheel' ? 1 : .02), 0), mass = 0, push = 0, hold = R.friction + ends.length * R.load, stuck = false;
        for (const n of line) {
          mass += n.kind === 'wheel' ? R.wheelMass : R.shaftMass; if (n.kind !== 'wheel') continue;
          const cells = ring(n); if (!cells) { stuck = true; continue; } watch ||= new Map(); for (const q of cells) watch.set(cellKey(q.x, q.y, q.z), 0);
          const [p, h] = water(n, cells, wheels, dt); push += p; hold += h;
        }
        w = stuck ? 0 : (w * mass + push * dt) / (mass + hold * dt); w = Math.max(-R.maxSpeed, Math.min(R.maxSpeed, w)); if (Math.abs(w) < .04 && Math.abs(push) < .05) w = 0;
        for (const n of line) next.set(n.id, w); for (const g of ends) if (Math.abs(w) > Math.abs(gens.get(g.id) || 0)) gens.set(g.id, w);
      }
      fluids.fell = watch || new Map();   // the cells where the automaton counts what falls until the next step
      for (const n of all.values()) if (n.kind === 'generator') { const w = gens.get(n.id) || 0; next.set(n.id, w); if (Math.abs(w) >= R.minSpeed && (fed.get(n.id) || 0) <= now) { fed.set(n.id, now + R.every); shock.feed(n.e === undefined ? { x: n.x, y: n.y, z: n.z } : { e: n.e, k: n.k }, reach(w)); } }
      for (const id of fed.keys()) if (!all.has(id)) fed.delete(id);
      for (const [id, w] of next) {
        const n = all.get(id), old = shown.get(id) || 0, v = Math.abs(w - old) < .13 && (w !== 0 || !old) ? old : w; if (v) shown.set(id, v); else shown.delete(id);   // small changes are not worth sending
        const q = toSpin(v); if (n.e === undefined) spin.set(n.x, n.y, n.z, q); else if ((matter.grids.get(n.e, 'spin', n.k)?.v || 0) !== q) matter.grids.set(n.e, 'spin', n.k, q ? { v: q, m: q } : null);
      }
      for (const id of shown.keys()) if (!all.has(id)) shown.delete(id); speeds.clear(); for (const [id, w] of next) if (w) speeds.set(id, w);
    }
    const fed = new Map(), shown = new Map(), reach = w => Math.min(R.maxReach, Math.round(Math.abs(w) * R.reach));
    return {
      placed, reach, /** rad/s of a rotor in the world / on a machine */ speed: (x, y, z) => speeds.get('w' + [x, y, z]) || 0,
      speedOn: (e, k) => { const s = matter.grids.shift(e); return speeds.get('g' + e + ':' + [kx(k) - (s & 255), ky(k) - (s >> 8 & 255), kz(k) - (s >> 16 & 255)]) || 0; },
      update(dt) { now += dt; if ((acc += dt) < R.step - 1e-6) return; const t = acc; acc = 0; step(t); },
    };
  },
};
export default { systems: [rotation] };
