// Reaction engine (server). See module.js, matter.js and shared/resources/reactions.json.
//
// API (system:chemistry):
//   chemistry.emit(event, x, y, z)          an element reports something at a world cell ('fire' every fire tick)
//                                           reach(offset) -> false: that neighbour is not touched (a thin wire)
//   chemistry.emitAt(event, px, py, pz)     the same from any point (a burning block of a moving machine, a burning goblin)
//   chemistry.emitTo(event, target)         it happens to this very target
//   chemistry.effect(name, fn)              register an effect: fn(target, reaction)
//   chemistry.run(name, target)             run an effect
//   chemistry.turn(target, block, state, liq)  replace what a target is (0 = nothing left), whatever kind it is: use this in effects
//   chemistry.blockAt / gridAt / entity     make a target; chemistry.where(target) -> its middle {x, y, z}
// Targets: {kind: 'block' | 'liquid', x, y, z, props}             a cell of the world
//          {kind: 'grid', e, k, id, state, props, x, y, z}        a block of a machine / falling tree (x, y, z = the cell its middle is in)
//          {kind: 'entity', e, props}                             a thing or creature
// Triggers handled here:
//   <event>       applied to what is `around` the place: cells by offset, body blocks by distance (entities feel an element by touching it)
//   heat, embers  something hot (magma, a lit burner) and a block that reacts to it have just become neighbours
//   wet           (only if a reaction asks for it) an entity gets soaked, or a liquid reaches a cell
//   randomTick    every loaded cell whose block material matches `if` (slow, irregular checks)
//   touch:<element> entities in contact with an element (matter.touching), checked five times a second
// `after` delays the effect (seconds, or a property path of the target such as 'melts.after'); `require` is checked when the effect
// runs: {near, around} (that element is still around the target), {not: component(s)} (entities).
import places from './places.js';
import { cellId, cellState, cellLiquid, liqType, liqAmount, makeLiq, LIQ_EIGHTH, LIQ_FULL, DIRS } from '../../shared/world/coords.js';
import { propAt } from '../../shared/registry/MaterialRegistry.js';
import { HEAT, SHAPE } from '../../shared/registry/BlockRegistry.js';
import matterSystem from './matter.js';

const FACES = DIRS, CUBE = [];
for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) if (a || b || d) CUBE.push([a, b, d]);
// cells = offsets for world blocks, r = distance for blocks that are not on the world's lattice
const AROUND = { self: { cells: [[0, 0, 0]], r: .6 }, faces: { cells: FACES, r: 1.25 }, touch: { cells: [[0, 0, 0], ...FACES], r: 1.25 }, cube: { cells: CUBE, r: 1.9 } };

const chemistry = {
  name: 'chemistry', order: 35,
  deps: ['world', 'registry', 'liquids', 'resources', 'shapes', 'ecs', 'entities', 'events', 'system:matter', 'system:scheduler', 'system:randomTick'],
  create({ world, registry, liquids, resources, shapes, ecs, entities, events, 'system:matter': matter, 'system:scheduler': scheduler, 'system:randomTick': randomTick }) {
    const c = ecs.c, effects = new Map(), pending = new Set(), F = Math.floor;
    const reactions = (resources.reactions?.reactions || []).map((r, i) => {
      if (!r.on || !r.do || !r.if) throw new Error(`reactions.json #${i}: needs on, if and do`);
      if (r.around && !AROUND[r.around]) throw new Error(`reactions.json #${i}: around must be ${Object.keys(AROUND).join(', ')}`);
      return { ...r, index: i, on: [].concat(r.on), around: AROUND[r.around || 'self'] };
    });
    const byEvent = new Map(); for (const r of reactions) for (const on of r.on) { const a = byEvent.get(on); if (a) a.push(r); else byEvent.set(on, [r]); }

    // ---- targets
    const blockAt = (x, y, z, v = world.cell(x, y, z)) => ({ kind: 'block', x, y, z, id: cellId(v), state: cellState(v), props: registry.props(cellId(v)) });
    const gridAt = b => b && { kind: 'grid', e: b.e, k: b.k, id: b.id, state: b.state, px: b.x, py: b.y, pz: b.z, x: F(b.x), y: F(b.y), z: F(b.z), props: registry.props(b.id) };
    const entity = e => { const p = matter.props(e); return p && { kind: 'entity', e, props: p }; };
    function where(t) { if (t.kind === 'entity') { const p = c.pos.get(t.e), m = c.matter.get(t.e); return p && { x: p.x, y: p.y + (m.y0 || 0) + m.h / 2, z: p.z }; } return t.kind === 'grid' ? { x: t.px, y: t.py, z: t.pz } : { x: t.x + .5, y: t.y + .5, z: t.z + .5 }; }
    /** the part of a cell (its block, or else its liquid) that has a property */
    function cellTarget(x, y, z, r) {
      const v = world.cell(x, y, z); if (propAt(registry.props(cellId(v)), r.if)) return blockAt(x, y, z, v);
      const l = cellLiquid(v), lp = l && liquids.def(liqType(l))?.props;
      return lp && propAt(lp, r.if) ? { kind: 'liquid', x, y, z, props: lp } : null;
    }
    /** the same target now (it may be gone or have changed) */
    function again(t, r) { const q = t.kind === 'grid' ? gridAt(matter.grids.block(t.e, t.k)) : t.kind === 'entity' ? c.pos.has(t.e) && entity(t.e) : cellTarget(t.x, t.y, t.z, r); return q && propAt(q.props, r.if) ? q : null; }
    const keyOf = t => t.kind === 'entity' ? 'e' + t.e : t.kind === 'grid' ? 'g' + t.e + ':' + t.k : t.x + ',' + t.y + ',' + t.z;

    // ---- running reactions
    function required(t, r) {
      const q = r.require; if (!q) return true;
      if (q.not && t.kind === 'entity' && [].concat(q.not).some(n => ecs.has(t.e, n))) return false;
      if (q.near) { const p = where(t); if (!p || !matter.near(q.near, p.x, p.y, p.z, AROUND[q.around || 'self'].r)) return false; }
      return true;
    }
    function effect(name) { const fn = effects.get(name); if (!fn) throw new Error(`no chemistry effect "${name}" (module missing?)`); return fn; }
    const run = (t, r) => { if (required(t, r)) effect(r.do)(t, r); };
    function apply(t, r) {
      const after = typeof r.after === 'string' ? propAt(t.props, r.after) : r.after; if (!after) return run(t, r);
      const k = r.index + ':' + keyOf(t); if (pending.has(k)) return;
      pending.add(k); scheduler.schedule('chemistry', 0, 0, 0, after, { r, t, k });
    }
    scheduler.on('chemistry', (x, y, z, d) => { pending.delete(d.k); const t = again(d.t, d.r); if (t) run(t, d.r); });
    function emitTo(event, t) { const list = byEvent.get(event); if (list && t) for (const r of list) if (propAt(t.props, r.if)) apply(t, r); }
    function spread(event, x, y, z, px, py, pz, reach = null) {
      const list = byEvent.get(event); if (!list) return;
      for (const r of list) {
        for (const d of r.around.cells) { if (reach && !reach(d)) continue; const t = cellTarget(x + d[0], y + d[1], z + d[2], r); if (t) apply(t, r); }
        if (matter.grids.size) matter.grids.near(px, py, pz, r.around.r, b => { if (propAt(registry.props(b.id), r.if)) apply(gridAt(b), r); });
      }
    }
    const emit = (event, x, y, z, reach) => spread(event, x, y, z, x + .5, y + .5, z + .5, reach), emitAt = (event, px, py, pz) => spread(event, F(px), F(py), F(pz), px, py, pz);

    // ---- triggers
    for (const r of byEvent.get('randomTick') || []) for (const def of registry.defs) if (def && propAt(def.props, r.if)) randomTick.onBlock(def.id, (x, y, z) => { const t = cellTarget(x, y, z, r); if (t) run(t, r); });
    // heat and embers: hot blocks are not scanned. When one is put down, or something that minds the heat is put next to one, it is looked at once
    const minds = new Uint8Array(4096), hot = []; for (const def of registry.defs) if (def) for (const r of [...byEvent.get('heat') || [], ...byEvent.get('embers') || []]) if (propAt(def.props, r.if)) minds[def.id] = 1;
    events.on('block', (x, y, z, id, state) => {
      if (registry.heat(id | state << 12) >= HEAT.STOVE) hot.push(x, y, z);
      else if (minds[id]) for (const d of CUBE) if (matter.heat(x + d[0], y + d[1], z + d[2]) >= HEAT.STOVE) hot.push(x + d[0], y + d[1], z + d[2]);
    });
    /** a place gives off heat (level: BlockRegistry HEAT): everything around it that minds is told */
    function glow(level, px, py, pz) { if (level >= HEAT.STOVE) emitAt('heat', px, py, pz); if (level >= HEAT.EMBERS) emitAt('embers', px, py, pz); }
    if (byEvent.has('wet')) events.on('block', (x, y, z, id, state, liq) => { if (liq) emit('wet', x, y, z); });
    events.on('soaked', e => emitTo('wet', entity(e)));
    const touch = [...byEvent].filter(([on]) => on.startsWith('touch:')).flatMap(([on, list]) => list.map(r => ({ r, name: on.slice(6) }))); let tick = 0;

    // ---- effects
    /** make a target something else. liq = liquid that is left in its place */
    function turn(t, id, state = 0, liq = 0) {
      if (t.kind === 'entity') { if (id && c.fallingBlock.has(t.e)) { Object.assign(c.fallingBlock.get(t.e), { id, state }); c.matter.get(t.e).props = registry.props(id); } else entities.remove(t.e); }
      else if (t.kind === 'grid') matter.grids.put(t.e, t.k, id ? { id, state } : null);
      else return world.setCell(t.x, t.y, t.z, id, state, liq || world.liquid(t.x, t.y, t.z));
      const p = liq && where(t); if (!p) return;                                                                 // it drips into the cell it was in
      const x = F(p.x), y = F(p.y), z = F(p.z), v = world.cell(x, y, z), l = cellLiquid(v), T = liqType(liq); if (l && liqType(l) !== T) return;
      world.setLiquid(x, y, z, makeLiq(T, Math.min(shapes.liquidFit(cellId(v), cellState(v)).cap, liqAmount(l) + liqAmount(liq))));
    }
    events.on('liquidPoured', (x, y, z, type) => {
      if (!liquids.def(type)?.props.soaks) return;
      for (const [dx, dy, dz] of DIRS) matter.moisture.soak(x + dx, y + dy, z + dz);
    });

    effects.set('soak', target => {
      if (target.kind === 'block') return matter.moisture.soak(target.x, target.y, target.z);
      if (target.kind === 'entity') matter.setWet(target.e, 100);
    });
    effects.set('melt', t => {   // a block that melts becomes melts.level eighths of melts.liquid (a thin layer of snow less)
      if (t.kind === 'liquid') return; const m = t.props.melts, id = t.id ?? c.fallingBlock.get(t.e)?.id, part = registry.shape[id] === SHAPE.LAYER ? ((t.state ?? 8) || 8) / 8 : 1;
      turn(t, 0, 0, makeLiq(liquids.id(m.liquid), Math.max(1, Math.min(LIQ_FULL, Math.round(m.level * LIQ_EIGHTH * part)))));
    });
    effects.set('fuse', t => { if (t.kind !== 'liquid') turn(t, registry.id(t.props.fuses.into)); });   // sand becomes glass
    effects.set('cook', t => {   // food cooks (apples bake); modules react to the 'cooked' event
      if (t.kind !== 'entity' || c.cooked.has(t.e)) return;
      c.cooked.set(t.e, {}); events.emit('cooked', t.e);
    });

    return {
      emit, emitAt, emitTo, glow, turn, where, blockAt, gridAt, entity, reactions,
      run: (name, t) => effect(name)(t, null),
      effect(name, fn) { if (effects.has(name)) throw new Error('Two chemistry effects named ' + name); effects.set(name, fn); },
      update() {
        tick++; if (hot.length) for (const h = hot.splice(0), seen = new Set(); h.length;) { const [x, y, z] = h.splice(-3), k = x + ',' + y + ',' + z; if (seen.has(k)) continue; seen.add(k); glow(matter.heat(x, y, z), x + .5, y + .5, z + .5); }
        for (const { r, name } of touch) for (const [e, m] of c.matter) if ((e + tick) % 4 === 0 && c.pos.has(e) && propAt(m.props, r.if) && matter.touching(e, name)) apply(entity(e), r);
      },
    };
  },
};

export default { systems: [matterSystem, places, chemistry] };
