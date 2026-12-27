// Server side of the fluids module: the automaton (fluids.js) and the liquid items (bucket, pour).
import { cellId, cellState, cellLiquid, liqAmount, liqType, makeLiq, LIQ_FULL } from '../../shared/world/coords.js';
import fluids from './fluids.js';

const liquidItems = {
  name: 'liquidItems', order: 31, deps: ['events', 'world', 'liquids', 'shapes', 'actions', 'validator', 'ecs', 'system:players'],
  create({ events, world, liquids, shapes, actions, validator, ecs, 'system:players': players }) {
    // add up to `amount` units (LIQ_FULL = a whole cell) of liquid type T to a cell (only into its free room); returns how much went in
    function addLiquid(x, y, z, T, amount) {
      if (y < 0 || y >= world.H || !world.isLoaded(x, z)) return 0;
      const v = world.cell(x, y, z), l = cellLiquid(v); if (l && liqType(l) !== T) return 0;
      const room = shapes.liquidFit(cellId(v), cellState(v)).cap - liqAmount(l), m = Math.max(0, Math.min(room, amount));
      if (m) {
        world.setLiquid(x, y, z, makeLiq(T, liqAmount(l) + m));
        events.emit('liquidPoured', x, y, z, T);
      }
      return m;
    }
    // infinite liquid item (creative/debug): a full cell into the cell in front of the tapped face
    actions.register('pour', (s, m, it) => {
      if (!m.hit || !validator.canReach(s, m.hit.x, m.hit.y, m.hit.z)) return;
      const [x, y, z] = m.hit.prev; if (!addLiquid(x, y, z, liquids.id(it.liquid), LIQ_FULL)) s.say('No room for water here');
    });
    // bucket (holds LIQ_FULL = one cell): tap water to scoop, tap a block to pour into the cell in front of it
    actions.register('bucket', (s, m) => {
      const inv = players.inventory(s), W = liquids.WATER, lh = m.liquidHit;
      if (lh && inv.bucket < LIQ_FULL) {
        if (!validator.canReach(s, lh.x, lh.y, lh.z)) return;
        const l = world.liquid(lh.x, lh.y, lh.z); if (!l || liqType(l) !== W) return;
        const take = Math.min(LIQ_FULL - inv.bucket, liqAmount(l));
        world.setLiquid(lh.x, lh.y, lh.z, makeLiq(W, liqAmount(l) - take)); inv.bucket += take;
      } else if (inv.bucket > 0 && (lh || m.hit)) {
        const [x, y, z] = lh ? [lh.x, lh.y, lh.z] : m.hit.prev;
        if (!validator.canReach(s, x, y, z)) return;
        let put = addLiquid(x, y, z, W, inv.bucket); if (!put && lh) put = addLiquid(x, y + 1, z, W, inv.bucket);
        if (!put) return s.say('No room for water here');
        inv.bucket -= put;
      } else s.say(inv.bucket ? 'Tap a block to pour' : 'Tap water to fill the bucket');
    });
    return { addLiquid, update() {} };
  },
};

export default { systems: [fluids, liquidItems] };
