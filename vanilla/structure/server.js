// Structural integrity (server). See module.js.
//
// Check (after a block is removed or placed): collect the connected blocks that take part in structures around the
// change (material support > 0), stopping at anchors (natural ground, y <= bedrock). Stability is then propagated from
// the anchors, highest first:
//   a block resting on a held block (or on an anchor)      stability = its own span + 1
//   a block next to (or hanging under) a held block        stability = min(neighbour's stability - 1, its own span)
//   a glued block (vanilla/glue) or a cell of a belt next to a held block        stability = 16, however far out it is
// Natural ground that was dug free on all sides (fewer than ISLET blocks, touching no other ground; not the small islands that float by themselves) is no anchor any more: it is a block like others, and falls.
//   (so a stone block, span 8, on a pillar holds a bridge of 8 blocks out from the pillar)
// A block of a weak material (foliage) only holds blocks of its own material: a log can't hang from a neighbour's leaves.
// Blocks that end with no stability fall. A search that grows past MAX_CELLS is given up (treated as held), so huge
// structures cost a bounded amount of work; checks are spread over ticks (CHECKS_PER_TICK).
import { cellKey, cellFromKey, cellId, cellState } from '../../shared/world/coords.js';

import { SHAPE } from '../../shared/registry/BlockRegistry.js';
import { linksOn, toothed } from '../../shared/world/rotors.js';
import { maskOf, piecesMeet, piecesOf } from '../../shared/world/pieces.js';

const FACE = [3, 0, 1, 4, 5, 2];   // face index (shapes.js) of each direction of N6
const N6 = [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]];
const ISLET = 400, MAX_CELLS = 4096, CHECKS_PER_TICK = 6, MAX_FALLING = 400;

const structure = {
  name: 'structure', order: 48, deps: ['world', 'registry', 'events', 'rules', 'entities', 'ecs', 'physics', 'cellStates'],
  create({ world, registry, events, rules, entities, ecs, physics, cellStates }) {
    const span = new Uint8Array(4096), ground = new Uint8Array(4096), brittle = new Uint8Array(4096), holds = new Uint8Array(4096), weak = new Uint8Array(4096), c = ecs.c;
    const matOf = new Array(4096).fill('');
    for (const d of registry.defs) if (d) {
      const p = d.props || {};
      if (registry.flows[d.id]) ground[d.id] = 1;                             // sand: the fluid automaton moves it
      else if (registry.hasCollision(d.id) && !registry.attached[d.id]) span[d.id] = Math.min(15, p.support | 0);
      if (d.holds) holds[d.id] = 1;                                           // blocks on their way (vanilla/piston): nothing falls in the meantime
      if (p.ground) ground[d.id] = 1; if (p.brittle) brittle[d.id] = 1; if (p.weak) weak[d.id] = 1;
      matOf[d.id] = d.material || '';
    }
    const soil = (x, y, z, id) => ground[id] && world.isNatural(x, y, z), isAnchor = (x, y, z, id) => y <= rules.bedrockY || soil(x, y, z, id) && !islet(x, y, z);
    // natural ground: part of the earth, or a clump that hangs in the air? Known until something changes: cell -> true = a clump
    const clump = new Map(), q3 = [0, 0, 0];
    const made = (x, y, z) => ground[cellId(world.terrain.genPacked(x, y, z))];   // as the generator made it
    /** the ground joined to a cell, at most ISLET cells: {seen, free: it is all of it and hangs in the air} */
    function flood(k0, is, known) {
      const seen = new Set([k0]), stack = [k0];   // depth first and down first: in ordinary ground it is deep enough at once
      while (stack.length) {
        cellFromKey(stack.pop(), q3); const [a, b, c] = q3; if (b <= rules.bedrockY || seen.size >= ISLET) return { seen, free: false };
        for (let n = 5; n >= 0; n--) { const d = N6[n], X = a + d[0], Y = b + d[1], Z = c + d[2]; if (Y < 0 || Y >= world.H) continue; if (!world.isLoaded(X, Z)) return { seen, free: false }; const k = cellKey(X, Y, Z); if (seen.has(k) || !is(X, Y, Z)) continue; if (known && clump.get(k) === false) return { seen, free: false }; seen.add(k); stack.push(k); }
      }
      return { seen, free: true };
    }
    function islet(x, y, z) {
      const k0 = cellKey(x, y, z), was = clump.get(k0); if (was !== undefined) return was;
      const { seen, free } = flood(k0, (a, b, c) => soil(a, b, c, world.id(a, b, c)), true), cut = free && !flood(k0, made, false).free;   // a small island that always floated goes on doing so
      if (clump.size > 50000) clump.clear(); for (const k of seen) clump.set(k, cut); return cut;
    }
    let queue = new Set();
    const fallingCount = () => c.fallingBlock.size;
    // removed / replaced: look at the neighbours; added: look at the block itself (it may be floating)
    const sys = { enabled: true, /** is the block here glued on (vanilla/glue)? */ sticky: () => false };
    events.on('blockChanged', (x, y, z, id, old) => {
      if (clump.size && (ground[id] || ground[old])) clump.clear();
      if (!sys.enabled || !world.isLoaded(x, z)) return;
      if (span[id] && !isAnchor(x, y, z, id)) queue.add(cellKey(x, y, z));
      for (const d of N6) queue.add(cellKey(x + d[0], y + d[1], z + d[2]));
      if (linksOn(cog(old))) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) if (linksOn(cog(world.id(x + i, y + j, z + k)))) queue.add(cellKey(x + i, y + j, z + k));
    });
    const p = [0, 0, 0], small = id => registry.shape[id] === SHAPE.CHUNKS;
    /** small blocks hold only what they touch, but a whole block above some of them lies on them (as on a slab: it cannot get any lower): is there a gap between (x,y,z) and its neighbour in direction n? */
    function gap(x, y, z, id, n, nid) { if (!small(id) && !small(nid) || n === 0 && !small(id) || n === 5 && !small(nid)) return false; const d = N6[n]; return !piecesMeet(small(id) ? maskOf(world.state(x, y, z)) : 255, small(nid) ? maskOf(world.state(x + d[0], y + d[1], z + d[2])) : 255, FACE[n]); }
    /** a belt hangs between its axles, however long it is */
    const belt = new Uint8Array(4096); for (const d of registry.defs) if (d?.rotor === 'belt') belt[d.id] = 1; const tied = (x, y, z, id) => belt[id] || sys.sticky(x, y, z);
    /** cogs hold each other by their teeth, also where their blocks only meet at an edge */
    const cog = id => registry.def(id)?.rotor, teeth = (x, y, z, id) => linksOn(cog(id)) ? toothed(cog(id), world.state(x, y, z), d => { const v = world.cell(x + d[0], y + d[1], z + d[2]), r = cog(cellId(v)); return r ? { kind: r, axis: cellState(v) } : null; }) : [];
    /** returns the unheld cells of the structure containing (x,y,z), or [] (held / anchor / not a structure / too big) */
    function check(x, y, z) {
      const id0 = world.id(x, y, z); if (!span[id0] || isAnchor(x, y, z, id0)) return [];
      const comp = new Map(), list = [cellKey(x, y, z)], best = new Map(), work = [];
      comp.set(list[0], id0);
      for (let i = 0; i < list.length; i++) {
        cellFromKey(list[i], p); const [cx, cy, cz] = p, id = comp.get(list[i]);
        for (let n = 0; n < 6; n++) {
          const d = N6[n], ax = cx + d[0], ay = cy + d[1], az = cz + d[2];
          if (ay < 0 || ay >= world.H) continue;
          const k = cellKey(ax, ay, az); if (comp.has(k)) continue;
          const nid = world.id(ax, ay, az); if (nid && gap(cx, cy, cz, id, n, nid)) continue;
          if (nid && (isAnchor(ax, ay, az, nid) || holds[nid] || (!span[nid] && registry.hasCollision(nid) && n === 0))) {
            // held directly: resting on an anchor (or on any solid non-structure block below), or touching one
            const s = tied(cx, cy, cz, id) ? 16 : n === 0 ? span[id] + 1 : span[id];
            if (s > (best.get(list[i]) || 0)) { best.set(list[i], s); work.push(list[i]); }
            continue;
          }
          if (!span[nid]) continue;
          comp.set(k, nid); list.push(k);
          if (list.length > MAX_CELLS) return [];
        }
        for (const d of teeth(cx, cy, cz, id)) { const k = cellKey(cx + d[0], cy + d[1], cz + d[2]); if (!comp.has(k)) { comp.set(k, world.id(cx + d[0], cy + d[1], cz + d[2])); list.push(k); } }
      }
      // propagate (worklist: a cell is looked at again whenever its stability rises; resting on a block can raise it, so
      // this is not a simple descending sweep). Values are small (<= 16), so each cell improves only a few times.
      for (let j = 0; j < work.length; j++) {
        const k = work[j], sv = best.get(k), ck = comp.get(k);
        cellFromKey(k, p); const [cx, cy, cz] = p;
        for (let n = 0; n < 6; n++) {
          const d = N6[n], nk = cellKey(cx + d[0], cy + d[1], cz + d[2]), nid = comp.get(nk); if (nid === undefined || gap(cx, cy, cz, ck, n, nid)) continue;
          const glued = tied(cx + d[0], cy + d[1], cz + d[2], nid);
          if (weak[ck] && !glued && matOf[nid] !== matOf[ck]) continue;       // leaves only hold leaves
          const v = glued ? 16 : n === 5 ? span[nid] + 1 : Math.min(sv - 1, span[nid]);   // the neighbour above rests on this one
          if (v > (best.get(nk) || 0)) { best.set(nk, v); work.push(nk); }
        }
        for (const d of teeth(cx, cy, cz, ck)) { const nk = cellKey(cx + d[0], cy + d[1], cz + d[2]), nid = comp.get(nk); if (nid === undefined) continue; const v = tied(cx + d[0], cy + d[1], cz + d[2], nid) ? 16 : Math.min(sv - 1, span[nid]); if (v > (best.get(nk) || 0)) { best.set(nk, v); work.push(nk); } }
      }
      const out = []; for (const k of list) if (!best.get(k)) out.push(k);
      return out;
    }
    function collapse(keys) {
      // vanilla/physics takes connected pieces of 2+ blocks as rigid bodies (a tree topples as one); it returns the rest
      if (sys.onCollapse) { const n = keys.length; keys = sys.onCollapse(keys); if (!keys.length) { events.emit('collapse', n); return; } }
      // top to bottom would leave holes in the air for a tick; bottom-up keeps the falling column together
      keys.sort((a, b) => (a % 256) - (b % 256));
      for (const k of keys) {
        cellFromKey(k, p); const [x, y, z] = p, v = world.cell(x, y, z), id = cellId(v); if (!span[id]) continue;
        const states = cellStates.at(x, y, z); world.set(x, y, z, 0);
        if (fallingCount() < MAX_FALLING) {   // it is made of what the block is made of, and what burns goes on burning
          const e = entities.spawn('fallingBlock', { x: x + .5, y: y + .5, z: z + .5 }, { vel: { x: 0, y: 0, z: 0 }, matter: { props: registry.props(id), w: .5, h: 1, y0: -.5 }, components: { fallingBlock: { id, state: cellState(v) }, transient: {} } });
          if (states.length) events.emit('loose', e, states);
        } else drop(x, y, z, id, cellState(v));   // too many in the air already: land it at once
      }
      events.emit('collapse', keys.length);
    }
    /** something that fell comes to rest around cell (x, y, z). Small pieces go down by halves, also into a cell that has some already, until they lie on something: left in the air they would fall again and again */
    function rest(x, y, z, id, state) {
      const free = v => !cellId(v) || registry.replaceable[cellId(v)];
      if (!small(id)) { if (small(world.id(x, y, z))) y++; if (!free(world.cell(x, y, z))) return null; world.set(x, y, z, id, state); return [x, y, z]; }
      const all = piecesOf(maskOf(state)), at = (i, h) => { const Y = h + (i >> 1 & 1); return [Y >> 1, i & 5 | (Y & 1) << 1]; };   // h: its height in half blocks
      const fits = h => h >= 0 && all.every(i => { const [Y, j] = at(i, h), v = world.cell(x, Y, z); return cellId(v) === id ? !(maskOf(cellState(v)) >> j & 1) : free(v); });
      let h = y * 2; for (let n = 0; n < 4 && !fits(h); n++) h++; if (!fits(h)) return null; while (fits(h - 1)) h--;
      const cells = new Map(); for (const i of all) { const [Y, j] = at(i, h); cells.set(Y, (cells.get(Y) || 0) | 1 << j); }
      for (const [Y, m] of cells) { const v = world.cell(x, Y, z), sum = cellId(v) === id ? maskOf(cellState(v)) | m : m, whole = registry.def(id).fullBlockId; if (sum === 255 && whole !== undefined) world.set(x, Y, z, whole, 0); else world.set(x, Y, z, id, sum); }
      return [x, h >> 1, z];
    }
    // falling blocks: straight down with gravity; they land in the first free cell above something solid
    const G = 20;
    function land(e, fb, pos) {
      const x = Math.floor(pos.x), z = Math.floor(pos.z); let y = Math.floor(pos.y);
      while (y > 0 && !physics.solidCell(x, y - 1, z) && y > pos.y - 2) y--;
      const at = !brittle[fb.id] && rest(x, y, z, fb.id, fb.state); if (at) events.emit('landed', e, ...at);
      entities.remove(e);
    }
    sys.teeth = teeth; sys.cellOf = k => cellFromKey(k, [0, 0, 0]); sys.keyOf = cellKey;
    Object.defineProperties(sys, { pending: { get: () => queue.size }, falling: { get: fallingCount } });
    // a falling block breaks brittle blocks (leaves) it lands on and keeps falling: a log placed on a canopy, or a cut
    // trunk, comes down through the leaves instead of resting on blocks that could never have held it
    function crush(px, py, pz) {
      const x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz), id = world.id(x, y, z);
      if (!brittle[id] || isAnchor(x, y, z, id)) return false;
      world.set(x, y, z, 0); return true;
    }
    function drop(x, y, z, id, state) {
      if (brittle[id]) return;
      let ly = y; while (ly > 0 && (!physics.solidCell(x, ly - 1, z) || crush(x + .5, ly - .5, z + .5))) ly--;
      rest(x, ly, z, id, state);
    }
    return Object.assign(sys, {
      check,
      update(dt) {
        if (queue.size && sys.enabled) {
          const todo = [...queue]; queue = new Set(); let checks = 0;
          const done = new Set();
          for (const k of todo) {
            if (done.has(k)) continue;
            if (checks >= CHECKS_PER_TICK) { queue.add(k); continue; }
            cellFromKey(k, p); const [x, y, z] = p;
            if (!world.isLoaded(x, z) || !span[world.id(x, y, z)]) continue;
            checks++;
            const lost = check(x, y, z);
            for (const l of lost) done.add(l);
            if (lost.length) collapse(lost);
          }
        }
        for (const [e, fb, pos, vel] of ecs.query('fallingBlock', 'pos', 'vel')) {
          // a block lighter than water does not go down: it floats as a body of its own (vanilla/physics takes it: onFloat)
          if (sys.onFloat && !brittle[fb.id] && (registry.props(fb.id).density ?? 1) < rules.physics.waterDensity && physics.liquidHeight(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)) > .3 && sys.onFloat(e, fb, pos, vel)) continue;
          vel.y = Math.max(-40, vel.y - G * dt);
          const ny = pos.y + vel.y * dt;
          if (physics.pointSolid(pos.x, ny - .5, pos.z) && crush(pos.x, ny - .5, pos.z)) { pos.y = ny; continue; }
          if (physics.pointSolid(pos.x, ny - .5, pos.z) || ny < -5) { pos.y = Math.max(ny, Math.floor(ny - .5) + 1.5); land(e, fb, pos); continue; }
          pos.y = ny;
        }
      },
    });
  },
};

export default { systems: [structure] };
