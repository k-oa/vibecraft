// Fire lives on block FACES. A burning cell has a 6-bit mask (face order +x,-x,+y,-y,+z,-z). Each burning cell has its
// own scheduled tick (systems/scheduler.js) every rules.fire.tickSeconds (+- jitter), so fire is quick but irregular.
//
// A face can burn when its block is flammable (blocks.json "fire"), no extinguishing liquid (water) is in front of it,
// and it is not completely covered by an opaque neighbour (both faces full). The fire item lights the tapped face.
// On each fire tick of a burning cell:
//   - faces that cannot burn any more go out (water in front, covered); water also puts faces out immediately
//   - burn progress grows by seconds x (rules.fire.progress.base + progress.perFace x burning faces): a block burns
//     even with one face lit, more faces only make it faster. At fire.time the block is destroyed (fire.consumed) or
//     the fire goes out (grass)
//   - every burning face tries to spread onto blocks with fire.catches (chances in rules.fire.spread):
//       sameBlock  the same block's other faces (opposite face: `opposite`)
//       coplanar   coplanar faces of the neighbours along its 4 edges
//       corner     inside corners: the face of the block diagonally in front that looks back at the edge
//       touching   the face of the block directly in front, looking back at it (possible with partial shapes)
//   - 'fireTick' (x, y, z) is emitted so other systems can react (melting)
// Clients get FIRE updates (x, y, z, mask; mask 0 = out) and draw flames per face.
import { cellKey, cellFromKey, colKey, COL, cellId, cellState, cellLiquid, liqType } from '../../shared/world/coords.js';
import { RENDER } from '../../shared/registry/BlockRegistry.js';

const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], OPP = [1, 0, 3, 2, 5, 4];
const bits = m => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1) + (m >> 3 & 1) + (m >> 4 & 1) + (m >> 5 & 1);

export default {
  name: 'fire', order: 40, deps: ['world', 'registry', 'liquids', 'shapes', 'events', 'rules', 'system:scheduler'],
  create({ world, registry, liquids, shapes, events, rules, 'system:scheduler': scheduler }) {
    const R = rules.fire, burning = new Map(), changed = new Set(), c = [0, 0, 0];
    let now = 0;
    const fireOf = id => registry.def(id)?.fire;
    const nextTick = (x, y, z) => scheduler.schedule('fire', x, y, z, R.tickSeconds * (1 - R.jitter + Math.random() * 2 * R.jitter));
    /** can face f of the block at (x,y,z) burn? */
    function canBurn(x, y, z, f, v = world.cell(x, y, z)) {
      const id = cellId(v); if (!registry.flammable[id] || y <= rules.bedrockY) return false;
      const n = world.cell(x + N[f][0], y + N[f][1], z + N[f][2]), nl = cellLiquid(n);
      if (nl && liquids.extinguishes[liqType(nl)]) return false;
      const nid = cellId(n);
      if (nid && registry.render[nid] === RENDER.OPAQUE && shapes.info(id, cellState(v)).full[f] && shapes.info(nid, cellState(n)).full[OPP[f]]) return false;
      return true;
    }
    function setMask(x, y, z, k, mask) {
      const b = burning.get(k);
      if (!mask) { if (b) { burning.delete(k); changed.add(k); } return; }
      if (b) { if (b.mask !== mask) { b.mask = mask; changed.add(k); } }
      else { burning.set(k, { mask, progress: 0, last: now }); changed.add(k); nextTick(x, y, z); }
    }
    /** light one face; needs=2 for spreading (fire.catches), 1 for the fire item (any flammable block) */
    function igniteFace(x, y, z, f, needs = 2) {
      if (!world.isLoaded(x, z)) return false;
      const v = world.cell(x, y, z); if (registry.flammable[cellId(v)] < needs || !canBurn(x, y, z, f, v)) return false;
      const k = cellKey(x, y, z), b = burning.get(k), m = b ? b.mask : 0;
      if (m & (1 << f)) return false;
      setMask(x, y, z, k, m | (1 << f)); return true;
    }
    // water reaching a cell puts out the faces of the neighbours that look into it
    events.on('block', (x, y, z, id, st, liq) => {
      const k = cellKey(x, y, z);
      if (burning.has(k) && !registry.flammable[id]) setMask(x, y, z, k, 0);
      if (liq && liquids.extinguishes[liqType(liq)] && burning.size)
        for (let f = 0; f < 6; f++) {
          const a = x - N[f][0], b = y - N[f][1], d = z - N[f][2], nk = cellKey(a, b, d), nb = burning.get(nk);
          if (nb && nb.mask & (1 << f)) setMask(a, b, d, nk, nb.mask & ~(1 << f));
        }
    });
    events.on('columnUnloading', col => { const key = colKey(col.cx, col.cz); for (const k of [...burning.keys()]) { cellFromKey(k, c); if (colKey(Math.floor(c[0] / COL), Math.floor(c[2] / COL)) === key) setMask(c[0], c[1], c[2], k, 0); } });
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
      const k = cellKey(x, y, z), b = burning.get(k); if (!b) return;
      const v = world.cell(x, y, z), f = fireOf(cellId(v));
      if (!f) return setMask(x, y, z, k, 0);
      let mask = b.mask; for (let g = 0; g < 6; g++) if (mask & (1 << g) && !canBurn(x, y, z, g, v)) mask &= ~(1 << g);
      if (!mask) return setMask(x, y, z, k, 0);
      setMask(x, y, z, k, mask);
      b.progress += (now - b.last) * (R.progress.base + R.progress.perFace * bits(mask)); b.last = now;
      events.emit('fireTick', x, y, z);
      if (b.progress >= f.time) { if (f.consumed) world.set(x, y, z, 0); else setMask(x, y, z, k, 0); return; }
      for (let g = 0; g < 6; g++) if (mask & (1 << g)) spread(x, y, z, g);
      nextTick(x, y, z);
    });
    return {
      burning, canBurn,
      /** fire item: light the tapped face */
      ignite: (x, y, z, f) => igniteFace(x, y, z, f, 1),
      isBurning: (x, y, z) => burning.has(cellKey(x, y, z)),
      /** burning mask of a cell (0 = not burning) */
      maskAt: (x, y, z) => { const b = burning.get(cellKey(x, y, z)); return b ? b.mask : 0; },
      /** flat [x,y,z,mask, ...] of cells whose fire changed since the last call (NetSystem sends them) */
      drain() {
        const out = [];
        for (const k of changed) { cellFromKey(k, c); const b = burning.get(k); out.push(c[0], c[1], c[2], b ? b.mask : 0); }
        changed.clear(); return out;
      },
      update(dt) { now += dt; },
    };
  },
};
