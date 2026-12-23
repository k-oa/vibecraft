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
    let levelWork = 0, stepNo = 0, nextBig = 0, parts = 0;   // parts: how many parts of large bodies were levelled in this step (three at most, far from everybody one: then only what is no larger than POND)
    /** is there more of the same liquid on top? Then this cell fills from above, and what is level or not is seen there */
    const under = (x, y, z, T, me) => { if (y + 1 >= world.H || me.full[2]) return false; const v = world.cell(x, y + 1, z), l = cellLiquid(v); return !!l && liqType(l) === T && !info(v).full[3]; };
    // level the water connected to (x,y,z) in this layer (only where that is its surface): all of it, or of a large body the part around the place where it began. false = not now (local rule instead)
    function level(x, y, z, T) {
      const close = isNear(x, z); if (levelWork > LEVEL_BUDGET) return false; const full = parts > (close ? 2 : 0), was = regions.get(cellKey(x, y, z)); let size = 0;
      if (was) { if (was.until > stepNo) return false; if (!full && close && was.size + 1 < REGIONS.length && nextBig <= stepNo && cellLiquid(world.cell(was.x, y, was.z))) { size = was.size + 1; x = was.x; z = was.z; } }
      if (size) nextBig = stepNo + 3;   // one large part at a time
      const seen = new Set([cellKey(x, y, z)]), cells = [cellAt(x, y, z)], LIMIT = full ? POND : REGIONS[size]; let whole = true;
      for (let i = 0; i < cells.length; i++) {
        if (full) levelWork++; const me = cells[i];
        for (let q = 0; q < 4; q++) {
          const d = SIDE_DIRS[q], f = SIDE_FACE[q], na = me.a + d[0], nb = me.b + d[2], nk = cellKey(na, y, nb);
          if (seen.has(nk) || !me.info.open[f]) continue; if (!world.isLoaded(na, nb)) { me.edge = true; continue; }
          const nv = world.cell(na, y, nb), nl = cellLiquid(nv), ni = info(nv);
          if (!nl || liqType(nl) !== T || (me.info.open[f] & ni.open[OPP[f]]) !== 255 || under(na, y, nb, T, ni)) { if (ni.open[OPP[f]]) me.edge = true; continue; }   // dry, a partly closed face or deeper water: local rule
          if (cells.length >= LIMIT) { whole = false; me.edge = true; continue; }
          seen.add(nk); cells.push({ a: na, b: nb, info: ni, n: liqAmount(nl), m: 0, edge: false });
        }
      }
      if (!whole && full) { const g = { x, y, z, size: -1, until: stepNo + 3 }; for (const k of seen) regions.set(k, g); return false; }   // too large for what is left of this step
      if (!whole) { parts++; const g = { x, y, z, size, until: stepNo + (close ? 3 + size * 5 : 40) }; for (const k of seen) regions.set(k, g); }
      if (cells.length < 2) return false;
      // common surface h: binary search so the cells hold exactly `total` (cells with the same room count as one)
      const kinds = new Map(); let total = 0; for (const c of cells) { total += c.n; kinds.set(c.info.liquid, (kinds.get(c.info.liquid) || 0) + 1); }
      let lo = 0, hi = 1; for (let it = 0; it < 30; it++) { const h = (lo + hi) / 2; let v = 0; for (const [fit, n] of kinds) v += n * fit.amountAt(h); if (v > total) hi = h; else lo = h; }
      let rest = total; const at = new Map(); for (const fit of kinds.keys()) at.set(fit, Math.floor(fit.amountAt(lo))); for (const c of cells) { c.m = at.get(c.info.liquid); rest -= c.m; }
      for (let i = 0; rest > 0 && i < cells.length * 2; i++) { const c = cells[i % cells.length]; if (c.m < c.info.liquid.cap) { c.m++; rest--; } }   // integer remainder
      quiet = true; const wake = [];
      try { for (const c of cells) { leveled.add(cellKey(c.a, y, c.b)); if (c.m === c.n) continue; world.setLiquid(c.a, y, c.b, makeLiq(T, c.m)); filled(c.n, c.m, c.info.liquid.cap); if (c.edge) wake.push(c); else if (c.m < c.n && y + 1 < world.H && cellLiquid(world.cell(c.a, y + 1, c.b))) activate(c.a, y + 1, c.b); else if (c.m >= c.info.liquid.cap - AS_FULL) activate(c.a, y, c.b); /* as good as full: it may have to rise (rise) */ } } finally { quiet = false; }
      for (const c of wake) { activate(c.a, y, c.b); for (const d of N6) activate(c.a + d[0], y + d[1], c.b + d[2]); }
      return true;
    }
    const cellAt = (x, y, z) => { const v = world.cell(x, y, z); return { a: x, b: z, info: info(v), n: liqAmount(cellLiquid(v)), m: 0, edge: false }; };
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
      let levelled = leveled.has(k); const deep = under(x, y, z, T, me);
      if (!levelled && !deep) for (let q = 0; q < 4; q++) {
        const d = SIDE_DIRS[q], f = SIDE_FACE[q], a = x + d[0], b = z + d[2];
        if (!world.isLoaded(a, b)) continue;
        const nv = world.cell(a, y, b), nl = cellLiquid(nv);
        if (!nl || liqType(nl) !== T || (me.open[f] & info(nv).open[OPP[f]]) !== 255 || under(a, y, b, T, info(nv))) continue;
        if (Math.abs(info(nv).liquid.height(liqAmount(nl)) - fit.height(L)) * 240 > (regions.has(k) ? SLACK : 1.5)) { levelled = level(x, y, z, T); break; }
      }
      if (levelled) L = liqAmount(world.liquid(x, y, z));
      if (L >= fit.cap - AS_FULL && !me.full[2] && !(y + 1 < world.H && info(world.cell(x, y + 1, z)).full[3])) rise(x, y, z, T, 1); else if (L >= fit.cap - 40 && (me.full[2] || y + 1 < world.H && info(world.cell(x, y + 1, z)).full[3])) { rise(x, y, z, T, 0); L = liqAmount(world.liquid(x, y, z)); }   // under a ceiling the last bit is pressed in
      const r = Math.random() * 4 | 0;
      for (let j = 0; j < 4 && L > 0; j++) {
        const q = (j + r) % 4, d = SIDE_DIRS[q], f = SIDE_FACE[q], a = x + d[0], b = z + d[2];
        if (!world.isLoaded(a, b)) { wait(a, b, k); continue; }
        const nv = world.cell(a, y, b), ni = info(nv), nl = cellLiquid(nv), gate = me.open[f] & ni.open[OPP[f]];
        if (!gate || (nl && liqType(nl) !== T)) continue;
        if (nl && under(a, y, b, T, ni)) continue;   // it fills from above
        if (levelled && nl && gate === 255) continue;   // already level with this neighbour; only spread onto dry cells
        const nf = ni.liquid, n = liqAmount(nl), hs = fit.height(L), hd = nf.height(n), sill = sillOf(gate);
        if (nl && gate === 255 && (hs - hd) * 240 <= SLACK && regions.has(k)) continue;   // so small a step in large water rests, or it would wander over the whole sea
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
        L -= m; world.setLiquid(x, y, z, makeLiq(T, L)); world.setLiquid(a, y, b, makeLiq(T, n + m)); filled(n, n + m, nf.cap);
      }
      // what is left is a thin film that cannot spread any more: run towards the nearest drop, if one is close
      if (L > 0 && L <= MIN && !canDrop(x, y, z, T) && drain(x, y, z, L, T, me)) {
        const d = SIDE_DIRS[DN[0]], a = x + d[0], b = z + d[2], nv = world.cell(a, y, b), n = liqAmount(cellLiquid(nv)), m = Math.min(L, info(nv).liquid.cap - n);
        if (m > 0) { world.setLiquid(x, y, z, makeLiq(T, L - m)); world.setLiquid(a, y, b, makeLiq(T, n + m)); }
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
      const av = world.cell(x, to, z), ai = info(av), al = cellLiquid(av); if (up && ai.full[3] || al && liqType(al) !== T) return; const has = liqAmount(al), room = ai.liquid.cap - has; if (room <= 0) return;
      if (Math.abs(wait) > stepNo) { if (wait > 0) again.set(k0, wait); return; } if (riseWork > SEARCH) { again.set(k0, stepNo + 1); return; }   // later
      const mine = to + ai.liquid.height(has), seen = new Set([k0]), byY = new Map([[y, [[x, y, z]]]]); let top = y, low = y, n = 0, open = false;   // highest first: the way to a surface goes up
      while (n < SEARCH) {
        while (top >= low && !byY.get(top)?.length) top--; if (top < low) break;
        const [a, b, d] = byY.get(top).pop(), v = world.cell(a, b, d), i = info(v), l = liqAmount(cellLiquid(v)); n++;
        if (!under(a, b, d, T, i) && (a !== x || d !== z) && b > y) {   // a surface: does it stand higher than ours?
          const h = b + i.liquid.height(l), m = b > to ? Math.min(l, room) : Math.min(room, Math.floor((h - mine) * 120));
          if (h - mine > SLACK / 240 && m > 0) { riseWork += n; world.setLiquid(a, b, d, makeLiq(T, l - m)); world.setLiquid(x, to, z, makeLiq(T, has + m)); filled(has, has + m, ai.liquid.cap); activate(x, y, z); return; }
        }
        if (l < i.liquid.cap - AS_FULL && (a !== x || d !== z || b !== y)) { open = true; continue; }   // only what is full passes the pressure on
        for (let q = 0; q < 6; q++) {
          const e = N6[q], X = a + e[0], Y = b + e[1], Z = d + e[2]; if (Y < 0 || Y >= world.H || !world.isLoaded(X, Z)) continue; const nk = cellKey(X, Y, Z); if (seen.has(nk)) continue;
          const nv = world.cell(X, Y, Z), nl = cellLiquid(nv); if (!nl || liqType(nl) !== T) continue; const ni = info(nv); if (q === 2 ? i.full[2] || ni.full[3] : q === 3 ? i.full[3] || ni.full[2] : !(i.open[q] & ni.open[OPP[q]])) continue;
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
      leveled.clear(); levelWork = riseWork = parts = 0; stepNo++;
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
      active, near, far, pending, displace,
      /** cell key -> how much fell out of that cell into the one below since somebody put it there (only these cells are counted: game/rotation, water wheels) */
      fell: new Map(),
      update(dt) { if ((acc += dt) >= rules.fluids.tickSeconds) { acc = 0; step(); } },
    };
    return self;
  },
};
