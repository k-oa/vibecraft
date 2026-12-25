//! Terrain far away: the real land made smaller, in cells of `sc` blocks, tops and sides merged, with trees, camps, floating land and what players built (ARCHITECTURE.md 7).
use crate::blocks::Blocks; use crate::feature::Thing; use crate::quads::Quads; use crate::terrain::Gen;

/// a pseudo block: the sea seen from far away is a solid flat top
const WATER_FAR: u8 = 255;
const SIDES: [(usize, bool, i32, i32); 4] = [(0, true, 1, 0), (0, false, -1, 0), (2, true, 0, 1), (2, false, 0, -1)];
#[derive(Clone, Copy, Default)]
struct Cell { h: i32, top: i32, block: u8, roof1: i32, roof0: i32, roof: [u8; 3], tree1: i32, tree0: i32, leaf: u8, trunk: u8 }

fn face(o: &mut Quads, d: usize, s: bool, x: i32, z: i32, lo: i32, hi: i32, t: u16, sc: i32) { if hi <= lo { return; } let (a, h, w) = ([x as f64, lo as f64, z as f64], (hi - lo) as f64, sc as f64); if d == 0 { o.quad(a, h, w, t, 0, s, false, false); } else { o.quad(a, w, h, t, 2, s, false, false); } }


/// how many columns of each cell are looked at, along one side
fn looks(sc: i32) -> i32 { match sc { 2 | 4 | 8 | 16 => 2, _ => 1 } }

/// how many columns are asked what they show: the first answer that this half of them give is taken
fn votes_for(sc: i32) -> i32 { match sc { 2 => 4, 4 => 3, _ => 2 } }

/// marks for the shader in the lowest three bits of each number (whole blocks are multiples of 8): an edge that meets something higher (corner shade): u0 u1 in w, v0 v1 in h; how thick plants stand in x; how dark it is under trees in y
struct Marks { u0: bool, u1: bool, v0: bool, v1: bool, plants: u8, shade: u8 }
const PLAIN: Marks = Marks { u0: false, u1: false, v0: false, v1: false, plants: 0, shade: 0 };
fn put(o: &mut Quads, at: [i32; 3], w: i32, h: i32, t: u16, d: usize, s: bool, k: Marks) { o.quad([at[0] as f64, at[1] as f64, at[2] as f64], w as f64, h as f64, t, d, s, false, false); o.mark([k.plants as i16 & 7, k.shade as i16 & 7, 0, k.u0 as i16 | (k.u1 as i16) << 1, k.v0 as i16 | (k.v1 as i16) << 1]); }

/// Trees, camps and whatever else stands on the land, as cells of sc x tall x sc blocks. A cell is there when enough of it is filled: just so many cells that all of them together hold as many
/// blocks as the real things do. So a forest keeps its density and a crown its shape at every scale, instead of a box where a sample happened to hit a leaf.
struct Crowns { w: i32, ny: i32, n: Vec<u16>, hard: Vec<u16>, ids: Vec<[u8; 2]>, axis: Vec<bool>, on: Vec<u8> }
impl Crowns {
    fn new(w: i32, tall: i32) -> Crowns { let ny = 256 / tall; let k = (w * w * ny) as usize; Crowns { w, ny, n: vec![0; k], hard: vec![0; k], ids: vec![[0; 2]; k], axis: vec![false; k], on: vec![0; k] } }
    #[inline] fn i(&self, x: i32, y: i32, z: i32) -> usize { (y + (x + z * self.w) * self.ny) as usize }
    #[inline] fn add(&mut self, x: i32, y: i32, z: i32, id: u8, hard: bool) { let i = self.i(x, y, z); self.n[i] += 1; if hard { self.hard[i] += 1; } self.ids[i][hard as usize] = id; }
    /// which cells are there. cap: blocks in a cell
    fn choose(&mut self, cap: i32, floor: i32) {
        let mut hist = [0i64; 65]; let mut all = 0i64; let weight = |n: u16, hard: u16| ((n as i32 + hard as i32 / 2) * 64 / cap).clamp(1, 64) as usize; for i in 0..self.n.len() { if self.n[i] > 0 { all += self.n[i] as i64; hist[weight(self.n[i], self.hard[i])] += 1; } } if all == 0 { return; }
        let mut t = 65; let mut have = 0i64; while t > 1 && have * (cap as i64) < all { t -= 1; have += hist[t]; } for i in 0..self.n.len() { if self.n[i] > 0 && (self.axis[i] || weight(self.n[i], self.hard[i]) >= t) { self.on[i] = self.ids[i][(self.hard[i] * 2 > self.n[i] && !(self.axis[i] && self.ids[i][0] != 0)) as usize].max(1); } }
        // a lid thinner than a cell (leaves on a tower of rock) that lies on solid cells: a third of the floor is enough, or the tower stands there bare
        for i in (0..self.n.len()).rev() { if i % self.ny as usize != 0 && self.on[i] == 0 && self.n[i] as i32 * 3 >= floor && self.on[i - 1] != 0 && self.hard[i - 1] * 2 > self.n[i - 1] { self.on[i] = self.ids[i][(self.ids[i][0] == 0) as usize]; } }
    }
}

/// one far node. Returns how much of it stands under trees (0..1): such land needs its finer level from further away (client/config/Options.js, need)
pub fn mesh(g: &mut Gen, b: &Blocks, o: &mut Quads, x0: i32, z0: i32, sc: i32, n: i32, trees: bool, edits: &[i32]) -> f32 {
    let w = n + 2; let half = sc / 2; let mut c = vec![Cell::default(); (w * w) as usize]; let i = |x: i32, z: i32| (x + 1 + (z + 1) * w) as usize; let tile = |id: u8, f: usize| if id == WATER_FAR { b.liquid_tile[b.water as usize & 7] } else { b.tile[id as usize * 6 + f] };
    let modern = g.modern.is_some(); let sky = modern && g.m().sky; let ids = g.b; o.lit = false; let inside = |x: i32, z: i32| x >= 0 && x < n && z >= 0 && z < n;
    // ---- the ground: every cell looks at m x m real columns, stands as high as the middle one of them and shows the block most of them show
    let grain = sc / 4; let m = looks(sc); let step = sc / m; let fw = w * m; let at = |f: i32, o: i32| o - sc + f * step + step / 2; let mut hs = vec![0i16; (fw * fw) as usize]; let mut wet = vec![0i16; (fw * fw) as usize];
    for fz in 0..fw { for fx in 0..fw { let q = g.base(at(fx, x0), at(fz, z0)); let k = (fx + fz * fw) as usize; hs[k] = q.h; wet[k] = if q.water > q.h { q.water } else { 0 }; } }
    // what players changed: the ground of a dug column ends lower; what was built above it joins the trees and camps further down
    let mut built: Vec<[i32; 4]> = vec![]; let mut felled: Vec<[i32; 3]> = vec![]; if !edits.is_empty() {
        let mut cols: crate::js::Map<(i32, i32), Vec<(i32, u32)>> = Default::default(); for e in edits.chunks_exact(4) { cols.entry((e[0], e[2])).or_default().push((e[1], e[3] as u32)); }
        for (&(x, z), l) in cols.iter_mut() {
            l.sort_unstable_by_key(|q| q.0); let there = |y: i32| l.binary_search_by_key(&y, |q| q.0).ok().map(|i| l[i].1); let h = g.height(x, z); let mut top = h; while top > 0 && there(top).is_some_and(|v| b.kind[v as u8 as usize] == 0 || b.cross[v as u8 as usize]) { top -= 1; }
            let (dx, dz) = (x - x0 + sc, z - z0 + sc); if top < h && dx >= 0 && dz >= 0 && dx % step == step / 2 && dz % step == step / 2 { let (fx, fz) = (dx / step, dz / step); if fx < fw && fz < fw { let k = (fx + fz * fw) as usize; hs[k] = top as i16; if wet[k] > 0 && there(wet[k] as i32).is_some_and(|v| v >> 20 == 0) { wet[k] = 0; } } }
            for &(y, v) in l.iter() { let id = v as u8; if b.kind[id as usize] != 0 && !b.cross[id as usize] { if y > top { built.push([x, y, z, id as i32]); } } else if y > h { felled.push([x, y, z]); } }
        }
    }
    let mut list = [0i16; 16]; let mut plants = vec![0f32; (w * w) as usize];
    for z in -1..=n { for x in -1..=n {
        let (bx, bz) = ((x + 1) * m, (z + 1) * m); let mut nw = 0; let mut lake = 0; for a in 0..m { for d in 0..m { let v = wet[(bx + d + (bz + a) * fw) as usize]; if v > 0 { nw += 1; lake = lake.max(v); } } } let water = nw * 2 >= m * m && nw > 0;
        let mut k = 0; for a in 0..m { for d in 0..m { let f = (bx + d + (bz + a) * fw) as usize; if water || wet[f] == 0 { list[k] = hs[f]; k += 1; } } } let l = &mut list[..k]; l.sort_unstable(); let h = l[k / 2] as i32;
        // in steps of a part of a cell: less than a pixel where such cells are seen, and neighbours merge
        let h = if water || grain < 2 { h } else { ((h + 1 + grain / 2) / grain * grain - 1).max(if h >= g.sea { g.sea } else { 0 }) };
        let q = &mut c[i(x, z)]; q.top = if water { lake as i32 } else { h }; q.h = if water { h.min(q.top - 1) } else { h };
        if water { q.block = if g.cold(x0 + x * sc + half, z0 + z * sc + half) { ids.ice } else { WATER_FAR }; continue; } if !inside(x, z) { continue; }
        // the block that most of (up to four) columns show; when none wins, the one of the column nearest in height
        let mut votes: [(u8, i32, i32); 4] = [(0, 0, 999); 4]; for (a, d) in [(0, 0), (m - 1, m - 1), (m - 1, 0), (0, m - 1)] {
            let f = (bx + d + (bz + a) * fw) as usize; if wet[f] > 0 { continue; } let (rx, rz, rh) = (at(bx + d, x0), at(bz + a, z0), hs[f] as i32); let k = |x: i32, z: i32| hs[(x.clamp(0, fw - 1) + z.clamp(0, fw - 1) * fw) as usize] as i32; let n4 = [k(bx + d + 1, bz + a), k(bx + d - 1, bz + a), k(bx + d, bz + a + 1), k(bx + d, bz + a - 1)]; let steep = n4.iter().max().unwrap().max(&rh) - n4.iter().min().unwrap().min(&rh); let s = g.surf(rh, rx, rz, if modern && steep as f64 >= 1.3 * step as f64 && steep >= 3 { -1 } else { 0 }); let e = (rh - h).abs(); if let Some(v) = votes.iter_mut().find(|v| v.1 == 0 || v.0 == s) { v.0 = s; v.1 += 1; v.2 = v.2.min(e); if v.1 * 2 >= votes_for(sc) { break; } } if m == 1 { break; } }
        q.block = votes.iter().max_by_key(|v| (v.1, -v.2)).unwrap().0; if q.block == 0 { q.block = g.surf(h, x0 + x * sc + half, z0 + z * sc + half, 0); }
        if modern && sc <= 16 { plants[i(x, z)] = g.plant_share(at(bx, x0), at(bz, z0), h, q.block); }
    } }
    // ---- what floats above the ground, and (very far) what stands on it: one sample per cell
    let crowns = trees && modern && sc <= 8; for z in -1..=n { for x in -1..=n { let (wx, wz, k) = (x0 + x * sc + half, z0 + z * sc + half, i(x, z)); let q = &mut c[k]; let h = q.h;
        if modern {
            let mut base = q.top; if sky { let e = g.col(wx, wz); if e.r1 != 0 { q.roof1 = e.r1 as i32 + 1; q.roof0 = e.r0 as i32; q.roof = [g.roof_block(e.r1 as i32, &e), ids.dirt, ids.stone]; base = e.r1 as i32; } }
            if trees && !crowns { if let Some((lo, hi, leaf, trunk)) = g.stand(wx, wz) { if hi > base {
                // so far away a crown reaches the ground: it becomes the land itself, which merges and has no underside (in steps of 2, so that a wood is not all splinters)
                if q.roof1 == 0 && lo.max(base + 1) - base - 1 < 26 { q.h = ((hi + 1) / grain.max(2) * grain.max(2) - 1).max(q.top + 1); q.top = q.h; q.block = leaf; q.leaf = leaf; } else { q.tree1 = hi + 1; q.leaf = leaf; q.trunk = if trunk != 0 { trunk } else { leaf }; q.tree0 = lo.max(base + 1); } } } }
        } else if trees && q.top == h { let (hi, lo) = g.canopy(wx, wz); if hi > h { q.tree1 = hi + 1; q.tree0 = lo; } q.leaf = ids.leaves; q.trunk = ids.leaves; } } }
    // ---- trees and camps
    let grown = crowns; let crowns = crowns || !built.is_empty(); let tall = (sc / 2).max(1); let mut cr = Crowns::new(if crowns { w } else { 0 }, tall); let mut stems: Vec<([i32; 3], [i32; 3], u8)> = vec![];
    if grown {
        let (xa, za, xb, zb) = (x0 - sc, z0 - sc, x0 + (n + 1) * sc - 1, z0 + (n + 1) * sc - 1); let fine = sc <= 4;
        let mut stand = |t: &Thing, camp: bool| { if t.x + t.v.radius < xa || t.x - t.v.radius > xb || t.z + t.v.radius < za || t.z - t.v.radius > zb { return; }
            // a trunk is thinner than a cell: close enough to be seen it is drawn as thin as it is
            let trunk = if !camp { t.v.trunk(|id| b.opacity[id as usize] >= 15 && !b.cross[id as usize]) } else { None }; let stalks = if !camp { t.v.stalks(|id| b.thin[id as usize]) } else { &[] };
            if fine { for &(qx, qz, y1, id) in stalks { let (a, d) = (t.x - x0 + qx, t.z - z0 + qz); if a >= 0 && d >= 0 && a < n * sc && d < n * sc { stems.push(([a, t.h + 1, d], [1, y1, 1], id)); }
                let (cx, cz) = ((t.x + qx - xa).div_euclid(sc), (t.z + qz - za).div_euclid(sc)); if cx >= 0 && cz >= 0 && cx < w && cz < w { for y in [y1 - 1, y1, y1 + 1] { if (t.h + y) / tall < cr.ny { let k = cr.i(cx, (t.h + y) / tall, cz); cr.axis[k] = true; } } } } }
            if let Some((r, y1, id)) = trunk.filter(|_| fine) { let (a, d) = (t.x - x0, t.z - z0); if a >= 0 && d >= 0 && a < n * sc && d < n * sc { stems.push(([a + r[0], t.h + 1, d + r[1]], [r[2] - r[0] + 1, y1, r[3] - r[1] + 1], id)); } }
            if let Some((r, y1, _)) = trunk { let (cx, cz) = ((t.x + (r[0] + r[2]).div_euclid(2) - xa).div_euclid(sc), (t.z + (r[1] + r[3]).div_euclid(2) - za).div_euclid(sc)); if cx >= 0 && cz >= 0 && cx < w && cz < w { for y in y1 + 1..=t.v.top { if (t.h + y) / tall < cr.ny { let k = cr.i(cx, (t.h + y) / tall, cz); cr.axis[k] = true; } } } }
            for q in &t.v.list { let id = q[3] as u8; if q[1] < 1 || id == 0 || b.cross[id as usize] || b.kind[id as usize] == 0 { continue; } if let Some((r, y1, _)) = trunk { if fine && q[1] <= y1 && q[0] >= r[0] && q[0] <= r[2] && q[2] >= r[1] && q[2] <= r[3] { continue; } } if !camp && b.thin[id as usize] && (fine || q[1] & 1 == 1) { continue; }
                let (x, y, z) = (t.x + q[0] - xa, t.h + q[1], t.z + q[2] - za); if x < 0 || z < 0 || y < 0 || y > 255 || x >= w * sc || z >= w * sc { continue; } cr.add(x / sc, y / tall, z / sc, id, b.opacity[id as usize] >= 15); } };
        let lc = g.m().land_cell; for cz in za.div_euclid(lc)..=zb.div_euclid(lc) { for cx in xa.div_euclid(lc)..=xb.div_euclid(lc) { if let Some(l) = g.landmark(cx, cz) { stand(&l, true); } } }
        const RT: i32 = 9; let tc = g.tree_cell; for cz in (za - RT - 4).div_euclid(tc)..=(zb + RT).div_euclid(tc) { for cx in (xa - RT - 4).div_euclid(tc)..=(xb + RT).div_euclid(tc) { if let Some(t) = g.tree(cx, cz) { stand(&t, false); } } }
        for q in &felled { let (x, z) = (q[0] - xa, q[2] - za); if x < 0 || z < 0 || x >= w * sc || z >= w * sc || q[1] > 255 { continue; } let k = cr.i(x / sc, q[1] / tall, z / sc); if cr.n[k] > 0 && b.kind[g.cell(q[0], q[1], q[2]) as u8 as usize] != 0 { cr.n[k] -= 1; cr.hard[k] = cr.hard[k].min(cr.n[k]); } }
    }
    if crowns { for q in &built { let (x, z) = (q[0] - x0 + sc, q[2] - z0 + sc); if x < 0 || z < 0 || x >= w * sc || z >= w * sc || q[1] > 255 { continue; } let (x, y, z) = (x / sc, q[1] / tall, z / sc); cr.add(x, y, z, q[3] as u8, b.opacity[q[3] as usize] >= 15); let k = cr.i(x, y, z); cr.axis[k] = true; } cr.choose(sc * sc * tall, sc * sc); }   // a wall is thinner than a cell: whatever players built is always there, as in Voxy
    // how dark the ground under crowns is: a step for the first cell under them, more where the neighbours are under them too
    let mut shade = vec![0u8; (w * w) as usize]; let mut under = 0; if crowns { let mut over = vec![false; (w * w) as usize]; for z in 0..w { for x in 0..w { let k = (x + z * w) as usize; let y0 = c[k].top / tall; over[k] = (y0.max(0)..cr.ny).any(|y| cr.on[cr.i(x, y, z)] != 0); } }
        // light comes in from the side and loses a level per block, or through the leaves above, about four of them
        for z in 1..w - 1 { for x in 1..w - 1 { let k = (x + z * w) as usize; if !over[k] { continue; } under += 1; let ww = w as usize; let ring = [k - 1, k + 1, k - ww, k + ww].iter().all(|j| over[*j]); shade[k] = if !ring { 1 } else if sc > 2 { 4 } else if [k.saturating_sub(2), (k + 2).min(over.len() - 1), k.saturating_sub(2 * ww), (k + 2 * ww).min(over.len() - 1)].iter().all(|j| over[*j]) { 4 } else { 3 }; } } }
    // ---- tops, merged into rectangles
    let thick = |x: i32, z: i32| { if plants[i(x, z)] == 0.0 { return 0; } let mut s = 0.0; let mut k = 0.0; for a in -1..=1 { for d in -1..=1 { if inside(x + d, z + a) { let q = &c[i(x + d, z + a)]; if q.top == q.h && q.leaf == 0 { s += plants[i(x + d, z + a)]; k += 1.0; } } } } let p = if k > 0.0 { s / k } else { 0.0 }; if p < 0.03 { 0 } else if p < 0.12 { 1 } else if p < 0.25 { 2 } else if p < 0.45 { 3 } else { 4 } };
    let mut dens = vec![0u8; (w * w) as usize]; for z in 0..n { for x in 0..n { if c[i(x, z)].top == c[i(x, z)].h && c[i(x, z)].leaf == 0 { dens[i(x, z)] = thick(x, z); } } }
    let mut seen = vec![false; (n * n) as usize]; let vi = |x: i32, z: i32| (x + z * n) as usize;
    for z in 0..n { for x in 0..n {
        if seen[vi(x, z)] { continue; } let q = c[i(x, z)]; let (dn, sh) = (dens[i(x, z)], shade[i(x, z)]); let same = |x: i32, z: i32| { let k = i(x, z); let p = &c[k]; p.top == q.top && p.block == q.block && dens[k] == dn && shade[k] == sh }; let mut mw = 1; while x + mw < n && !seen[vi(x + mw, z)] && same(x + mw, z) { mw += 1; }
        let mut mh = 1; while z + mh < n && (0..mw).all(|d| !seen[vi(x + d, z + mh)] && same(x + d, z + mh)) { mh += 1; } for a in 0..mh { for d in 0..mw { seen[vi(x + d, z + a)] = true; } }
        let higher = |x: i32, z: i32| (c[i(x, z)].top > q.top) as i32; let row = |f: &dyn Fn(i32) -> i32, l: i32| (0..l).map(f).sum::<i32>() * 2 > l;
        let k = if q.block == WATER_FAR { PLAIN } else { Marks { u0: row(&|d| higher(x + d, z - 1), mw), u1: row(&|d| higher(x + d, z + mh), mw), v0: row(&|a| higher(x - 1, z + a), mh), v1: row(&|a| higher(x + mw, z + a), mh), plants: dn, shade: sh } };
        put(o, [x * sc, q.top + 1, z * sc], mh * sc, mw * sc, tile(q.block, 2), 1, true, k);
    } }
    // ---- sides. For every height: which of the real columns, from the inside of this cell to the outside of the next, would one see there from outside? On a slope it is each time the top block of
    // another one; where the land falls at once it is what a column has below its top: soil, rock, the beds in the rock. Every stretch of one tile merges with the same stretch of the next cell
    let st = (sc / 4).max(1); let mut segs: Vec<(i32, i32, u16)> = vec![]; let mut open: Vec<(i32, i32, u16, bool, i32)> = vec![];
    for (d, s, dx, dz) in SIDES { let f = if d == 0 { !s as usize } else { 4 + !s as usize }; for line in 0..n { open.clear(); for t in 0..=n {
        let (x, z) = if d == 0 { (line, t) } else { (t, line) }; segs.clear();
        if t < n { let q = c[i(x, z)]; let pool = q.top > q.h; if !pool || q.top != g.sea { let y = q.top + 1; let real = c[i(x + dx, z + dz)].top + 1; let mut low = real; if !inside(x + dx, z + dz) { low = low.min(y) - if pool { 2 } else { sc }; } if low < y {
            let ts = tile(q.block, f); if y - real < if step == 1 { 2 } else { 3 } || pool || q.leaf != 0 { segs.push((low, y, ts)); } else {
                // the columns of each line across the border, from the inside out: how high they stand, water included
                let k = 2 * m as usize; let mut hw = [[0i32; 4]; 2]; let mut at_f = [[(0i32, 0i32); 4]; 2]; let (bx, bz) = ((x + 1) * m, (z + 1) * m);
                for e in 0..m as usize { for j in 0..k { let o = if s { j as i32 } else { m - 1 - j as i32 }; let (fx, fz) = if d == 0 { (bx + o, bz + e as i32) } else { (bx + e as i32, bz + o) }; let q = (fx + fz * fw) as usize; hw[e][j] = hs[q].max(wet[q]) as i32; at_f[e][j] = (fx, fz); } }
                let mut to = y; while to > real {
                    let from = if to == y { y - 1 } else { ((to - 1).div_euclid(st) * st).max(real) }; let mid = (from + to - 1) / 2; let mut rock = 0; let mut seen = None;
                    for e in 0..m as usize { let Some(j) = (0..k).rev().find(|&j| hw[e][j] >= mid) else { continue }; let ha = hw[e][j]; let fall = ha - hw[e][j + 1..k].iter().fold(real - 1, |a, &v| a.max(v));
                        // between columns more than a block apart a steady slope looks the same as a wall: a wall is steeper than the land between them can be. The rim of a high wall is bare too
                        if if step == 1 { mid < ha || fall >= 3 } else { fall * 2 > step * 3 && fall >= 3 && (mid < ha || fall >= 7) } { rock += 1; if seen.is_none() { seen = Some((e, j, ha)); } } }
                    let tile = if rock * 2 >= m && (rock == m || y - real > 2) { let (e, j, ha) = seen.unwrap(); let (fx, fz) = at_f[e][j]; let (wx, wz) = (at(fx, x0), at(fz, z0)); tile(if step == 1 && mid == ha { g.surf(ha, wx, wz, -1) } else { g.below(mid.min(ha - 1), ha, wx, wz, step > 1) }, f) } else { ts };
                    match segs.last_mut() { Some(l) if l.2 == tile => l.0 = from, _ => segs.push((from, to, tile)) } to = from;
                }
                segs.last_mut().unwrap().0 = low;
            } } } }
        open.retain(|r| { if let Some(q) = segs.iter().position(|q| (q.0, q.1, q.2) == (r.0, r.1, r.2)) { segs.swap_remove(q); return true; }
            let (r0, r1) = if d == 0 { (line, r.4) } else { (r.4, line) }; let len = t - r.4; let p = [(r0 + (dx > 0) as i32) * sc, r.0, (r1 + (dz > 0) as i32) * sc]; if d == 0 { put(o, p, r.1 - r.0, len * sc, r.2, 0, s, Marks { u0: r.3, ..PLAIN }); } else { put(o, p, len * sc, r.1 - r.0, r.2, 2, s, Marks { v0: r.3, ..PLAIN }); } false });
        let foot = segs.iter().map(|q| q.0).min().unwrap_or(0); for q in &segs { open.push((q.0, q.1, q.2, q.0 == foot, t)); }
    } } }
    // ---- roofs, and the boxes of trees very far away: top and bottom per cell, sides only where the neighbour's do not cover them. span: (from the top, tile)...
    for crowns in [false, true] { let ends = |k: usize| if crowns { (c[k].tree1, c[k].tree0) } else { (c[k].roof1, c[k].roof0) };
        for z in 0..n { for x in 0..n {
            let k = i(x, z); let q = &c[k]; let (t, b) = ends(k); if t == 0 { continue; } let s = sc as f64; let (px, pz) = ((x * sc) as f64, (z * sc) as f64); let (up, down) = if crowns { (tile(q.leaf, 2), tile(q.trunk, 3)) } else { (tile(q.roof[0], 2), tile(q.roof[2], 3)) };
            o.quad([px, t as f64, pz], s, s, up, 1, true, false, false); o.quad([px, b as f64, pz], s, s, down, 1, false, false, false);
            for (d, s, dx, dz) in SIDES {
                let (nt, nb) = ends(i(x + dx, z + dz)); let (ox, oz, f) = ((x + (dx > 0) as i32) * sc, (z + (dz > 0) as i32) * sc, if d == 0 { !s as usize } else { 4 + !s as usize });
                let m = (sc >> 1).max(1); let span: &[(i32, u16)] = &if crowns { [(0, tile(q.leaf, f)), (2.max(sc), tile(q.trunk, f)), (0, 0)] } else { [(0, tile(q.roof[0], f)), (m, tile(q.roof[1], f)), (m + 3, tile(q.roof[2], f))] }; let span = &span[..if !crowns { 3 } else if q.trunk != q.leaf { 2 } else { 1 }];
                let parts = if nt == 0 { [(b, t), (0, 0)] } else { [(b.max(nt), t), (b, t.min(nb))] }; for (p, e) in &parts[..if nt == 0 { 1 } else { 2 }] { for (k, sp) in span.iter().enumerate() { let u = (*e).min(t - sp.0); let v = (*p).max(if k + 1 < span.len() { t - span[k + 1].0 } else { b }); face(o, d, s, ox, oz, v, u, sp.1, sc); } }
            }
        } }
    }
    // ---- the crowns: faces between a cell that is there and one that is not, merged. Trunks between the ground and the crown
    if crowns {
        let ny = cr.ny; let top = |x: i32, z: i32| c[(x + z * w) as usize].top; let there = |x: i32, y: i32, z: i32| if y < 0 || y >= ny || !inside(x - 1, z - 1) { 0 } else { let v = cr.on[cr.i(x, y, z)]; if v != 0 && (y + 1) * tall <= top(x, z) + 1 { 0 } else { v } };
        let mut mask: Vec<u16> = vec![]; const NO: u16 = u16::MAX;
        for d in 0..3usize { for s in [true, false] {
            let f = d * 2 + !s as usize; let (nu, nv, nl) = match d { 0 => (ny, n, n), 1 => (n, n, ny), _ => (n, ny, n) }; let e = if s { 1 } else { -1 };
            for l in 0..nl { mask.clear(); mask.resize((nu * nv) as usize, NO); let mut any = false; let cell = |u: i32, v: i32| match d { 0 => (l + 1, u, v + 1), 1 => (v + 1, l, u + 1), _ => (u + 1, v, l + 1) };
                for v in 0..nv { for u in 0..nu { let (x, y, z) = cell(u, v); let id = there(x, y, z); if id == 0 { continue; } let (a, h, k) = match d { 0 => (x + e, y, z), 1 => (x, y + e, z), _ => (x, y, z + e) }; if there(a, h, k) != 0 { continue; }
                    if d == 1 { if !s && y * tall <= top(x, z) + 1 { continue; } } else if inside(a - 1, k - 1) && (y + 1) * tall <= top(a, k) + 1 { continue; } mask[(u + v * nu) as usize] = tile(id, f); any = true; } } if !any { continue; }
                for v in 0..nv { let mut u = 0; while u < nu { let t = mask[(u + v * nu) as usize]; if t == NO { u += 1; continue; } let mut mu = 1; while u + mu < nu && mask[(u + mu + v * nu) as usize] == t { mu += 1; } let mut mv = 1; while v + mv < nv && (0..mu).all(|q| mask[(u + q + (v + mv) * nu) as usize] == t) { mv += 1; } for a in 0..mv { for q in 0..mu { mask[(u + q + (v + a) * nu) as usize] = NO; } }
                    let (x, y, z) = cell(u, v); let p = [(x - 1 + (d == 0 && s) as i32) * sc, (y + (d == 1 && s) as i32) * tall, (z - 1 + (d == 2 && s) as i32) * sc]; let (su, sv) = match d { 0 => (tall, sc), 1 => (sc, sc), _ => (sc, tall) }; put(o, p, mu * su, mv * sv, t, d, s, PLAIN); u += mu; } }
            }
        } }
        for ([x, y, z], [wx, high, wz], id) in stems {
            let lo = (c[i(x / sc, z / sc)].top + 1).min(y); let h = y + high - lo; let dark = shade[i(x / sc, z / sc)]; let (at_u, at_v) = (|| Marks { u0: true, shade: dark, ..PLAIN }, || Marks { v0: true, shade: dark, ..PLAIN });
            put(o, [x + wx, lo, z], h, wz, tile(id, 0), 0, true, at_u()); put(o, [x, lo, z], h, wz, tile(id, 1), 0, false, at_u()); put(o, [x, lo, z + wz], wx, h, tile(id, 4), 2, true, at_v()); put(o, [x, lo, z], wx, h, tile(id, 5), 2, false, at_v());
        }
    }
    o.take(false, 0); under as f32 / (n * n) as f32
}

// ---- sun shadows as a map of heights above which a point sees the sun (client/render/workers/shadow.worker.js tells more)
#[derive(Default)]
pub struct Level { pub x0: i32, pub z0: i32, pub n: i32, pub cell: i32, ground: Vec<f32>, h: Vec<f32>, pub s: Vec<f32> }
impl Level {
    fn at(&self, x: f64, z: f64) -> f32 { let (i, j) = (((x - self.x0 as f64) / self.cell as f64).floor(), ((z - self.z0 as f64) / self.cell as f64).floor()); let n = self.n as f64; if i < 0.0 || j < 0.0 || i >= n || j >= n { -1.0 } else { self.s[(i + j * n) as usize] } }
    /// heights of a map (generated ones are kept and shifted when it moves), with the columns players changed: (x, z, top)...
    pub fn heights(&mut self, g: &mut Gen, x0: i32, z0: i32, n: i32, cell: i32, cols: &[f32]) {
        let nn = (n * n) as usize; let mut h = vec![f32::NAN; nn]; let (dx, dz) = (x0 - self.x0, z0 - self.z0); if self.n == n && self.cell == cell && dx % cell == 0 && dz % cell == 0 { let (di, dj) = (dx / cell, dz / cell); for j in (-dj).max(0)..n.min(n - dj) { for i in (-di).max(0)..n.min(n - di) { h[(i + j * n) as usize] = self.ground[(i + di + (j + dj) * n) as usize]; } } }
        let mut top = |x: i32, z: i32| { let k = g.height(x, z); k.max(g.canopy(x, z).0) + 1 }; let (o, e) = (cell / 2, cell - 1);
        for j in 0..n { for i in 0..n { let k = (i + j * n) as usize; if !h[k].is_nan() { continue; } let (x, z) = (x0 + i * cell, z0 + j * cell); h[k] = if cell == 1 { top(x, z) } else { top(x + o, z + o).max(top(x, z)).max(top(x + e, z)).max(top(x, z + e)).max(top(x + e, z + e)) } as f32; } }   // coarse cells: the highest of some samples, so thin ridges still cast shadows
        self.ground = h.clone(); self.x0 = x0; self.z0 = z0; self.n = n; self.cell = cell; for c in cols.chunks_exact(3) { let (i, j) = (((c[0] as f64 - x0 as f64) / cell as f64).floor() as i32, ((c[1] as f64 - z0 as f64) / cell as f64).floor() as i32); if i < 0 || j < 0 || i >= n || j >= n { continue; } let k = (i + j * n) as usize; h[k] = if cell == 1 { c[2] } else { h[k].max(c[2]) }; }
        self.h = h; self.s.clear(); self.s.resize(nn, 0.0);
    }
    /// one walk from the sun's side: S = max(own top, S one step towards the sun - what the sun sinks on the way). The walk goes row by row (a map lit from the east or west is turned for it)
    pub fn sweep(&mut self, d: [f64; 3], outer: Option<&Level>) {
        let hor = crate::js::hypot(d[0], d[2]); if d[1] <= 0.0 || hor < 1e-4 { self.s.copy_from_slice(&self.h); return; } let xm = d[0].abs() >= d[2].abs(); let (a, b) = if xm { (d[0], d[2]) } else { (d[2], d[0]) }; let r = b / a.abs(); let n = self.n as usize; let cell = self.cell as f64; let drop = (cell * hor / a.abs() * (d[1] / hor)) as f32;
        let turned = if xm { turn(&self.h, n) } else { vec![] }; let h = if xm { &turned } else { &self.h }; let mut s = std::mem::take(&mut self.s); let (o0, o1) = if xm { (self.x0, self.z0) } else { (self.z0, self.x0) }; let shift = r.floor() as i32; let f = (r - r.floor()) as f32; let g = 1.0 - f; let mut from = vec![0f32; n + 2];
        for k in 0..n {
            let (u, up) = if a > 0.0 { (n - 1 - k, n as i32 - k as i32) } else { (k, k as i32 - 1) };
            if k == 0 { for v in 0..n { let p = outer.map_or(-1.0, |o| { let (wu, wv) = (o0 as f64 + (up as f64 + 0.5) * cell, o1 as f64 + (v as f64 + r + 0.5) * cell); if xm { o.at(wu, wv) } else { o.at(wv, wu) } }); s[u * n + v] = h[u * n + v].max(p - drop); } continue; }
            // the row before, moved by the slant of the light; beyond its ends the last known value counts, or none (-1)
            let row = &s[up as usize * n..up as usize * n + n]; for (v, q) in from.iter_mut().enumerate() { let i = v as i32 + shift; *q = if i >= 0 && i < n as i32 { row[i as usize] } else { -1.0 }; } if shift == -1 { from[0] = from[1]; } else if shift >= 0 { let last = (n as i32 - shift) as usize; if last <= n { from[last] = from[last - 1]; } }
            let (o, hr, from) = (&mut s[u * n..u * n + n], &h[u * n..u * n + n], &from[..n + 1]); for v in 0..n { o[v] = hr[v].max(from[v] * g + from[v + 1] * f - drop); }
        }
        self.s = if xm { turn(&s, n) } else { s };
    }
}
fn turn(a: &[f32], n: usize) -> Vec<f32> { let mut o = vec![0f32; n * n]; for bj in (0..n).step_by(16) { for bi in (0..n).step_by(16) { for j in bj..(bj + 16).min(n) { for i in bi..(bi + 16).min(n) { o[i * n + j] = a[j * n + i]; } } } } o }

// ---- what of the land can be seen: a fan of sight lines around the eye, each walking outwards over real ground and crowns
/// Every direction carries 128 steps of elevation, each blocked as soon as something covers all of it: ground covers everything below its top, a crown what lies between its lowest and
/// its highest leaf. So one sees between trunks and under a crown, but not through a wood, and the rougher the land the less is left. A place counts as seen when any open step meets what stands there.
/// Players' changes come as (x, z, lowest cell changed, highest) per chunk: what they built can be seen behind a hill, and a hill they dug into hides no more than what is left of it.
pub struct Sight { cells: Vec<Spot>, seen: Vec<bool>, pub out: Vec<i32> }
#[derive(Clone, Copy)]
struct Spot { x: i32, z: i32, lo: i16, hi: i16, t0: i16, t1: i16 }
const FAN: usize = 720;
const LEVELS: usize = 7;
impl Sight {
    pub fn new() -> Sight { Sight { cells: vec![Spot { x: i32::MAX, z: 0, lo: 0, hi: 0, t0: 0, t1: 0 }; LEVELS << 16], seen: Default::default(), out: vec![] } }
    /// what a cell of 1 << l blocks is like: ground that surely covers (lowest of its corners and middle) and its highest, the crown over its middle (t1 = 0: none).
    /// Every level keeps the 256 x 256 cells around the eye. The corners are those of its neighbours, so that a new cell costs about two columns
    #[inline(always)]
    fn spot(&mut self, g: &mut Gen, x: f64, z: f64, l: usize) -> Spot {
        let (i, j) = ((x.floor() as i32) >> l, (z.floor() as i32) >> l); let k = l << 16 | ((j & 255) << 8 | i & 255) as usize; let e = self.cells[k]; if e.x == i && e.z == j { e } else { self.make(g, i, j, l, k) }
    }
    #[inline(never)]
    fn make(&mut self, g: &mut Gen, i: i32, j: i32, l: usize, k: usize) -> Spot {
        let c = 1 << l; let (x, z) = (i * c, j * c); let (mut lo, mut hi) = (i16::MAX, 0); let mut look = |x: i32, z: i32| { let q = g.base(x, z); lo = lo.min(q.h); hi = hi.max(q.h.max(q.water)); };
        if l == 0 { look(x, z); } else { for (a, b) in [(0, 0), (c, 0), (0, c), (c, c), (c / 2, c / 2)] { look(x + a, z + b); } }
        let (mut t0, mut t1) = (0, 0); let (top, low) = g.canopy(x + c / 2, z + c / 2); if top > hi as i32 { t0 = low as i16; t1 = top as i16; } let e = Spot { x: i, z: j, lo, hi, t0, t1 }; self.cells[k] = e; e
    }
    /// chunks: size of a chunk; far: how far to look; edits: (chunk x, chunk z, lowest, highest)... -> in `out`: level, i, j of every node up to 24 of its widths away (level l: chunk << l blocks wide) of which something can be seen
    pub fn look(&mut self, g: &mut Gen, eye: [f64; 3], chunk: i32, far: f64, edits: &[i32]) {
        self.out.clear(); let half = (far / chunk as f64) as i32 + 4; let side = 2 * half + 1; let (e0, e1) = ((eye[0] / chunk as f64).floor() as i32 - half, (eye[2] / chunk as f64).floor() as i32 - half); self.seen.clear(); self.seen.resize((side * side) as usize, false); let per = 1.0 / chunk as f64; let mut changed: crate::js::Map<(i32, i32), (i32, i32)> = Default::default(); for e in edits.chunks_exact(4) { changed.insert((e[0], e[1]), (e[2], e[3])); }
        // steps of elevation: finer around the horizon, where the far land is. slope -> step: 64 + 64 * s / (|s| + .35)
        let step = |y: f64, r: f64| 64.0 + 64.0 * y / (y.abs() + 0.35 * r); let sea = g.sea as f64;
        for a in 0..FAN {
            // `floor`: all below this elevation is covered (exact); `open`: what crowns that hang free above it leave
            let w = a as f64 / FAN as f64 * std::f64::consts::TAU; let (dx, dz) = (w.sin(), w.cos()); let (mut open, mut floor) = (u128::MAX, 0.0f64); let mut r: f64 = 1.5; 
            while r < far {
                let len = (r * 0.03).max(1.0); let l = (len as u32).ilog2().min(LEVELS as u32 - 1) as usize; let (x, z) = (eye[0] + dx * r, eye[2] + dz * r); let q = self.spot(g, x, z, l);
                let (mut lo, mut hi) = (q.lo as f64 + 1.0, (q.hi as f64 + 1.0).max(sea + 1.0)); if !changed.is_empty() { let ck = ((x * per).floor() as i32, (z * per).floor() as i32); if let Some(e) = changed.get(&ck) { lo = lo.min(e.0 as f64); hi = hi.max(e.1 as f64 + 1.0); } }
                let top = if q.t1 > 0 { hi.max(q.t1 as f64 + 1.0) } else { hi }; let at = |y: f64, r: f64| step(y - eye[1], r); let bits = |a: i32, b: i32| if b <= a { 0 } else { (if b >= 128 { u128::MAX } else { (1u128 << b) - 1 }) & !((1u128 << a) - 1) };
                if at(256.0, r) < floor { break; }   // nothing in this world is high enough to rise above that
                let up = at(top + 0.5, if top + 0.5 > eye[1] { r } else { r + len });
                if up > floor && open & bits((floor as i32).min(127), (up.ceil() as i32).clamp(1, 128)) != 0 { let m = 6.0 + r * 0.012; let (i0, i1) = (((x - m) * per).floor() as i32 - e0, ((x + m) * per).floor() as i32 - e0); let (j0, j1) = (((z - m) * per).floor() as i32 - e1, ((z + m) * per).floor() as i32 - e1); for j in j0.max(0)..=j1.min(side - 1) { for i in i0.max(0)..=i1.min(side - 1) { self.seen[(i + j * side) as usize] = true; } } }
                // what this place covers from here on, taken from its far side or its near one, whichever covers less
                let least = |y: f64| at(y, r).min(at(y, r + len)); floor = floor.max(least(lo));
                if q.t1 > 0 && r > 24.0 { let (a, b) = (at(q.t0 as f64, r).max(at(q.t0 as f64, r + len)), least(q.t1 as f64)); if a <= floor { floor = floor.max(b); } else { open &= !bits((a.ceil() as i32).clamp(0, 127), (b.floor() as i32).clamp(0, 128)); } } r += len;
            }
        }
        let mut all: Vec<(i32, i32)> = (0..side * side).filter(|k| self.seen[*k as usize]).map(|k| (k % side + e0, k / side + e1)).collect(); for l in 0..7 { all.sort_unstable(); all.dedup(); let c = chunk << l; let near = (c * 24) as f64; for q in &all { if ((q.0 * c) as f64 - eye[0]).abs() < near && ((q.1 * c) as f64 - eye[2]).abs() < near { self.out.extend_from_slice(&[l, q.0, q.1]); } } for q in all.iter_mut() { *q = (q.0 >> 1, q.1 >> 1); } }
    }
}
