// Pistons (server). See module.js. A move: plan() finds out what goes along (null = it cannot), start() empties the old cells and reserves the new ones, a few ticks
// of pushing, finish() puts the blocks down.
import { cellId, cellState, cellKey } from '../../shared/world/coords.js';
import { key, kx, ky, kz, qrot } from '../physics/cells.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';
import { DIR, boxesOf, shove } from './shared.js';
const FREE = 0, BREAK = 1, MOVE = 2, NEVER = 3, F = Math.floor;

const piston = {
  name: 'piston', order: 51, deps: ['world', 'registry', 'shapes', 'rules', 'events', 'ecs', 'sessions', 'cellStates', 'physics', 'system:shock', 'system:physicsWorld', 'system:structure'],
  create({ world, registry, shapes, rules, events, ecs, sessions, cellStates, physics, 'system:physicsWorld': bodies }) {
    const c = ecs.c, R = rules.piston, live = cellStates.layer('charge'), weak = cellStates.layer('weak'), HEAD = registry.id('piston_head'), MOVING = registry.id('moving_block'), moves = new Set(), awake = new Map(), torn = [];
    const isPiston = id => registry.shape[id] === SHAPE.PISTON, sticky = id => !!registry.def(id).sticky_head, step = (q, d, n = 1) => [q[0] + d[0] * n, q[1] + d[1] * n, q[2] + d[2] * n], keyOf = q => cellKey(q[0], q[1], q[2]);
    const wake = (x, y, z) => awake.set(cellKey(x, y, z), [x, y, z]);
    for (const l of [live, weak]) l.onChange((x, y, z) => { if (isPiston(world.id(x, y, z))) wake(x, y, z); });   // a lever does as well as a generator (vanilla/switches)
    events.on('blockChanged', (x, y, z, id, old) => { if (isPiston(id)) wake(x, y, z); if (isPiston(old) && !isPiston(id) || old === HEAD && id !== HEAD) torn.push([x, y, z]); });

    // ---- what goes along (Minecraft's rules)
    function kind(q, v) {
      const id = cellId(v), def = registry.def(id); if (!id) return FREE;
      if (def.push === 'never' || q[1] <= rules.bedrockY || isPiston(id) && cellState(v) & 8) return NEVER;
      return !registry.collision[id] || registry.shape[id] === SHAPE.LAYER || def.props.brittle && def.props.weak ? BREAK : MOVE;
    }
    const inWorld = { cell: q => world.cell(...q), open: q => q[1] >= 0 && q[1] < world.H && world.isLoaded(q[0], q[2]), kind };
    /** the blocks that move when the one at `from` goes in direction d: {blocks: [[x, y, z, id, state]], broke: [[x, y, z]]}, or null. free = a cell that is being cleared. at = the
     *  world, or the inside of a machine: {cell(q), open(q), kind(q, cell)} */
    function plan(from, d, base, free = null, at = inWorld) {
      const seen = new Map(), blocks = [], broke = new Map(), fk = free && keyOf(free), bk = keyOf(base);
      const add = q => { const k = keyOf(q); if (seen.has(k)) return true; if (blocks.length >= R.limit) return false; const v = at.cell(q); seen.set(k, 1); blocks.push([...q, cellId(v), cellState(v)]); return true; };
      if (!add(from)) return null;
      for (let i = 0; i < blocks.length; i++) {
        const q = blocks[i], to = step(q, d), k = keyOf(to); if (!at.open(to) || k === bk) return null;
        if (!seen.has(k) && k !== fk) { const w = at.kind(to, at.cell(to)); if (w === NEVER) return null; if (w === BREAK) broke.set(k, to); if (w === MOVE && !add(to)) return null; }
        if (registry.def(q[3]).glue) for (const n of DIR) { const o = step(q, n), ok = keyOf(o); if (ok === bk || ok === fk || seen.has(ok) || !at.open(o)) continue; if (at.kind(o, at.cell(o)) === MOVE && !add(o)) return null; }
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
      const v = world.cell(...q), id = cellId(v); if (!isPiston(id) || !world.isLoaded(q[0], q[2])) return; const st = cellState(v), f = (st & 7) % 6, face = DIR[f], on = live.has(...q) || weak.has(...q), stick = sticky(id), head = step(q, face);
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

    // ---- pistons that are part of a machine: the same plan, in the machine's own cells. The blocks change place at once and slide there on a rail (physicsWorld.slideCells),
    // so that what they press against presses back. Nothing of the world outside is taken along: it is pushed, or it pushes the machine away
    const crews = new Map(); let ids = 0;   // machine -> {rev, shift, pistons: [cell keys], acts: [a push that is going on], tired: Map(cell key -> tick to try again)}
    ecs.onRemove('grid', e => crews.delete(e));
    const pt = k => [kx(k), ky(k), kz(k)], kq = q => key(q[0], q[1], q[2]), axes = b => d => qrot(b.body.rotation(), { x: d[0], y: d[1], z: d[2] }); let now = 0;
    const speedOf = (b, D) => { const v = b.body.linvel(); return v.x * D.x + v.y * D.y + v.z * D.z; };
    function crew(e, b) {
      let w = crews.get(e); if (w && w.rev === b.rev) return w; if (!w) crews.set(e, w = { acts: [], tired: new Map(), shift: bodies.grids.shift(e) }); w.rev = b.rev;
      const d = bodies.grids.shift(e) - w.shift; w.shift += d; if (d) { w.tired.clear(); for (const a of w.acts) { a.k += d; a.head += d; } }
      w.pistons = [...b.cells].filter(([, q]) => isPiston(q.id)).map(([k]) => k);
      // heads whose piston is gone
      const lost = [...b.cells].filter(([k, q]) => { if (q.id !== HEAD) return false; const f = (q.state & 7) % 6, o = step(pt(k), DIR[f], -1), p = o.every(v => v >= 0) && b.cells.get(kq(o)); return !p || !isPiston(p.id) || p.state !== (f | 8); }).map(([k]) => k);
      if (lost.length) { const map = new Map(b.cells); for (const k of lost) map.delete(k); bodies.setCells(e, map); if (!b.body || !c.grid.has(e)) return null; w.rev = b.rev; }
      return w;
    }
    /** one piston of a machine begins to move: changes `map`. -> what it does, null (it cannot), or {grow} (it needs room below the machine's origin) */
    function begin(b, map, k, busy) {
      const blk = map.get(k), f = (blk.state & 7) % 6, face = DIR[f], q = pt(k), head = step(q, face), out = !(blk.state & 8), stick = sticky(blk.id), d = out ? face : face.map(v => -v);
      const inside = { cell: o => { const g = o.every(v => v >= 0 && v < 256) && map.get(kq(o)); return g ? g.id | g.state << 12 : 0; }, open: o => o.every(v => v > -2 && v < 256), kind: (o, v) => { if (o.every(n => n >= 0) && busy.has(kq(o))) return NEVER; return cellId(v) === HEAD ? NEVER : kind([0, 1e6, 0], v); } };
      let p = { blocks: [], broke: [] };
      if (out) { if (!inside.open(head)) return null; const w = inside.kind(head, inside.cell(head)); if (w === NEVER) return null; if (w === BREAK) p.broke.push(head); if (w === MOVE && !(p = plan(head, face, q, null, inside))) return null; }
      else if (stick) { const from = step(q, face, 2); if (inside.open(from) && inside.kind(from, inside.cell(from)) === MOVE) p = plan(from, d, q, head, inside) || p; }
      const ends = [out ? head : q, ...p.blocks.map(o => step(o, d))], lack = [0, 1, 2].map(i => ends.some(o => o[i] < 0) ? 1 : 0); if (lack.some(Boolean)) return { grow: lack };
      const from = p.blocks.map(kq), hk = kq(head), ghost = out ? [] : [hk, HEAD | (map.get(hk)?.id === HEAD ? map.get(hk).state : f) << 12];
      for (const o of p.broke) map.delete(kq(o)); if (!out) map.delete(hk); for (const o of from) map.delete(o);
      for (const o of p.blocks) map.set(kq(step(o, d)), { id: o[3], state: o[4] });
      if (out) { map.set(hk, { id: HEAD, state: f | (stick ? 8 : 0) }); map.set(k, { id: blk.id, state: f | 8 }); }
      return { id: ++ids, k, head: hk, d, out, ghost, face: DIR.indexOf(DIR.find(n => n.every((v, i) => v === d[i]))), t: 0, fling: p.blocks.some(o => registry.bounce[o[3]] > .85), move: { from, extra: out ? [hk] : [], dir: d }, peak: 0, slide: null };
    }
    /** after a push the machine keeps only a little of the speed it got from it (a slime block on the head sends it flying) */
    function steady(b, a, D = axes(b)(a.d)) {
      const v0 = a.v0, fall = -rules.physics.gravity * D.y * a.t / 20, lo = v0 + Math.min(0, fall) - R.carry, hi = v0 + Math.max(0, fall) + R.carry, v = speedOf(b, D), dv = (a.fling && a.peak > 4 ? v0 - R.fling : Math.max(lo, Math.min(hi, v))) - v; if (!dv) return;
      for (const q of [b.body, ...b.wheels.map(o => o.body), ...b.slides.map(o => o.body)]) { const u = q.linvel(); q.setLinvel({ x: u.x + D.x * dv, y: u.y + D.y * dv, z: u.z + D.z * dv }, true); }
    }
    /** pistons that work at the same time end together: legs that let go one after the other would tip the machine */
    function endActs(e, b, w) { const map = new Map(b.cells), k = w.acts[0].k; for (const a of w.acts) endAct(b, w, a, map); w.acts = []; bodies.setCells(e, map, k); tell(e, b, w); }
    function endAct(b, w, a, map) {
      const s = a.slide?.body ? a.slide : null, D = axes(b)(a.d), base = map.get(a.k);
      if (a.out && s && s.p < .75) {   // it did not get there: back to where it was, and another try in a while
        const back = [...s.keys].filter(k => k !== a.head), dk = a.d[0] + a.d[1] * 256 + a.d[2] * 65536, blocks = back.map(k => [k - dk, map.get(k)]); for (const k of [...back, a.head]) map.delete(k); for (const [k, q] of blocks) map.set(k, q); if (base) map.set(a.k, { id: base.id, state: base.state & 7 }); w.tired.set(a.k, now + 12);
      } else if (!a.out && base && isPiston(base.id)) map.set(a.k, { id: base.id, state: base.state & 7 });
      if (s) {
        // what is left of the push: things keep a little of it, or fly when slime did it; and the machine itself, when it pushed itself off something
        bodies.release(s.met, D, a.fling ? R.fling : R.carry, a.fling, a.v0); steady(b, a, D);
        bodies.endSlide(b, s);
      }
    }
    function tell(e, b, w) { if (w.acts.length) c.gridMoves.set(e, { list: w.acts.map(a => ({ id: a.id, dir: a.face, keys: Uint32Array.from(a.slide?.body ? a.slide.keys : []), ghost: Uint32Array.from(a.ghost), p: a.slide?.body ? Math.max(0, a.slide.p) : Math.min(1, a.t / R.ticks), t: R.ticks / 20, out: a.out, fling: a.fling })) }); else if (c.gridMoves.has(e)) c.gridMoves.delete(e); }
    /** animals and dropped things in the way of a slide */
    function shoveAside(b, a) {
      const s = a.slide, D = axes(b)(a.d), v = [D.x, D.y, D.z], i = v.map(Math.abs).indexOf(Math.max(...v.map(Math.abs))), way = [0, 0, 0]; way[i] = Math.sign(v[i]); const t = b.body.translation();
      for (const [e, m] of c.matter) {
        const p = c.pos.get(e), u = c.vel.get(e); if (!p || c.owner.has(e) || c.rigid.has(e) || c.anchor.has(e) || c.stuck.has(e) || c.grid.has(e) || Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) > b.r * 2 + 3) continue;
        const r = Math.max(.06, m.w), y = p.y + (m.y0 || 0), h = Math.max(.12, m.h); min[0] = p.x - r; min[1] = y; min[2] = p.z - r; max[0] = p.x + r; max[1] = y + h; max[2] = p.z + r;
        const g = shove(physics.extraBoxes(min, max).filter(o => o[6] === s).map(o => [...o.slice(0, 6), a.fling ? 1 : 0]), way, 0, min, max); if (!g.by) continue;
        p[AX[i]] += physics.sweep(min, max, i, way[i] * (g.by + .002)); if (u) { const go = g.fling ? R.fling : i === 1 && way[1] > 0 ? 0 : R.carry; if (u[AX[i]] * way[i] < go) u[AX[i]] = way[i] * go; }
      }
    }
    const push = (b, a) => { const s = a.slide?.body ? a.slide : null; if (s) bodies.drive(b, s, Math.min(1 / R.ticks, 1 - s.p) * 20); };   // always the same speed, and stopping exactly at the end: what was held up does not catch up with a jerk
    /** after the physics of this tick: how far did they get? */
    function after() {
      for (const [e, w] of [...crews]) {
        const b = bodies.bodies.get(e); if (!b || !w.acts.length || !crew(e, b)) continue;
        let done = true; for (const a of w.acts) {
          a.t++; const s = a.slide?.body ? a.slide : null; if (s) { bodies.railed(b, s); a.peak = Math.max(a.peak, a.v0 - speedOf(b, axes(b)(a.d))); shoveAside(b, a); if (s.p > .9 && !a.there && !a.fling) { a.there = true; steady(b, a); } }
          if (s ? s.p < .9 && a.t < R.ticks + 7 : a.t < R.ticks) done = false;
        }
        if (done) endActs(e, b, w); else tell(e, b, w);
      }
    }
    function machines() {
      now++;
      for (const [e, b] of [...bodies.bodies]) {
        if (b.kind !== 'grid') continue; const w = crew(e, b); if (!w || !w.pistons.length && !w.acts.length) continue; for (const a of w.acts) push(b, a);
        const live = b.states.get('charge'), low = b.states.get('weak'), due = w.pistons.filter(k => { const q = b.cells.get(k); return q && !!(live?.has(k) || low?.has(k)) !== !!(q.state & 8) && !w.acts.some(a => a.k === k) && !(w.tired.get(k) > now) && !b.slides.some(s => s.keys.has(k)); }); if (!due.length) continue;
        let map, acts, grew = false;
        for (let n = 0; n < 8; n++) {   // again from the start when the machine had to grow
          map = new Map(b.cells); acts = []; const busy = new Set(); for (const s of b.slides) for (const k of s.keys) busy.add(k); for (const a of w.acts) busy.add(a.k).add(a.head); let lack = null;
          for (const k of due) { if (!isPiston(map.get(k)?.id || 0) || busy.has(k)) continue; const a = begin(b, map, k, busy); if (a?.grow) { lack = a.grow; break; } if (!a) { w.tired.set(k, now + 4); continue; } acts.push(a); busy.add(a.k).add(a.head); for (const o of a.move.from) busy.add(o + a.d[0] + a.d[1] * 256 + a.d[2] * 65536); }
          if (!lack) break; if (!bodies.grow(e, lack)) { acts = []; break; } grew = true; const up = lack[0] + lack[1] * 256 + lack[2] * 65536; for (let i = 0; i < due.length; i++) due[i] += up; w.shift += up; for (const a of w.acts) { a.k += up; a.head += up; } w.tired.clear();
        }
        if (!acts.length) { if (grew) bodies.setCells(e, new Map(b.cells)); continue; }
        if (!w.acts.length) w.v0 = { ...b.body.linvel() }; for (const a of acts) { const D = axes(b)(a.d); a.v0 = w.v0.x * D.x + w.v0.y * D.y + w.v0.z * D.z; }   // the speed before any of them pushed: legs that start one after the other do not add up
        const made = bodies.slideCells(e, map, acts.map(a => a.move), acts[0].k); acts.forEach((a, i) => { a.slide = made[i]; }); w.acts.push(...acts.filter(a => b.cells.has(a.k))); for (const a of acts) push(b, a); tell(e, b, w);
        for (const a of acts) events.emit('piston', ...Object.values(bodies.cellWorld(b, a.k)).map(F), a.out);
      }
    }
    return {
      plan, moves, crews, after,
      update() {
        for (const m of [...moves]) { if (m.t >= R.ticks) { shoveAll(m, 1); finish(m); } else { m.t++; const k = m.t / R.ticks; m.push.to(m.d[0] * k, m.d[1] * k, m.d[2] * k); shoveAll(m, k); } }
        for (const q of torn.splice(0)) mend(q);
        machines();
        if (awake.size) { const l = [...awake.values()]; awake.clear(); for (const q of l) decide(q); }
      },
    };
  },
};
/** order: after physicsWorld (52) */
const pistonRail = { name: 'pistonRail', order: 52.2, deps: ['system:piston'], create: ({ 'system:piston': p }) => ({ update() { p.after(); } }) };
export default { systems: [piston, pistonRail] };
