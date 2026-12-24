// Switches (server). See module.js. The weak current is worked out from all switches that are on whenever something changed that could matter, and compared with what was there.
import { cellFromKey, cellId, cellKey, cellState } from '../../shared/world/coords.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';
import { atFace } from '../../shared/world/pieces.js';
import { key } from '../physics/cells.js';
const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], ON = 8;

const switches = {
  name: 'switches', order: 55.65, deps: ['world', 'registry', 'rules', 'events', 'sessions', 'ecs', 'cellStates', 'system:chemistry', 'system:matter', 'system:shock'],
  create({ world, registry, rules, events, sessions, ecs, cellStates, 'system:chemistry': chemistry, 'system:matter': matter, 'system:shock': shock }) {
    const c = ecs.c, R = rules.switches, weak = cellStates.layer('weak'), charge = cellStates.layer('charge'), G = () => matter.grids, p3 = [0, 0, 0];
    const isSwitch = id => registry.shape[id] === SHAPE.SWITCH, isButton = id => registry.def(id)?.model === 'button', lampTo = id => { const l = registry.def(id)?.lamp; return l ? registry.id(l) : 0; }, lit = id => !!registry.lightEmit[id];
    const on = new Map(), pressed = new Map(), lamps = new Map(); let dirty = false, tick = 0, was = '';   // cell key -> [x, y, z] of switches that are on; button -> seconds left; lamps to look at

    // ---- what changes
    function seen(x, y, z, id, state) {
      const k = cellKey(x, y, z), now = isSwitch(id) && state & ON; if (now) on.set(k, [x, y, z]); else on.delete(k);
      if (now && isButton(id)) { if (!pressed.has(k)) pressed.set(k, { t: R.button, x, y, z }); } else pressed.delete(k);
    }
    const lampsBy = (x, y, z) => { for (const d of N6) if (lampTo(world.id(x + d[0], y + d[1], z + d[2]))) lamps.set(cellKey(x + d[0], y + d[1], z + d[2]), [x + d[0], y + d[1], z + d[2]]); };
    for (const l of [weak, charge]) l.onChange((x, y, z) => lampsBy(x, y, z));
    events.on('blockChanged', (x, y, z, id, old) => {
      if (isSwitch(id) || isSwitch(old)) { seen(x, y, z, id, world.state(x, y, z)); dirty = true; } else if ((registry.conducts[id] || registry.conducts[old]) && (on.size || weak.size || G().size)) dirty = true;
      if (lampTo(id)) lamps.set(cellKey(x, y, z), [x, y, z]);
      if (id && weak.size && registry.props(id).explosive) for (const [i, d] of N6.entries()) { const X = x + d[0], Y = y + d[1], Z = z + d[2], v = weak.get(X, Y, Z); if (v && (!(v >> 8) || atFace(v >> 8, i ^ 1))) return chemistry.emit('weak', X, Y, Z, shock.reach(v >> 8)); }   // put down beside a live wire
    });
    events.on('columnLoaded', col => { for (const i of col.changed) { const v = col.cell(i); if (isSwitch(cellId(v))) seen(col.cx * 16 + (i & 15), i >> 8, col.cz * 16 + (i >> 4 & 15), cellId(v), cellState(v)); } if (on.size) dirty = true; });
    events.on('columnUnloading', col => { for (const [k, [x, , z]] of on) if (Math.floor(x / 16) === col.cx && Math.floor(z / 16) === col.cz) { on.delete(k); pressed.delete(k); } if (weak.size) dirty = true; });
    /** switches and lamps of a machine, found once for every change of its blocks */
    const aboard = new WeakMap(); function parts(blocks) { let l = aboard.get(blocks); if (!l) { aboard.set(blocks, l = { on: [], lamps: [], buttons: [] }); for (const [k, b] of blocks) { if (lampTo(b.id)) l.lamps.push(k); if (isSwitch(b.id) && b.state & ON) { l.on.push(k); if (isButton(b.id)) l.buttons.push(k); } } dirty = true; } return l; }

    // ---- the weak current
    function flow() {
      const seenAt = new Set(), q = [], cells = new Map(), grids = new Map(), push = n => { const id = (n.k === undefined ? cellKey(n.x, n.y, n.z) : n.e + ':' + n.k) + (n.m ? '/' + n.m : ''); if (!seenAt.has(id)) { seenAt.add(id); q.push(n); } };
      for (const [x, y, z] of on.values()) push({ x, y, z, m: 0 }); for (const [e, blocks] of G().bodies()) for (const k of parts(blocks).on) push({ e, k, m: 0 });
      const join = (map, k, m) => { const o = map.get(k); map.set(k, !m || o === 1 ? 1 : (o || 1) | m << 8); };
      for (let i = 0; i < q.length && i < R.maxCells; i++) { const n = q[i]; if (n.k === undefined) join(cells, cellKey(n.x, n.y, n.z), n.m); else { let g = grids.get(n.e); if (!g) grids.set(n.e, g = new Map()); join(g, n.k, n.m); } shock.around(n, push, true); }
      for (const k of [...weak.cells.keys()]) if (!cells.has(k)) { cellFromKey(k, p3); weak.set(p3[0], p3[1], p3[2], 0); }
      for (const [e, k] of [...G().with('weak')]) if (!grids.get(e)?.has(k)) G().set(e, 'weak', k, null);
      for (const [k, v] of cells) { cellFromKey(k, p3); const [x, y, z] = p3, old = weak.get(x, y, z); if (old === v) continue; weak.set(x, y, z, v); if (!old || v >> 8 & ~(old >> 8) || v === 1) chemistry.emit('weak', x, y, z, shock.reach(v >> 8)); }
      for (const [e, g] of grids) for (const [k, v] of g) { const s = G().get(e, 'weak', k); if (s && s.m === v >> 8) continue; G().set(e, 'weak', k, { v: 1, m: v >> 8 }); const b = G().block(e, k); if (b) chemistry.emitAt('weak', b.x, b.y, b.z); }
    }
    /** machines that move touch other wires than before */
    function moved() { let s = ''; for (const [e] of G().bodies()) { const p = c.pos.get(e), r = c.rot.get(e); if (p) s += e + ':' + Math.round(p.x * 20) + ',' + Math.round(p.y * 20) + ',' + Math.round(p.z * 20) + (r ? ',' + Math.round(r.x * 40) + ',' + Math.round(r.y * 40) + ',' + Math.round(r.z * 40) : '') + ';'; } if (s === was) return false; was = s; return true; }

    // ---- lamps: lit while anything live touches them
    const liveAt = (l, x, y, z, f) => { const v = l.get(x, y, z); return v && (!(v >> 8) || atFace(v >> 8, f)); };
    const powered = (x, y, z) => N6.some((d, f) => liveAt(weak, x + d[0], y + d[1], z + d[2], f ^ 1) || liveAt(charge, x + d[0], y + d[1], z + d[2], f ^ 1));
    function lookAtLamps() { for (const [x, y, z] of lamps.values()) { const id = world.id(x, y, z), to = lampTo(id); if (to && powered(x, y, z) !== lit(id)) world.set(x, y, z, to, world.state(x, y, z)); } lamps.clear(); }
    const FACE = new Map([[1, 0], [-1, 1], [256, 2], [-256, 3], [65536, 4], [-65536, 5]]);
    function lampsAboard() { for (const [e, blocks] of G().bodies()) for (const k of parts(blocks).lamps) { const b = blocks.get(k), to = b && lampTo(b.id); if (!to) continue; const live = G().neighbours(e, k).some(o => ['weak', 'charge'].some(l => { const s = G().get(e, l, o); return s && (!s.m || atFace(s.m, FACE.get(o - k) ^ 1)); })); if (live !== lit(b.id)) G().put(e, k, { id: to, state: b.state }); } }

    // ---- tapping
    function flip(e, x, y, z) {
      const k = e ? key(x, y, z) : 0, b = e ? G().block(e, k) : { id: world.id(x, y, z), state: world.state(x, y, z) }; if (!b || !isSwitch(b.id)) return false; if (isButton(b.id) && b.state & ON) { if (!e) pressed.get(cellKey(x, y, z)).t = R.button; return true; }
      if (e) G().put(e, k, { id: b.id, state: b.state ^ ON }); else world.set(x, y, z, b.id, b.state ^ ON); return true;
    }
    sessions.on('switch', (s, m) => {
      const b = m.e ? G().block(m.e, key(m.x, m.y, m.z)) : { x: m.x + .5, y: m.y + .5, z: m.z + .5 }, p = sessions.pos(s); if (!b || Math.hypot(p.x - b.x, p.y + 1.5 - b.y, p.z - b.z) > rules.player.reach + 2) return; flip(m.e, m.x, m.y, m.z);
    });
    const held = new Map();   // pressed buttons on machines: machine:cell without its shift -> seconds
    function release(dt) {
      for (const [, b] of [...pressed]) if ((b.t -= dt) <= 0) { const id = world.id(b.x, b.y, b.z), st = world.state(b.x, b.y, b.z); if (isButton(id)) world.set(b.x, b.y, b.z, id, st & ~ON); }
      const now = new Set(); for (const [e, blocks] of G().bodies()) for (const k of parts(blocks).buttons) { const id = e + ':' + (k - G().shift(e)), t = (held.get(id) ?? R.button) - dt, b = blocks.get(k); now.add(id); held.set(id, t); if (t <= 0 && b) G().put(e, k, { id: b.id, state: b.state & ~ON }); } for (const id of held.keys()) if (!now.has(id)) held.delete(id);
    }
    return {
      flip, powered, isLive: (x, y, z) => weak.has(x, y, z), on,
      update(dt) {
        tick++; release(dt); if (G().size) for (const [, blocks] of G().bodies()) parts(blocks);
        if (dirty || tick % 4 === 0 && G().size && (on.size || G().any('weak')) && moved()) { dirty = false; flow(); }
        if (lamps.size) lookAtLamps(); if (tick % 2 === 0 && G().size) lampsAboard();
      },
    };
  },
};
export default { systems: [switches] };
