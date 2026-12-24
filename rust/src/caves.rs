//! The world under the world: one wide layer of halls joined by passages, below all land and shallow sea (about y 5 to 57). Made of columns like the surface: a floor and
//! a ceiling, nothing where they meet. Entrances are shafts with a spiral ledge and stairways down; both cut through the ground. Numbers: biomes.json (caves, caveEntrances).
use crate::feature::Thing; use crate::js::*; use crate::json::J; use crate::noise::Noise; use crate::terrain::{pack, pick, Buf, Gen};

pub struct CaveBiome { w: f64, top: u8, soil: u8, wall: u8, ceil: u8, density: f64, hang_density: f64, sunken: f64, steps: f64, lava: bool, trees: Vec<(i32, f64)>, hang: Vec<(i32, f64)>, plants: Vec<(u8, f64)> }
/// a way down, kept well inside its cell, so a column only looks at its own cell
#[derive(Clone, Copy, Default)]
pub struct Entrance { pub shaft: bool, pub x: i32, pub z: i32, pub r: i32, pub f: i32, pub k: i32, pub h: i32, pub reach: f64, pub dx: f64, pub dz: f64, pub l: f64, pub ex: f64, pub ez: f64 }
/// f, k: floor and ceiling (first solid blocks; k 0 = closed); s0..s1: the entrance's open part; ledge: phase of the spiral + 1; rim: worn stone around it
#[derive(Clone, Copy)]
pub struct CaveCol { x: i32, z: i32, pub f: u8, pub k: u8, pub b: u8, pub s0: u8, pub s1: u8, ledge: u8, lava: bool, pub rim: bool }
const N: usize = 1 << 16; const TC: i32 = 7; const HC: i32 = 6; const PITCH: i32 = 10; const RT: i32 = 9;
pub struct Caves { list: Vec<CaveBiome>, total: f64, water: i32, cell: i32, ent_cell: i32, chance: f64, shafts: f64, magma: u8, bed: u8, mossy: u8, cobble: u8, cells: Map<(i32, i32), (f64, f64, u8)>, ents: Map<(i32, i32), Option<Entrance>>, cols: Vec<CaveCol>, trees: Map<(i32, i32), Option<Thing>>, hangs: Map<(i32, i32), Option<Thing>> }
impl Caves {
    pub fn new(_no: Noise, bs: &J, s: &J) -> Caves {
        let pairs = |b: &J, k: &str| -> Vec<(i32, f64)> { b.get(k).arr().iter().map(|a| (a.arr()[0].int(), a.arr()[1].num())).collect() }; let id = |k: &str| s.get("ids").i(k) as u8; let e = bs.get("caveEntrances");
        let list: Vec<CaveBiome> = bs.get("caves").arr().iter().map(|b| CaveBiome { w: b.n("w"), top: b.i("top") as u8, soil: b.i("soil") as u8, wall: b.i("wall") as u8, ceil: b.i("ceil") as u8, density: b.n("density"), hang_density: b.n("hangDensity"), sunken: b.n("sunken"), steps: b.n("steps"), lava: b.get("lava").is(), trees: pairs(b, "trees"), hang: pairs(b, "hang"), plants: pairs(b, "plants").iter().map(|p| (p.0 as u8, p.1)).collect() }).collect();
        Caves { total: list.iter().map(|b| b.w).sum(), list, water: bs.i("caveWater"), cell: bs.i("caveCell"), ent_cell: e.i("cell"), chance: e.n("chance"), shafts: e.n("shafts"), magma: id("magma"), bed: id("cave_bed"), mossy: id("mossy_stone"), cobble: id("cobblestone"), cells: Map::default(), ents: Map::default(), cols: vec![CaveCol { x: i32::MAX, z: 0, f: 0, k: 0, b: 0, s0: 0, s1: 0, ledge: 0, lava: false, rim: false }; N], trees: Map::default(), hangs: Map::default() }
    }
    fn cell_at(&mut self, i: i32, j: i32, n: Noise) -> (f64, f64, u8) {
        if let Some(c) = self.cells.get(&(i, j)) { return *c; } if self.cells.len() > 8000 { self.cells.clear(); } let mut r = n.hash(i * 19 + 401, j * 31 - 77) * self.total; let mut b = 0; for (k, q) in self.list.iter().enumerate() { r -= q.w; if r <= 0.0 { b = k; break; } }
        let c = self.cell as f64; let v = ((i as f64 + 0.2 + 0.6 * n.hash(i * 7 + 113, j * 3 - 221)) * c, (j as f64 + 0.2 + 0.6 * n.hash(i * 5 - 131, j * 9 + 117)) * c, b as u8); self.cells.insert((i, j), v); v
    }
}
impl CaveCol {
    #[inline] fn on_ledge(&self, y: i32) -> bool { self.ledge != 0 && y > self.s0 as i32 && y < self.s1 as i32 && (y + 1 - self.ledge as i32) % PITCH == 0 }   // the spiral goes on through the hall, down to its floor
    #[inline] fn open(&self, y: i32) -> bool { ((self.k != 0 && y > self.f as i32 && y < self.k as i32) || (self.s1 != 0 && y >= self.s0 as i32 && y <= self.s1 as i32)) && !self.on_ledge(y) }
}
#[inline] fn band_top(h: i32) -> i32 { 58.min(h - 9) }

impl Gen {
    #[inline(always)] pub fn c(&mut self) -> &mut Caves { self.caves.as_mut().unwrap() }
    fn make_entrance(&mut self, ci: i32, cj: i32) -> Option<Entrance> {
        let (n, sea) = (self.no, self.sea); let (ec, chance, shafts, cw) = { let c = self.c(); (c.ent_cell as f64, c.chance, c.shafts, c.water) }; if n.hash(ci * 41 + 7, cj * 43 - 3) >= chance { return None; }
        for t in 0..7 {
            let x = ((ci as f64 + 0.3 + 0.4 * n.hash(ci * 3 + t * 91, cj + 5)) * ec).floor() as i32; let z = ((cj as f64 + 0.3 + 0.4 * n.hash(ci - 9, cj * 3 + t * 57)) * ec).floor() as i32; let h = self.height(x, z); if h < sea + 4 || h > 118 { continue; }
            let Some((f, k)) = self.halls(x, z).1 else { continue }; if k - f < 11 || f < cw { continue; } let r = 6 + (n.hash(ci + 77, cj - 31) * 4.0).floor() as i32; let (xf, zf) = (x as f64, z as f64);
            if n.hash(ci * 5 - 1, cj * 7 + 2) < shafts {
                let q = (r + 4) as f64; let mut ok = true; for (a, b) in [(1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0), (0.7, 0.7), (-0.7, 0.7), (0.7, -0.7), (-0.7, -0.7)] { let g = self.height(iround(xf + a * q), iround(zf + b * q)); if g < sea + 3 || (g - h).abs() > 9 { ok = false; break; } }
                if ok { return Some(Entrance { shaft: true, x, z, r, f, k, h, reach: (r + 3) as f64, ..Default::default() }); }
            } else {   // a stairway: from the hall's floor up to wherever it meets the surface
                let a = n.hash(ci * 9 + t, cj * 9) * 6.283; let (dx, dz) = (a.cos(), a.sin()); let mut l = 0.0; for s in 10..100 { let s = s as f64; let g = self.height(iround(xf + dx * s), iround(zf + dz * s)); if g < sea + 2 || ((xf + dx * (s + 6.0)) / ec).floor() as i32 != ci || ((zf + dz * (s + 6.0)) / ec).floor() as i32 != cj { break; } if f as f64 + s * 0.8 >= g as f64 { l = s; break; } }
                if l == 0.0 { continue; } return Some(Entrance { shaft: false, x, z, dx, dz, l, f, h, reach: l + 6.0, ex: xf + dx * l, ez: zf + dz * l, ..Default::default() });
            }
        }
        None
    }
    pub fn entrance(&mut self, ci: i32, cj: i32) -> Option<Entrance> { if let Some(e) = self.c().ents.get(&(ci, cj)) { return *e; } if self.c().ents.len() > 4000 { self.c().ents.clear(); } let e = self.make_entrance(ci, cj); self.c().ents.insert((ci, cj), e); e }
    /// true where the ground is cut (or about to be): no trees or buildings here
    pub fn mouth_near(&mut self, x: f64, z: f64, r: f64) -> bool {
        let ec = self.c().ent_cell as f64; let Some(e) = self.entrance((x / ec).floor() as i32, (z / ec).floor() as i32) else { return false }; let (ex, ez) = (e.x as f64, e.z as f64); if e.shaft { return hypot(x - ex, z - ez) < (e.r + 2) as f64 + r; }
        let t = ((x - ex) * e.dx + (z - ez) * e.dz).min(e.l + 3.0).max(0.0); t > e.l * 0.55 && hypot(x - ex - e.dx * t, z - ez - e.dz * t) < 4.0 + r
    }
    /// the cave biome of a column, and the hall's floor and ceiling, without entrances
    fn halls(&mut self, xi: i32, zi: i32) -> (usize, Option<(i32, i32)>) {
        let n = self.no; let (x, z) = (xi as f64, zi as f64); let wx = x + (n.at(x / 41.0 + 19.7, z / 41.0) - 0.5) * 36.0; let wz = z + (n.at(x / 41.0 - 31.0, z / 41.0 + 57.7) - 0.5) * 36.0; let c = self.caves.as_mut().unwrap(); let cs = c.cell as f64; let (ci, cj) = ((wx / cs).floor() as i32, (wz / cs).floor() as i32);
        let (mut near, mut nd) = ([0u8; 9], [0f64; 9]); let mut m = 0; for q in 0..9 { let e = c.cell_at(ci + q as i32 % 3 - 1, cj + q as i32 / 3 - 1, n); near[q] = e.2; nd[q] = hypot(e.0 - wx, e.1 - wz); if nd[q] < nd[m] { m = q; } } let mut m2 = 9; for q in 0..9 { if q != m && (m2 == 9 || nd[q] < nd[m2]) { m2 = q; } }
        let bi = near[m] as usize; let w = if near[m2] == near[m] { 1.0 } else { ((nd[m2] - nd[m]) / 26.0).min(1.0) };
        let o = n.at(x / 104.0 - 7.0, z / 104.0 + 3.0) * 0.6 + n.at(x / 43.0 + 19.0, z / 43.0 - 5.0) * 0.28 + n.at(x / 15.0, z / 15.0 + 71.0) * 0.12 + 0.2 * (1.0 - nd[m] / 80.0).max(0.0); let t = step(0.42, 0.49, o); if t <= 0.0 { return (bi, None); }
        let b = &c.list[bi]; let big = step(0.46, 0.66, o); let mid = 28.0 + (n.at(x / 150.0 + 40.0, z / 150.0) - 0.5) * 12.0; let mut f = mid - t * (3.0 + 13.0 * big) + (n.at(x / 12.0, z / 12.0 + 9.0) - 0.5) * 5.0 - b.sunken * w; let k = mid + t * (5.0 + 19.0 * big) + (n.at(x / 13.0 + 5.0, z / 13.0) - 0.5) * 8.0 * t + (n.at(x / 5.0, z / 5.0 + 40.0) - 0.5) * 3.0;
        if b.steps != 0.0 { f = (f / b.steps + n.at(x / 9.0, z / 9.0) * 0.8).floor() * b.steps; } let lava = b.lava; let cw = c.water; let mut f = iround(f).max(4); let k = iround(k).min(self.height(xi, zi) - 9); if k - f < 4 { return (bi, None); } if lava && f < cw { f = cw; } (bi, Some((f, k)))
    }
    #[inline]
    pub fn cave(&mut self, x: i32, z: i32) -> CaveCol { let i = (x.wrapping_mul(73856093) ^ z.wrapping_mul(19349663)) as usize & (N - 1); let c = self.c().cols[i]; if c.x == x && c.z == z { return c; } let c = self.make_cave(x, z); self.c().cols[i] = c; c }
    fn make_cave(&mut self, xi: i32, zi: i32) -> CaveCol {
        let ec = self.c().ent_cell; let e = self.entrance(xi.div_euclid(ec), zi.div_euclid(ec)); let h = self.height(xi, zi); let (b, g) = self.halls(xi, zi); let n = self.no; let (x, z) = (xi as f64, zi as f64); let (f, k) = g.unwrap_or((0, 0));
        let mut c = CaveCol { x: xi, z: zi, f: f as u8, k: k as u8, b: b as u8, s0: 0, s1: 0, ledge: 0, lava: self.c().list[b].lava && f == self.c().water, rim: false };
        if let Some(e) = e { let (dx, dz) = (x - e.x as f64, z - e.z as f64); if dx.abs() <= e.reach && dz.abs() <= e.reach {
            if e.shaft { let r = e.r as f64; let d = hypot(dx, dz) + (n.at(x / 3.0, z / 3.0) - 0.5) * 1.4; c.rim = d < r + 1.7; if d < r { c.s0 = (e.f + 1) as u8; c.s1 = h as u8; if d > r - 2.7 { c.ledge = (1 + (((dz.atan2(dx) / 6.28319 + 1.0) * PITCH as f64).floor() as i32 + e.f) % PITCH) as u8; } } }
            else {
                let t = dx * e.dx + dz * e.dz; let w = (-dx * e.dz + dz * e.dx).abs(); c.rim = t > -1.0 && t < e.l + 5.0 && w < 4.6 && t > e.l * 0.6 && t < e.l + 4.0;
                if t > -1.0 && t < e.l + 5.0 && w < 3.2 + (n.at(x / 4.0, z / 4.0) - 0.5) * 1.2 { let y = e.f + (t.max(0.0) * 0.8).floor() as i32; if y < h { c.s0 = (y + 1) as u8; let mut s1 = h.min(y + 7); if h - s1 < 3 { s1 = h; } c.s1 = s1 as u8; } }
            }
        } }
        c
    }
    /// the rock of a column at height y <= surface: None = the surface generator's block stays, 0 = open
    fn rock(&self, c: &CaveCol, y: i32, h: i32) -> Option<u8> {
        if c.open(y) { return Some(0); } let q = self.caves.as_ref().unwrap(); let b = &q.list[c.b as usize]; if c.on_ledge(y) { return Some(q.mossy); } let (f, k) = (c.f as i32, c.k as i32);
        if k != 0 { if y == f { return Some(if c.lava { q.magma } else if f < q.water { q.bed } else { b.top }); } if y < f && y > f - 4 { return Some(b.soil); } if y == k || y == k + 1 { return Some(b.ceil); } }
        if c.s1 != 0 && y >= c.s0 as i32 - 1 && y <= c.s1 as i32 { return Some(if c.ledge != 0 && y >= c.s0 as i32 { q.mossy } else { q.cobble }); }
        if c.rim && y == h { return Some(if (c.x.wrapping_mul(7).wrapping_add(c.z.wrapping_mul(13)) & 7) < 3 { q.mossy } else { q.cobble }); }   // worn stone around the way down
        (y > 2 && y < band_top(h) && b.wall != self.b.stone).then_some(b.wall)
    }
    fn make_cave_tree(&mut self, ci: i32, cj: i32) -> Option<Thing> {
        let n = self.no; let x = ci * TC + 1 + (n.hash(ci + 1000, cj + 99) * 5.0).floor() as i32; let z = cj * TC + 1 + (n.hash(ci + 1057, cj) * 5.0).floor() as i32; let c = self.cave(x, z); let q = self.c(); let b = &q.list[c.b as usize]; if c.k == 0 || c.s1 != 0 || c.lava || b.trees.is_empty() || ((c.f as i32) < q.water && b.sunken == 0.0) || n.hash(ci * 7 + 1001, cj * 13 + 5) >= b.density { return None; }
        let name = pick(&b.trees, n.hash(ci * 31 + 1009, cj * 37 - 3), true); let l = self.features.get(name); let gap = c.k as i32 - c.f as i32 - 1; for t in 0..4 { let vi = (n.hash(ci - 91 + t * 7, cj + 1043) * l.len() as f64).floor() as usize; if l[vi].top <= gap || l[vi].pillar { return Some(Thing { x, z, h: c.f as i32, name, vi: vi as i32, v: l[vi].clone() }); } } None
    }
    fn make_hang(&mut self, ci: i32, cj: i32) -> Option<Thing> {
        let n = self.no; let x = ci * HC + 1 + (n.hash(ci + 2000, cj + 99) * 4.0).floor() as i32; let z = cj * HC + 1 + (n.hash(ci + 2057, cj) * 4.0).floor() as i32; let c = self.cave(x, z); let b = &self.c().list[c.b as usize]; if c.k == 0 || c.s1 != 0 || b.hang.is_empty() || n.hash(ci * 7 + 2001, cj * 13 + 5) >= b.hang_density { return None; }
        let name = pick(&b.hang, n.hash(ci * 31 + 2009, cj * 37 - 3), true); let l = self.features.get(name); let gap = c.k as i32 - c.f as i32 - 3; for t in 0..4 { let vi = (n.hash(ci - 91 + t * 7, cj + 2043) * l.len() as f64).floor() as usize; if -l[vi].low <= gap { return Some(Thing { x, z, h: c.k as i32, name, vi: vi as i32, v: l[vi].clone() }); } } None
    }
    fn cave_tree(&mut self, i: i32, j: i32) -> Option<Thing> { if self.c().list.iter().all(|b| b.trees.is_empty()) { return None; } if let Some(t) = self.c().trees.get(&(i, j)) { return t.clone(); } if self.c().trees.len() > 40000 { self.c().trees.clear(); } let t = self.make_cave_tree(i, j); self.c().trees.insert((i, j), t.clone()); t }
    fn hang(&mut self, i: i32, j: i32) -> Option<Thing> { if self.c().list.iter().all(|b| b.hang.is_empty()) { return None; } if let Some(t) = self.c().hangs.get(&(i, j)) { return t.clone(); } if self.c().hangs.len() > 40000 { self.c().hangs.clear(); } let t = self.make_hang(i, j); self.c().hangs.insert((i, j), t.clone()); t }
    fn cave_plant(&self, c: &CaveCol) -> u8 {
        let q = self.caves.as_ref().unwrap(); let b = &q.list[c.b as usize]; let low = (c.f as i32) < q.water; if c.k == 0 || b.plants.is_empty() || c.s1 != 0 || c.lava || low && b.sunken == 0.0 { return 0; } let n = self.no;
        let mut r = n.hash(c.x + 51711, c.z - 21337) / (0.3 + 1.4 * step(0.35, 0.7, n.at(c.x as f64 / 11.0 + 211.7, c.z as f64 / 11.0 - 57.3))); for &(id, p) in &b.plants { if r < p { return if low && !self.aqua[id as usize] { 0 } else { id }; } r -= p; } 0
    }
    fn cave_wet(&self, c: &CaveCol, y: i32) -> bool { y <= self.caves.as_ref().unwrap().water && c.k != 0 && y > c.f as i32 && y < c.k as i32 }
    /// a cell at or below the surface: None = the surface generator decides
    pub fn cave_cell(&mut self, x: i32, y: i32, z: i32, h: i32) -> Option<u32> {
        let c = self.cave(x, z); let r = self.rock(&c, y, h)?; if r != 0 { return Some(pack(r, self.state_of(r), 0)); } let mut v = None;
        's: for cj in (z - RT - 6).div_euclid(TC)..=(z + RT).div_euclid(TC) { for ci in (x - RT - 6).div_euclid(TC)..=(x + RT).div_euclid(TC) { if let Some(t) = self.cave_tree(ci, cj) { v = t.v.at(x - t.x, y - t.h, z - t.z); if v.is_some() { break 's; } } } }
        if v.is_none() { 's: for cj in (z - 8).div_euclid(HC)..=(z + 4).div_euclid(HC) { for ci in (x - 8).div_euclid(HC)..=(x + 4).div_euclid(HC) { if let Some(t) = self.hang(ci, cj) { v = t.v.at(x - t.x, y - t.h, z - t.z); if v.is_some() { break 's; } } } } }
        if v.is_none() && y == c.f as i32 + 1 { let p = self.cave_plant(&c); if p != 0 { v = Some(p as u32); } } let w = self.cave_wet(&c, y); Some(match v { None => if w { pack(0, 0, self.sea_liq) } else { 0 }, Some(v) => if w && self.aqua[(v & 255) as usize] { pack(v as u8, 0, self.sea_liq) } else { v } })
    }
    /// is the surface block of this column gone (or part of an entrance)?
    pub fn holed(&mut self, x: i32, z: i32, h: i32) -> bool { let c = self.cave(x, z); (c.s1 as i32 == h && h > 0) || c.rim }
    /// cut the caves of a box out of the filled ground and furnish them; returns the lowest floor
    pub fn cave_fill(&mut self, x0: i32, z0: i32, x1: i32, z1: i32, o: &Buf) -> i32 {
        let mut low = 255; let (hmax, stone, liq, sy) = (self.h, self.b.stone, self.sea_liq, o.sy);
        for z in z0..=z1 { for x in x0..=x1 {
            let c = self.cave(x, z); let h = self.height(x, z); let (f, k, s0, s1) = (c.f as i32, c.k as i32, c.s0 as i32, c.s1 as i32); let base = o.base(x, z); if k != 0 { low = low.min(f); } if s1 != 0 { low = low.min(s0); }
            if k == 0 && s1 == 0 && !c.rim { let w = self.c().list[c.b as usize].wall; if w != stone { o.ids_to(base, 3, band_top(h).max(3), w); } continue; } 
            if s1 == 0 && !c.rim && self.c().list[c.b as usize].wall == stone {   // a hall without an entrance: floor, air, ceiling
                let (soil, ceil) = { let b = &self.c().list[c.b as usize]; (b.soil, b.ceil) }; o.ids_to(base, (f - 3).max(0), f, soil); o.set_id(base + f as usize * sy, self.rock(&c, f, h).unwrap()); o.ids_to(base, f + 1, k, 0); o.ids_to(base, k, k + 2, ceil); let w = self.c().water; let mut y = f + 1; while y < k && y <= w { o.set_lq(base + y as usize * sy, liq); y += 1; } if self.flow == 0 { continue; }
            }
            let top = (band_top(h) - 1).max(s1).max(k + 1); let mut y = 0;
            while y <= h { if let Some(r) = self.rock(&c, y, h) { let i = base + y as usize * sy; o.set_id(i, r); o.set_st(i, if r != 0 { self.state_of(r) } else { 0 }); if r == 0 && self.cave_wet(&c, y) { o.set_lq(i, liq); } } y = if y == top { (y + 1).max(h) } else { y + 1 }; }
        } }
        let inside = |x: i32, z: i32| x >= x0 && x <= x1 && z >= z0 && z <= z1;
        for (cell, r, off) in [(TC, RT, 6), (HC, 4, 4)] { for cj in (z0 - r - off).div_euclid(cell)..=(z1 + r).div_euclid(cell) { for ci in (x0 - r - off).div_euclid(cell)..=(x1 + r).div_euclid(cell) {
            let Some(t) = (if cell == TC { self.cave_tree(ci, cj) } else { self.hang(ci, cj) }) else { continue }; for q in &t.v.list { let (x, z) = (t.x + q[0], t.z + q[2]); if inside(x, z) { self.cave_put(x, t.h + q[1], z, q[3] as u32, o, hmax); } }
        } } }
        for z in z0..=z1 { for x in x0..=x1 { let c = self.cave(x, z); let p = self.cave_plant(&c); if p != 0 { self.cave_put(x, c.f as i32 + 1, z, p as u32, o, hmax); } } } low
    }
    fn cave_put(&mut self, x: i32, y: i32, z: i32, v: u32, o: &Buf, hmax: i32) {
        if y < 1 || y >= hmax { return; } let c = self.cave(x, z); if !c.open(y) { return; } let i = o.base(x, z) + y as usize * o.sy; if o.id(i) != 0 { return; } let (id, w) = (v as u8, self.cave_wet(&c, y)); if id == 0 && v >> 20 == 0 { return; }
        o.set_id(i, id); o.set_st(i, (v >> 12) as u8); o.set_lq(i, if w && (self.aqua[id as usize] || id == 0) { self.sea_liq } else { (v >> 20) as u16 });
    }
}
