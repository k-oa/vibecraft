// Flowing things, on the physics tick (every rules.fluids.tickSeconds). Two layers, same idea (Project 2's 8-level
// automaton): fall first, then spread sideways one level at a time while the surface stays at least as high as the
// neighbour's. Volume is conserved: no infinite sources, oceans drain when they can flow somewhere.
//
//  - Flowing BLOCKS (blocks.json "flows": sand) move in the block layer: into air (liquid there is pushed away) or
//    onto the same block. Sand sinks through water because the water it lands in is displaced upwards.
//  - LIQUIDS (water) move in the liquid layer, in fine amounts (LIQ_FULL = 240 per cell), and only use the room the block
//    in the cell leaves (Shapes.liquidFit): above a bottom slab, around stairs, over a snow layer or partial sand. A face
//    completely covered by a block (full cube, slab bottom...) seals the way through it.
//    Sideways (communicating vessels): when a cell sees a level difference with connected water at the same height, all
//    the water connected to it in that layer (up to LEVEL_LIMIT cells) gets one common surface at once, so ponds and
//    basins settle flat immediately. Larger bodies (the sea) fall back to the local rule: give a neighbour half the
//    difference. Spreading onto dry cells uses the local rule too; a film of 1/8 or less does not spread further
//    (puddles stay puddles, like Project 2's last level).
//  - Displacement: when a block change leaves a cell with more liquid than room, the excess rises through the liquid
//    above it (a column of full water cells) to the first cell with room, else goes sideways, else is deleted.
// Only cells touched by a change are simulated ('block' activates a cell and its 6 neighbours). Budget per step:
//  - rules.fluids.maxCellsPerStep cells, oldest first: 70% for cells within rules.fluids.nearRadius of a player, the
//    rest for the backlog (the others wait), so a far-away cascade never freezes the water next to the player and vice versa
//  - rules.fluids.levelCellsPerStep cells visited by lake leveling; a body too big to level (the sea) is remembered for
//    ~6 s so it is not searched again every step.
// Flow towards a column that is not loaded waits in `pending` until it loads.
import { cellKey, cellFromKey, colKey, COL, SIDE_DIRS, cellId, cellState, cellLiquid, liqAmount, liqType, makeLiq, LIQ_EIGHTH } from '../../shared/world/coords.js';

const SIDE_FACE = [0, 1, 4, 5];   // face index of SIDE_DIRS: +x, -x, +z, -z
const OPP = [1, 0, 3, 2, 5, 4];
/** lowest open height (0..1) of a gate mask (rows open on both sides of a face), 2 when closed */
const sillOf = g => g ? (31 - Math.clz32(g & -g)) / 8 : 2;
const DRAIN_R = 5;   // a thin film looks this far along the floor for a way down (Minecraft's water looks 4 blocks)

export default {
  name: 'fluids', order: 30, deps: ['world', 'registry', 'shapes', 'events', 'rules', 'sessions'],
  create({ world, registry, shapes, events, rules, sessions }) {
    const near = new Set(), far = new Set(), NEAR2 = rules.fluids.nearRadius ** 2;
    const active = { get size() { return near.size + far.size; } };   // for stats and tests
    let players = [];
    const isNear = (x, z) => { for (const p of players) if ((p.x - x) ** 2 + (p.z - z) ** 2 < NEAR2) return true; return false; };
    const pending = new Map(), flows = registry.flows, LV = rules.fluids.levels;   // LV: sand levels
    const MAX_PER_STEP = rules.fluids.maxCellsPerStep, LEVEL_BUDGET = rules.fluids.levelCellsPerStep;
    const info = v => shapes.info(cellId(v), cellState(v));
    const activate = (x, y, z) => { if (y >= 0 && y < world.H) (isNear(x, z) ? near : far).add(cellKey(x, y, z)); };
    const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    // ---- displacement: a block now leaves less room than the liquid in its cell
    function displace(x, y, z) {
      const v = world.cell(x, y, z), l = cellLiquid(v); if (!l) return;
      const cap = info(v).liquid.cap; const L = liqAmount(l); if (L <= cap) return;
      const T = liqType(l); let extra = L - cap;
      world.setLiquid(x, y, z, makeLiq(T, cap));
      // up through the liquid above (pressure): skip full cells of the same liquid, fill the first one with room
      // (the displacing block itself never seals: the liquid was there first and is squeezed out past it)
      for (let b = y + 1, below = null; b < world.H && b <= y + 64 && extra; b++) {
        if (below && below.full[2]) break;
        const n = world.cell(x, b, z), ni = info(n), nl = cellLiquid(n);
        if (ni.full[3] || (nl && liqType(nl) !== T)) break;
        const room = ni.liquid.cap - liqAmount(nl);
        if (room > 0) { const m = Math.min(room, extra); extra -= m; world.setLiquid(x, b, z, makeLiq(T, liqAmount(nl) + m)); }
        if (!nl || liqAmount(nl) < ni.liquid.cap) break;   // reached the surface
        below = ni;
      }
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
        if (!extra) break;
        const a = x + dx, b = y + dy, c = z + dz; if (b >= world.H || !world.isLoaded(a, c)) continue;
        const n = world.cell(a, b, c), nl = cellLiquid(n); if (nl && liqType(nl) !== T) continue;
        const room = info(n).liquid.cap - liqAmount(nl); if (room <= 0) continue;
        const m = Math.min(room, extra); extra -= m; world.setLiquid(a, b, c, makeLiq(T, liqAmount(nl) + m));
      }
      // anything left has nowhere to go and is deleted
    }
    events.on('block', (x, y, z) => { activate(x, y, z); for (const d of N6) activate(x + d[0], y + d[1], z + d[2]); displace(x, y, z); });
    events.on('columnLoaded', col => { const k = colKey(col.cx, col.cz), p = pending.get(k); if (p) { for (const c of p) far.add(c); pending.delete(k); } });
    const wait = (x, z, k) => { const ck = colKey(Math.floor(x / COL), Math.floor(z / COL)); let s = pending.get(ck); if (!s) pending.set(ck, s = new Set()); s.add(k); };

    // ---- flowing blocks (sand): block layer
    const setFlow = (x, y, z, t, l) => world.set(x, y, z, l ? t : 0, l ? l : 0);
    function stepBlock(x, y, z, k, v) {
      const T = cellId(v); let L = cellState(v);
      if (y > 0) {
        const uv = world.cell(x, y - 1, z), under = cellId(uv), ul = under === T ? cellState(uv) : 0;
        // the source is written first, so liquid displaced from the target can move up into the room it left
        if (!under || (under === T && ul < LV)) { const m = Math.min(L, LV - ul); L -= m; setFlow(x, y, z, T, L); setFlow(x, y - 1, z, T, ul + m); if (!L) return; }
      }
      const r = Math.random() * 4 | 0;
      for (let j = 0; j < 4; j++) {
        const d = SIDE_DIRS[(j + r) % 4], a = x + d[0], b = z + d[2];
        if (!world.isLoaded(a, b)) { wait(a, b, k); continue; }
        const nv = world.cell(a, y, b), t = cellId(nv), n = t ? cellState(nv) : 0;
        if ((!t || t === T) && L - n >= 2) { setFlow(x, y, z, T, --L); setFlow(a, y, b, T, n + 1); }
      }
    }
    // ---- liquids: liquid layer, through the room blocks leave
    const MIN = LIQ_EIGHTH, LEVEL_LIMIT = 1024, leveled = new Set(), tooBig = new Map();   // tooBig: cellKey -> step until which it is skipped
    let levelWork = 0, stepNo = 0;
    // level the water connected to (x,y,z) in this layer; false when the body is too big (local rule instead)
    function level(x, y, z, T) {
      const start = cellKey(x, y, z); if (levelWork > LEVEL_BUDGET) return false;
      const tb = tooBig.get(start); if (tb !== undefined && tb > stepNo) return false;
      const seen = new Set([start]), list = [[x, z]];
      for (let i = 0; i < list.length; i++) {
        levelWork++;
        const [a, b] = list[i], me = info(world.cell(a, y, b));
        for (let q = 0; q < 4; q++) {
          const d = SIDE_DIRS[q], f = SIDE_FACE[q], na = a + d[0], nb = b + d[2], nk = cellKey(na, y, nb);
          if (seen.has(nk) || !world.isLoaded(na, nb)) continue;
          const nv = world.cell(na, y, nb), nl = cellLiquid(nv);
          if (!nl || liqType(nl) !== T || (me.open[f] & info(nv).open[OPP[f]]) !== 255) continue;   // partly closed faces: local rule
          seen.add(nk); list.push([na, nb]);
          if (list.length > LEVEL_LIMIT) { for (const kk of seen) tooBig.set(kk, stepNo + 40); return false; }
        }
      }
      if (list.length < 2) return false;
      const cells = list.map(([a, b]) => { const v = world.cell(a, y, b); return { a, b, fit: info(v).liquid, n: liqAmount(cellLiquid(v)) }; });
      const total = cells.reduce((s, c) => s + c.n, 0);
      // common surface h: binary search so the cells hold exactly `total`
      let lo = 0, hi = 1;
      for (let it = 0; it < 30; it++) { const h = (lo + hi) / 2, v = cells.reduce((s, c) => s + c.fit.amountAt(h), 0); if (v > total) hi = h; else lo = h; }
      let rest = total;
      for (const c of cells) { c.m = Math.floor(c.fit.amountAt(lo)); rest -= c.m; }
      for (let i = 0; rest > 0 && i < cells.length * 2; i++) { const c = cells[i % cells.length]; if (c.m < c.fit.cap) { c.m++; rest--; } }   // integer remainder
      for (const c of cells) { leveled.add(cellKey(c.a, y, c.b)); if (c.m !== c.n) world.setLiquid(c.a, y, c.b, makeLiq(T, c.m)); }
      return true;
    }
    function stepLiquid(x, y, z, k, v) {
      const l = cellLiquid(v), T = liqType(l); let L = liqAmount(l);
      const me = info(v), fit = me.liquid;
      if (L > fit.cap) { displace(x, y, z); return; }
      if (y > 0 && !me.full[3]) {
        const uv = world.cell(x, y - 1, z), ui = info(uv), ul = cellLiquid(uv);
        if (!ui.full[2] && (!ul || liqType(ul) === T)) {
          const room = ui.liquid.cap - liqAmount(ul);
          if (room > 0) { const m = Math.min(L, room); L -= m; if (self.fell.size) { const f = self.fell.get(k); if (f !== undefined) self.fell.set(k, f + m); } world.setLiquid(x, y, z, makeLiq(T, L)); world.setLiquid(x, y - 1, z, makeLiq(T, liqAmount(ul) + m)); if (!L) return; }
        }
      }
      // connected water at a different height in this layer -> level the whole body at once
      let levelled = leveled.has(k);
      if (!levelled) for (let q = 0; q < 4; q++) {
        const d = SIDE_DIRS[q], f = SIDE_FACE[q], a = x + d[0], b = z + d[2];
        if (!world.isLoaded(a, b)) continue;
        const nv = world.cell(a, y, b), nl = cellLiquid(nv);
        if (!nl || liqType(nl) !== T || (me.open[f] & info(nv).open[OPP[f]]) !== 255) continue;
        if (Math.abs(info(nv).liquid.height(liqAmount(nl)) - fit.height(L)) * 240 > 1.5) { levelled = level(x, y, z, T); break; }
      }
      if (levelled) L = liqAmount(world.liquid(x, y, z));
      const r = Math.random() * 4 | 0;
      for (let j = 0; j < 4 && L > 0; j++) {
        const q = (j + r) % 4, d = SIDE_DIRS[q], f = SIDE_FACE[q], a = x + d[0], b = z + d[2];
        if (!world.isLoaded(a, b)) { wait(a, b, k); continue; }
        const nv = world.cell(a, y, b), ni = info(nv), nl = cellLiquid(nv), gate = me.open[f] & ni.open[OPP[f]];
        if (!gate || (nl && liqType(nl) !== T)) continue;
        if (levelled && nl && gate === 255) continue;   // already level with this neighbour; only spread onto dry cells
        const nf = ni.liquid, n = liqAmount(nl), hs = fit.height(L), hd = nf.height(n), sill = sillOf(gate);
        if (hs <= hd || n >= nf.cap || hs <= sill + 1e-6) continue;   // water only passes above the lowest opening
        // half the surface difference, weighted by the free area at each surface; never leave less than a thin film
        const as = fit.areaAt(hs), ad = nf.areaAt(hd);
        let m = Math.floor((hs - hd) * 240 * as * ad / (as + ad));
        // water that crosses a sill higher than the other side's surface falls in: all of it above the sill pours over
        // (also off an edge into a cell with a way down); otherwise a film stays (puddles)
        const keep = hd < sill - 1e-6 || (n === 0 && canDrop(a, y, b, T)) ? 0 : MIN;
        if (keep === 0) m = Math.max(m, Math.min(L, 2 * MIN));
        m = Math.min(m, L - keep, nf.cap - n, Math.floor(L - fit.amountAt(sill)));   // only the water above the sill moves
        if (keep) while (m > 0 && fit.height(L - m) < nf.height(n + m)) m >>= 1;   // the surfaces must not cross (unless it falls off an edge)
        if (m < 1) continue;
        L -= m; world.setLiquid(x, y, z, makeLiq(T, L)); world.setLiquid(a, y, b, makeLiq(T, n + m));
      }
      // what is left is a thin film that cannot spread any more: run towards the nearest drop, if one is close
      if (L > 0 && L <= MIN && !canDrop(x, y, z, T) && drain(x, y, z, L, T, me)) {
        const d = SIDE_DIRS[DN[0]], a = x + d[0], b = z + d[2], nv = world.cell(a, y, b), n = liqAmount(cellLiquid(nv)), m = Math.min(L, info(nv).liquid.cap - n);
        if (m > 0) { world.setLiquid(x, y, z, makeLiq(T, L - m)); world.setLiquid(a, y, b, makeLiq(T, n + m)); }
      }
    }
    // ---- thin films drain towards the nearest way down (slopes empty into the pool at the bottom)
    const DN = [0, 0, 0];
    const floorRow = i => { const a = i.liquid.area; for (let r = 0; r < 8; r++) if (a[r] > 1e-6) return r; return 7; };
    function canDrop(a, y, b, T) {   // could liquid in cell (a, y, b) fall into the cell below?
      if (y <= 0) return false;
      const v = world.cell(a, y, b), i = info(v); if (i.full[3]) return false;
      const u = world.cell(a, y - 1, b), ui = info(u), ul = cellLiquid(u);
      return !ui.full[2] && (!ul || liqType(ul) === T) && liqAmount(ul) < ui.liquid.cap;
    }
    function drain(x, y, z, L, T, me) {
      const start = cellKey(x, z, 0), seen = new Set([start]), q = [[x, z, -1, me, 0]];
      for (let i = 0; i < q.length; i++) {
        const [a, b, first, ci, d] = q[i]; if (d >= DRAIN_R) continue;
        for (let s = 0; s < 4; s++) {
          const dd = SIDE_DIRS[s], f = SIDE_FACE[s], na = a + dd[0], nb = b + dd[2], nk = cellKey(na, nb, 0);
          if (seen.has(nk) || !world.isLoaded(na, nb)) continue; seen.add(nk);
          const nv = world.cell(na, y, nb), ni = info(nv), nl = cellLiquid(nv);
          // the film sits on the floor of its cell (a slab's floor is at half height): it needs an opening at or below it
          if (!(ci.open[f] & ni.open[OPP[f]] & ((2 << floorRow(ci)) - 1)) || (nl && liqType(nl) !== T) || liqAmount(nl) > L || ni.liquid.cap - liqAmount(nl) <= 0) continue;
          const fd = first < 0 ? s : first;
          if (canDrop(na, y, nb, T)) { DN[0] = fd; return true; }
          q.push([na, nb, fd, ni, d + 1]);
        }
      }
      return false;
    }
    const c = [0, 0, 0];
    function step() {
      leveled.clear(); levelWork = 0; stepNo++;
      if (stepNo % 40 === 0) for (const [kk, until] of tooBig) if (until <= stepNo) tooBig.delete(kk);
      players = [...sessions].map(s => sessions.pos(s));
      // near cells get most of the budget, the backlog always gets the rest (and any share near cells did not use)
      const list = [], take = (set, n) => { for (const k of set) { if (n-- <= 0) break; list.push(k); } };
      take(near, Math.ceil(MAX_PER_STEP * .7)); take(far, MAX_PER_STEP - list.length); if (list.length < MAX_PER_STEP) take(near, MAX_PER_STEP - list.length);
      for (const k of list) { near.delete(k); far.delete(k); }
      for (const k of list) {
        cellFromKey(k, c); const x = c[0], y = c[1], z = c[2];
        if (!world.isLoaded(x, z)) { wait(x, z, k); continue; }
        const v = world.cell(x, y, z);
        if (flows[cellId(v)]) stepBlock(x, y, z, k, v);
        const v2 = world.cell(x, y, z);
        if (cellLiquid(v2)) stepLiquid(x, y, z, k, v2);
      }
    }
    let acc = 0;
    const self = {
      active, near, far, pending, displace,
      /** cell key -> how much fell out of that cell into the one below since somebody put it there (only these cells are counted: game/rotation, water wheels) */
      fell: new Map(),
      update(dt) { if ((acc += dt) >= rules.fluids.tickSeconds) { acc = 0; step(); } },
    };
    return self;
  },
};
