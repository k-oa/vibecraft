// Pistons (server). See module.js. A move: plan() finds out what goes along (null = it cannot), start() empties the old cells and reserves the new ones, a few ticks
// of pushing, finish() puts the blocks down.
import { cellId, cellState, cellKey } from '../../shared/world/coords.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';
import { DIR, boxesOf, shove } from './shared.js';
const FREE = 0, BREAK = 1, MOVE = 2, NEVER = 3, F = Math.floor;

const piston = {
  name: 'piston', order: 51, deps: ['world', 'registry', 'shapes', 'rules', 'events', 'ecs', 'sessions', 'cellStates', 'physics', 'system:shock', 'system:physicsWorld', 'system:structure'],
  create({ world, registry, shapes, rules, events, ecs, sessions, cellStates, physics, 'system:physicsWorld': bodies }) {
    const c = ecs.c, R = rules.piston, live = cellStates.layer('charge'), HEAD = registry.id('piston_head'), MOVING = registry.id('moving_block'), moves = new Set(), awake = new Map(), torn = [];
    const isPiston = id => registry.shape[id] === SHAPE.PISTON, sticky = id => !!registry.def(id).sticky_head, step = (q, d, n = 1) => [q[0] + d[0] * n, q[1] + d[1] * n, q[2] + d[2] * n], keyOf = q => cellKey(q[0], q[1], q[2]);
    const wake = (x, y, z) => awake.set(cellKey(x, y, z), [x, y, z]);
    live.onChange((x, y, z) => { if (isPiston(world.id(x, y, z))) wake(x, y, z); });
    events.on('blockChanged', (x, y, z, id, old) => { if (isPiston(id)) wake(x, y, z); if (isPiston(old) && !isPiston(id) || old === HEAD && id !== HEAD) torn.push([x, y, z]); });

    // ---- what goes along (Minecraft's rules)
    function kind(q, v) {
      const id = cellId(v), def = registry.def(id); if (!id) return FREE;
      if (def.push === 'never' || q[1] <= rules.bedrockY || isPiston(id) && cellState(v) & 8) return NEVER;
      return !registry.collision[id] || registry.shape[id] === SHAPE.LAYER || def.props.brittle && def.props.weak ? BREAK : MOVE;
    }
    /** the blocks that move when the one at `from` goes in direction d: {blocks: [[x, y, z, id, state]], broke: [[x, y, z]]}, or null. free = a cell that is being cleared */
    function plan(from, d, base, free = null) {
      const seen = new Map(), blocks = [], broke = new Map(), fk = free && keyOf(free), bk = keyOf(base);
      const add = q => { const k = keyOf(q); if (seen.has(k)) return true; if (blocks.length >= R.limit) return false; const v = world.cell(...q); seen.set(k, 1); blocks.push([...q, cellId(v), cellState(v)]); return true; };
      if (!add(from)) return null;
      for (let i = 0; i < blocks.length; i++) {
        const q = blocks[i], to = step(q, d), k = keyOf(to); if (to[1] < 0 || to[1] >= world.H || !world.isLoaded(to[0], to[2]) || k === bk) return null;
        if (!seen.has(k) && k !== fk) { const w = kind(to, world.cell(...to)); if (w === NEVER) return null; if (w === BREAK) broke.set(k, to); if (w === MOVE && !add(to)) return null; }
        if (registry.def(q[3]).glue) for (const n of DIR) { const o = step(q, n), ok = keyOf(o); if (ok === bk || ok === fk || seen.has(ok) || !world.isLoaded(o[0], o[2])) continue; if (kind(o, world.cell(...o)) === MOVE && !add(o)) return null; }
      }
      return { blocks, broke: [...broke.values()] };
    }

    // ---- moving
    function start(base, f, out, stick, moved, broke) {
      const face = DIR[f], d = out ? face : face.map(v => -v), head = step(base, face), headFrom = out ? base : head, taken = new Set([keyOf(head)]), fling = moved.some(b => registry.bounce[b[3]] > .85);
      const states = moved.map(b => cellStates.at(b[0], b[1], b[2])); for (const b of moved) taken.add(keyOf(step(b, d)));
      const from = moved.map(b => [b[0], b[1], b[2]]);
      for (const q of [head, ...moved.map(b => step(b, d))]) world.set(...q, MOVING);
      for (const q of from) if (!taken.has(keyOf(q))) world.set(...q, 0);
      const boxes = boxesOf([[...headFrom, HEAD, f | (stick ? 8 : 0)], ...moved], registry, shapes);
      const m = { base, f, d, out, stick, head, moved, states, boxes, t: 0, push: bodies.pusher(boxes), keys: taken, stuck: [], fling }; moves.add(m); m.keys.add(keyOf(base));
      for (const e of c.stuck.keys()) { const p = c.pos.get(e); if (p && !c.riding.has(e) && from.some(q => p.x > q[0] - .1 && p.x < q[0] + 1.1 && p.y > q[1] - .1 && p.y < q[1] + 1.1 && p.z > q[2] - .1 && p.z < q[2] + 1.1)) m.stuck.push(e); }   // arrows go with the block they stick in
      sessions.broadcast('piston', { x: base[0], y: base[1], z: base[2], f, out, sticky: stick, fling, t: R.ticks / 20, xyz: Int32Array.from(from.flat()), cells: Uint32Array.from(moved, b => b[3] | b[4] << 12), broke: Int32Array.from(broke.flat()) });
      events.emit('piston', ...base, out);
    }
    function finish(m) {
      moves.delete(m); m.push.free(m.d, m.fling ? R.fling : R.carry, m.fling); const { base, f, d, moved, head } = m, here = world.cell(...base), there = isPiston(cellId(here)) && (cellState(here) & 7) === f, put = (q, id, st) => { if (world.id(...q) === MOVING) world.set(...q, id, st); };
      moved.forEach((b, i) => { const q = step(b, d); put(q, b[3], b[4]); if (m.states[i].length) events.emit('settled', ...q, m.states[i]); });
      if (m.out) put(head, there ? HEAD : 0, there ? f | (m.stick ? 8 : 0) : 0); else { put(head, 0, 0); if (there) world.set(...base, cellId(here), f); }
      for (const e of m.stuck) { const p = c.pos.get(e); if (p) { p.x += d[0]; p.y += d[1]; p.z += d[2]; } }
      wake(...base);
    }
    const min = [0, 0, 0], max = [0, 0, 0], AX = ['x', 'y', 'z'];
    /** everything in the way goes along: animals, goblins, dropped things (rolling things and machines are pushed by the physics, players by their own client) */
    function shoveAll(m, k) {
      const a = m.d[0] ? 0 : m.d[1] ? 1 : 2;
      for (const [e, t] of c.matter) {
        const p = c.pos.get(e), v = c.vel.get(e); if (!p || c.owner.has(e) || c.rigid.has(e) || c.anchor.has(e) || c.stuck.has(e) || Math.abs(p.x - m.base[0]) > 16 || Math.abs(p.z - m.base[2]) > 16) continue;
        const w = Math.max(.06, t.w), y = p.y + (t.y0 || 0), h = Math.max(.12, t.h); min[0] = p.x - w; min[1] = y; min[2] = p.z - w; max[0] = p.x + w; max[1] = y + h; max[2] = p.z + w;
        const s = shove(m.boxes, m.d, k, min, max); if (!s.by) continue; p[AX[a]] += physics.sweep(min, max, a, m.d[a] * (s.by + .002)); if (v) { const go = s.fling ? R.fling : a === 1 && m.d[1] > 0 ? 0 : R.carry; if (v[AX[a]] * m.d[a] < go) v[AX[a]] = m.d[a] * go; }
      }
    }
    // what stands on moving blocks does not fall through them
    { const others = physics.extraBoxes; physics.extraBoxes = (lo, hi) => { const l = others ? others(lo, hi) : []; for (const m of moves) { const k = Math.min(1, m.t / R.ticks), d = m.d; for (const b of m.boxes) { const q = [b[0] + d[0] * k, b[1] + d[1] * k, b[2] + d[2] * k, b[3] + d[0] * k, b[4] + d[1] * k, b[5] + d[2] * k]; if (q[0] < hi[0] && q[3] > lo[0] && q[1] < hi[1] && q[4] > lo[1] && q[2] < hi[2] && q[5] > lo[2]) l.push(q); } } return l; }; }
    // a column that unloads takes finished work with it
    events.on('columnUnloading', col => { for (const m of [...moves]) if ([m.base, m.head, ...m.moved].some(q => F(q[0] / 16) === col.cx && F(q[2] / 16) === col.cz)) finish(m); });

    /** in or out? */
    function decide(q) {
      const v = world.cell(...q), id = cellId(v); if (!isPiston(id) || !world.isLoaded(q[0], q[2])) return; const st = cellState(v), f = (st & 7) % 6, face = DIR[f], on = live.has(...q), stick = sticky(id), head = step(q, face);
      for (const m of moves) if (m.keys.has(keyOf(q))) return wake(...q);                                     // busy, or being pushed itself: later
      if (on && !(st & 8)) {
        const w = head[1] < 0 || head[1] >= world.H || !world.isLoaded(head[0], head[2]) ? NEVER : kind(head, world.cell(...head)), p = w === MOVE ? plan(head, face, q) : w === NEVER ? null : { blocks: [], broke: w === BREAK ? [head] : [] };
        if (!p) return wake(...q);                                                                            // something is in the way: it tries again while it is live
        world.set(...q, id, f | 8); start(q, f, true, stick, p.blocks, p.broke);
      } else if (!on && st & 8) {
        if (world.id(...head) !== HEAD) return world.set(...q, id, f);
        const from = step(q, face, 2), w = stick && kind(from, world.cell(...from)) === MOVE && plan(from, face.map(v => -v), q, head); start(q, f, false, stick, w ? w.blocks : [], w ? w.broke : []);
      }
    }
    /** a head without its piston, or a piston that is out and lost its head, is broken */
    function mend(q) {
      for (const n of [[0, 0, 0], ...DIR]) {
        const o = step(q, n), v = world.cell(...o), id = cellId(v), st = cellState(v), f = (st & 7) % 6; if ([...moves].some(m => m.keys.has(keyOf(o)))) continue;
        if (id === HEAD) { const b = world.cell(...step(o, DIR[f], -1)); if (!isPiston(cellId(b)) || cellState(b) !== (f | 8)) world.set(...o, 0); }
        else if (isPiston(id) && st & 8 && ![HEAD, MOVING].includes(world.id(...step(o, DIR[f])))) world.set(...o, 0);
      }
    }
    return {
      plan, moves,
      update() {
        for (const m of [...moves]) { if (m.t >= R.ticks) { shoveAll(m, 1); finish(m); } else { m.t++; const k = m.t / R.ticks; m.push.to(m.d[0] * k, m.d[1] * k, m.d[2] * k); shoveAll(m, k); } }
        for (const q of torn.splice(0)) mend(q);
        if (awake.size) { const l = [...awake.values()]; awake.clear(); for (const q of l) decide(q); }
      },
    };
  },
};
export default { systems: [piston] };
