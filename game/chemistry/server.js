// Reaction engine (server). See module.js and shared/resources/reactions.json.
//
// API (system:chemistry):
//   chemistry.emit(event, x, y, z)          an element reports something at a cell ('fire' every fire tick)
//   chemistry.effect(name, fn)              register an effect: fn(target, reaction) with target =
//                                            {kind: 'block'|'liquid', x, y, z, props} or {kind: 'entity', e, props}
//   chemistry.reactions                     the parsed reaction list (debugging)
// Triggers handled here:
//   <event>       cell events from elements, applied to targets `around` the cell (self / faces / cube)
//   randomTick    every loaded cell whose block material matches `if` (slow, irregular checks)
//   touch:<layer> entities overlapping a cell where the layer is set (checked every tick, only while the layer has cells)
// `after` delays the effect (seconds, or a property path of the target such as 'melts.after'); `require` is checked
// when the effect runs: {layer, around} (that layer is set in a cell around the target) or {not: component(s)} (entities).
import { cellKey, cellId, cellState, cellLiquid, liqType, makeLiq, LIQ_EIGHTH } from '../../shared/world/coords.js';
import { propAt } from '../../shared/registry/MaterialRegistry.js';

const AROUND = { self: [[0, 0, 0]], faces: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], cube: [] };
for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) if (a || b || d) AROUND.cube.push([a, b, d]);
const PROBE = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

const chemistry = {
  name: 'chemistry', order: 35,
  deps: ['world', 'registry', 'liquids', 'resources', 'cellStates', 'ecs', 'entities', 'events', 'system:scheduler', 'system:randomTick'],
  create({ world, registry, liquids, resources, cellStates, ecs, entities, events, 'system:scheduler': scheduler, 'system:randomTick': randomTick }) {
    const c = ecs.c, effects = new Map(), pending = new Set();
    const reactions = (resources.reactions?.reactions || []).map((r, i) => {
      if (!r.on || !r.do || !r.if) throw new Error(`reactions.json #${i}: needs on, if and do`);
      if (r.around && !AROUND[r.around]) throw new Error(`reactions.json #${i}: around must be self, faces or cube`);
      return { ...r, index: i, around: AROUND[r.around || 'self'] };
    });
    const byEvent = new Map(); for (const r of reactions) { let a = byEvent.get(r.on); if (!a) byEvent.set(r.on, a = []); a.push(r); }

    function cellTarget(x, y, z, r) {
      const v = world.cell(x, y, z), bp = registry.props(cellId(v));
      if (propAt(bp, r.if)) return { kind: 'block', x, y, z, props: bp };
      const l = cellLiquid(v), lp = l && liquids.def(liqType(l))?.props;
      if (lp && propAt(lp, r.if)) return { kind: 'liquid', x, y, z, props: lp };
      return null;
    }
    function required(t, r) {
      const q = r.require; if (!q) return true;
      if (q.not && t.kind === 'entity' && [].concat(q.not).some(n => ecs.has(t.e, n))) return false;
      if (q.layer) {
        const L = cellStates.layer(q.layer), around = AROUND[q.around || 'self'];
        if (!around.some(d => L.has(t.x + d[0], t.y + d[1], t.z + d[2]))) return false;
      }
      return true;
    }
    function run(t, r) {
      const fn = effects.get(r.do); if (!fn) throw new Error(`reaction "${r.name}": no effect "${r.do}" (module missing?)`);
      if (required(t, r)) fn(t, r);
    }
    function apply(t, r) {
      const after = typeof r.after === 'string' ? propAt(t.props, r.after) : r.after;
      if (!after || t.kind === 'entity') return run(t, r);
      const k = r.index + ':' + cellKey(t.x, t.y, t.z); if (pending.has(k)) return;
      pending.add(k); scheduler.schedule('chemistry', t.x, t.y, t.z, after, { r: r.index, k });
    }
    scheduler.on('chemistry', (x, y, z, d) => {
      pending.delete(d.k);
      const r = reactions[d.r], t = cellTarget(x, y, z, r);   // the cell may have changed meanwhile
      if (t) run(t, r);
    });
    function emit(event, x, y, z) {
      const list = byEvent.get(event); if (!list) return;
      for (const r of list) for (const d of r.around) { const t = cellTarget(x + d[0], y + d[1], z + d[2], r); if (t) apply(t, r); }
    }
    // random ticks: blocks whose material matches a randomTick reaction
    for (const r of byEvent.get('randomTick') || []) for (const def of registry.defs) {
      if (!def || !propAt(def.props, r.if)) continue;
      const prev = randomTick.handler(def.id);
      randomTick.onBlock(def.id, (x, y, z, v) => { if (prev) prev(x, y, z, v); const t = cellTarget(x, y, z, r); if (t) run(t, r); });
    }
    // touches: entities overlapping cells of a layer
    const touch = reactions.filter(r => r.on.startsWith('touch:')).map(r => ({ r, layer: cellStates.layer(r.on.slice(6)) }));
    function touches(L, p, rad) {
      for (const d of PROBE) if (L.has(Math.floor(p.x + d[0] * rad), Math.floor(p.y + d[1] * rad), Math.floor(p.z + d[2] * rad))) return true;
      return false;
    }

    // ---- built-in effects
    effects.set('melt', t => {   // a block that melts becomes air + its melts.level eighths of melts.liquid
      if (t.kind !== 'block') return;
      const m = t.props.melts; world.setCell(t.x, t.y, t.z, 0, 0, makeLiq(liquids.id(m.liquid), m.level * LIQ_EIGHTH));
    });
    effects.set('cook', t => {   // an entity cooks (apples bake); modules react to the 'cooked' event
      if (t.kind !== 'entity' || c.cooked.has(t.e)) return;
      c.cooked.set(t.e, {}); events.emit('cooked', t.e);
    });

    return {
      emit, reactions,
      effect(name, fn) { if (effects.has(name)) throw new Error('Two chemistry effects named ' + name); effects.set(name, fn); },
      update() {
        for (const { r, layer } of touch) {
          if (!layer.size) continue;
          for (const [e, p] of ecs.query('prefab', 'pos')) {
            const props = entities.props(e); if (!props || !propAt(props, r.if)) continue;
            if (touches(layer, p, .35)) run({ kind: 'entity', e, props }, r);
          }
        }
      },
    };
  },
};

export default { systems: [chemistry] };
