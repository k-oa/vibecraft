// Fire (server). A burning cell has a 6-bit face mask in the `fire` layer and its own scheduled tick every
// rules.fire.tickSeconds (+- jitter), so fire is quick but irregular.
//
// A face can burn when its block is flammable (material "flammable"), no extinguishing liquid (water) is in front of
// it, and it is not completely covered by an opaque neighbour (both faces full). The fire item lights the tapped face.
// On each fire tick of a burning cell:
//   - faces that cannot burn any more go out (water in front, covered); water also puts faces out immediately
//   - burn progress grows by seconds x (rules.fire.progress.base + progress.perFace x burning faces): a block burns
//     even with one face lit, more faces only make it faster. At flammable.time the block is destroyed
//     (flammable.consumed) or the fire goes out (grass)
//   - every burning face tries to spread onto blocks whose flammable.catches is set (chances in rules.fire.spread):
//       sameBlock  the same block's other faces (opposite face: `opposite`)
//       coplanar   coplanar faces of the neighbours along its 4 edges
//       corner     inside corners: the face of the block diagonally in front that looks back at the edge
//       touching   the face of the block directly in front, looking back at it (possible with partial shapes)
//   - chemistry.emit('fire', x, y, z): reactions with "on": "fire" run around the cell (melting ice...)
import { cellKey, cellId, cellState, cellLiquid, liqType } from '../../shared/world/coords.js';
import { RENDER } from '../../shared/registry/BlockRegistry.js';
import { updraftSystem } from './updraft.js';

const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], OPP = [1, 0, 3, 2, 5, 4];
const bits = m => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1) + (m >> 3 & 1) + (m >> 4 & 1) + (m >> 5 & 1);

const fire = {
  name: 'fire', order: 40,
  deps: ['world', 'registry', 'liquids', 'shapes', 'events', 'rules', 'cellStates', 'actions', 'system:scheduler', 'system:chemistry'],
  create({ world, registry, liquids, shapes, events, rules, cellStates, actions, 'system:scheduler': scheduler, 'system:chemistry': chemistry }) {
    const R = rules.fire, layer = cellStates.layer('fire'), progress = new Map();   // cellKey -> {progress, last}
    let now = 0;
    const flammableOf = id => registry.props(id).flammable;
    const nextTick = (x, y, z) => scheduler.schedule('fire', x, y, z, R.tickSeconds * (1 - R.jitter + Math.random() * 2 * R.jitter));
    // the layer is the truth (it is also cleared when a column unloads): keep the private progress in step with it
    layer.onChange((x, y, z, mask, old) => {
      const k = cellKey(x, y, z);
      if (!mask) progress.delete(k);
      else if (!old) { progress.set(k, { progress: 0, last: now }); nextTick(x, y, z); }
    });
    /** can face f of the block at (x,y,z) burn? */
    function canBurn(x, y, z, f, v = world.cell(x, y, z)) {
      const id = cellId(v); if (!registry.flammable[id] || y <= rules.bedrockY) return false;
      const n = world.cell(x + N[f][0], y + N[f][1], z + N[f][2]), nl = cellLiquid(n);
      if (nl && liquids.extinguishes[liqType(nl)]) return false;
      const nid = cellId(n);
      if (nid && registry.render[nid] === RENDER.OPAQUE && shapes.info(id, cellState(v)).full[f] && shapes.info(nid, cellState(n)).full[OPP[f]]) return false;
      return true;
    }
    /** light one face; needs=2 for spreading (flammable.catches), 1 for the fire item (any flammable block) */
    function igniteFace(x, y, z, f, needs = 2) {
      if (!world.isLoaded(x, z)) return false;
      const v = world.cell(x, y, z); if (registry.flammable[cellId(v)] < needs || !canBurn(x, y, z, f, v)) return false;
      const m = layer.get(x, y, z); if (m & (1 << f)) return false;
      layer.set(x, y, z, m | (1 << f)); return true;
    }
    // a block that cannot burn replaces a burning one -> out; water reaching a cell puts out the faces looking into it
    events.on('block', (x, y, z, id, st, liq) => {
      if (!layer.size) return;
      if (!registry.flammable[id]) layer.set(x, y, z, 0);
      if (liq && liquids.extinguishes[liqType(liq)])
        for (let f = 0; f < 6; f++) {
          const a = x - N[f][0], b = y - N[f][1], d = z - N[f][2], m = layer.get(a, b, d);
          if (m & (1 << f)) layer.set(a, b, d, m & ~(1 << f));
        }
    });
    function spread(x, y, z, f) {
      const P = R.spread, n = N[f], tryAt = (p, a, b, d, g) => { if (Math.random() < p) igniteFace(a, b, d, g); };
      tryAt(P.opposite, x, y, z, OPP[f]);                                                // same block, opposite face
      for (let e = 0; e < 6; e++) {
        if (e === f || e === OPP[f]) continue;
        const E = N[e];
        tryAt(P.sameBlock, x, y, z, e);                                                  // same block, edge-sharing face
        tryAt(P.coplanar, x + E[0], y + E[1], z + E[2], f);                              // coplanar neighbour face
        tryAt(P.corner, x + n[0] + E[0], y + n[1] + E[1], z + n[2] + E[2], OPP[e]);      // inside corner
      }
      tryAt(P.touching, x + n[0], y + n[1], z + n[2], OPP[f]);                           // face it touches
    }
    scheduler.on('fire', (x, y, z) => {
      const b = progress.get(cellKey(x, y, z)); if (!b) return;
      const v = world.cell(x, y, z), fl = flammableOf(cellId(v));
      if (!fl) return layer.set(x, y, z, 0);
      let mask = layer.get(x, y, z); for (let g = 0; g < 6; g++) if (mask & (1 << g) && !canBurn(x, y, z, g, v)) mask &= ~(1 << g);
      layer.set(x, y, z, mask); if (!mask) return;
      b.progress += (now - b.last) * (R.progress.base + R.progress.perFace * bits(mask)); b.last = now;
      chemistry.emit('fire', x, y, z);
      if (b.progress >= fl.time) { if (fl.consumed) world.set(x, y, z, 0); else layer.set(x, y, z, 0); return; }
      for (let g = 0; g < 6; g++) if (mask & (1 << g)) spread(x, y, z, g);
      nextTick(x, y, z);
    });
    actions.register('ignite', (s, m) => {
      if (!m.hit) return;
      const { x, y, z } = m.hit, v = world.cell(x, y, z), id = cellId(v);
      // blocks that are lit rather than burnt (burners: blocks.json "lit") toggle state bit 4
      if (registry.def(id)?.lit) { world.set(x, y, z, id, cellState(v) ^ 16); s.say(cellState(v) & 16 ? 'Burner out' : 'Burner lit'); return; }
      if (registry.props(id).explosive) { events.emit('prime', x, y, z); return; }   // TNT (game/tnt)
      if ((s.soak || 0) > 60) { s.say('Too wet to strike a fire: dry off first'); return; }
      if (!igniteFace(x, y, z, m.hit.face, 1)) s.say('Nothing to burn here (or it is wet)');
    });
    return {
      canBurn,
      /** cells burning now (for tests and stats) */
      get size() { return layer.size; },
      /** fire item: light the tapped face */
      ignite: (x, y, z, f) => igniteFace(x, y, z, f, 1),
      isBurning: (x, y, z) => layer.has(x, y, z),
      /** burning mask of a cell (0 = not burning) */
      maskAt: (x, y, z) => layer.get(x, y, z),
      update(dt) { now += dt; },
    };
  },
};

export default { systems: [fire, updraftSystem] };
