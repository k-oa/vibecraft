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
//    basins settle flat immediately. Of larger water (the sea) the part around the disturbance gets one surface, then four times as much of it, and
//    so on (REGIONS): a hole at the shore fills to the brim and what is missing is spread so far out that nobody sees it. Spreading onto dry cells uses the local rule too; a film of 1/8 or less does not spread further
//    (puddles stay puddles, like Project 2's last level).
//  - Pressure (communicating vessels again, now from below): a full cell with room above it rises as long as the water it is joined to through full cells has a
//    higher surface somewhere (`rise`): a pit that is joined to the lake by a tunnel fills to the level of the lake. What rises is taken from that surface.
//  - Rivers that go downhill (shared/physics/Courses.js) rest too, but against the height their course gives them, not level: a connected stretch shares what is missing or too much
//    (`river`), so a bucket out of it lowers all of it by a hair. Water beside a course follows the ordinary rules with it.
//  - Falling water (the liquid falling_water) stands below the edge of a river as long as that still arrives there: no volume, nobody can take it. It reaches down to the first water or ground.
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
const SLACK = 2.5;   // neighbours this close (240ths of a block) are level in large water: it cannot be seen
const AS_FULL = 4;    // a cell that lacks no more than this passes pressure on like a full one
const RUSH = 24;     // a cell under water that lacks so much more than its neighbour: water is streaming in, the whole layer gives (level)
const DRAIN_R = 5;   // a thin film looks this far along the floor for a way down (Minecraft's water looks 4 blocks)

export default {
  name: 'fluids', order: 30, deps: ['world', 'registry', 'shapes', 'events', 'rules', 'sessions', 'courses', 'liquids'],
  create({ world, registry, shapes, events, rules, sessions, courses, liquids }) {
    const FALLING = liquids.FALLING, WATER = liquids.WATER;
    const near = new Set(), far = new Set(), NEAR2 = rules.fluids.nearRadius ** 2;
    const active = { get size() { return near.size + far.size; } };   // for stats and tests
    let players = [];
    const isNear = (x, z) => { for (const p of players) if ((p.x - x) ** 2 + (p.z - z) ** 2 < NEAR2) return true; return false; };
    const pending = new Map(), flows = registry.flows, LV = rules.fluids.levels;   // LV: sand levels
    const MAX_PER_STEP = rules.fluids.maxCellsPerStep, LEVEL_BUDGET = rules.fluids.levelCellsPerStep;
    const info = v => shapes.info(cellId(v), cellState(v));
    const activate = (x, y, z) => { if (y >= 0 && y < world.H) (isNear(x, z) ? near : far).add(cellKey(x, y, z)); };
    const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    /** the liquid of a cell that has volume: what only falls through it (FALLING) leaves it as empty as air */
    const still = v => { const l = cellLiquid(v); return liqType(l) === FALLING ? 0 : l; };
    // ---- displacement: a block now leaves less room than the liquid in its cell
    function displace(x, y, z) {
      const v = world.cell(x, y, z), l = cellLiquid(v); if (!l) return;
      const cap = info(v).liquid.cap; const L = liqAmount(l); if (L <= cap) return; if (liqType(l) === FALLING) { world.setLiquid(x, y, z, makeLiq(FALLING, cap)); return; }
      const T = liqType(l); let extra = L - cap;
      world.setLiquid(x, y, z, makeLiq(T, cap));
      // up through the liquid above (pressure): skip full cells of the same liquid, fill the first one with room
      // (the displacing block itself never seals: the liquid was there first and is squeezed out past it)
      for (let b = y + 1, below = null; b < world.H && b <= y + 64 && extra; b++) {
        if (below && below.full[2]) break;
        const n = world.cell(x, b, z), ni = info(n), nl = still(n);
        if (ni.full[3] || (nl && liqType(nl) !== T)) break;
        const room = ni.liquid.cap - liqAmount(nl);
        if (room > 0) { const m = Math.min(room, extra); extra -= m; world.setLiquid(x, b, z, makeLiq(T, liqAmount(nl) + m)); }
        if (!nl || liqAmount(nl) < ni.liquid.cap) break;   // reached the surface
        below = ni;
      }
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
        if (!extra) break;
        const a = x + dx, b = y + dy, c = z + dz; if (b >= world.H || !world.isLoaded(a, c)) continue;
        const n = world.cell(a, b, c), nl = still(n); if (nl && liqType(nl) !== T) continue;
        const room = info(n).liquid.cap - liqAmount(nl); if (room <= 0) continue;
        const m = Math.min(room, extra); extra -= m; world.setLiquid(a, b, c, makeLiq(T, liqAmount(nl) + m));
      }
      // anything left has nowhere to go and is deleted
    }
    let quiet = false;   // while a surface is being levelled: only its edge wakes up (level)
    events.on('block', (x, y, z) => { if (quiet) return; activate(x, y, z); for (const d of N6) activate(x + d[0], y + d[1], z + d[2]); displace(x, y, z); });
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
    const MIN = LIQ_EIGHTH, POND = 200, REGIONS = [1024, 4096], leveled = new Set(), regions = new Map();   // regions: cellKey -> the part of a large body it was levelled with: {x, y, z, size (index), until (step)}
    let levelWork = 0, rushWork = 0 /* its own: streaming water must not keep puddles from settling */, stepNo = 0, nextBig = 0, parts = 0;   // parts: how many parts of large bodies were levelled in this step (three at most, far from everybody one: then only what is no larger than POND)
    /** is there more of the same liquid on top? Then this cell fills from above, and what is level or not is seen there */
    const under = (x, y, z, T, me) => { if (y + 1 >= world.H || me.full[2]) return false; const v = world.cell(x, y + 1, z), l = still(v); return !!l && liqType(l) === T && !info(v).full[3]; };
    // level the water connected to (x,y,z) in this layer (only where that is its surface): all of it, or of a large body the part around the place where it began. false = not now (local rule instead)
    // rush: water streams through this layer: what lies under deeper water takes part too (that is what pushes), and is filled up again from above
    function level(x, y, z, T, rush = false) {
      const close = isNear(x, z); if ((rush ? rushWork : levelWork) > LEVEL_BUDGET) return false; const full = !rush && parts > (close ? 2 : 0), was = !rush && regions.get(cellKey(x, y, z)); let size = 0;
      if (was) { if (was.until > stepNo) return false; if (!full && close && was.size + 1 < REGIONS.length && nextBig <= stepNo && still(world.cell(was.x, y, was.z))) { size = was.size + 1; x = was.x; z = was.z; } }
      if (size) nextBig = stepNo + 3;   // one large part at a time
      const seen = new Set([cellKey(x, y, z)]), cells = [cellAt(x, y, z)], LIMIT = rush ? REGIONS[0] : full ? POND : REGIONS[size]; let whole = true;
      for (let i = 0; i < cells.length; i++) {
        if (rush) rushWork++; else if (full) levelWork++; const me = cells[i];
        for (let q = 0; q < 4; q++) {
          const d = SIDE_DIRS[q], f = SIDE_FACE[q], na = me.a + d[0], nb = me.b + d[2], nk = cellKey(na, y, nb);
          if (seen.has(nk) || !me.info.open[f]) continue; if (courses.size && courses.at(na, nb)) { me.edge = true; continue; } if (!world.isLoaded(na, nb)) { me.edge = true; continue; }
          const nv = world.cell(na, y, nb), nl = still(nv), ni = info(nv);
          if (!nl || liqType(nl) !== T || (me.info.open[f] & ni.open[OPP[f]]) !== 255 || !rush && under(na, y, nb, T, ni)) { if (ni.open[OPP[f]]) me.edge = true; continue; }   // dry, a partly closed face or deeper water: local rule
          if (cells.length >= LIMIT) { whole = false; me.edge = true; continue; }
          seen.add(nk); cells.push({ a: na, b: nb, info: ni, n: liqAmount(nl), m: 0, edge: false });
        }
      }
      if (!whole && full) { const g = { x, y, z, size: -1, until: stepNo + 3 }; for (const k of seen) regions.set(k, g); return false; }   // too large for what is left of this step
      if (!whole && !rush) { parts++; const g = { x, y, z, size, until: stepNo + (close ? 3 + size * 5 : 40) }; for (const k of seen) regions.set(k, g); }
      if (cells.length < 2) return false;
      // common surface h: binary search so the cells hold exactly `total` (cells with the same room count as one)
      const kinds = new Map(); let total = 0; for (const c of cells) { total += c.n; kinds.set(c.info.liquid, (kinds.get(c.info.liquid) || 0) + 1); }
      let lo = 0, hi = 1; for (let it = 0; it < 30; it++) { const h = (lo + hi) / 2; let v = 0; for (const [fit, n] of kinds) v += n * fit.amountAt(h); if (v > total) hi = h; else lo = h; }
      let rest = total; const at = new Map(); for (const fit of kinds.keys()) at.set(fit, Math.floor(fit.amountAt(lo))); for (const c of cells) { c.m = at.get(c.info.liquid); rest -= c.m; }
      for (let i = 0; rest > 0 && i < cells.length * 2; i++) { const c = cells[i % cells.length]; if (c.m < c.info.liquid.cap) { c.m++; rest--; } }   // integer remainder
      quiet = true; const wake = [];
      try { for (const c of cells) { leveled.add(cellKey(c.a, y, c.b)); if (c.m === c.n) continue; world.setLiquid(c.a, y, c.b, makeLiq(T, c.m)); filled(c.n, c.m, c.info.liquid.cap); if (c.edge) wake.push(c); else if (rush && y > 0 && canDrop(c.a, y, c.b, T)) activate(c.a, y, c.b); else if (c.m < c.n && y + 1 < world.H && still(world.cell(c.a, y + 1, c.b))) activate(c.a, y + 1, c.b); else if (c.m >= c.info.liquid.cap - AS_FULL) activate(c.a, y, c.b); /* as good as full: it may have to rise (rise) */ } } finally { quiet = false; }
      for (const c of wake) { activate(c.a, y, c.b); for (const d of N6) activate(c.a + d[0], y + d[1], c.b + d[2]); }
      return true;
    }
    const cellAt = (x, y, z) => { const v = world.cell(x, y, z); return { a: x, b: z, info: info(v), n: liqAmount(still(v)), m: 0, edge: false }; };
    function stepLiquid(x, y, z, k, v) {
      const l = cellLiquid(v), T = liqType(l); let L = liqAmount(l);
      if (T === FALLING) return fallen(x, y, z); const course = courses.size ? courses.at(x, z) : null; if (course && T === WATER && y >= course.bed - 8 && river(x, y, z, course)) return;
      const me = info(v), fit = me.liquid;
      if (L > fit.cap) { displace(x, y, z); return; }
      if (y > 0 && !me.full[3]) {
        const uv = world.cell(x, y - 1, z), ui = info(uv), ul = still(uv);
        if (!ui.full[2] && (!ul || liqType(ul) === T)) {
          if (!ul && fit.cap === 240 && ui.liquid.cap === 240) {   // free fall
            const top = !(y + 1 < world.H && cellLiquid(world.cell(x, y + 1, z))), rest = pour(x, y - 1, z, T, L, 240); if (rest === L) return; world.setLiquid(x, y, z, rest ? makeLiq(T, rest) : 0); if (!rest) pass(x, y, z, L, top ? tall(L) : 240); return;
          }
          const room = ui.liquid.cap - liqAmount(ul);
          if (room > 0 && room <= 120 && under(x, y, z, T, me)) {   // deep water: what is missing down there comes from the surface above it at once, not cell by cell
            let Y = y, need = room; while (Y + 1 < world.H && under(x, Y, z, T, info(world.cell(x, Y, z)))) Y++;
            for (; Y >= y && need > 0; Y--) { const n = liqAmount(still(world.cell(x, Y, z))), m = Math.min(n, need); if (m > 0) { need -= m; world.setLiquid(x, Y, z, makeLiq(T, n - m)); } }
            if (self.fell.size) { const f = self.fell.get(k); if (f !== undefined) self.fell.set(k, f + room - need); }
            const had = liqAmount(ul); world.setLiquid(x, y - 1, z, makeLiq(T, had + room - need)); filled(had, had + room - need, ui.liquid.cap); L = liqAmount(world.liquid(x, y, z)); if (!L) return;
          } else
          if (room > 0) { const m = Math.min(L, room); L -= m; if (self.fell.size) { const f = self.fell.get(k); if (f !== undefined) self.fell.set(k, f + m); } world.setLiquid(x, y, z, makeLiq(T, L)); world.setLiquid(x, y - 1, z, makeLiq(T, liqAmount(ul) + m)); if (!L) return; }
        }
      }
      // connected water at a different height in this layer -> level the whole body at once
      let levelled = leveled.has(k); const deep = under(x, y, z, T, me);
      if (!levelled) for (let q = 0; q < 4; q++) {
        const d = SIDE_DIRS[q], f = SIDE_FACE[q], a = x + d[0], b = z + d[2];
        if (!world.isLoaded(a, b) || courses.size && courses.at(a, b)) continue;
        const nv = world.cell(a, y, b), nl = still(nv);
        if (!nl || liqType(nl) !== T || (me.open[f] & info(nv).open[OPP[f]]) !== 255) continue;
        const rush = deep || under(a, y, b, T, info(nv)); if (Math.abs(info(nv).liquid.height(liqAmount(nl)) - fit.height(L)) * 240 > (rush ? RUSH : regions.has(k) ? SLACK : 1.5)) { levelled = level(x, y, z, T, rush); break; }
      }
      if (levelled) L = liqAmount(world.liquid(x, y, z));
      if (L >= fit.cap - AS_FULL && !me.full[2] && !(y + 1 < world.H && info(world.cell(x, y + 1, z)).full[3])) rise(x, y, z, T, 1); else if (L >= fit.cap - 40 && (me.full[2] || y + 1 < world.H && info(world.cell(x, y + 1, z)).full[3])) { rise(x, y, z, T, 0); L = liqAmount(world.liquid(x, y, z)); }   // under a ceiling the last bit is pressed in
      const r = Math.random() * 4 | 0;
      for (let j = 0; j < 4 && L > 0; j++) {
        const q = (j + r) % 4, d = SIDE_DIRS[q], f = SIDE_FACE[q], a = x + d[0], b = z + d[2];
        if (!world.isLoaded(a, b)) { wait(a, b, k); continue; }
        const nv = world.cell(a, y, b), ni = info(nv), nl = still(nv), gate = me.open[f] & ni.open[OPP[f]];
        if (!gate || (nl && liqType(nl) !== T)) continue;
        if (nl && under(a, y, b, T, ni)) continue;   // it fills from above
        if (levelled && nl && gate === 255) continue;   // already level with this neighbour; only spread onto dry cells
        const nf = ni.liquid, n = liqAmount(nl), hs = fit.height(L), hd = nf.height(n), sill = sillOf(gate);
        if (nl && gate === 255 && (hs - hd) * 240 <= SLACK && (regions.has(k) || courses.size && courses.at(a, b))) continue;   // so small a step in large water rests, or it would wander over the whole sea
        if (deep && nl && L - n <= AS_FULL) continue;   // far down so little is made up for from above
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
        if (!nl && through(nv) && canDrop(a, y, b, T)) { const high = tall(L); L -= m - pour(a, y, b, T, m, high); world.setLiquid(x, y, z, makeLiq(T, L)); continue; }
        L -= m; world.setLiquid(x, y, z, makeLiq(T, L)); world.setLiquid(a, y, b, makeLiq(T, n + m)); filled(n, n + m, nf.cap);
      }
      // what is left is a thin film that cannot spread any more: run towards the nearest drop, if one is close
      if (L > 0 && L <= MIN && !canDrop(x, y, z, T) && drain(x, y, z, L, T, me)) {
        const d = SIDE_DIRS[DN[0]], a = x + d[0], b = z + d[2], nv = world.cell(a, y, b), n = liqAmount(still(nv)), m = Math.min(L, info(nv).liquid.cap - n);
        if (m > 0) { const rest = !n && through(nv) && canDrop(a, y, b, T) ? pour(a, y, b, T, m, 30) : (world.setLiquid(a, y, b, makeLiq(T, n + m)), 0); world.setLiquid(x, y, z, makeLiq(T, L - m + rest)); }
      }
    }
    // ---- streams: water that falls is not in the cells on its way, it goes on to where it lands; on its way stands falling water, the same as in the waterfall of a river, for as long as more comes
    const streams = new Map(), STAYS = 6, SPEED = 2;   // cell key -> step until which it stays; SPEED: cells per step that the first water gets further down
    const through = v => { const i = info(v); return !still(v) && i.liquid.cap === 240 && !i.full[3]; };
    function pass(x, y, z, m, high) {
      const k = cellKey(x, y, z), l = world.liquid(x, y, z), was = streams.has(k); streams.set(k, stepNo + STAYS); if (self.fell.size) { const f = self.fell.get(k); if (f !== undefined) self.fell.set(k, f + m); }
      if (liqType(l) !== FALLING || was && Math.abs(liqAmount(l) - high) > 40) world.setLiquid(x, y, z, makeLiq(FALLING, high));
    }
    /** m of T falls into the empty cell (x, y, z) and on; high: how high the water stood that it comes from. Returns what found no place */
    function pour(x, y, z, T, m, high) {
      let Y = y, fresh = 0; const all = m; while (canDrop(x, Y, z, T) && through(world.cell(x, Y, z)) && fresh < SPEED) { if (liqType(world.liquid(x, Y, z)) !== FALLING) fresh++; Y--; }
      const onto = (a, b) => Y > 0 && !cellId(world.cell(a, Y - 1, b)) && liqType(still(world.cell(a, Y - 1, b))) === T;   // dry, but on top of water
      if (still(world.cell(x, Y, z)) || onto(x, z)) {   // into water: over the cells around, so that it makes no heap
        const spots = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { if (!world.isLoaded(x + i, z + j)) continue; const v = world.cell(x + i, Y, z + j), l = still(v), I = info(v), room = I.liquid.cap - liqAmount(l); if (room > 0 && (!i && !j || (l ? liqType(l) === T : onto(x + i, z + j)) && !cellId(v) && !under(x + i, Y, z + j, T, I) && (!i || !j || !info(world.cell(x + i, Y, z)).full[0] || !info(world.cell(x, Y, z + j)).full[0]))) spots.push([x + i, z + j, room, liqAmount(l)]); }
        spots.sort((p, q) => p[2] - q[2]); for (let i = 0; i < spots.length && m > 0; i++) { const [a, b, room, n] = spots[i], add = Math.min(room, Math.ceil(m / (spots.length - i))); m -= add; world.setLiquid(a, Y, b, makeLiq(T, n + add)); filled(n, n + add, n + room); }
      }
      for (let i = 0; i < 2 && m > 0 && Y + i <= y; i++) { const v = world.cell(x, Y + i, z), n = liqAmount(still(v)), a = Math.min(m, info(v).liquid.cap - n); if (a > 0) { m -= a; world.setLiquid(x, Y + i, z, makeLiq(T, n + a)); filled(n, n + a, info(v).liquid.cap); } }
      if (m < all) for (let i = y; i > Y; i--) if (!still(world.cell(x, i, z))) pass(x, i, z, all - m, i === y ? high : 240); return m;
    }
    const tall = L => Math.max(30, Math.min(240, Math.round(L / 30) * 30));
    // ---- rivers that go downhill
    const STRETCH = 1024, rested = new Set();
    /** the water of one column of a course: its cells from the surface down to the ground, what is in them, what belongs in them; null when something stands in the river there */
    function column(x, z, q) {
      const y1 = Math.ceil(q.top - 1e-6) - 1; if (!world.isLoaded(x, z)) return null; const cells = []; let have = 0, want = 0, room = 0;
      for (let y = y1 + 1; y > y1 - 12 && y >= 0; y--) {
        const v = world.cell(x, y, z), i = info(v), l = still(v), cap = i.liquid.cap; if (!cap || cellId(v) && i.full[2] && y <= y1) { if (y === y1) return null; if (y > y1) continue; break; }
        if (l && liqType(l) !== WATER) { if (y > y1) continue; return null; } const n = liqAmount(l); if (y > y1 && !n) { continue; }
        cells.push([y, cap, n]); have += n; room += cap; want += Math.max(0, Math.min(cap, Math.round((q.top - y) * 240))); if (i.full[3]) break;
      }
      return cells.length ? { x, z, q, cells, have, want, room, m: 0, edge: false } : null;
    }
    /** the river at rest: every column of the connected stretch as much below (or above) its own height as the others. false = this cell is not river water */
    function river(x, y, z, q) {
      if (y > Math.ceil(q.top)) return false; const k0 = cellKey(x, 0, z); if (!rested.has(k0)) {
        if (levelWork > LEVEL_BUDGET) { activate(x, y, z); return true; }
        const first = column(x, z, q); if (!first) return false; const seen = new Set([k0]), list = [first]; let off = 0; const miss = first.have - first.want;
        for (let i = 0; i < list.length; i++) {
          const c = list[i]; off = Math.max(off, Math.abs(c.have - c.want - miss)); levelWork++;
          for (const d of SIDE_DIRS) {
            const a = c.x + d[0], b = c.z + d[2], k = cellKey(a, 0, b); if (seen.has(k)) continue; const o = courses.at(a, b); if (!o || o.part !== c.q.part) { c.edge = true; continue; } if (list.length >= STRETCH) continue;
            const e = column(a, b, o); if (!e) { c.edge = true; continue; } seen.add(k); list.push(e);
          }
        }
        // e = how far every column is off its height, so that all the water has a place
        let total = 0; for (const c of list) total += c.have; let lo = -3000, hi = 3000; for (let i = 0; i < 40; i++) { const e = (lo + hi) / 2; let s = 0; for (const c of list) s += Math.max(0, Math.min(c.room, c.want + e)); if (s > total) hi = e; else lo = e; }
        let rest = total; for (const c of list) { c.m = Math.floor(Math.max(0, Math.min(c.room, c.want + lo))); rest -= c.m; } for (let i = 0; rest > 0 && i < list.length * 4; i++) { const c = list[i % list.length]; if (c.m < c.room) { c.m++; rest--; } } if (rest > 0) list[0].m += rest;
        quiet = true; const wake = [];
        try { for (const c of list) {
          rested.add(cellKey(c.x, 0, c.z)); let m = c.m, did = Math.abs(c.m - c.have) > 0; for (let i = c.cells.length; i--;) { const [Y, cap, n] = c.cells[i], w = i ? Math.min(cap, m) : m; m -= w; if (w !== n) { world.setLiquid(c.x, Y, c.z, makeLiq(WATER, w)); did = true; } } if (did && c.edge) wake.push(c);
        } } finally { quiet = false; }
        for (const c of wake) for (const [Y] of c.cells) if (still(world.cell(c.x, Y, c.z))) beside(c.x, Y, c.z);
      } else if (y > 0) { const u = world.cell(x, y - 1, z), i = info(u); if (!i.full[2] && liqAmount(still(u)) < i.liquid.cap) activate(x, y, z); }   // came in after this stretch was seen to: next time
      // out over a broken bank, or into a hole beside it: the ordinary way, half the difference
      const v = world.cell(x, y, z), me = info(v); let L = liqAmount(still(v)); if (!L) return true;
      for (let j = 0; j < 4 && L > 0; j++) {
        const d = SIDE_DIRS[j], a = x + d[0], b = z + d[2], f = SIDE_FACE[j]; if (!opens(q, courses.at(a, b))) continue; if (!world.isLoaded(a, b)) { wait(a, b, cellKey(x, y, z)); continue; }
        const nv = world.cell(a, y, b), ni = info(nv), nl = still(nv); if (!(me.open[f] & ni.open[OPP[f]]) || nl && (liqType(nl) !== WATER || under(a, y, b, WATER, ni))) continue;
        const n = liqAmount(nl), drops = !n && canDrop(a, y, b, WATER); let m = drops ? Math.min(L, 120) : L - n > SLACK ? L - n >> 1 : 0; if (!n && !drops && L <= MIN) m = 0; m = Math.min(m, ni.liquid.cap - n); if (m < 1) continue;
        if (drops && through(nv)) { const high = tall(L); L -= m - pour(a, y, b, WATER, m, high); world.setLiquid(x, y, z, makeLiq(WATER, L)); continue; }
        L -= m; world.setLiquid(x, y, z, makeLiq(WATER, L)); world.setLiquid(a, y, b, makeLiq(WATER, n + m));
      }
      return true;
    }
    /** may river water of column q leave towards column o? Out of the river, and over the edge of a fall that has stopped: what still stands there runs down */
    const opens = (q, o) => !o || o.fall?.on === false && o.part !== q.part;
    /** wakes a river cell if water could leave it sideways */
    const beside = (x, y, z) => { for (const d of SIDE_DIRS) { const a = x + d[0], b = z + d[2]; if (!opens(courses.at(x, z), courses.at(a, b)) || !world.isLoaded(a, b)) continue; const v = world.cell(a, y, b); if (!info(v).full[0] || !cellId(v)) { activate(x, y, z); activate(a, y, b); return; } } };
    // ---- waterfalls: a column under the edge of a river. The top cell is there while the river arrives above it (looked at a few times a second), each cell below while the one above it is
    const falls = []; let fallsOf = -1, fallsAt = -1e9;
    const stands = (x, y, z) => { const a = world.liquid(x, y + 1, z); if (liqType(a) === FALLING && !streams.has(cellKey(x, y + 1, z))) return true; const q = courses.at(x, z), f = q?.fall; return !!f && y === Math.ceil(f.top - 1e-6) - 1 && f.on; };
    function fallen(x, y, z) {
      if (streams.has(cellKey(x, y, z))) return; if (!stands(x, y, z)) { world.setLiquid(x, y, z, 0); return; }
      if (y > 0 && !info(world.cell(x, y, z)).full[3]) { const v = world.cell(x, y - 1, z), i = info(v), l = cellLiquid(v); if (!i.full[2] && i.liquid.cap && (!l || liqType(l) === WATER && liqAmount(l) < MIN)) world.setLiquid(x, y - 1, z, makeLiq(FALLING, i.liquid.cap)); }
    }
    function lookAtFalls() {
      if (fallsOf !== courses.version || stepNo - fallsAt > 40) { fallsOf = courses.version; fallsAt = stepNo; falls.length = 0; falls.push(...courses.falls([...sessions].map(s => { const p = sessions.pos(s); return [p.x, p.z]; }), 160)); }   // the generator's near the players, looked for again now and then
      // a fall stops and starts as one: it runs while the river arrives anywhere along its edge
      const on = new Map(), known = new Map(); for (const q of falls) {
        const f = q.fall; if (known.get(f.key) === false) continue; if (![-24, 0, 24].every(i => [-24, 0, 24].every(j => world.isLoaded(q.X + i, q.Z + j)))) { known.set(f.key, false); continue; }   // (what is not loaded is not dammed)
        known.set(f.key, true); if (!on.get(f.key)) on.set(f.key, courses.running(q.X + f.x, q.Z + f.z));
      }
      for (const q of falls) {
        const f = q.fall; if (!known.get(f.key)) continue; const y = Math.ceil(f.top - 1e-6) - 1, a = q.X + f.x, b = q.Z + f.z, was = f.on; f.on = on.get(f.key); if (was && !f.on) for (let Y = y; Y > y - 4; Y--) activate(a, Y, b);
        const above = liqAmount(world.liquid(a, y, b)) || liqAmount(world.liquid(a, y - 1, b)), v = world.cell(q.X, y, q.Z), l = cellLiquid(v), i = info(v), here = f.on && above; const high = Math.max(30, liqAmount(world.liquid(a, y, b)));   // its top is as high as the river there
        if (here ? (!l || liqType(l) === FALLING && Math.abs(liqAmount(l) - high) > 7) && i.liquid.cap === 240 && !i.full[2] : liqType(l) === FALLING && !streams.has(cellKey(q.X, y, q.Z))) world.setLiquid(q.X, y, q.Z, here ? makeLiq(FALLING, high) : 0); else if (l) activate(q.X, y, q.Z);
      }
    }
    // ---- pressure: water rises where the water it is joined to stands higher
    const SEARCH = 700, calm = new Map(), again = new Map(), asked = new Set();   // asked: cells that found only water that is not full yet; they ask again when some cell has filled up (filled)
    const filled = (was, now, cap) => { if (asked.size && now >= cap - AS_FULL && was < cap - AS_FULL) { for (const k of asked) if (!again.has(k)) again.set(k, stepNo + 1); asked.clear(); calm.clear(); } };
    // calm: cellKey -> (negative: and there is no use in asking again then) step until which nothing higher is looked for from there; again: cells that asked in the meantime
    let riseWork = 0;
    /** up = 1: into the cell above a full one, 0: into this cell itself */
    function rise(x, y, z, T, up) {
      const to = y + up; if (to >= world.H) return; const k0 = cellKey(x, y, z), wait = calm.get(k0) || 0;
      const av = world.cell(x, to, z), ai = info(av), al = still(av); if (up && ai.full[3] || al && liqType(al) !== T) return; const has = liqAmount(al), room = ai.liquid.cap - has; if (room <= 0) return;
      if (Math.abs(wait) > stepNo) { if (wait > 0) again.set(k0, wait); return; } if (riseWork > SEARCH) { again.set(k0, stepNo + 1); return; }   // later
      const mine = to + ai.liquid.height(has), seen = new Set([k0]), byY = new Map([[y, [[x, y, z]]]]); let top = y, low = y, n = 0, open = false;   // highest first: the way to a surface goes up
      while (n < SEARCH) {
        while (top >= low && !byY.get(top)?.length) top--; if (top < low) break;
        const [a, b, d] = byY.get(top).pop(); if (courses.size && (a !== x || d !== z) && courses.at(a, d)) {   // a river: as high as it stands here, not further up
          let Y = b; while (Y + 1 < world.H && still(world.cell(a, Y + 1, d)) >> 8 === T) Y++; const l = liqAmount(world.liquid(a, Y, d)), h = Y + l / 240, m = Math.min(l, room, Math.floor((h - mine) * 120)); n++;
          if (h - mine > SLACK / 240 && m > 0) { riseWork += n; world.setLiquid(a, Y, d, makeLiq(T, l - m)); world.setLiquid(x, to, z, makeLiq(T, has + m)); filled(has, has + m, ai.liquid.cap); activate(x, y, z); return; } continue;
        }
        const v = world.cell(a, b, d), i = info(v), l = liqAmount(still(v)); n++;
        if (!under(a, b, d, T, i) && (a !== x || d !== z) && b > y) {   // a surface: does it stand higher than ours?
          const h = b + i.liquid.height(l), m = b > to ? Math.min(l, room) : Math.min(room, Math.floor((h - mine) * 120));
          if (h - mine > SLACK / 240 && m > 0) { riseWork += n; world.setLiquid(a, b, d, makeLiq(T, l - m)); world.setLiquid(x, to, z, makeLiq(T, has + m)); filled(has, has + m, ai.liquid.cap); activate(x, y, z); return; }
        }
        if (l < i.liquid.cap - AS_FULL && (a !== x || d !== z || b !== y)) { open = true; continue; }   // only what is full passes the pressure on
        for (let q = 0; q < 6; q++) {
          const e = N6[q], X = a + e[0], Y = b + e[1], Z = d + e[2]; if (Y < 0 || Y >= world.H || !world.isLoaded(X, Z)) continue; const nk = cellKey(X, Y, Z); if (seen.has(nk)) continue;
          const nv = world.cell(X, Y, Z), nl = still(nv); if (!nl || liqType(nl) !== T) continue; const ni = info(nv); if (q === 2 ? i.full[2] || ni.full[3] : q === 3 ? i.full[3] || ni.full[2] : !(i.open[q] & ni.open[OPP[q]])) continue;
          seen.add(nk); let r = byY.get(Y); if (!r) byY.set(Y, r = []); r.push([X, Y, Z]); if (Y > top) top = Y; if (Y < low) low = Y;
        }
      }
      riseWork += n; if (open && asked.size < 400) asked.add(k0); { const until = stepNo + (isNear(x, z) ? 12 : 60); for (const k of seen) calm.set(k, open ? until : -until); }
    }
    // ---- thin films drain towards the nearest way down (slopes empty into the pool at the bottom)
    const DN = [0, 0, 0];
    const floorRow = i => { const a = i.liquid.area; for (let r = 0; r < 8; r++) if (a[r] > 1e-6) return r; return 7; };
    function canDrop(a, y, b, T) {   // could liquid in cell (a, y, b) fall into the cell below?
      if (y <= 0) return false;
      const v = world.cell(a, y, b), i = info(v); if (i.full[3]) return false;
      const u = world.cell(a, y - 1, b), ui = info(u), ul = still(u);
      return !ui.full[2] && (!ul || liqType(ul) === T) && liqAmount(ul) < ui.liquid.cap;
    }
    function drain(x, y, z, L, T, me) {
      const start = cellKey(x, z, 0), seen = new Set([start]), q = [[x, z, -1, me, 0]];
      for (let i = 0; i < q.length; i++) {
        const [a, b, first, ci, d] = q[i]; if (d >= DRAIN_R) continue;
        for (let s = 0; s < 4; s++) {
          const dd = SIDE_DIRS[s], f = SIDE_FACE[s], na = a + dd[0], nb = b + dd[2], nk = cellKey(na, nb, 0);
          if (seen.has(nk) || !world.isLoaded(na, nb)) continue; seen.add(nk);
          const nv = world.cell(na, y, nb), ni = info(nv), nl = still(nv);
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
      leveled.clear(); rested.clear(); if (courses.size && stepNo % 4 === 0) lookAtFalls(); levelWork = rushWork = riseWork = parts = 0; stepNo++;
      for (const [k, until] of streams) if (until <= stepNo) { streams.delete(k); cellFromKey(k, c); activate(c[0], c[1], c[2]); }
      if (stepNo % 40 === 0) { for (const [k, g] of regions) if (g.until + 20 <= stepNo) regions.delete(k); for (const [k, until] of calm) if (Math.abs(until) <= stepNo) calm.delete(k); }
      for (const [k, at] of again) if (at <= stepNo) { again.delete(k); cellFromKey(k, c); activate(c[0], c[1], c[2]); }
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
      active, near, far, pending, displace, streams,
      /** cell key -> how much fell out of that cell into the one below since somebody put it there (only these cells are counted: game/rotation, water wheels) */
      fell: new Map(),
      update(dt) { if ((acc += dt) >= rules.fluids.tickSeconds) { acc = 0; step(); } },
    };
    return self;
  },
};
