// Physics (server). See module.js. One Rapier world steps with the server tick (rules.physics.substeps per tick);
// after each tick positions, rotations and velocities are copied into the replicated components.
//
// Collision groups: terrain, grids, small bodies (apples), players (kinematic capsules that push things), wheels.
// Terrain: voxel colliders per 16^3 section (full cubes) + cuboids for shaped blocks (slabs, stairs, beams), built
// only around awake bodies, rebuilt when a block in them changes, dropped when unused. No CCD: Rapier 0.21 panics on
// time-of-impact against voxel shapes; substeps (rules.physics.substeps) keep fast things from tunnelling instead. A body whose terrain is not
// built yet waits (disabled) so nothing falls through the world.
import RAPIER from '../../shared/lib/rapier/rapier.mjs';
import { cellId, cellState, cellLiquid, liqAmount, LIQ_FULL, DIRS } from '../../shared/world/coords.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';
import { partOf, PART, carries, lineDir, beltLinked, RADIUS } from '../../shared/world/belts.js';
import { linksOn, toothed, rotorPlace, fits, turnRotor } from '../../shared/world/rotors.js';
import { AXIS_OF_FACE, TORCH_STATE_OF_FACE, addPiece, axleFor, supports, switchState } from '../../shared/world/placement.js';
import { hangFace, hangsOn } from '../../shared/world/shapes.js';
import { turnAxis } from '../../shared/world/shapes/common.js';
import { maskOf, pieceAhead, piecesMeet, turnPieces, piecesOf, pieceMid } from '../../shared/world/pieces.js';
import { key, kx, ky, kz, N6, unpack, pack, components, qrot, qinv, qmul, rotQ } from './cells.js';

await RAPIER.init();

const G_TERRAIN = 1, G_GRID = 2, G_SMALL = 4, G_PLAYER = 8, G_WHEEL = 16;
const groups = (member, filter) => (member << 16) | filter;
const GROUPS = {
  terrain: groups(G_TERRAIN, G_GRID | G_SMALL | G_WHEEL),
  grid: groups(G_GRID, G_TERRAIN | G_GRID | G_SMALL | G_PLAYER | G_WHEEL),
  small: groups(G_SMALL, G_TERRAIN | G_GRID | G_SMALL | G_PLAYER | G_WHEEL),
  player: groups(G_PLAYER, G_GRID | G_SMALL | G_WHEEL),
  rider: groups(G_PLAYER, G_SMALL | G_WHEEL),   // a player standing on a machine does not hold it down
  soft: groups(G_GRID, G_SMALL | G_PLAYER),
  slide: groups(G_GRID, G_TERRAIN | G_GRID | G_SMALL | G_WHEEL),   // blocks of a machine on their way (players step aside by themselves: their client pushes them)
  wheel: groups(G_WHEEL, G_TERRAIN | G_GRID | G_SMALL | G_PLAYER | G_WHEEL),
};
// a machine's blocks are this much smaller than their cells: exactly flush with a voxel of the terrain Rapier takes the shared face for an overlap and
// shoves the machine a block to the side (a block placed right next to one did that)
const SKIN = .015, snug = (x, y, z) => x * y * z / ((x - 2 * SKIN) * (y - 2 * SKIN) * (z - 2 * SKIN));   // snug: the density that makes up for it
const LOOSE = .045;   // and blocks on their way in a machine (slides) smaller still: they slide past edges they are flush with
const MID = { x: .5, y: .5, z: .5 };
const ON_GRIDS = new Set(['tap', 'liquid', 'bucket']);   // kinds of items (items.json) that can be used on a machine
const S = 16, AXES = [{ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }];   // axis state 0 y, 1 x, 2 z

const physicsWorld = {
  name: 'physicsWorld', order: 52,
  deps: ['ecs', 'world', 'registry', 'shapes', 'rules', 'events', 'entities', 'sessions', 'wind', 'current', 'carry', 'system:structure', 'system:players', 'items', 'validator', 'actions', 'cellStates', 'physics', 'system:matter', 'system:push'],
  create({ ecs, world, registry, shapes, rules, events, entities, sessions, wind, current, carry, 'system:structure': structure, 'system:players': players, items, validator, actions, cellStates, physics, 'system:matter': matter, 'system:push': push }) {
    const P = rules.physics, c = ecs.c, G = P.gravity;
    const rw = new RAPIER.World({ x: 0, y: -G, z: 0 });
    rw.timestep = 1 / (20 * P.substeps); rw.integrationParameters.numSolverIterations = P.solverIterations;
    const props = id => registry.props(id) || {};
    const density = id => props(id).density ?? 1;
    const machine = id => registry.def(id)?.machine || null;
    const small = id => registry.shape[id] === SHAPE.CHUNKS;
    /** the cells whose teeth a cog at k holds on to, without touching its block */
    const teeth = (k, b, map) => { const kind = registry.def(b.id)?.rotor; if (!linksOn(kind)) return []; const to = d => { const x = kx(k) + d[0], y = ky(k) + d[1], z = kz(k) + d[2]; return x < 0 || y < 0 || z < 0 || x > 255 || y > 255 || z > 255 ? -1 : key(x, y, z); }; return toothed(kind, b.state, d => { const o = map.get(to(d)), r = o && registry.def(o.id)?.rotor; return r ? { kind: r, axis: o.state } : null; }).map(to); };
    const lever = id => registry.shape[id] === SHAPE.SWITCH, torch = id => registry.shape[id] === SHAPE.TORCH || lever(id);   // what sits on any one side of a block
    /** what hangs on one block and goes with it: torches, and plants, which stand on the block below. loose: what clings to anything (vines, cobwebs) and holds nothing */
    const hung = id => !!registry.attached[id], offTo = t => hangsOn(registry.shape[t.id], t.state), sideOf = t => hangFace(registry.shape[t.id], t.state), loose = id => !!id && !registry.collision[id] && !hung(id) && !registry.def(id).holds && !registry.flows[id];
    /** does the block s hold the torch or plant t, which lies on its face f? It hangs on one block and holds none */
    const holds = (s, t, f) => sideOf(t) === f && supports(registry, shapes, s.id, s.state, f);
    /** do two neighbouring blocks touch? (small blocks may leave a gap) */
    const linked = (a, b, f) => hung(a.id) ? !hung(b.id) && holds(b, a, f ^ 1) : hung(b.id) ? holds(a, b, f) : !small(a.id) && !small(b.id) || piecesMeet(small(a.id) ? maskOf(a.state) : 255, small(b.id) ? maskOf(b.state) : 255, f);
    const isBrittle = id => !!props(id).brittle;

    // ---- terrain sections ---------------------------------------------------------------------------------------
    const sections = new Map();   // "sx,sy,sz" -> {colliders: [], used: tick, dirty}
    let tick = 0;
    // ---- how blocks feel to bodies, from the same numbers players feel (blocks.json slip, bounce) and the material's friction. Ice decides alone how slippery it
    // is and slime how much it throws back; two ordinary surfaces meet in the middle
    const surface = { friction: [], bounce: [], key: [] }; for (const d of registry.defs) if (d) { const slip = registry.slip[d.id], f = surface.friction[d.id] = slip ? (1 - slip) * 2 : d.props?.friction ?? P.friction, e = surface.bounce[d.id] = registry.bounce[d.id]; surface.key[d.id] = f.toFixed(3) + (slip ? 's' : '') + '_' + e.toFixed(2); }
    const RULE = RAPIER.CoefficientCombineRule, feel = (desc, id, still = 0) => { desc.setFriction(surface.friction[id]).setRestitution(surface.bounce[id] || still); if (registry.slip[id]) desc.setFrictionCombineRule(RULE.Min); if (surface.bounce[id]) desc.setRestitutionCombineRule(RULE.Max); return desc; };
    const SIDES = DIRS;
    const secKey = (sx, sy, sz) => sx + ',' + sy + ',' + sz;
    function buildSection(sx, sy, sz) {
      const cols = [], bands = [], x0 = sx * S, y0 = sy * S, z0 = sz * S, faces = new Map();   // faces: voxel shapes by what they feel like and how thick they are
      // full blocks, and what covers its whole cell (slabs, snow layers), are voxel shapes: Rapier knows the faces that are hidden between two voxels, so nothing
      // that slides over them catches on an edge that is not there. The rest (stairs, beams, posts): their boxes, with runs of identical boxes along x merged
      const runs = new Map();   // "surface,y,z,box" -> [[xStart, xEnd], ...]
      const voxel = (id, x, y, z, low, h) => { const u = surface.key[id], k = h === 1 && !low ? u : u + '|' + y + '|' + low + '|' + h; let f = faces.get(k); if (!f) faces.set(k, f = { id, list: [], y: h === 1 && !low ? 0 : y + low, h }); if (h === 1 && !low) f.list.push(x, y, z); else f.list.push(x, 0, z); };
      for (let y = 0; y < S; y++) {
        const wy = y0 + y; if (wy < 0 || wy >= world.H) continue;
        for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
          const v = world.cell(x0 + x, wy, z0 + z), id = cellId(v);
          if (!id || !registry.collision[id]) continue;
          if (registry.def(id).rotor === 'belt' && carries(cellState(v))) { bands.push([x0 + x, wy, z0 + z, id, cellState(v)]); continue; }
          const info = shapes.info(id, cellState(v));
          if (!info.collides) continue;
          if (registry.shape[id] === SHAPE.CUBE || info.boxes.length === 1 && isFull(info.boxes[0])) { voxel(id, x, y, z, 0, 1); continue; }
          if (registry.flows[id]) { if (info.boxes[0] && info.boxes[0][4] >= .5) voxel(id, x, y, z, 0, 1); continue; }   // loose sand: full or nothing
          const q = info.boxes[0]; if (info.boxes.length === 1 && q[0] <= 0 && q[2] <= 0 && q[3] >= 1 && q[5] >= 1) { voxel(id, x, y, z, q[1], q[4] - q[1]); continue; }
          for (const b of info.boxes) {
            const k = id + ',' + y + ',' + z + ',' + b.slice(0, 6).join(','); let r = runs.get(k);
            if (!r) runs.set(k, r = []);
            const last = r[r.length - 1];
            if (last && last[1] === x - 1 && b[0] <= 0 && b[3] >= 1) last[1] = x; else r.push([x, x]);
          }
        }
      }
      for (const [k, list] of runs) {
        const [id, y, z, ...b] = k.split(',').map(Number);
        for (const [xa, xb] of list) {
          const w = (xb - xa) + (b[3] - b[0]);
          const d = RAPIER.ColliderDesc.cuboid(w / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2)
            .setTranslation(x0 + xa + b[0] + w / 2, y0 + y + (b[1] + b[4]) / 2, z0 + z + (b[2] + b[5]) / 2).setCollisionGroups(GROUPS.terrain);
          cols.push(rw.createCollider(feel(d, id)));
        }
      }
      // belts that carry: one smooth board from end to end, round at the ends, without friction: the band takes along what lies on it (carried)
      const at = new Map(bands.map(q => [q.slice(0, 3).join(), q])), slick = (d, id) => cols.push(rw.createCollider(feel(d, id).setFriction(0).setFrictionCombineRule(RULE.Min).setCollisionGroups(GROUPS.terrain)));
      for (const q of bands) {
        const d = lineDir(q[4]), next = (c, s) => { const o = at.get([c[0] + d[0] * s, c[1] + d[1] * s, c[2] + d[2] * s].join()); return o && beltLinked(c[4], o[4], d.map(v => v * s || 0)) ? o : null; }; if (next(q, -1)) continue;
        let last = q; for (let o; (o = next(last, 1));) last = o; const u0 = partOf(q[4]) === PART.START ? 0 : .5, u1 = partOf(last[4]) === PART.END ? 0 : .5, a = [0, 1, 2].map(i => q[i] + .5 - d[i] * u0), b = [0, 1, 2].map(i => last[i] + .5 + d[i] * u1), w = 7 / 16, alongX = d[0] !== 0;
        // seen from the side it is a stadium; where it goes on in the next section it is round too and reaches in there, so nothing catches on the seam
        const e = d.map(v => v / Math.hypot(...d)), n = alongX ? [-e[1], e[0], 0] : [0, e[2], -e[1]], pts = [];
        for (const [p, s] of [[a, -1], [b, 1]]) for (let k = 0; k <= 8; k++) { const t = (k / 8 - .5) * Math.PI, c = Math.cos(t) * RADIUS * s, h = Math.sin(t) * RADIUS; for (const side of [-w, w]) for (let i = 0; i < 3; i++) pts.push(p[i] + e[i] * c + n[i] * h + (i === (alongX ? 2 : 0) ? side : 0)); }
        const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(pts)); if (hull) slick(hull, q[3]);
      }
      cols.faces = [];
      for (const f of faces.values()) { const col = rw.createCollider(feel(RAPIER.ColliderDesc.voxels(new Int32Array(f.list), { x: 1, y: f.h, z: 1 }).setTranslation(x0, y0 + f.y, z0).setCollisionGroups(GROUPS.terrain), f.id)); cols.push(col); cols.faces.push({ col, y: f.y, h: f.h }); }
      return cols;
    }
    /** voxel shapes that touch tell each other which faces are covered: the ones of this section among themselves and with those of its neighbours */
    function join(list, sx, sy, sz) {
      const pair = (a, b, i, j, k) => { if (a.h !== b.h) return; const dy = (b.y - a.y) / a.h + j * S / a.h; if (Math.abs(dy - Math.round(dy)) < 1e-6 && Math.abs(dy) <= S / a.h + 1) a.col.combineVoxelStates(b.col, i * S, Math.round(dy), k * S); };
      for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) pair(list[a], list[b], 0, 0, 0);
      for (const [i, j, k] of SIDES) { const o = sections.get(secKey(sx + i, sy + j, sz + k)); if (o && !o.dirty) for (const a of list) for (const b of o.colliders.faces || []) pair(a, b, i, j, k); }
    }
    const isFull = b => b[0] <= 0 && b[1] <= 0 && b[2] <= 0 && b[3] >= 1 && b[4] >= 1 && b[5] >= 1;
    function dropSection(s) { for (const col of s.colliders) rw.removeCollider(col, false); s.colliders = []; }
    let builtThisTick = 0;
    /** make sure the terrain around a box is built; false if some of it is not ready yet (budget or unloaded column) */
    function ensure(x0, y0, z0, x1, y1, z1) {
      let ok = true;
      for (let sx = Math.floor(x0 / S); sx <= Math.floor(x1 / S); sx++)
        for (let sz = Math.floor(z0 / S); sz <= Math.floor(z1 / S); sz++) {
          if (!world.isLoaded(sx * S + 8, sz * S + 8)) { ok = false; continue; }
          for (let sy = Math.max(0, Math.floor(y0 / S)); sy <= Math.min(world.H / S - 1, Math.floor(y1 / S)); sy++) {
            const k = secKey(sx, sy, sz); let s = sections.get(k);
            if (s && !s.dirty) { s.used = tick; continue; }
            if (builtThisTick >= P.sectionBudget) { ok = false; continue; }
            builtThisTick++;
            if (s) dropSection(s); else sections.set(k, s = { colliders: [] });
            s.colliders = buildSection(sx, sy, sz); s.dirty = false; s.used = tick; join(s.colliders.faces, sx, sy, sz);
          }
        }
      return ok;
    }
    events.on('blockChanged', (x, y, z) => {
      // a block at a section's edge also covers faces of the next section
      const mark = (a, b, d) => { const s = sections.get(secKey(Math.floor(a / S), Math.floor(b / S), Math.floor(d / S))); if (s) s.dirty = true; }; mark(x, y, z); for (const [i, j, k] of SIDES) mark(x + i, y + j, z + k);
    });

    // ---- bodies ---------------------------------------------------------------------------------------------------
    push.kind('machine', { has: e => bodies.has(e), all: () => bodies.keys(), spot: e => bodies.get(e).body.translation(), take(e, v) { const b = bodies.get(e).body, m = b.mass(); b.applyImpulse({ x: v.x * m, y: v.y * m, z: v.z * m }, true); return true; } });
    const bodies = new Map();   // entity -> {kind, body, colliders, r (bounding radius), ...}
    const byHandle = new Map(); // rapier body handle -> entity
    const tmp = { x: 0, y: 0, z: 0 };

    function setTransform(e, rb) {
      const t = rb.translation(), q = rb.rotation(), v = rb.linvel(), p = c.pos.get(e), r = c.rot.get(e), vel = c.vel.get(e);
      if (p) { p.x = t.x; p.y = t.y; p.z = t.z; }
      if (r) { r.x = q.x; r.y = q.y; r.z = q.z; r.w = q.w; }
      if (vel) { vel.x = v.x; vel.y = v.y; vel.z = v.z; }
      if (c.grid.has(e)) {
        const center = rb.worldCom(), spin = rb.angvel();
        c.deckMotion.set(e, {
          cx: center.x, cy: center.y, cz: center.z,
          wx: spin.x, wy: spin.y, wz: spin.z,
        });
      }
    }
    function makeBody(e, desc) {
      const rb = rw.createRigidBody(desc); byHandle.set(rb.handle, e); return rb;
    }
    function removeBody(e) {
      const b = bodies.get(e); if (!b) return; for (const s of b.slides || []) dropSlide(s);
      for (const w of b.wheels || []) { byHandle.delete(w.body.handle); rw.removeRigidBody(w.body); }
      byHandle.delete(b.body.handle); rw.removeRigidBody(b.body); bodies.delete(e); wind.hot.delete(e);
    }

    // grids: one voxel collider per material density (mass follows the blocks), wheels as jointed bodies
    function gridColliders(b, cellMap) {
      for (const col of b.colliders) rw.removeCollider(col, false);
      const rolling = (b.wheels || []).map(w => ({ t: w.body.translation(), q: w.body.rotation(), v: w.body.linvel(), a: w.body.angvel() }));   // wheels keep turning when the machine changes
      for (const w of b.wheels || []) { byHandle.delete(w.body.handle); rw.removeRigidBody(w.body); }
      const hostOf = k => { for (const s of b.slides) if (s.keys.has(k)) return s; return null; }; for (const s of b.slides) s.cols = [];
      const add = (desc, s) => { const col = rw.createCollider(s ? desc.setCollisionGroups(GROUPS.slide) : desc, s ? s.body : b.body); b.colliders.push(col); if (s) s.cols.push(col); };
      b.colliders = []; b.wheels = []; b.lift = []; b.burners = []; b.torches = []; b.brittle = 0;
      const byDensity = new Map(); let r2 = 0, n = 0, cx = 0, cy = 0, cz = 0;
      for (const [k, blk] of cellMap) {
        const x = kx(k), y = ky(k), z = kz(k), m = machine(blk.id), host = b.slides.length ? hostOf(k) : null;
        cx += x + .5; cy += y + .5; cz += z + .5; n++;
        if (isBrittle(blk.id) && registry.collision[blk.id]) b.brittle++;
        if (m && m.wheel) { b.wheels.push({ k, x, y, z, axis: blk.state % 3, host }); continue; }
        if (m && m.lift) b.lift.push(k);
        if (m && m.burner) b.burners.push(k);
        if (registry.breaksInLiquid[blk.id]) b.torches.push(k);
        if (!registry.collision[blk.id] || registry.def(blk.id).ghost) continue;
        const bxs = shapes.info(blk.id, blk.state).boxes;
        if (!(bxs.length === 1 && isFull(bxs[0]))) {   // beams, slabs, stairs: their real boxes (a beam deck is thin)
          for (const q of bxs) add(feel(RAPIER.ColliderDesc.cuboid((q[3] - q[0]) / 2 - (host ? LOOSE : SKIN), (q[4] - q[1]) / 2 - (host ? LOOSE : SKIN), (q[5] - q[2]) / 2 - (host ? LOOSE : SKIN))
            .setTranslation(x + (q[0] + q[3]) / 2, y + (q[1] + q[4]) / 2, z + (q[2] + q[5]) / 2).setDensity(density(blk.id) * snug(q[3] - q[0], q[4] - q[1], q[5] - q[2])).setCollisionGroups(GROUPS.grid), blk.id, .05), host);
          continue;
        }
        // brittle blocks (leaves) only touch players and small things: a canopy never props up a falling tree
        const soft = isBrittle(blk.id), d = soft + '/' + density(blk.id) + '/' + surface.key[blk.id] + '/' + b.slides.indexOf(host); let part = byDensity.get(d); if (!part) byDensity.set(d, part = { soft, dens: density(blk.id), id: blk.id, host, list: [] });
        part.list.push(x, y, z);
      }
      b.center = { x: cx / Math.max(1, n), y: cy / Math.max(1, n), z: cz / Math.max(1, n) };
      for (const [k] of cellMap) r2 = Math.max(r2, (kx(k) + .5 - b.center.x) ** 2 + (ky(k) + .5 - b.center.y) ** 2 + (kz(k) + .5 - b.center.z) ** 2);
      b.r = Math.sqrt(r2) + .9;
      // hard blocks: cuboids from a greedy merge of the cells (a log is one box; cheaper than voxels against terrain);
      // soft ones (leaves): one voxel shape that only meets players and small things (unless there is nothing but leaves: then they have to land on something)
      for (const { soft, dens, id, host, list } of byDensity.values()) {
        if (soft) { b.colliders.push(rw.createCollider(feel(RAPIER.ColliderDesc.voxels(new Int32Array(list), { x: 1, y: 1, z: 1 }).setDensity(dens).setCollisionGroups(b.brittle === cellMap.size ? GROUPS.grid : GROUPS.soft), id), host ? host.body : b.body)); continue; }
        for (const [x0, y0, z0, x1, y1, z1] of greedyBoxes(list))
          add(feel(RAPIER.ColliderDesc.cuboid((x1 - x0) / 2 - (host ? LOOSE : SKIN), (y1 - y0) / 2 - (host ? LOOSE : SKIN), (z1 - z0) / 2 - (host ? LOOSE : SKIN)).setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
            .setDensity(dens * snug(x1 - x0, y1 - y0, z1 - z0)).setCollisionGroups(GROUPS.grid), id, .05), host);
      }
      // wheels: a cylinder on a revolute joint around the axle, at the wheel cell's centre
      const q = b.body.rotation();
      for (const w of b.wheels) {
        const on = w.host ? w.host.body : b.body, t = on.translation(), local = { x: w.x + .5, y: w.y + .5, z: w.z + .5 }, wp = qrot(q, local);
        const at = { x: t.x + wp.x, y: t.y + wp.y, z: t.z + wp.z }, was = rolling.find(o => Math.hypot(o.t.x - at.x, o.t.y - at.y, o.t.z - at.z) < .3);
        const wb = rw.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setRotation(was ? was.q : q).setCanSleep(true).setAngularDamping(P.wheelDrag));
        if (was) { wb.setLinvel(was.v, true); wb.setAngvel(was.a, true); }
        const ax = AXES[w.axis === 0 ? 1 : w.axis];   // a wheel's axle is horizontal: state 0 (placed on a top face) counts as x
        // Rapier cylinders stand along y: turn them onto the axle
        const rot = ax.x ? { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 } : { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
        rw.createCollider(RAPIER.ColliderDesc.cylinder(.34, P.wheelRadius).setRotation(rot).setDensity(.6).setFriction(1.2).setRestitution(0).setCollisionGroups(GROUPS.wheel), wb);
        const j = rw.createImpulseJoint(RAPIER.JointData.revolute(local, { x: 0, y: 0, z: 0 }, ax), on, wb, true);
        j.setContactsEnabled(false);
        w.body = wb; w.joint = j; w.axisV = ax; byHandle.set(wb.handle, b.e);
      }
      if (b.wheels.length) { if (!c.wheels.has(b.e)) c.wheels.set(b.e, { a: new Float32Array(b.wheels.length) }); else c.wheels.get(b.e).a = new Float32Array(b.wheels.length); }
      else c.wheels.delete(b.e);
      b.linDamp = P.airDrag + (b.lift.length ? P.balloonDrag : 0);
      b.body.setLinearDamping(b.linDamp); b.body.setAngularDamping(P.angularDrag + (b.lift.length ? P.balloonDrag : 0));
    }
    // ---- slides: blocks of a machine on their way to a new place in it (vanilla/piston). In grid.cells they are there already; for a moment they are a body of their
    // own on a rail (a prismatic joint with a motor), so whatever they press against presses back: the ground lifts the machine, a wall sends it off
    /** {keys (new cells), dir (local, one block), body, joint, p: 0..1 how far, cols, met} */
    function newSlide(b, keys, dir) {
      const q = b.body.rotation(), t = b.body.translation(), o = qrot(q, { x: -dir[0], y: -dir[1], z: -dir[2] }), body = rw.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(t.x + o.x, t.y + o.y, t.z + o.z).setRotation(q).setLinvel(b.body.linvel().x, b.body.linvel().y, b.body.linvel().z).setAngvel(b.body.angvel()).setAdditionalMass(.05).setAdditionalSolverIterations(40));   // many passes: a light head has to carry a heavy machine
      const k0 = keys[0], at = { x: kx(k0) + .5, y: ky(k0) + .5, z: kz(k0) + .5 }, jd = RAPIER.JointData.prismatic(at, at, { x: dir[0], y: dir[1], z: dir[2] }); jd.limitsEnabled = true; jd.limits = [-1, 0];
      const joint = rw.createImpulseJoint(jd, b.body, body, true); joint.setContactsEnabled(false); joint.configureMotorModel(RAPIER.MotorModel.ForceBased); byHandle.set(body.handle, b.e);
      const s = { keys: new Set(keys), at, dir, body, joint, p: 0, cols: [], met: new Set() }; b.slides.push(s); return s;
    }
    function dropSlide(s) { if (!s.body) return; byHandle.delete(s.body.handle); rw.removeRigidBody(s.body); s.body = null; }
    /** a slide's speed along its rail in this tick (blocks/s); railed: how far it is (0..1) */
    function drive(b, s, speed) { b.body.wakeUp(); s.body.wakeUp(); s.joint.configureMotor(0, speed, 0, 100 * b.body.mass()); for (const col of s.cols) rw.contactPairsWith(col, o => { const e = byHandle.get(o.parent()?.handle); if (e !== undefined && e !== b.e) s.met.add(e); }); }
    function railed(b, s) { const t = b.body.translation(), u = s.body.translation(), w = qrot(s.body.rotation(), s.at), l = qrot(qinv(b.body.rotation()), { x: u.x + w.x - t.x, y: u.y + w.y - t.y, z: u.z + w.z - t.z }), a = s.at; return s.p = 1 + (l.x - a.x) * s.dir[0] + (l.y - a.y) * s.dir[1] + (l.z - a.z) * s.dir[2]; }
    /** its blocks are ordinary blocks of the machine again (call setCells or gridColliders afterwards) */
    function endSlide(b, s) { b.slides = b.slides.filter(o => o !== s); dropSlide(s); }
    /** a machine's blocks change and some of them travel. moves: [{from: [cell keys], extra: [new cells that come with them], dir}] -> slides (null where nothing travels). keep = a cell of the piece that stays this entity */
    function slideCells(e, map, moves, keep) {
      const b = bodies.get(e), step = d => key(0, 0, 0) + d[0] + d[1] * 256 + d[2] * 65536, to = new Map(); for (const m of moves) for (const k of m.from) to.set(k, k + step(m.dir));
      const out = new Map(); for (const [name, l] of b.states) { const n = new Map(); for (const [k, v] of l) { if (to.has(k)) { if (matter.stays(name)) n.set(to.get(k), v); } else if (!n.has(k)) n.set(k, v); } if (n.size) out.set(name, n); } b.states = out;
      for (const [, rd] of c.riding) if (rd.grid === e) for (const m of moves) if (m.from.some(k => Math.abs(rd.l.x - kx(k) - .5) < .6 && Math.abs(rd.l.y - ky(k) - .5) < .6 && Math.abs(rd.l.z - kz(k) - .5) < .6)) { rd.l.x += m.dir[0]; rd.l.y += m.dir[1]; rd.l.z += m.dir[2]; break; }
      const made = moves.map(m => { const keys = [...m.from.map(k => to.get(k)), ...(m.extra || [])]; return keys.length ? newSlide(b, keys, m.dir) : null; }); setCells(e, map, keep); return made;
    }
    /** what a slide touched on its way gets speed (at most `speed` in direction d; exactly that much when it is flung) */
    function release(met, d, speed, fling, v0 = 0) {
      for (const e of met) { const b = bodies.get(e); if (!b) continue; for (const q of [b.body, ...(b.wheels || []).map(w => w.body)]) { const v = q.linvel(), a = v.x * d.x + v.y * d.y + v.z * d.z - v0; if (a > speed || fling && a > .5) q.setLinvel({ x: v.x + d.x * (speed - a), y: v.y + d.y * (speed - a), z: v.z + d.z * (speed - a) }, true); } }
    }

    function addGrid(e) {
      const g = c.grid.get(e), p = c.pos.get(e), r = c.rot.get(e) || { x: 0, y: 0, z: 0, w: 1 }, v = c.vel.get(e) || { x: 0, y: 0, z: 0 };
      const rb = makeBody(e, RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(r).setLinvel(v.x, v.y, v.z).setCanSleep(true));
      const b = { kind: 'grid', e, body: rb, colliders: [], wheels: [], cells: unpack(g.cells), slides: [], heat: 0, age: 0, shed: false, states: new Map(), edits: new Map(), dirty: false, rev: g.rev };
      // elements that were on the blocks when they came loose: {layer: [cell key, ...]} or Maps with their values
      const seed = c.gridSeed.get(e); if (seed) { for (const [name, l] of seed instanceof Map ? seed : Object.entries(seed)) b.states.set(name, l instanceof Map ? l : new Map(l.map(k => [k, { t: 0, next: Math.random() }]))); b.dirty = true; c.gridSeed.delete(e); }
      bodies.set(e, b); gridColliders(b, b.cells);
      const sp = c.gridSpin.get(e); if (sp) { rb.setAngvel(sp, true); c.gridSpin.delete(e); }
      return b;
    }
    function addRigid(e) {
      const rg = c.rigid.get(e), p = c.pos.get(e), v = c.vel.get(e) || { x: 0, y: 0, z: 0 };
      const rb = makeBody(e, RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setLinvel(v.x, v.y, v.z).setCanSleep(true).setLinearDamping(.1).setAngularDamping(P.rollingDrag));
      const d = entities.props(e)?.density ?? 1;
      // a ball shape panics against voxel colliders in Rapier 0.21 (tools/tests/physics.test.mjs checks): a capsule with
      // (almost) no middle rolls the same
      rw.createCollider(RAPIER.ColliderDesc.capsule(.002, rg.radius).setDensity(d).setRestitution(rg.restitution ?? .3).setFriction(rg.friction ?? .6).setCollisionGroups(GROUPS.small), rb);
      const b = { kind: 'rigid', e, body: rb, r: rg.radius + .5, radius: rg.radius, density: d };
      bodies.set(e, b); return b;
    }
    ecs.onRemove('grid', e => removeBody(e));
    ecs.onRemove('rigid', e => removeBody(e));

    // players: kinematic capsules that push what they walk into
    const capsules = new Map();
    events.on('leave', s => { const b = capsules.get(s.id); if (b) { rw.removeRigidBody(b); capsules.delete(s.id); } });
    function movePlayers() {
      for (const s of sessions) {
        const p = sessions.pos(s); if (!p) continue;
        let b = capsules.get(s.id);
        if (!b) { b = rw.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y + .9, p.z)); rw.createCollider(RAPIER.ColliderDesc.capsule(.55, .3).setCollisionGroups(GROUPS.player), b); capsules.set(s.id, b); }
        const o = b.translation(), to = { x: p.x, y: p.y + .9, z: p.z };
        if (Math.hypot(o.x - to.x, o.y - to.y, o.z - to.z) > 2.5) b.setTranslation(to, false); else b.setNextKinematicTranslation(to);   // who is teleported does not hit a machine there at a thousand blocks a second
        // standing on a grid (a short ray down from the feet hits one): ride it instead of pinning it in place
        const hit = rw.castRay(new RAPIER.Ray({ x: p.x, y: p.y + .05, z: p.z }, { x: 0, y: -1, z: 0 }), .4, true, undefined, groups(G_PLAYER, G_GRID));
        const col = b.collider(0), want = hit ? GROUPS.rider : GROUPS.player;
        if (col.collisionGroups() !== want) col.setCollisionGroups(want);
      }
    }

    // ---- grids from world blocks, and back ---------------------------------------------------------------------------
    /** turn world cells [[x,y,z],...] into a grid entity (the blocks leave the world). opts.spin: angular velocity */
    /** what hangs on these cells of the world and is not among them: torches and plants, and vines and cobwebs that touch nothing else */
    function hanging(list) {
      const have = new Set(list.map(q => q.join())), out = [], look = [...list];
      for (let i = 0; i < look.length; i++) for (let f = 0; f < 6; f++) {
        const q = [look[i][0] + N6[f][0], look[i][1] + N6[f][1], look[i][2] + N6[f][2]], v = world.cell(...q), t = { id: cellId(v), state: cellState(v) }; if (!t.id || have.has(q.join()) || registry.collision[t.id]) continue;
        const o = world.cell(...look[i]); if (!(hung(t.id) ? holds({ id: cellId(o), state: cellState(o) }, t, f) : loose(t.id) && !world.isNatural(...q) && !N6.some(n => { const w = [q[0] + n[0], q[1] + n[1], q[2] + n[2]]; return registry.collision[world.id(...w)] && !have.has(w.join()); }))) continue; have.add(q.join()); out.push(q); if (!hung(t.id)) look.push(q);
      }
      return out;
    }
    function gridFromWorld(list, opts = {}) {
      if (!list.length) return 0;
      list = [...hanging(list), ...list];   // first, so that nothing finds its support gone
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      const also = opts.also || [];   // [x, y, z, id, state]: cells that are only in the grid
      for (const [x, y, z] of [...list, ...also]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z); }
      if (x1 - x0 > 250 || y1 - y0 > 250 || z1 - z0 > 250) return 0;
      const map = new Map();
      for (const [x, y, z] of list) { const v = world.cell(x, y, z), id = cellId(v); if (id) map.set(key(x - x0, y - y0, z - z0), { id, state: cellState(v) }); }
      if (!map.size) return 0; for (const [x, y, z, id, state] of also) map.set(key(x - x0, y - y0, z - z0), { id, state });
      const seed = {}; for (const [x, y, z] of list) for (const n of cellStates.at(x, y, z)) if (matter.stays(n)) (seed[n] ||= []).push(key(x - x0, y - y0, z - z0));   // what burns goes on burning
      for (const [x, y, z] of list) world.set(x, y, z, 0);
      const comps = opts.spin ? { gridSpin: opts.spin } : {};
      const e = entities.spawn('grid', { x: x0, y: y0, z: z0 }, { vel: { x: 0, y: 0, z: 0 }, components: { grid: { rev: 1, cells: pack(map) }, rot: { x: 0, y: 0, z: 0, w: 1 }, gridOrigin: { collapse: !!opts.collapse }, gridSeed: seed, ...comps } });
      return e;
    }
    const gridCount = () => c.grid.size;
    // collapses (vanilla/structure) become grids: trees topple away from the nearest player, buildings fall in pieces
    structure.onCollapse = keys => {
      if (gridCount() >= P.maxGrids) return keys;
      const cells = new Map();
      for (const k of keys) { const [x, y, z] = structure.cellOf(k); cells.set(x + ',' + y + ',' + z, [x, y, z]); }
      // connected pieces
      const seen = new Set(), pieces = [];
      for (const [k0, c0] of cells) {
        if (seen.has(k0)) continue; const piece = [c0]; seen.add(k0);
        for (let i = 0; i < piece.length; i++) for (const [dx, dy, dz] of [...N6, ...structure.teeth(...piece[i], world.id(...piece[i]))]) {   // cogs by their teeth too
          const q = [piece[i][0] + dx, piece[i][1] + dy, piece[i][2] + dz], qk = q.join(','); if (cells.has(qk) && !seen.has(qk)) { seen.add(qk); piece.push(q); }
        }
        pieces.push(piece);
      }
      const rest = [];
      for (const piece of pieces) {
        // single blocks keep falling the simple way (they land as blocks); big pieces too, past the limits
        if (piece.length < 2 && !hanging(piece).length || piece.length > P.maxGridCells || gridCount() >= P.maxGrids) { for (const [x, y, z] of piece) rest.push(structure.keyOf(x, y, z)); continue; }
        let cx = 0, cz = 0, cy = Infinity; for (const [x, y, z] of piece) { cx += x + .5; cz += z + .5; cy = Math.min(cy, y); }
        cx /= piece.length; cz /= piece.length;
        // a tall narrow piece (a tree) tips over, away from whoever is closest
        let spin = null; const near = sessions.nearest(cx, cy, cz);
        if (near) { const q = sessions.pos(near.session); let dx = cx - q.x, dz = cz - q.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; spin = { x: dz * P.treeTip, y: 0, z: -dx * P.treeTip }; }
        if (!gridFromWorld(piece, { spin, collapse: true })) for (const [x, y, z] of piece) rest.push(structure.keyOf(x, y, z));
      }
      return rest;
    };

    function setCells(e, map, anchor = -1) {
      const b = bodies.get(e), g = c.grid.get(e); if (!b || !g) return;
      for (const [k, t] of [...map]) if (hung(t.id)) { const d = offTo(t), x = kx(k) + d[0], y = ky(k) + d[1], z = kz(k) + d[2], s = x >= 0 && y >= 0 && z >= 0 && x < 256 && y < 256 && z < 256 && map.get(key(x, y, z)); if (!s || !holds(s, t, sideOf(t))) map.delete(k); }   // what it hung on is gone
      if (!map.size) { entities.remove(e); return; } if (anchor < 0 && b.anchor >= 0) anchor = b.anchor;   // sails stay with their hub
      const parts = components(map, linked, teeth).filter(l => l.some(k => registry.collision[map.get(k).id])); if (!parts.length) { entities.remove(e); return; }   // vines alone are no machine
      if (anchor >= 0 && parts.length > 1) { const i = parts.findIndex(l => l.includes(anchor)); if (i > 0) parts.unshift(...parts.splice(i, 1)); }
      const keep = new Map(parts[0].map(k => [k, map.get(k)]));
      // other pieces fly off as their own grids, same transform and velocity
      for (let i = 1; i < parts.length; i++) {
        let x0 = 255, y0 = 255, z0 = 255; for (const k of parts[i]) { x0 = Math.min(x0, kx(k)); y0 = Math.min(y0, ky(k)); z0 = Math.min(z0, kz(k)); }
        const m = new Map(parts[i].map(k => [key(kx(k) - x0, ky(k) - y0, kz(k) - z0), map.get(k)]));
        const t = b.body.translation(), q = b.body.rotation(), off = qrot(q, { x: x0, y: y0, z: z0 }), v = b.body.linvel();
        const ne = entities.spawn('grid', { x: t.x + off.x, y: t.y + off.y, z: t.z + off.z }, { vel: { x: v.x, y: v.y, z: v.z }, components: { grid: { rev: 1, cells: pack(m) }, rot: { x: q.x, y: q.y, z: q.z, w: q.w }, gridSpin: b.body.angvel(), gridSeed: moveStates(b, new Set(parts[i]), k => key(kx(k) - x0, ky(k) - y0, kz(k) - z0), true) } });
        if (c.gridOrigin.get(e)) c.gridOrigin.set(ne, { ...c.gridOrigin.get(e) });
      }
      b.cells = keep; g.cells = pack(keep); g.rev++; b.rev = g.rev;
      b.states = moveStates(b, keep); b.dirty = true;
      for (const s of [...b.slides]) { for (const k of s.keys) if (!keep.has(k)) s.keys.delete(k); if (!s.keys.size) endSlide(b, s); }
      gridColliders(b, keep); b.body.wakeUp();
    }
    /** some of a machine's blocks become a machine of their own, where they are. also: [[cell key, id, state], ...] that come with them. -> {e, off: how far its cells were moved} */
    function takeOff(e, keys, also = []) {
      const b = bodies.get(e), all = [...keys, ...also.map(q => q[0])], [x0, y0, z0] = [kx, ky, kz].map(f => Math.min(...all.map(f))), off = key(x0, y0, z0), m = new Map(keys.map(k => [k - off, b.cells.get(k)])); for (const [k, id, state] of also) m.set(k - off, { id, state });
      const t = b.body.translation(), q = b.body.rotation(), o = qrot(q, { x: x0, y: y0, z: z0 }), v = b.body.linvel(), rest = new Map(b.cells); for (const k of keys) rest.delete(k);
      const ne = entities.spawn('grid', { x: t.x + o.x, y: t.y + o.y, z: t.z + o.z }, { vel: { x: v.x, y: v.y, z: v.z }, components: { grid: { rev: 1, cells: pack(m) }, rot: { x: q.x, y: q.y, z: q.z, w: q.w }, gridSpin: b.body.angvel(), gridSeed: moveStates(b, new Set(keys), k => k - off, true) } });
      setCells(e, rest, also[0]?.[0] ?? -1); return { e: ne, off };
    }
    // ---- hinges (vanilla/windmill): a machine that turns about an axle of the world (it is moved, nothing stops it: whoever turns it looks where it goes) or of another machine (a joint with a motor)
    function hinge(b, on, at, onAt, ax) {
      if (!on) { b.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); b.fixed = true; return null; }
      const j = rw.createImpulseJoint(RAPIER.JointData.revolute(onAt, at, ax), on.body, b.body, true); j.setContactsEnabled(false); j.configureMotorModel(RAPIER.MotorModel.ForceBased); return j;
    }
    function unhinge(b, joint) { if (b.fixed) { b.fixed = false; b.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); } if (joint?.isValid()) rw.removeImpulseJoint(joint, true); }
    const placing = [];   // fn(e, x, y, z) -> why no block may go into this cell of machine e, or nothing
    const locks = [];   // fn({list} cells of the world | {e} a machine) -> why the wrench cannot take it now, or nothing
    const locked = q => { for (const f of locks) { const why = f(q); if (why) return why; } return null; };
    /** make room below the local origin: every cell moves up by s = [x, y, z] and the origin down (the blocks stay where they are). false = it would get too big */
    function grow(e, s) {
      const b = bodies.get(e), [sx, sy, sz] = s, map = new Map(), up = k => key(kx(k) + sx, ky(k) + sy, kz(k) + sz); for (const [k, v] of b.cells) { if (kx(k) + sx > 255 || ky(k) + sy > 255 || kz(k) + sz > 255) return false; map.set(up(k), v); }
      const off = qrot(b.body.rotation(), { x: -sx, y: -sy, z: -sz }); for (const rb of [b.body, ...b.slides.map(o => o.body)]) { const t = rb.translation(); rb.setTranslation({ x: t.x + off.x, y: t.y + off.y, z: t.z + off.z }, true); }
      for (const [, rd] of c.riding) if (rd.grid === e) { rd.l.x += sx; rd.l.y += sy; rd.l.z += sz; }
      b.states = moveStates(b, b.cells, up); b.dirty = true; for (const o of b.slides) { o.keys = new Set([...o.keys].map(up)); o.at = { x: o.at.x + sx, y: o.at.y + sy, z: o.at.z + sz }; } if (b.edits.size) b.edits = new Map([...b.edits].map(([k, v]) => [up(k), v]));
      if (b.anchor >= 0) b.anchor = up(b.anchor); const g = c.grid.get(e); g.shift = (g.shift || 0) + key(sx, sy, sz); b.cells = map; return true;
    }
    /** world position of a grid cell's centre */
    function cellWorld(b, k, out = { x: 0, y: 0, z: 0 }, at = MID) {
      const t = b.body.translation(), q = b.body.rotation(); qrot(q, { x: kx(k) + at.x, y: ky(k) + at.y, z: kz(k) + at.z }, out);
      out.x += t.x; out.y += t.y; out.z += t.z; return out;
    }
    /** grid cell under a world point (or -1) */
    function cellAt(b, x, y, z) {
      const t = b.body.translation(), l = qrot(qinv(b.body.rotation()), { x: x - t.x, y: y - t.y, z: z - t.z });
      const lx = Math.floor(l.x), ly = Math.floor(l.y), lz = Math.floor(l.z);
      return lx < 0 || ly < 0 || lz < 0 || lx > 255 || ly > 255 || lz > 255 ? -1 : key(lx, ly, lz);
    }

    // ---- requests on grid blocks ---------------------------------------------------------------------------------------
    const REACH = rules.player.reach + 1.5;
    function reachable(s, b, k, more = 0) { const p = sessions.pos(s), w = cellWorld(b, k); return Math.hypot(w.x - p.x, w.y - p.y - 1.5, w.z - p.z) <= REACH + more; }
    sessions.on('grid_break', (s, m) => {
      const b = bodies.get(m.e), k = key(m.x, m.y, m.z); if (!b || !b.cells.has(k) || !reachable(s, b, k)) return;
      const map = new Map(b.cells), blk = map.get(k), left = small(blk.id) ? maskOf(blk.state) & ~(1 << (m.sub & 7)) : 0;
      if (left) map.set(k, { id: blk.id, state: left }); else map.delete(k); const w = cellWorld(b, k); setCells(m.e, map);
      events.emit('brokeOff', s, w.x, w.y, w.z, blk.id, blk.state);
    });
    sessions.on('grid_place', (s, m) => {
      let k = key(m.x, m.y, m.z); const b = bodies.get(m.e), it = items.get(m.item); if (!b || !it || it.kind !== 'block' || !b.cells.has(k) || !reachable(s, b, k)) return;
      if (hung(b.cells.get(k).id) && !torch(b.cells.get(k).id)) { if (!m.y || !b.cells.has(key(m.x, m.y - 1, m.z))) return; m = { ...m, y: m.y - 1, face: 2, sub: 0, at: [0, .5, 0] }; k = key(m.x, m.y, m.z); }   // tapping a plant means the block it stands on, as in the world
      if (!validator.canUse(s, it) || torch(b.cells.get(k).id)) return;   // nothing hangs on a torch
      if (hung(it.block)) { if (lever(it.block) ? false : torch(it.block) ? !(TORCH_STATE_OF_FACE[m.face] >= 0) : m.face !== 2) return; if (!supports(registry, shapes, b.cells.get(k).id, b.cells.get(k).state, m.face)) return; }   // like in the world: a full side or top
      const tiny = small(it.block) ? pieceAhead(m.sub & 7, m.face) : null, rotor = registry.def(it.block).rotor, cellAt = (x, y, z) => { const o = x < 0 || y < 0 || z < 0 || x > 255 || y > 255 || z > 255 ? null : b.cells.get(key(x, y, z)); return { kind: o && registry.def(o.id).rotor, axis: o ? o.state : 0, free: !o }; };
      const from = () => { const w = cellWorld(b, k), q = sessions.pos(s), r = b.body.rotation(); return qrot({ x: -r.x, y: -r.y, z: -r.z, w: r.w }, { x: w.x - q.x, y: w.y - q.y, z: w.z - q.z }); };   // the way the player looks, seen from the machine
      const spot = rotor ? rotorPlace(rotor, d => cellAt(m.x + d[0], m.y + d[1], m.z + d[2]), m.face, m.at.length === 3 ? m.at : [0, 0, 0], { upright: registry.def(it.block).upright, look: from() }) : null; if (spot === false) return s.say('No room for it there');
      const [dx, dy, dz] = spot ? spot.d : tiny && !tiny.out ? [0, 0, 0] : N6[m.face] || [0, 1, 0];
      let x = m.x + dx, y = m.y + dy, z = m.z + dz;
      if (x > 255 || y > 255 || z > 255) return s.say('The machine cannot grow that way');
      { const why = placing.map(f => f(m.e, x, y, z)).find(Boolean); if (why) return s.say(why); }
      // growing below its local origin: move every cell up one and the origin down one (the blocks stay where they are)
      if (x < 0 || y < 0 || z < 0) { const by = [Math.max(0, -x), Math.max(0, -y), Math.max(0, -z)]; if (!grow(m.e, by)) return s.say('The machine cannot grow that way'); x += by[0]; y += by[1]; z += by[2]; }
      const map = new Map(b.cells); { const o = map.get(k); if (rotor === 'shaft' && registry.def(o.id).rotor === 'belt' && partOf(o.state) === PART.MIDDLE) { map.set(k, { id: o.id, state: o.state + 12 * (PART.PULLEY - PART.MIDDLE) }); players.spend(s, it.name); return setCells(m.e, map); } }   // an axle in the middle of a belt
      const nk = key(x, y, z);
      if (tiny) { const was = map.get(nk), n = addPiece(registry, it.block, x, y, z, was ? was.id : 0, was ? was.state : 0, tiny.i); if (n) { map.set(nk, { id: n.id, state: n.state }); setCells(m.e, map); players.spend(s, it.name); } return; }
      if (map.has(nk) && !(hung(map.get(nk).id) && registry.replaceable[map.get(nk).id] && map.get(nk).id !== it.block)) return;   // a block takes the place of a plant
      const def = registry.def(it.block);
      if (registry.breaksInLiquid[it.block]) { const w = cellWorld(b, nk); if (world.liquid(Math.floor(w.x), Math.floor(w.y), Math.floor(w.z))) return; }
      const state = lever(it.block) ? switchState(m.face, from()) : torch(it.block) ? TORCH_STATE_OF_FACE[m.face] : spot ? def.axis ? spot.axis : 0 : registry.shape[it.block] === SHAPE.POST || def.axis ? axleFor(def, AXIS_OF_FACE[m.face], { z: 1 }) : registry.shape[it.block] === SHAPE.PISTON ? m.face : 0;
      if (rotor && !fits(rotor, state, d => { const q = [x + d[0], y + d[1], z + d[2]], o = q.some(v => v < 0 || v > 255) ? null : map.get(key(...q)), r = o && registry.def(o.id).rotor; return r ? { kind: r, axis: o.state } : null; })) return s.say('No room for it there');
      map.set(nk, { id: it.block, state }); setCells(m.e, map); players.spend(s, it.name);
    });
    // using an item on a machine is using it: the same handlers as in the world (services/Actions), which get `grid` {e, k} (the block) beside `hit` (the
    // cell of the world in front of the tapped face, for what is poured there)
    sessions.on('grid_use', (s, m) => {
      const b = bodies.get(m.e), it = items.get(m.item), k = key(m.x, m.y, m.z); if (!b || !it || !b.cells.has(k) || !reachable(s, b, k, it.wide ? 3.5 : 0)) return;
      const fn = it.action && ON_GRIDS.has(it.kind) && validator.canUse(s, it) && actions.get(it.action); if (!fn) return s.say('That does nothing to a machine');
      const w = cellWorld(b, k), d = qrot(b.body.rotation(), { x: N6[m.face]?.[0] || 0, y: N6[m.face]?.[1] || 0, z: N6[m.face]?.[2] || 0 }), at = [Math.floor(w.x), Math.floor(w.y), Math.floor(w.z)];
      fn(s, { grid: { e: m.e, k, sub: m.sub & 7, at: m.at }, hit: { x: at[0], y: at[1], z: at[2], face: m.face, py: w.y, prev: [Math.floor(w.x + d.x), Math.floor(w.y + d.y), Math.floor(w.z + d.z)] }, liquidHit: null, power: 1 }, it);
    });

    // the wrench: a placed structure becomes a machine; a level, resting machine goes back into the world
    actions.register('assemble', (s, m) => {
      if (m.grid) { const b = bodies.get(m.grid.e); return b && disassemble(s, b); }
      if (!m.hit) return;
      const { x, y, z } = m.hit;
      if (!world.id(x, y, z)) return;
      if (world.isNatural(x, y, z)) return s.say('Natural ground is part of the world');
      const list = [[x, y, z]], seen = new Set([x + ',' + y + ',' + z]);
      const blkAt = q => { const v = world.cell(q[0], q[1], q[2]); return { id: cellId(v), state: cellState(v) }; };
      for (let i = 0; i < list.length; i++) {
        { const [cx, cy, cz] = list[i], me = blkAt(list[i]), kind = registry.def(me.id)?.rotor; for (const d of linksOn(kind) ? toothed(kind, me.state, d => { const o = blkAt([cx + d[0], cy + d[1], cz + d[2]]), r = registry.def(o.id)?.rotor; return r ? { kind: r, axis: o.state } : null; }) : []) { const q = [cx + d[0], cy + d[1], cz + d[2]], qk = q.join(','); if (!seen.has(qk)) { seen.add(qk); list.push(q); } } }   // and cogs by their teeth
      for (let f = 0; f < 6; f++) {
        const [dx, dy, dz] = N6[f], q = [list[i][0] + dx, list[i][1] + dy, list[i][2] + dz], qk = q.join(',');
        if (seen.has(qk) || !linked(blkAt(list[i]), blkAt(q), f)) continue; seen.add(qk);
        const id = world.id(q[0], q[1], q[2]);
        if (!id || registry.flows[id] || registry.def(id).holds || world.isNatural(q[0], q[1], q[2]) || i && loose(blkAt(list[i]).id) && !loose(id)) continue;   // torches, plants and vines come along; a vine does not lead on to other walls
        list.push(q);
        if (list.length > P.maxGridCells) return s.say(`Too big for a machine (more than ${P.maxGridCells} blocks)`);
      } }
      if (gridCount() >= P.maxGrids) return s.say('Too many machines in the world'); const why = locked({ list }); if (why) return s.say(why);
      const e = gridFromWorld(list);
      s.say(e ? `Assembled a machine of ${list.length} blocks` : 'Could not assemble that');
    });
    function disassemble(s, b) {
      const why = locked({ e: b.e }); if (why) return s.say(why);
      const q = b.body.rotation(), v = b.body.linvel();
      if (Math.hypot(v.x, v.y, v.z) > .5 || b.slides.length) return s.say('Stop the machine first');
      // snap to the nearest quarter turn around y; anything else is not level
      const yaw = 2 * Math.atan2(q.y, q.w), turns = Math.round(yaw / (Math.PI / 2)), snap = turns * Math.PI / 2;
      const tilt = Math.abs(q.x) + Math.abs(q.z);
      if (tilt > .12 || Math.abs(yaw - snap) > .15) return s.say('Level the machine first (it must sit straight)');
      const cells = moved(b, turns, b.body.translation());
      if (cells.some(([x, y, z]) => { const here = world.id(x, y, z); return here && !registry.replaceable[here]; })) return s.say('Something is in the way');
      intoWorld(b, cells);
      s.say('The machine is part of the world again');
    }
    /** can all of its blocks lie on their side? (others are only turned around y) */
    const tips = b => [...b.cells.values()].every(q => { const def = registry.def(q.id), sh = registry.shape[q.id]; return !registry.attached[q.id] && !def.machine?.wheel && (def.axis || sh === SHAPE.CUBE || sh === SHAPE.POST); });
    /** a machine's blocks after `turns` quarter turns (rotQ), its origin at `at`: [[x, y, z, id, state, key in the machine], ...] */
    function moved(b, turns, at) { const q = rotQ(turns < 0 ? turns + 4 : turns); return [...b.cells].map(([k, blk]) => { const w = qrot(q, { x: kx(k) + .5, y: ky(k) + .5, z: kz(k) + .5 }); return [Math.floor(at.x + w.x), Math.floor(at.y + w.y), Math.floor(at.z + w.z), blk.id, rotState(blk, turns), k]; }); }
    /** it becomes blocks of the world (cells from moved()) */
    function intoWorld(b, cells) {
      const states = cells.map(q => [...b.states].filter(([, m]) => m.has(q[5])).map(([n]) => n)); entities.remove(b.e);
      for (const late of [false, true]) for (const [x, y, z, id, st] of cells) if (hung(id) === late) world.set(x, y, z, id, st);   // first what holds, then what hangs on it
      cells.forEach(([x, y, z], i) => { if (states[i].length) events.emit('settled', x, y, z, states[i]); });
    }
    /** it becomes part of machine e: turned and moved as in moved(), seen from that machine */
    function intoGrid(b, turns, at, e) {
      let cells = moved(b, turns, at); const by = [0, 1, 2].map(i => Math.max(0, -Math.min(...cells.map(q => q[i])))); if (by.some(v => v) && !grow(e, by)) return false;
      const on = bodies.get(e), map = new Map(on.cells), to = new Map(), q = rotQ(turns);
      for (const [x, y, z, id, state, k] of cells) { const n = key(x + by[0], y + by[1], z + by[2]); map.set(n, { id, state }); to.set(k, n); }
      for (const [name, m] of b.states) if (matter.stays(name)) for (const [k, v] of m) if (to.has(k)) statesOf(on, name).set(to.get(k), v);
      for (const [, rd] of c.riding) if (rd.grid === b.e) { const l = qrot(q, rd.l); rd.grid = e; rd.l = { x: l.x + at.x + by[0], y: l.y + at.y + by[1], z: l.z + at.z + by[2] }; }   // arrows stay in
      on.shed = true; entities.remove(b.e); setCells(e, map); return true;
    }
    /** while it is a ghost it touches nothing */
    function ghost(b, on) { if (on) { for (const col of b.colliders) if (col.collisionGroups()) col.setCollisionGroups(0); for (const w of b.wheels) if (w.body.collider(0).collisionGroups()) w.body.collider(0).setCollisionGroups(0); } else { gridColliders(b, b.cells); b.body.wakeUp(); } }
    /** put it somewhere, wheels and all, at rest */
    function put(b, t, q) {
      const o = b.body.translation(), iq = qinv(b.body.rotation()), zero = { x: 0, y: 0, z: 0 };
      for (const w of b.wheels) { const p = w.body.translation(), l = qrot(q, qrot(iq, { x: p.x - o.x, y: p.y - o.y, z: p.z - o.z })); w.body.setRotation(qmul(q, qmul(iq, w.body.rotation())), true); w.body.setTranslation({ x: t.x + l.x, y: t.y + l.y, z: t.z + l.z }, true); w.body.setLinvel(zero, true); w.body.setAngvel(zero, true); }
      b.body.setRotation(q, true); b.body.setTranslation(t, true); b.body.setLinvel(zero, true); b.body.setAngvel(zero, true);
    }
    // quarter turns around y change x and z axes (beams, wheels)
    function rotState(blk, turns) {
      const rotor = registry.def(blk.id).rotor; if (rotor && rotor !== 'generator') return turnRotor(rotor, blk.state, d => { const v = qrot(rotQ(turns > 3 ? turns : turns & 3), { x: d[0], y: d[1], z: d[2] }); return [v.x, v.y, v.z].map(n => Math.round(n) || 0); });
      if (turns > 3 && lever(blk.id)) { const n = N6[(blk.state & 7) % 6], v = qrot(rotQ(turns), { x: n[0], y: n[1], z: n[2] }); return N6.findIndex(d => d[0] * v.x + d[1] * v.y + d[2] * v.z > .7) | blk.state & 24; }
      if (turns > 3) { const d = AXES[blk.state % 3], v = qrot(rotQ(turns), d); return registry.def(blk.id).axis || registry.shape[blk.id] === SHAPE.POST ? (Math.abs(v.y) > .5 ? 0 : Math.abs(v.x) > .5 ? 1 : 2) | blk.state & ~3 : blk.state; }   // tipped over (tips)
      const rules = registry.shapeOf(blk.id); if (rules.turn) return rules.turn(blk.state, turns); if (registry.def(blk.id).axis) return turnAxis(blk.state, turns);
      return blk.state;
    }

    // ---- blocks of bodies take part in chemistry: this is matter.grids (vanilla/chemistry/matter.js lists what it offers). Elements on them
    // (burning, live...) are kept per block in b.states: layer name -> Map(cell key -> value object); clients get them as `gridState`
    const statesOf = (b, name) => { let m = b.states.get(name); if (!m) b.states.set(name, m = new Map()); return m; };
    function sync(b) {
      if (!b.dirty) return; b.dirty = false; const layers = []; for (const [name, m] of b.states) if (m.size) layers.push({ name, ...((ks) => ({ cells: new Uint32Array(ks), parts: Uint8Array.from(ks, k => m.get(k).m || 0) }))([...m.keys()].sort((x, y) => x - y)) });
      if (layers.length) c.gridState.set(b.e, { layers }); else c.gridState.delete(b.e);
    }
    /** the states of a set of cells, moved to new keys (a piece that breaks off, a grid that grows) */
    function moveStates(b, keep, to = k => k, loose = false) { const out = new Map(); for (const [name, m] of b.states) { if (loose && !matter.stays(name)) continue; const n = new Map(); for (const [k, v] of m) if (keep.has(k)) n.set(to(k), v); if (n.size) out.set(name, n); } return out; }
    /** a world point inside cell k of a body, 0..1 */
    const local = (b, x, y, z, k) => { const t = b.body.translation(), l = qrot(qinv(b.body.rotation()), { x: x - t.x, y: y - t.y, z: z - t.z }); return { x: l.x - kx(k), y: l.y - ky(k), z: l.z - kz(k) }; };
    const grids = {
      /** where a place inside a block (0..1) is in the world */
      spot: (e, k, at) => cellWorld(bodies.get(e), k, { x: 0, y: 0, z: 0 }, at),
      get size() { return c.grid.size; },
      /** a running sum of how far its cells have moved up (grow): whoever remembers a cell key adds what has come since */
      shift: e => c.grid.get(e)?.shift || 0,
      *bodies() { for (const [e, b] of bodies) if (b.kind === 'grid') yield [e, b.cells]; },
      cell(e, k) { const b = bodies.get(e); return b && b.kind === 'grid' && (b.edits.has(k) ? b.edits.get(k) : b.cells.get(k)) || null; },
      block(e, k) {
        const blk = grids.cell(e, k); if (!blk) return null; const w = cellWorld(bodies.get(e), k); return { e, k, id: blk.id, state: blk.state, x: w.x, y: w.y, z: w.z };
      },
      at(x, y, z) { for (const [e, b] of bodies) { if (b.kind !== 'grid') continue; const w = cellWorldCenter(b); if (Math.abs(w.x - x) > b.r || Math.abs(w.y - y) > b.r || Math.abs(w.z - z) > b.r) continue; const k = cellAt(b, x, y, z), g = k >= 0 && grids.block(e, k); if (g) { g.point = local(b, x, y, z, k); return g; } } return null; },
      near(x, y, z, r, fn) {
        for (const [e, b] of bodies) {
          if (b.kind !== 'grid') continue; const w = cellWorldCenter(b); if (Math.hypot(w.x - x, w.y - y, w.z - z) > b.r + r) continue;
          const t = b.body.translation(), l = qrot(qinv(b.body.rotation()), { x: x - t.x, y: y - t.y, z: z - t.z });
          for (let i = Math.max(0, Math.floor(l.x - r - .5)); i <= Math.min(255, l.x + r); i++) for (let j = Math.max(0, Math.floor(l.y - r - .5)); j <= Math.min(255, l.y + r); j++) for (let n = Math.max(0, Math.floor(l.z - r - .5)); n <= Math.min(255, l.z + r); n++) {
            const d = Math.hypot(i + .5 - l.x, j + .5 - l.y, n + .5 - l.z); if (d > r) continue; const g = grids.block(e, key(i, j, n)); if (g) { g.d = d; fn(g); }
          }
        }
      },
      neighbours(e, k) { const b = bodies.get(e), out = []; if (b && b.cells) for (const [dx, dy, dz] of N6) { const x = kx(k) + dx, y = ky(k) + dy, z = kz(k) + dz; if (x < 0 || y < 0 || z < 0 || x > 255 || y > 255 || z > 255) continue; const n = key(x, y, z); if (b.cells.has(n)) out.push(n); } return out; },
      put(e, k, blk) { const b = bodies.get(e); if (b && b.edits) b.edits.set(k, blk); },
      get: (e, name, k) => bodies.get(e)?.states?.get(name)?.get(k),
      set(e, name, k, v) { const b = bodies.get(e); if (!b || !b.states) return; const m = statesOf(b, name); if (v) m.set(k, v); else m.delete(k); b.dirty = true; },
      any(name) { for (const b of bodies.values()) if (b.states?.get(name)?.size) return true; return false; },
      *with(name) { for (const [e, b] of bodies) { const m = b.states?.get(name); if (m) for (const [k, v] of m) yield [e, k, v]; } },
    };
    matter.grids = grids;
    /** changes that chemistry asked for, all at once (every change rebuilds the colliders) */
    function applyEdits(e, b) { if (!b.edits?.size) return; const map = new Map(b.cells); for (const [k, blk] of b.edits) { if (!map.has(k)) continue; if (blk) map.set(k, blk); else map.delete(k); } b.edits.clear(); setCells(e, map); }
    // moving blocks are solid for animals, goblins and small things too (players: their client does the same, client.js)
    const boxes = [];
    physics.extraBoxes = (lo, hi) => {
      boxes.length = 0; if (!c.grid.size) return boxes;
      for (const b of bodies.values()) {
        if (b.kind !== 'grid') continue; const w = cellWorldCenter(b), pad = b.r + 1; if (w.x + pad < lo[0] || w.x - pad > hi[0] || w.y + pad < lo[1] || w.y - pad > hi[1] || w.z + pad < lo[2] || w.z - pad > hi[2]) continue;
        const u = qrot(b.body.rotation(), { x: 1, y: 0, z: 0 }), v = qrot(b.body.rotation(), { x: 0, y: 1, z: 0 }), o = qrot(b.body.rotation(), { x: 0, y: 0, z: 1 }), ex = .425 * (Math.abs(u.x) + Math.abs(v.x) + Math.abs(o.x)), ey = .425 * (Math.abs(u.y) + Math.abs(v.y) + Math.abs(o.y)), ez = .425 * (Math.abs(u.z) + Math.abs(v.z) + Math.abs(o.z));
        const mid = { x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2 }, r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + .9, t = b.body.translation(), l = qrot(qinv(b.body.rotation()), { x: mid.x - t.x, y: mid.y - t.y, z: mid.z - t.z });
        for (let i = Math.max(0, Math.floor(l.x - r - .5)); i <= Math.min(255, l.x + r); i++) for (let j = Math.max(0, Math.floor(l.y - r - .5)); j <= Math.min(255, l.y + r); j++) for (let n = Math.max(0, Math.floor(l.z - r - .5)); n <= Math.min(255, l.z + r); n++) {
          const blk = b.cells.get(key(i, j, n)); if (!blk || !registry.collision[blk.id] || isBrittle(blk.id)) continue; const h = small(blk.id) ? .5 : 1, ax = ex * h, ay = ey * h, az = ez * h;
          for (const at of small(blk.id) ? piecesOf(maskOf(blk.state)).map(pieceMid) : [MID]) { const s = b.slides.length ? b.slides.find(o => o.keys.has(key(i, j, n))) : null, u = s ? s.p - 1 : 0, q = cellWorld(b, key(i, j, n), tmp, s ? { x: at.x + s.dir[0] * u, y: at.y + s.dir[1] * u, z: at.z + s.dir[2] * u } : at); if (q.x + ax >= lo[0] && q.x - ax <= hi[0] && q.y + ay >= lo[1] && q.y - ay <= hi[1] && q.z + az >= lo[2] && q.z - az <= hi[2]) boxes.push([q.x - ax, q.y - ay, q.z - az, q.x + ax, q.y + ay, q.z + az, s]); }
        }
      }
      return boxes;
    };
    physics.movingSolid = (x, y, z) => { if (!c.grid.size) return false; const g = grids.at(x, y, z), q = g && g.point; return !!g && !!registry.collision[g.id] && !isBrittle(g.id) && (!small(g.id) || !!(maskOf(g.state) >> ((q.x >= .5 ? 1 : 0) | (q.y >= .5 ? 2 : 0) | (q.z >= .5 ? 4 : 0)) & 1)); };
    // a single block that is lighter than water floats: a grid of one
    structure.onFloat = (e, fb, pos, vel) => {
      if (gridCount() >= P.maxGrids) return false; const p = { x: pos.x - .5, y: pos.y - .5, z: pos.z - .5 }, seed = Object.fromEntries(matter.carried(e).map(n => [n, [0]]));
      entities.spawn('grid', p, { vel: { x: 0, y: vel.y * .4, z: 0 }, components: { grid: { rev: 1, cells: pack(new Map([[0, { id: fb.id, state: fb.state }]])) }, rot: { x: 0, y: 0, z: 0, w: 1 }, gridOrigin: { collapse: false }, gridSeed: seed } }); entities.remove(e); return true;
    };

    // ---- forces: buoyancy, balloons, wind ------------------------------------------------------------------------------
    const wv = { x: 0, y: 0, z: 0 };
    /** how much (0..1) of a block-high volume centred at y is under water: a cell's water fills it from the bottom
     *  (amount / full = height), so this is continuous as a body bobs (no jumps that would keep it bouncing) */
    function waterAt(x, y, z, h = .5) {   // h = half its height
      const lo = y - h, hi = y + h, fx = Math.floor(x), fz = Math.floor(z); let wet = 0;
      for (let j = Math.floor(lo); j <= Math.floor(hi); j++) {
        const h = liqAmount(cellLiquid(world.cell(fx, j, fz))) / LIQ_FULL; if (!h) continue;
        wet += Math.max(0, Math.min(hi, j + h) - Math.max(lo, j));
      }
      return Math.min(1, wet / (2 * h));
    }
    /** how much of its cell a block really fills, and where that is (a slab or a beam pushes away less water than a cube, and weighs less) */
    const bulks = new Map(); function bulk(blk) {
      const id = blk.id | blk.state << 12; let u = bulks.get(id); if (u) return u; let v = 0, x = 0, y = 0, z = 0; for (const q of registry.collision[blk.id] ? shapes.info(blk.id, blk.state).boxes : []) { const w = (q[3] - q[0]) * (q[4] - q[1]) * (q[5] - q[2]); v += w; x += w * (q[0] + q[3]) / 2; y += w * (q[1] + q[4]) / 2; z += w * (q[2] + q[5]) / 2; }
      u = v ? { v, x: x / v, y: y / v, z: z / v, h: Math.cbrt(v) / 2 } : { v: 0, x: .5, y: .5, z: .5, h: .5 }; bulks.set(id, u); return u;
    }
    /** middle of a machine's balloon cloth */
    function liftCenter(b) { let x = 0, y = 0, z = 0; for (const k of b.lift) { const w = cellWorld(b, k, tmp); x += w.x; y += w.y; z += w.z; } const n = b.lift.length; return { x: x / n, y: y / n, z: z / n }; }
    /** heat aboard (lit burners, burning blocks) -> wind.hot, where the updraft source finds it */
    function listHeat(e, b) {
      let x = 0, y = 0, z = 0, n = 0; const add = k => { const w = cellWorld(b, k, tmp); x += w.x; y += w.y; z += w.z; n++; };
      if (b.kind === 'grid') { for (const k of b.burners) if (b.cells.get(k).state & 16) add(k); const f = b.states.get('fire'); if (!n && f) for (const k of f.keys()) add(k); }
      if (n) wind.hot.set(e, { x: x / n, y: y / n, z: z / n, n }); else wind.hot.delete(e);
    }
    const band = { x: 0, y: 0, z: 0, top: 0, slope: false };
    /** where a body lies on belts (the middle of its blocks: a belt grips, it does not trip): [{x, y, z, vx, vy, vz, slope}, ...] */
    function onBelts(b) {
      const t = b.kind === 'grid' ? cellWorldCenter(b) : b.body.translation(); if (!carry.near || !carry.near(t.x, t.y, t.z, b.r)) return null; const out = [];
      const look = (x, y, z, r) => { if (carry.under(x, y - r, z, band)) out.push({ x, y, z, vx: band.x, vy: band.y, vz: band.z, slope: band.slope }); };
      if (b.kind === 'rigid') look(t.x, t.y, t.z, b.radius); else for (const [k, blk] of b.cells) { if (!registry.collision[blk.id]) continue; const w = cellWorld(b, k, tmp); look(w.x, w.y, w.z, .5); if (out.length > 64) break; }
      if (!out.length) return null; let touch = false; for (const col of b.kind === 'rigid' ? [b.body.collider(0)] : b.colliders) { rw.contactPairsWith(col, () => { touch = true; }); if (touch) break; }
      return touch || b.body.isSleeping() ? out : null;
    }
    /** a belt takes along what lies on it: towards its own speed (up a slope it bears the weight too), as hard as it grips */
    function carried(b, spots) {
      const rb = b.body, m = rb.mass() / spots.length, v = rb.linvel(), max = rules.belts.grip * G;
      for (const q of spots) {
        let x = (q.vx - v.x) / .12, y = 0, z = (q.vz - v.z) / .12; if (q.slope) { const h = Math.hypot(q.vx, q.vz), s = Math.hypot(h, q.vy) || 1, ux = q.vx / s, uy = q.vy / s, uz = q.vz / s, along = (v.x * ux + v.y * uy + v.z * uz), a = (s - along) / .12 + G * uy; if (h) { x = ux * a; y = uy * a; z = uz * a; } }
        const l = Math.hypot(x, y, z), k = l > max ? max / l : 1; rb.addForceAtPoint({ x: x * k * m, y: y * k * m, z: z * k * m }, { x: q.x, y: q.y, z: q.z }, true);
      }
    }
    function forces(b, dt) {
      const rb = b.body; if (b.fixed) return; rb.resetForces(false); rb.resetTorques(false);
      if (rb.isSleeping()) {   // a parked balloon wakes when hot air reaches its cloth
        if (!b.lift?.length || (b.napT = (b.napT || 0) + dt) < .5) return;
        b.napT = 0; const ctr = liftCenter(b); if (wind.at(ctr.x, ctr.y, ctr.z, wv).y < 1) return; rb.wakeUp();
      }
      let wet = 0;
      if (b.kind === 'rigid') {
        const t = rb.translation(), f = waterAt(t.x, t.y, t.z);
        if (f > 0) { const vol = 4 / 3 * Math.PI * b.radius ** 3; rb.addForce({ x: 0, y: f * P.waterDensity * vol * G, z: 0 }, true); wet = f; }
      } else {
        // buoyancy: each submerged cell pushes up with the weight of the water it displaces, at its own centre
        const n = b.cells.size, stride = Math.max(1, Math.ceil(n / P.buoyancySamples)), scale = stride;
        let i = 0;
        for (const [k, blk] of b.cells) {
          if (i++ % stride) continue; const u = bulk(blk); if (!u.v) continue;
          const w = cellWorld(b, k, tmp, u), f = waterAt(w.x, w.y, w.z, u.h) * u.v; if (!f) continue;
          rb.addForceAtPoint({ x: 0, y: f * P.waterDensity * G * scale, z: 0 }, w, true); wet += f * scale;
        }
        // balloons: the cloth fills with rising hot air, whatever makes it (the burner aboard, a campfire below, a burning
        // roof): the same updraft that lifts a glider (Wind). It lifts while hot, fading with height; the breeze carries
        // it along at (almost) the wind's own speed once it is off the ground.
        if (b.lift.length) {
          const ctr = liftCenter(b); wind.at(ctr.x, ctr.y, ctr.z, wv);          // one wind sample per machine
          const fill = Math.max(0, Math.min(1, wv.y / P.balloonFill));
          b.heat += Math.max(-P.coolRate * dt, Math.min(P.heatRate * dt, fill - b.heat));
          const push = b.heat > .1 ? rb.mass() * b.linDamp * P.windPush / b.lift.length : 0;
          const slow = Math.max(0, Math.min(1, 1 - rb.linvel().y / P.balloonMaxRise));   // lift eases off as it climbs faster
          for (const k of b.lift) {
            const w = cellWorld(b, k, tmp), alt = Math.max(0, Math.min(1, (P.balloonCeiling[1] - w.y) / (P.balloonCeiling[1] - P.balloonCeiling[0])));
            rb.addForceAtPoint({ x: wv.x * push, y: b.heat * alt * slow * P.balloonLift * G, z: wv.z * push }, w, true);
          }
        }
      }
      // wheels that barely turn stick: a parked cart stays where it is (the contacts of a wheel with the ground are never quite even, and it would creep)
      let brake = 0; if (b.wheels?.length) { const lv = rb.linvel(), parked = Math.hypot(lv.x, lv.y, lv.z) < P.parkSpeed; if (parked) brake = P.parkBrake; if (b.parked !== parked) { b.parked = parked; for (const w of b.wheels) w.body.setAngularDamping(P.wheelDrag + brake * 3); } }
      const soak = wet / Math.max(1, b.kind === 'grid' ? b.cells.size : 1) * P.waterDrag, damp = (b.linDamp ?? .1) + brake + soak;
      if (soak) { const t = b.kind === 'grid' ? cellWorldCenter(b) : rb.translation(); for (let d = 0; d < 3; d++) { current.at(t.x, t.y - d * .7, t.z, wv); if (wv.x || wv.z) { const f = rb.mass() * soak; rb.addForce({ x: wv.x * f, y: 0, z: wv.z * f }, true); break; } } }   // the drag of water is towards the river's speed
      rb.setLinearDamping(damp); rb.setAngularDamping((b.kind === 'grid' ? P.angularDrag + (b.lift.length ? P.balloonDrag : 0) : P.rollingDrag) + (wet ? P.waterDrag * .5 : 0));
    }

    // ---- arrows: knock rigid bodies (apples on trees too) and stick into grids -------------------------------------------
    const arrowHit = { name: 'arrowHit' };
    function arrows(dt) {
      for (const [e, ph, p, v] of ecs.query('phys', 'pos', 'vel')) {
        if (!ph.sticks || c.stuck.has(e)) continue;
        const sp = Math.hypot(v.x, v.y, v.z); if (sp < 1) continue;
        const len = sp * dt, dx = v.x / sp, dy = v.y / sp, dz = v.z / sp;
        // small bodies (and apples still hanging): sphere test along the segment
        let best = null, bt = len;
        for (const [o, rg, q] of ecs.query('rigid', 'pos')) {
          const ox = q.x - p.x, oy = q.y - p.y, oz = q.z - p.z, t = ox * dx + oy * dy + oz * dz; if (t < 0 || t > bt) continue;
          const d2 = ox * ox + oy * oy + oz * oz - t * t; if (d2 > (rg.radius + .05) ** 2) continue;
          best = { kind: 'rigid', e: o }; bt = t;
        }
        const hit = rw.castRay(new RAPIER.Ray(p, { x: dx, y: dy, z: dz }), bt, true, undefined, groups(G_SMALL, G_GRID));
        if (hit) { const ge = byHandle.get(hit.collider.parent()?.handle); if (ge !== undefined && bodies.get(ge)?.kind === 'grid') { best = { kind: 'grid', e: ge }; bt = hit.timeOfImpact; } }
        if (!best) continue;
        const hp = { x: p.x + dx * bt, y: p.y + dy * bt, z: p.z + dz * bt }, J = P.arrowImpulse;
        if (best.kind === 'rigid') {
          if (c.anchor.has(best.e)) { c.anchor.delete(best.e); events.emit('unanchored', best.e); }
          const rb = (bodies.get(best.e) || addRigid(best.e)).body;
          rb.applyImpulse({ x: v.x * J, y: v.y * J + J * 2, z: v.z * J }, true);
          v.x *= -.15; v.y = Math.abs(v.y) * .1; v.z *= -.15;   // the arrow glances off and drops
          p.x = hp.x - dx * .2; p.y = hp.y - dy * .2; p.z = hp.z - dz * .2;
        } else {
          const b = bodies.get(best.e), t = b.body.translation(), lq = qrot(qinv(b.body.rotation()), { x: hp.x - t.x, y: hp.y - t.y, z: hp.z - t.z });
          b.body.applyImpulseAtPoint({ x: v.x * J, y: v.y * J, z: v.z * J }, hp, true);
          p.x = hp.x; p.y = hp.y; p.z = hp.z; c.stuck.set(e, {}); c.riding.set(e, { grid: best.e, l: lq });
          v.x = v.y = v.z = 0;
        }
      }
      for (const [e, rd] of c.riding) {   // arrows stuck in a grid move with it
        const b = bodies.get(rd.grid), p = c.pos.get(e); if (!b || !p) { c.riding.delete(e); continue; }
        const t = b.body.translation(), w = qrot(b.body.rotation(), rd.l); p.x = t.x + w.x; p.y = t.y + w.y; p.z = t.z + w.z;
      }
    }
    // a rigid entity that gets loose (apple off its leaf) becomes a body
    events.on('unanchored', e => { if (c.rigid.has(e) && !bodies.has(e)) addRigid(e); });

    // ---- leaves come off a fallen tree once it has tipped over and lands (Valheim) -------------------------------------------------------------------
    function shed(b, dt) {
      if (b.shed || !b.brittle || !c.gridOrigin.get(b.e)?.collapse) return;
      b.age += dt;
      const v = b.body.linvel(), w = b.body.angvel(), moving = Math.hypot(v.x, v.y, v.z) + Math.hypot(w.x, w.y, w.z);
      const q = b.body.rotation(), up = 1 - 2 * (q.x * q.x + q.z * q.z);   // cos of the tilt from upright
      if (b.age > P.shedAfter || (b.age > .5 && up < .5 && moving < P.shedSpeed) || (b.age > 1.5 && b.body.isSleeping())) {
        b.shed = true;
        const map = new Map(); for (const [k, blk] of b.cells) if (!isBrittle(blk.id) || hung(blk.id)) map.set(k, blk);
        if (map.size !== b.cells.size) setCells(b.e, map);
      }
    }

    // ---- things that push: a body that goes its way whatever stands in it (vanilla/piston: the head and the blocks it moves)
    /** boxes: [[x0, y0, z0, x1, y1, z1], ...] in the world. -> {to(dx, dy, dz): where it is at the end of this tick, from its start; free(dir, speed)} */
    function pusher(boxes) {
      const rb = rw.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()), cols = [], met = new Set();
      for (const b of boxes) cols.push(rw.createCollider(RAPIER.ColliderDesc.cuboid((b[3] - b[0]) / 2 - SKIN, (b[4] - b[1]) / 2 - SKIN, (b[5] - b[2]) / 2 - SKIN).setTranslation((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2).setFriction(.6).setCollisionGroups(GROUPS.terrain), rb));
      const look = () => { for (const col of cols) rw.contactPairsWith(col, o => { const e = byHandle.get(o.parent()?.handle); if (e !== undefined) met.add(e); }); };
      return {
        to(x, y, z) { look(); for (const b of bodies.values()) if (b.body.isSleeping()) { const t = b.kind === 'grid' ? cellWorldCenter(b) : b.body.translation(); if (boxes.some(q => Math.hypot((q[0] + q[3]) / 2 - t.x, (q[1] + q[4]) / 2 - t.y, (q[2] + q[5]) / 2 - t.z) < b.r + 2.5)) b.body.wakeUp(); } rb.setNextKinematicTranslation({ x, y, z }); },
        /** done: what it pushed keeps at most `speed` in that direction (exactly that much when it is flung) */
        free(d, speed, fling) { look(); rw.removeRigidBody(rb); release(met, { x: d[0], y: d[1], z: d[2] }, speed, fling); },
      };
    }

    // ---- the tick ------------------------------------------------------------------------------------------------------
    return {
      bulk, placing, gridFromWorld, takeOff, hinge, unhinge, locks, linked, density, tips, moved, intoWorld, intoGrid, ghost, put, setCells, slideCells, drive, railed, endSlide, release, grow, pusher, bodies, cellWorld, cellAt, grids, world: rw,
      /** debug: counts for /physics */
      stats: () => ({ bodies: bodies.size, sections: sections.size, colliders: rw.colliders.len(), awake: [...bodies.values()].filter(b => !b.body.isSleeping()).length }),
      update(dt) {
        tick++; builtThisTick = 0;
        // new bodies (spawned, loaded with a column, or loose)
        for (const [e] of c.grid) if (!bodies.has(e) && c.pos.has(e)) addGrid(e);
        for (const [e] of c.rigid) if (!bodies.has(e) && !c.anchor.has(e) && c.pos.has(e)) addRigid(e);
        for (const [e, b] of bodies) {   // cells edited by another system (rev changed): rebuild
          if (b.kind !== 'grid') continue;
          const g = c.grid.get(e); if (g && g.rev !== b.rev) { b.rev = g.rev; b.cells = unpack(g.cells); gridColliders(b, b.cells); }
        }
        // another system set a velocity (a baked apple hopping towards a player): pass it to the body
        for (const [e, b] of bodies) {
          const vv = c.vel.get(e); if (!vv || !b.lv) continue;
          if (Math.abs(vv.x - b.lv.x) + Math.abs(vv.y - b.lv.y) + Math.abs(vv.z - b.lv.z) > 1e-3) { b.body.setLinvel(vv, true); b.lv = { ...vv }; }
        }
        for (const [e, b] of [...bodies]) applyEdits(e, b);
        // water puts out the torches of a machine that sinks into it (as it washes them away in the world)
        if (tick % 5 === 0) for (const [e, b] of [...bodies]) if (b.torches?.length) { const wet = b.torches.filter(k => { const w = cellWorld(b, k, tmp); return world.liquid(Math.floor(w.x), Math.floor(w.y), Math.floor(w.z)); }); if (wet.length) { const map = new Map(b.cells); for (const k of wet) map.delete(k); setCells(e, map); } }
        for (const [e, b] of bodies) listHeat(e, b);
        movePlayers();
        // terrain around awake bodies; a body whose ground is not ready waits
        for (const b of bodies.values()) {
          const rb = b.body, spots = onBelts(b); if (spots && rb.isSleeping() && spots.some(q => q.vx || q.vz)) rb.wakeUp(); if (rb.isSleeping() && !b.waiting) continue;
          const t = rb.translation(), v = rb.linvel(), ctr = b.kind === 'grid' ? cellWorldCenter(b) : t;
          const r = b.r + Math.min(8, Math.hypot(v.x, v.y, v.z) * dt * 2) + 1;
          const ready = ensure(ctr.x - r, ctr.y - r, ctr.z - r, ctr.x + r, ctr.y + r, ctr.z + r);
          if (rb.isEnabled() !== ready) { rb.setEnabled(ready); for (const s of b.slides || []) s.body.setEnabled(ready); for (const w of b.wheels || []) w.body.setEnabled(ready); }
          b.waiting = !ready;   // a disabled body counts as asleep: keep checking until its ground is built
          forces(b, dt); if (spots) carried(b, spots);
          if (b.kind === 'grid') shed(b, dt);
        }
        for (let i = 0; i < P.substeps; i++) rw.step();
        // results -> components
        for (const [e, b] of bodies) {
          if (b.dirty) sync(b);
          if (b.body.isSleeping() && b.synced) continue;
          setTransform(e, b.body); b.synced = b.body.isSleeping();
          const vv = c.vel.get(e); if (vv) b.lv = { x: vv.x, y: vv.y, z: vv.z };
          if (b.wheels && b.wheels.length) {
            const wa = c.wheels.get(e), gq = b.body.rotation(), iq = qinv(gq);
            b.wheels.forEach((w, i) => {
              const r = qmul(iq, w.body.rotation()), ax = w.axisV, s = r.x * ax.x + r.y * ax.y + r.z * ax.z;
              const a = 2 * Math.atan2(s, r.w); if (Math.abs(a - wa.a[i]) > .01) { wa.a[i] = a; wa.a = Float32Array.from(wa.a); }
            });
          }
          const p = c.pos.get(e); if (p && p.y < -20) entities.remove(e);
        }
        arrows(dt);
        if (tick % 100 === 0) for (const [k, s] of sections) if (tick - s.used > 200) { dropSection(s); sections.delete(k); }
      },
    };
    function cellWorldCenter(b) { const t = b.body.translation(), w = qrot(b.body.rotation(), b.center); return { x: t.x + w.x, y: t.y + w.y, z: t.z + w.z }; }
  },
};
/** cells (flat x,y,z list) -> boxes [x0,y0,z0,x1,y1,z1] covering exactly those cells: grow along x, then z, then y */
function greedyBoxes(list) {
  const set = new Set(); for (let i = 0; i < list.length; i += 3) set.add(key(list[i], list[i + 1], list[i + 2]));
  const used = new Set(), out = [], has = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < 256 && y < 256 && z < 256 && set.has(key(x, y, z)) && !used.has(key(x, y, z));
  for (const k0 of [...set].sort((a, b) => a - b)) {
    if (used.has(k0)) continue;
    const x0 = kx(k0), y0 = ky(k0), z0 = kz(k0); let x1 = x0 + 1, z1 = z0 + 1, y1 = y0 + 1;
    while (has(x1, y0, z0)) x1++;
    const rowFree = (z, y) => { for (let x = x0; x < x1; x++) if (!has(x, y, z)) return false; return true; };
    while (rowFree(z1, y0)) z1++;
    const layerFree = y => { for (let z = z0; z < z1; z++) if (!rowFree(z, y)) return false; return true; };
    while (layerFree(y1)) y1++;
    for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) used.add(key(x, y, z));
    out.push([x0, y0, z0, x1, y1, z1]);
  }
  return out;
}

const physicsCommands = {
  name: 'physicsCommands', order: 4, deps: ['commands', 'system:physicsWorld'],
  create({ commands, 'system:physicsWorld': ph }) {
    commands.register('physics', { usage: '/physics', help: 'physics bodies, terrain sections, colliders', run: () => { const s = ph.stats(); return `${s.bodies} bodies (${s.awake} awake), ${s.sections} terrain sections, ${s.colliders} colliders`; } });
    return {};
  },
};

export default { systems: [physicsWorld, physicsCommands] };
