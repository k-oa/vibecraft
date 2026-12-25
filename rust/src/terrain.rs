//! From the land (relief.rs) to blocks: each column takes the biome that fits it, then ground, caves, camps, trees, plants, water, ore.
//! Without biomes the classic generator runs (the tests of game mechanics use it: worldgen.biomes = null).
use crate::caves::Caves; use crate::feature::{Features, Thing}; use crate::js::*; use crate::json::J; use crate::noise::{hash3, Noise}; use crate::relief::{self, Kind, Relief};

pub const FULL: i32 = 240;
/// a cell in one number: block (12 bits) | state << 12 (8 bits) | liquid << 20
#[inline(always)]
pub fn pack(id: u8, st: u8, liq: u16) -> u32 { id as u32 | (st as u32) << 12 | (liq as u32) << 20 }

pub struct Plant { pub id: u8, pub p: f64, pub grass: bool }
pub struct Biome {
    pub water: bool, pub sandy: bool, pub wet: bool, pub snow: bool, pub nogoblins: bool, pub top: u8, pub soil: u8, pub body: i32, pub bed: u8, pub crater: u8, pub cliff: u8, pub weight: f64, pub at: [Option<[f64; 2]>; 6], pub density: f64,
    pub trees: Vec<(i32, f64)>, pub plants: Vec<Plant>, pub plant_max: f64,
}
#[derive(Clone, Copy, Default)]
pub struct Ids { pub grass: u8, pub dirt: u8, pub stone: u8, pub sand: u8, pub wood: u8, pub leaves: u8, pub snow: u8, pub ice: u8, pub ore: u8, pub tall_grass: u8, pub gravel: u8 }
pub struct Ground { rock: f64, snow_rock: f64, scree: f64, patchy: f64 }
pub struct Strata { period: i32, depth: i32, tilt: f64, beds: Vec<(u8, i32, i32)> }
pub struct TreeLine { alt: f64, warm: f64, fade: f64, water: f64, reach: f64 }
/// everything that only a world with biomes has
pub struct Modern { pub relief: Relief, pub biomes: Vec<Biome>, by_class: Vec<Vec<u16>>, lapse: f64, biome_cell: f64, body_depth: i32, ground: Ground, strata: Option<Strata>, tree_line: Option<TreeLine>, bands: Vec<u8>, pub land_cell: i32, camps: f64, rocks: f64, rock: i32, camp: [i32; 2], pub oak: i32, lat: Vec<(i32, i32, f32)>, steeps: Vec<(i32, i32, f64, [[f64; 4]; 5])>, pub sky: bool, trees: Map<(i32, i32), Option<Thing>>, camp_at: Map<(i32, i32), Option<Thing>> }

/// what kind of place a column is, in the order of Terrain.js CLASSES
#[derive(Clone, Copy)]
enum Cls { DeepSea, Sea, River, Lake, Crater, Beach, CliffCoast, Island, Wetland, Lowland, Hills, Highland, Plateau, Steep, Mountain, Peak, Volcano, Ashland, Dome }
/// a column of the world: asked for many times, so kept
#[derive(Clone, Copy)]
pub struct Col { pub x: i32, pub z: i32, pub h: i16, pub water: i16, pub biome: u8, pub cls: u8, pub river: bool, pub crater: bool, pub bank: bool, looks: u8, full: bool, tilt: i8, pub r0: u8, pub r1: u8, pub slope: f32, pub top: f32, pub fall: f32, pub t: f32, pub mount: f32 }
const COLS: usize = 1 << 16;
const NOWHERE: Col = Col { x: i32::MAX, z: 0, h: 0, water: 0, biome: 0, cls: 0, river: false, crater: false, bank: false, looks: 255, full: false, tilt: 0, r0: 0, r1: 0, slope: 0.0, top: 0.0, fall: 0.0, t: 0.0, mount: 0.0 };
#[inline(always)]
fn slot(x: i32, z: i32) -> usize { (x.wrapping_mul(73856093) ^ z.wrapping_mul(19349663)) as usize & (COLS - 1) }

pub struct Classic { low: Vec<(i32, i32, [f32; 4])>, tscale: f64, pub cold_below: f64, dither: f64, chance: f64, grass: Option<[f64; 3]> }
struct Ore { region: i32, per: i32, chance: f64, min: i32, max: i32, radius: f64 }

pub struct Gen {
    pub no: Noise, pub seed: i32, pub h: i32, pub sea: i32, pub b: Ids, pub flow: u8, pub sea_liq: u16, water: u16, pub fall_liq: u16, pub aqua: [bool; 256], pub modern: Option<Box<Modern>>, pub caves: Option<Box<Caves>>, pub classic: Classic, pub features: Features, ore: Ore, pub tree_cell: i32, cols: Vec<Col>,
}
/// the arrays that `fill` writes: index = (x - ox) * sx + (z - oz) * sz + y * sy
#[derive(Clone, Copy)]
pub struct Buf { pub ids: *mut u8, pub sts: *mut u8, pub liq: *mut u16, pub ox: i32, pub oz: i32, pub sx: usize, pub sz: usize, pub sy: usize }
impl Buf {
    #[inline(always)] pub fn base(&self, x: i32, z: i32) -> usize { (x - self.ox) as usize * self.sx + (z - self.oz) as usize * self.sz }
    #[inline(always)] pub fn id(&self, i: usize) -> u8 { unsafe { *self.ids.add(i) } }
    #[inline(always)] pub fn lq(&self, i: usize) -> u16 { unsafe { *self.liq.add(i) } }
    #[inline(always)] pub fn set_id(&self, i: usize, v: u8) { unsafe { *self.ids.add(i) = v } }
    #[inline(always)] pub fn set_st(&self, i: usize, v: u8) { unsafe { *self.sts.add(i) = v } }
    #[inline(always)] pub fn set_lq(&self, i: usize, v: u16) { unsafe { *self.liq.add(i) = v } }
    /// cells y0..y1 of the column at `base`
    #[inline(always)] pub fn ids_to(&self, base: usize, y0: i32, y1: i32, v: u8) { if y1 <= y0 { return; } if self.sy == 1 { unsafe { std::ptr::write_bytes(self.ids.add(base + y0 as usize), v, (y1 - y0) as usize) } } else { for y in y0..y1 { self.set_id(base + y as usize * self.sy, v); } } }
}

impl Gen {
    /// s: what shared/worldgen/Terrain.js `settings` makes of worldgen.json, biomes.json and blocks.json
    pub fn new(s: &J) -> Gen {
        let seed = (s.n("seed") as i64 as i32).wrapping_mul(0x9E3779B1u32 as i32); let no = Noise { seed }; let (h, sea) = (s.i("height"), s.i("seaLevel")); let id = |k: &str| s.get("ids").i(k) as u8; let flags = |k: &str| { let mut f = [false; 256]; for v in s.list(k) { f[v as usize] = true; } f }; let (o, t, l) = (s.get("ironOre"), s.get("temperature"), s.get("liquids"));
        let b = Ids { grass: id("grass"), dirt: id("dirt"), stone: id("stone"), sand: id("sand"), wood: id("wood"), leaves: id("leaves"), snow: id("snow"), ice: id("ice"), ore: id("iron_ore"), tall_grass: id("tall_grass"), gravel: id("gravel") }; let bs = s.get("biomes");
        let modern = bs.is().then(|| {
            let r = s.get("relief"); let w = bs.get("ground"); let tl = bs.get("treeLine"); let st = bs.get("strata"); let c = bs.list("camp");
            Box::new(Modern { relief: Relief::new(no, relief::Cfg::read(r), sea, h), biomes: bs.get("list").arr().iter().map(Biome::read).collect(), by_class: bs.get("byClass").arr().iter().map(|a| a.arr().iter().map(|x| x.int() as u16).collect()).collect(), lapse: r.n("lapse"), biome_cell: r.n("biomeCell"), body_depth: bs.i("bodyDepth"),
                ground: Ground { rock: w.n("rock"), snow_rock: w.n("snowRock"), scree: w.n("scree"), patchy: w.n("patchy") }, strata: st.is().then(|| Strata { period: st.i("period"), depth: st.i("depth"), tilt: st.n("tilt"), beds: st.get("beds").arr().iter().map(|b| { let b = b.arr(); (b[0].int() as u8, b[1].int(), b[2].int()) }).collect() }),
                tree_line: tl.is().then(|| TreeLine { alt: tl.n("alt"), warm: tl.n("warm"), fade: tl.n("fade"), water: tl.n("water"), reach: tl.n("waterReach") }), bands: bs.list("bands").iter().map(|&x| x as u8).collect(), land_cell: bs.get("landmarks").i("cell"), camps: bs.get("landmarks").n("camps"), camp: [c[0] as i32, c[1] as i32], rocks: bs.get("landmarks").n("rocks"), rock: bs.i("rock"), oak: bs.i("oak"), lat: vec![(i32::MAX, 0, 0.0); 16384], steeps: vec![(i32::MAX, 0, 0.0, [[0.0; 4]; 5]); STEEPS], sky: r.get("sky").is(), trees: Map::default(), camp_at: Map::default() })
        });
        let caves = bs.is().then(|| Box::new(Caves::new(no, bs, s))); let g = s.get("grass"); let water = (l.i("WATER") << 8) as u16;
        Gen { no, seed, h, sea, b, flow: s.i("flow") as u8, sea_liq: water | FULL as u16, water, fall_liq: (l.i("FALLING") << 8 | FULL) as u16, aqua: flags("aqua"), modern, caves,
            classic: Classic { low: if bs.is() { vec![] } else { vec![(i32::MAX, 0, [0.0; 4]); 16384] }, tscale: t.n("scale"), cold_below: t.n("coldBelow"), dither: t.n("edgeDither"), chance: s.get("trees").n("chance"), grass: g.is().then(|| [g.n("base"), g.n("meadow"), g.n("scale")]) },
            features: Features::default(), ore: Ore { region: o.i("region"), per: o.i("veinsPerRegion"), chance: o.n("chance"), min: o.i("minY"), max: o.i("maxY"), radius: o.n("radius") }, tree_cell: s.get("trees").i("cell"), cols: vec![NOWHERE; COLS] }
    }
    #[inline(always)] pub fn m(&mut self) -> &mut Modern { self.modern.as_mut().unwrap() }
    // ---- columns
    #[inline]
    pub fn col(&mut self, x: i32, z: i32) -> Col { let c = self.cols[slot(x, z)]; if c.full && c.x == x && c.z == z { c } else { self.make(x, z) } }
    /// only the height and the water of a column for certain: its biome takes the heights of forty places around it, which who looks far (culling, shadows) can do without
    #[inline]
    pub fn base(&mut self, x: i32, z: i32) -> Col { let c = self.cols[slot(x, z)]; if c.x == x && c.z == z { c } else { self.make_base(x, z) } }
    #[inline(never)]
    fn make_base(&mut self, x: i32, z: i32) -> Col { let Some(m) = &mut self.modern else { return self.make(x, z) }; let o = m.relief.column(x, z); let c = Col { x, z, h: o.h as i16, water: o.water as i16, ..NOWHERE }; self.cols[slot(x, z)] = c; c }
    #[inline(never)]
    fn make(&mut self, x: i32, z: i32) -> Col {
        let (xf, zf, no, sea, hmax) = (x as f64, z as f64, self.no, self.sea, self.h); let mut c = NOWHERE; c.x = x; c.z = z; c.full = true;
        if let Some(m) = &mut self.modern {
            let o = m.relief.column(x, z); let f = m.relief.fields(xf, zf); let [jt, jm] = no.two([xf / 97.0 + 7.7, xf / 83.0 - 41.0], [zf / 97.0 - 3.1, zf / 83.0 + 9.0]).map(|v| (v - 0.5) * 0.06); let l = o.land; let h = o.h;
            c.h = h as i16; c.water = o.water as i16; c.river = o.river; c.top = o.top as f32; c.fall = o.fall as f32; c.mount = l.mount as f32; c.crater = l.crater > 0.0; c.bank = o.bank;
            let (broad, near, sl) = m.steepness(x, z); let hb = (h.min(sea + 2) as f64).max(broad);   // the height at a broader scale (but low land at the shore stays low): biomes come in patches, not speckles
            let mut p = [f.t + jt - m.lapse * (hb - sea as f64).max(0.0) / 100.0, f.m + jm, f.c, f.e, f.w, hb - sea as f64]; let s = m.biome_cell;
            let (p1, p2) = (no.two([xf / 290.0 + 3.7, xf / 290.0 - 8.0], [zf / 290.0, zf / 290.0 + 41.0]), no.two([xf / 37.0, xf / 37.0 + 5.0], [zf / 37.0 + 9.0, zf / 37.0])); let wx = xf + (p1[0] - 0.5) * s * 0.7 + (p2[0] - 0.5) * 30.0; let wz = zf + (p1[1] - 0.5) * s * 0.7 + (p2[1] - 0.5) * 30.0;
            c.slope = near as f32; if let Some(s) = &m.strata { let v = no.two([xf / 260.0 + 41.0, xf / 61.0 - 3.0], [zf / 260.0 - 17.0, zf / 61.0 + 8.0]); c.tilt = round((v[0] - 0.5) * s.tilt + (v[1] - 0.5) * 3.0) as i8; }
            let (alt, broad) = ((h - sea) as f64, p[5]);
            let cls = {
                use Cls::*; if o.water > h { if o.pond { Wetland } else if l.crater > 0.0 { Crater } else if o.lake { Lake } else if o.river { River } else if f.c < 0.2 { DeepSea } else { Sea } }
                else if l.spot == Kind::Dome && l.spot_d < 1.0 { Dome } else if matches!(l.spot, Kind::Volcano | Kind::Caldera) && l.spot_d < 1.0 { Volcano } else if matches!(l.spot, Kind::Volcano | Kind::Caldera) && l.spot_d < 1.9 { Ashland }
                else if alt <= 3.0 && f.c < 0.52 { if sl > 0.45 { CliffCoast } else { Beach } } else if broad <= 40.0 && f.c < 0.53 && sl > 0.45 { CliffCoast } else if f.c < 0.435 { Island } else if broad >= 128.0 { Peak } else if sl > 1.0 { Steep }
                else if l.mount > 0.45 && broad > 40.0 { Mountain } else if l.plateau > 0.5 { Plateau } else if broad > 62.0 { Highland } else if broad > 24.0 || sl > 0.35 { Hills } else if broad < 10.0 && sl < 0.25 && p[1] > 0.62 && p[0] > 0.12 { Wetland } else { Lowland }
            };
            c.cls = cls as u8; c.t = p[0] as f32; c.biome = m.choose(cls as usize, &mut p, (wx / s).floor() as i32, (wz / s).floor() as i32, no); if m.sky { roof(&mut c, f.isle, f.bridge, no, hmax); }
        } else { let h = self.classic_height(xf, zf); c.h = (h.floor() as i32).min(hmax - 10).max(4) as i16; if (c.h as i32) < sea { c.water = sea as i16; } }
        self.cols[slot(x, z)] = c; c
    }
    #[inline] pub fn height(&mut self, x: i32, z: i32) -> i32 { self.base(x, z).h as i32 }
    /// the water level over a column (0 = none)
    #[inline] pub fn water_at(&mut self, x: i32, z: i32) -> i32 { let c = self.base(x, z); if c.water > c.h { c.water as i32 } else { 0 } }
    fn low(&mut self, i: i32, j: i32) -> [f32; 4] {
        let k = (i.wrapping_mul(73856093) ^ j.wrapping_mul(19349663)) as usize & 16383; let e = self.classic.low[k]; if e.0 == i && e.1 == j { return e.2; } let (x, z, n, s) = (i as f64 * 8.0, j as f64 * 8.0, self.no, self.classic.tscale);
        let v = [n.fbm0(x / 900.0 + 3.0, z / 900.0, 3) as f32, n.fbm0(x / 700.0 + 9.0, z / 700.0, 3) as f32, n.fbm0(x / 380.0 + 31.0, z / 380.0 + 7.0, 3) as f32, n.fbm0(x / s + 101.0, z / s - 47.0, 3) as f32]; self.classic.low[k] = (i, j, v); v
    }
    fn lows(&mut self, x: f64, z: f64) -> [f64; 4] {
        let (tx, tz) = (x / 8.0, z / 8.0); let (i, j) = (tx.floor(), tz.floor()); let (fx, fz) = (tx - i, tz - j); let (i, j) = (i as i32, j as i32); let (a, b, c, d) = (self.low(i, j), self.low(i + 1, j), self.low(i, j + 1), self.low(i + 1, j + 1));
        std::array::from_fn(|n| (a[n] as f64 * (1.0 - fx) + b[n] as f64 * fx) * (1.0 - fz) + (c[n] as f64 * (1.0 - fx) + d[n] as f64 * fx) * fz)
    }
    fn classic_height(&mut self, x: f64, z: f64) -> f64 {
        let l = self.lows(x, z); let n = self.no; let mut h = self.sea as f64 + (l[0] - 0.45) * 210.0 + (n.fbm0(x / 140.0, z / 140.0, 4) - 0.46) * 36.0; let m = step(0.43, 0.6, l[1]);
        if m > 0.0 { let (mut r, mut a, mut f) = (0.0, 0.55, 1.0 / 300.0); for k in 0..4 { let v = 1.0 - (2.0 * n.at(x * f + k as f64 * 17.0, z * f) - 1.0).abs(); r += a * v * v; a *= 0.5; f *= 2.1; } h += m * r * r * 200.0; }
        let p = step(0.52, 0.55, l[2]) * (1.0 - m); if p > 0.0 { h += p * (132.0 + n.fbm0(x / 90.0, z / 90.0, 2) * 5.0 - h); } h
    }
    pub fn temperature(&mut self, x: i32, z: i32) -> f64 { if self.modern.is_some() { return self.col(x, z).t as f64; } let (x, z) = (x as f64, z as f64); self.lows(x, z)[3] + (self.no.at(x / 11.0 + 517.0, z / 11.0 - 233.0) - 0.5) * 2.0 * self.classic.dither }   // a ragged, not speckled, border
    /// snow instead of grass, frozen water
    pub fn cold(&mut self, x: i32, z: i32) -> bool { let c = self.col(x, z); if let Some(m) = &self.modern { m.biomes[c.biome as usize].snow || (c.t as f64) < 0.1 } else { self.temperature(x, z) < self.classic.cold_below } }
    /// The biome a column borrows its looks from: its own, or near a border now and then a neighbour's, moved by a smooth wobble: two biomes meet in a wavy line.
    /// Water biomes lend nothing to dry land and borrow nothing.
    pub fn looks(&mut self, x: i32, z: i32) -> usize {
        let c = self.col(x, z); if c.looks != 255 { return c.looks as usize; } let own = c.biome as usize; let mut out = own;
        if !self.modern.as_ref().unwrap().biomes[own].water {
            let (n, xf, zf) = (self.no, x as f64, z as f64); let k = 2.6 * 11.0;
            let (p, q) = (n.two([xf / 17.0 + 31.7, xf / 17.0 - 71.1], [zf / 17.0 - 8.3, zf / 17.0 + 5.9]), n.two([xf / 6.3 - 2.1, xf / 6.3 + 19.4], [zf / 6.3 + 44.9, zf / 6.3 - 3.3])); let dx = iround((p[0] * 0.7 + q[0] * 0.3 - 0.5) * k); let dz = iround((p[1] * 0.7 + q[1] * 0.3 - 0.5) * k);
            if dx != 0 || dz != 0 { let o = self.col(x + dx, z + dz).biome as usize; if !self.m().biomes[o].water { out = o; } }
        }
        let s = &mut self.cols[slot(x, z)]; if s.full && s.x == x && s.z == z { s.looks = out as u8; } out
    }
    /// bare rock: the ground falls away by 3 or more next to it (1), and rises as much on another side, or falls far (2)
    pub fn steep(&mut self, x: i32, z: i32, h: i32) -> i32 { let (mut lo, mut hi) = (h, h); for (a, b) in [(1, 0), (-1, 0), (0, 1), (0, -1)] { let q = self.height(x + a, z + b); lo = lo.min(q); hi = hi.max(q); } if h - lo >= 3 { if hi - h >= 2 || h - lo >= 7 { 2 } else { 1 } } else { 0 } }
    /// the block of the surface; st = steepness 0..2 when the caller knows it, -1 = look
    pub fn surf(&mut self, h: i32, x: i32, z: i32, st: i32) -> u8 {
        let (ids, sea, n) = (self.b, self.sea, self.no); let (xf, zf) = (x as f64, z as f64);
        if self.modern.is_none() { let s = if h <= sea + 1 { ids.sand } else if h > 178 { ids.snow } else if h > 146 { ids.stone } else { ids.grass }; return if s == ids.grass && self.cold(x, z) { ids.snow } else { s }; }
        let c = self.col(x, z); let l = self.looks(x, z); { let b = &self.m().biomes[l]; if c.water as i32 > h { return if b.bed != 0 { b.bed } else if b.sandy || !b.water { if h < sea - 14 && ids.gravel != 0 && n.at(xf / 20.0, zf / 20.0) > 0.55 { ids.gravel } else { ids.sand } } else { b.top }; } if c.crater && b.crater != 0 { return b.crater; } }
        if h > sea + 4 && (if st < 0 { self.steep(x, z, h) } else { st }) == 2 { return self.m().biomes[l].cliff; }
        let m = self.m(); let (b, g, sl) = (&m.biomes[l], &m.ground, c.slope as f64);
        if h > sea + 14 && sl > (if b.snow { g.snow_rock } else { g.rock }) - g.patchy * 0.5 && sl > (if b.snow { g.snow_rock } else { g.rock }) + (n.at(xf / 23.0 + 3.0, zf / 23.0 - 7.0) * 0.7 + n.at(xf / 7.0 - 5.0, zf / 7.0 + 1.0) * 0.3 - 0.5) * g.patchy { return b.cliff; }   // bare rock where the mountainside is steep
        if ids.gravel != 0 && !b.sandy && !b.snow && h > sea + 26 && sl > g.scree && n.at(xf / 9.0 - 31.0, zf / 9.0 + 5.0) > 0.7 - (sl - g.scree) * 2.0 { return ids.gravel; }   // scree below the rock
        if c.bank && !b.snow && n.at(xf / 6.0 + 77.0, zf / 6.0 - 13.0) > 0.5 { return if b.sandy { ids.sand } else if ids.gravel != 0 { ids.gravel } else { b.top }; }   // gravel bars along rivers
        b.top
    }
    /// the three blocks below the surface
    pub fn under(&mut self, h: i32, x: i32, z: i32) -> u8 {
        let sea = self.sea; if self.modern.is_none() { return if h <= sea + 1 { self.b.sand } else { self.b.dirt }; } let l = self.looks(x, z); let bare = h > sea + 4 && self.steep(x, z, h) != 0; let sl = self.col(x, z).slope as f64;
        let m = self.m(); let (b, g) = (&m.biomes[l], &m.ground); if bare || h > sea + 14 && sl > (if b.snow { g.snow_rock } else { g.rock }) + g.patchy / 2.0 { b.cliff } else { b.soil }
    }
    /// the rock at y <= h - 4: the biome's body (bands of terracotta), beds in the stone, or stone
    fn deep(&self, y: i32, c: &Col) -> u8 {
        let Some(m) = &self.modern else { return self.b.stone }; let (h, b) = (c.h as i32, &m.biomes[c.biome as usize]); if b.body != 0 && y > h - 4 - m.body_depth { let v = if b.body < 0 { m.bands[(y >> 1) as usize % m.bands.len()] } else { b.body as u8 }; if v != self.b.stone { return v; } }
        if let Some(s) = &m.strata { if y >= h - 3 - s.depth { let k = (y + c.tilt as i32).rem_euclid(s.period); for &(id, at, th) in &s.beds { if k >= at && k < at + th { return id; } } } } self.b.stone
    }
    /// what a column shows at y below its top block h where the land falls away beside it. wall: it surely does (the caller only knows columns further apart)
    pub fn below(&mut self, y: i32, h: i32, x: i32, z: i32, wall: bool) -> u8 {
        if y > h - 4 { if wall && self.modern.is_some() && h > self.sea + 4 { let l = self.looks(x, z); return self.m().biomes[l].cliff; } return self.under(h, x, z); } let c = self.col(x, z); self.deep(y, &c)
    }
    // ---- water
    /// the water of cell y of a column (below its level): full, or in the top cell of a river as full as its surface is high
    #[inline] pub fn wet_cell(&self, c: &Col, y: i32) -> u16 { let t = c.top as f64; if t != 0.0 && y as f64 >= t - 1.0 { self.water | round((t - y as f64) * FULL as f64).min(FULL as f64).max(1.0) as u16 } else { self.sea_liq } }
    /// falling water under the edge of a fall, above the pool, up to the height of the river above
    #[inline] pub fn fall_cell(&self, c: &Col, y: i32) -> u16 { if c.fall != 0.0 && y > c.water as i32 && y < (c.fall as f64 - 1e-6).ceil() as i32 { self.fall_liq } else { 0 } }
    pub fn gen_liquid(&mut self, x: i32, y: i32, z: i32) -> u16 { let c = self.col(x, z); let (h, w) = (c.h as i32, if c.water > c.h { c.water as i32 } else { 0 }); if self.modern.is_some() && y > h && y > w { return self.fall_cell(&c, y); } if w != 0 && y <= w && y > h && !(y == w && self.cold(x, z)) { self.wet_cell(&c, y) } else { 0 } }
    #[inline(always)] pub fn state_of(&self, id: u8) -> u8 { if id == self.b.sand { self.flow } else { 0 } }
    // ---- floating ground (worldgen.json relief.sky)
    pub fn roof_block(&self, y: i32, c: &Col) -> u8 { let b = &self.modern.as_ref().unwrap().biomes[c.biome as usize]; let t = c.r1 as i32; if y == t { if b.sandy || b.water { self.b.grass } else { b.top } } else if y > t - 4 { self.b.dirt } else { self.b.stone } }
    // ---- camps
    fn camp_roll(&self, cx: i32, cz: i32) -> f64 { self.no.hash(cx * 29 + 11, cz * 31 - 7) }
    /// goblins look for level ground: of a few places in the cell they take the flattest one, if it is flat enough. The only structure.
    fn make_camp(&mut self, cx: i32, cz: i32) -> Option<Thing> {
        let r = self.camp_roll(cx, cz); if r >= self.m().camps { return None; } for i in -1..=1 { for j in -1..=1 { if (i != 0 || j != 0) && self.camp_roll(cx + i, cz + j) < r { return None; } } }   // never two next to each other
        let (n, lc, sea) = (self.no, self.m().land_cell, self.sea); let (mut best, mut bd) = (None, 3.5f64); let lf = lc as f64;
        for q in 0..5 {
            let x = cx * lc + 15 + (n.hash(cx * 5 + q * 71, cz * 3 - q) * (lf - 30.0)).floor() as i32; let z = cz * lc + 15 + (n.hash(cx * 11 - q, cz * 7 + q * 53) * (lf - 30.0)).floor() as i32; let c = self.col(x, z); let h = c.h as i32; let (no_goblins, snow) = { let b = &self.m().biomes[c.biome as usize]; (b.nogoblins, b.snow) }; if no_goblins || c.water > c.h || h <= sea + 1 || h > 165 { continue; }
            let (mut lo, mut hi, mut wet) = (h, h, false); for i in 0..12 { if (hi - lo) as f64 >= bd || wet { break; } let r = if i & 1 == 1 { 12.0 } else { 6.0 }; let a = i as f64 * 0.5236; let (px, pz) = (x + iround(a.cos() * r), z + iround(a.sin() * r)); let p = self.col(px, pz); wet = p.water > p.h; lo = lo.min(p.h as i32); hi = hi.max(p.h as i32); }
            if wet || (hi - lo) as f64 >= bd || self.mouth_near(x as f64, z as f64, 14.0) { continue; } bd = (hi - lo) as f64; let name = self.m().camp[snow as usize]; let l = self.features.get(name); let vi = (n.hash(cx + 501, cz - 77) * l.len() as f64).floor() as usize; best = Some(Thing { x, z, h: iround((lo + hi) as f64 / 2.0), name, vi: vi as i32, v: l[vi].clone() }); if bd < 1.0 { break; }
        }
        best
    }
    /// mermaids like flat stones off the shore: open water four to thirteen deep, all at one level, nine blocks and more in every direction: the sea or a big lake. h = the topmost layer of water
    fn make_rock(&mut self, cx: i32, cz: i32) -> Option<Thing> {
        let n = self.no; if n.hash(cx * 37 + 5, cz * 41 + 3) >= self.m().rocks { return None; }
        let lc = self.m().land_cell; let lf = lc as f64;
        'place: for q in 0..8 {
            let x = cx * lc + 12 + (n.hash(cx * 13 + q * 31, cz * 17 - q) * (lf - 24.0)).floor() as i32; let z = cz * lc + 12 + (n.hash(cx * 19 - q, cz * 23 + q * 47) * (lf - 24.0)).floor() as i32; let c = self.col(x, z); if c.water <= c.h || c.r1 != 0 || self.cold(x, z) { continue; }
            let deep = c.water as i32 - c.h as i32; if !(4..=13).contains(&deep) { continue; }
            for i in 0..12 { let r = if i & 1 == 1 { 11.0 } else { 6.0 }; let a = i as f64 * 0.5236; let p = self.col(x + iround(a.cos() * r), z + iround(a.sin() * r)); if p.water != c.water || p.top != c.top || p.water as i32 - (p.h as i32) < 3 { continue 'place; } }
            let name = self.m().rock; let l = self.features.get(name); let vi = (n.hash(cx - 77, cz + 501) * l.len() as f64).floor() as usize; return Some(Thing { x, z, h: c.water as i32, name, vi: vi as i32, v: l[vi].clone() });
        }
        None
    }
    pub fn landmark(&mut self, cx: i32, cz: i32) -> Option<Thing> { if let Some(t) = self.m().camp_at.get(&(cx, cz)) { return t.clone(); } if self.m().camp_at.len() > 5000 { self.m().camp_at.clear(); } let t = self.make_camp(cx, cz).or_else(|| self.make_rock(cx, cz)); self.m().camp_at.insert((cx, cz), t.clone()); t }
    fn landmark_at(&mut self, x: i32, z: i32) -> Option<Thing> { let c = self.m().land_cell; self.landmark(x.div_euclid(c), z.div_euclid(c)) }
    // ---- trees
    fn grove(&self, density: f64, x: f64, z: f64) -> f64 { let n = self.no.at(x / 58.0 + 913.1, z / 58.0 - 407.7) * 0.7 + self.no.at(x / 23.0 - 55.3, z / 23.0 + 81.9) * 0.3; if density > 0.5 { 0.08 + 1.25 * step(0.3, 0.46, n) } else { 0.05 + 2.6 * step(0.48, 0.66, n) } }
    /// trees thin out towards the tree line (a little higher where it is warm) and grow thicker along rivers
    fn place_for(&mut self, x: i32, z: i32, h: i32, t: f64) -> f64 {
        let (n, sea) = (self.no, self.sea); let (xf, zf) = (x as f64, z as f64); let m = self.m(); let Some(l) = &m.tree_line else { return 1.0 }; let line = l.alt + (t - 0.3) * l.warm + (n.at(xf / 47.0 + 9.0, zf / 47.0 - 2.0) - 0.5) * 14.0; let alt = (h - sea) as f64;
        let (fade, water, reach) = (l.fade, l.water, l.reach); let mut f = 1.0 - step(line - fade, line, alt); if f > 0.0 && alt < line - fade && m.relief.river_near(xf, zf, reach) { f *= water; } f
    }
    fn tree_spot(&self, cx: i32, cz: i32) -> (i32, i32) { let n = self.no; (cx * self.tree_cell + 2 + (n.hash(cx, cz + 99) * 3.0) as i32, cz * self.tree_cell + 2 + (n.hash(cx + 57, cz) * 3.0) as i32) }
    fn make_tree(&mut self, cx: i32, cz: i32) -> Option<Thing> {
        let n = self.no; let (x, z) = self.tree_spot(cx, cz); let c = self.col(x, z); let up = if c.r1 != 0 && n.hash(cx - 5, cz + 71) < 0.8 { c.r1 as i32 } else { 0 }; let h = if up != 0 { up } else { c.h as i32 }; let wet = up == 0 && c.water as i32 > h; let r = n.hash(cx * 7 + 1, cz * 13 + 5); let l = self.looks(x, z);
        let (density, water) = { let b = &self.m().biomes[l]; if b.trees.is_empty() || !(!wet || b.water && b.wet) { return None; } (b.density, self.modern.as_ref().unwrap().tree_line.as_ref().map_or(1.0, |t| t.water.max(1.0))) };   // water: the most a river can add
        let k = if up != 0 { 1.3 } else { let g = self.grove(density, x as f64, z as f64); if r >= density * g * water { return None; } g * self.place_for(x, z, h, c.t as f64) }; if !(r < density * k) || !(up != 0 || self.steep(x, z, h) < 2) { return None; }
        let q = n.hash(cx * 31 + 9, cz * 37 - 3); let name = pick(&self.m().biomes[l].trees, q, false);
        if up == 0 { if self.mouth_near(x as f64, z as f64, 3.0) { return None; } if let Some(l) = self.landmark_at(x, z) { if (l.x - x).abs().max((l.z - z).abs()) <= l.v.radius + 2 { return None; } } }
        let v = self.features.get(name); let vi = (n.hash(cx - 91, cz + 43) * v.len() as f64).floor() as usize; (h + v[vi].top < self.h - 2).then(|| Thing { x, z, h, name, vi: vi as i32, v: v[vi].clone() })
    }
    pub fn tree(&mut self, cx: i32, cz: i32) -> Option<Thing> { if let Some(t) = self.m().trees.get(&(cx, cz)) { return t.clone(); } if self.m().trees.len() > 60000 { self.m().trees.clear(); } let t = self.make_tree(cx, cz); self.m().trees.insert((cx, cz), t.clone()); t }
    /// the plain oak of a tree cell (apples hang from them): (x, ground, z)
    pub fn oak(&mut self, cx: i32, cz: i32) -> Option<(i32, i32, i32)> {
        if self.modern.is_some() { let oak = self.m().oak; return self.tree(cx, cz).filter(|t| t.name == oak).map(|t| (t.x, t.h, t.z)); }
        if self.no.hash(cx * 7 + 1, cz * 13 + 5) > 1.0 - self.classic.chance { return None; } let (x, z) = self.tree_spot(cx, cz); let h = self.height(x, z); (self.surf(h, x, z, -1) == self.b.grass).then_some((x, h, z))
    }
    /// what stands on a column, seen from far away: (lowest y, highest y, block on top, lowest block)
    pub fn stand(&mut self, x: i32, z: i32) -> Option<(i32, i32, u8, u8)> {
        if self.modern.is_none() { return None; } let of = |t: &Thing| t.v.stem(x - t.x, z - t.z).map(|s| (t.h, s)); let mut f = self.landmark_at(x, z).as_ref().and_then(of); if f.is_none() { let c = self.tree_cell; f = self.tree(x.div_euclid(c), z.div_euclid(c)).as_ref().and_then(of); }
        f.filter(|(_, s)| s.hi >= 1).map(|(h, s)| (h + s.lo as i32, h + s.hi as i32, s.top, s.low))
    }
    /// the highest leaf over a column (-1 = none) and the lowest
    pub fn canopy(&mut self, x: i32, z: i32) -> (i32, i32) {
        if self.modern.is_some() {
            let c = if self.m().sky { self.col(x, z) } else { NOWHERE }; if c.r1 != 0 { let t = self.tree(x.div_euclid(self.tree_cell), z.div_euclid(self.tree_cell)); let mut top = c.r1 as i32; if let Some(t) = t { if t.h == top { if let Some(s) = t.v.stem(x - t.x, z - t.z) { if s.hi > 0 { top += s.hi as i32; } } } } return (top, c.r0 as i32); }
            return self.stand(x, z).map_or((-1, -1), |s| (s.1, s.0));
        }
        let c = self.tree_cell; let Some(t) = self.oak(x.div_euclid(c), z.div_euclid(c)) else { return (-1, -1) }; let (dx, dz) = ((x - t.0).abs(), (z - t.2).abs()); (if dx <= 1 && dz <= 1 { t.1 + 7 } else if dx <= 2 && dz <= 2 { t.1 + 5 } else { -1 }, t.1 + 4)
    }
    // ---- iron ore: some blobs per region, each kept inside its region, so a cell only checks one
    fn vein(&self, rx: i32, ry: i32, rz: i32, v: i32) -> Option<[f64; 3]> {
        let (o, s) = (&self.ore, self.seed); let hs = |k: i32| hash3(rx, ry, rz, s.wrapping_add(k + v)); if hs(1000) >= o.chance { return None; } let c = o.radius.ceil(); let span = o.region as f64 - 2.0 * c - 1.0;
        Some([(rx * o.region) as f64 + c + hs(2000) * span, (ry * o.region) as f64 + c + hs(3000) * span, (rz * o.region) as f64 + c + hs(4000) * span])
    }
    fn in_vein(&self, x: i32, y: i32, z: i32, c: &[f64; 3]) -> bool { let (dx, dy, dz) = (x as f64 + 0.5 - c[0], (y as f64 + 0.5 - c[1]) * 1.4, z as f64 + 0.5 - c[2]); let r2 = self.ore.radius * self.ore.radius; let d = dx * dx + dy * dy + dz * dz; d < r2 && d + hash3(x, y, z, self.seed.wrapping_add(77)) * 1.2 < r2 }
    pub fn ore_at(&self, x: i32, y: i32, z: i32) -> bool { let o = &self.ore; if y < o.min || y > o.max { return false; } let (rx, ry, rz) = (x.div_euclid(o.region), y.div_euclid(o.region), z.div_euclid(o.region)); (0..o.per).any(|v| self.vein(rx, ry, rz, v).is_some_and(|c| self.in_vein(x, y, z, &c))) }
    fn ores(&self, x0: i32, z0: i32, x1: i32, z1: i32, ymax: i32, mut f: impl FnMut(i32, i32, i32)) {
        let o = &self.ore; let top = ymax.min(o.max); let (g, r) = (o.region, o.radius.ceil() + 1.0); let lo = |v: f64| (v - r).floor() as i32; let hi = |v: f64| (v + r).floor() as i32;
        for ry in o.min.div_euclid(g)..=top.div_euclid(g) { for rz in z0.div_euclid(g)..=z1.div_euclid(g) { for rx in x0.div_euclid(g)..=x1.div_euclid(g) { for v in 0..o.per {
            let Some(c) = self.vein(rx, ry, rz, v) else { continue }; for y in lo(c[1]).max(o.min)..=hi(c[1]).min(top) { for z in lo(c[2]).max(z0)..=hi(c[2]).min(z1) { for x in lo(c[0]).max(x0)..=hi(c[0]).min(x1) { if self.in_vein(x, y, z, &c) { f(x, y, z); } } } }
        } } } }
    }
    // ---- plants
    fn plant_of(&self, l: usize, x: i32, z: i32) -> u8 {
        let b = &self.modern.as_ref().unwrap().biomes[l]; if b.plants.is_empty() { return 0; } let n = self.no; let (xf, zf) = (x as f64, z as f64);
        // grass is thicker in patches; every flower has its own drifts: broad patches of one colour, almost nothing in between
        let mut r = n.hash(x + 91711, z - 31337); if r > b.plant_max { return 0; } let thick = 0.25 + 1.5 * step(0.35, 0.7, n.at(xf / 19.0 + 311.7, zf / 19.0 - 97.3));
        for (i, p) in b.plants.iter().enumerate() { let i = i as f64; let k = p.p * if p.grass { thick } else { 0.06 + 5.9 * step(0.6, 0.74, n.at(xf / 27.0 + i * 91.7, zf / 27.0 - i * 57.3)) }; if r < k { return p.id; } r -= k; } 0
    }
    /// how many of the columns around a place carry a plant (far land paints them on), when it shows the block s
    pub fn plant_share(&mut self, x: i32, z: i32, h: i32, s: u8) -> f32 {
        let l = self.looks(x, z); let (n, stone) = (self.no, self.b.stone); let b = &self.modern.as_ref().unwrap().biomes[l]; if h > 170 || b.plants.is_empty() || s == stone || s == b.cliff && s != b.top { return 0.0; }
        let thick = 0.25 + 1.5 * step(0.35, 0.7, n.at(x as f64 / 19.0 + 311.7, z as f64 / 19.0 - 97.3)); b.plants.iter().filter(|p| !self.aqua[p.id as usize]).map(|p| if p.grass { p.p * thick } else { p.p }).sum::<f64>().min(1.0) as f32
    }
    /// the plant on top of the ground (0 = none); under water only plants that live there
    fn plant_at(&mut self, x: i32, z: i32, h: i32) -> u8 {
        let c = self.col(x, z); let wet = c.water as i32 > h; let l = self.looks(x, z); { let b = &self.m().biomes[l]; if h > 170 || b.plants.is_empty() || self.no.hash(x + 91711, z - 31337) > self.m().biomes[l].plant_max { return 0; } } let p = self.plant_of(l, x, z); if p == 0 || wet != self.aqua[p as usize] { return 0; }
        let s = self.surf(h, x, z, -1); let stone = self.b.stone; let b = &self.m().biomes[l]; if s == stone || s == b.cliff && s != b.top { 0 } else { p }
    }
    fn grass_at(&mut self, x: i32, z: i32, h: i32) -> bool { let Some(g) = self.classic.grass else { return false }; if self.b.tall_grass == 0 || h + 1 >= self.h || self.surf(h, x, z, -1) != self.b.grass { return false; } let n = self.no; n.hash(x + 91711, z - 31337) < g[0] + g[1] * step(0.45, 0.75, n.at(x as f64 / g[2] + 311.7, z as f64 / g[2] - 97.3)) }
    // ---- single cells (physics, rays, the edge of the loaded world). For whole areas use fill
    pub fn cell(&mut self, x: i32, y: i32, z: i32) -> u32 {
        let ids = self.b; if y < 0 { return ids.stone as u32; } if y >= self.h { return 0; } let c = self.col(x, z); let h = c.h as i32;
        if self.modern.is_none() { let id = self.classic_block(x, y, z, h); return pack(id, self.state_of(id), if id != 0 { 0 } else { self.gen_liquid(x, y, z) }); }
        const RT: i32 = 9; let mark = self.landmark_at(x, z).filter(|l| (x - l.x).abs() <= l.v.radius && (z - l.z).abs() <= l.v.radius); if let Some(l) = &mark { if y <= l.h && y >= l.h - 6 { if let Some(v) = l.v.at(x - l.x, y - l.h, z - l.z) { return if y > h && y <= c.water as i32 && self.aqua[(v & 255) as usize] { pack(v as u8, 0, self.wet_cell(&c, y)) } else { v }; } } }
        if y <= h { if let Some(v) = self.cave_cell(x, y, z, h) { return if v == ids.stone as u32 && self.ore_at(x, y, z) { ids.ore as u32 } else { v }; } let g = self.ground(x, y, z, &c); if g != 0 { return pack(g, self.state_of(g), 0); } }
        else if y == c.water as i32 && self.cold(x, z) { return ids.ice as u32; }
        if c.r1 != 0 && y >= c.r0 as i32 && y <= c.r1 as i32 { let id = self.roof_block(y, &c); return pack(id, self.state_of(id), 0); }
        let mut v = None;
        if let Some(l) = &mark { v = l.v.at(x - l.x, y - l.h, z - l.z); if v.is_none() && l.v.down { if let Some(s) = l.v.stem(x - l.x, z - l.z) { if s.lo <= 1 && y < l.h + s.lo as i32 { v = Some(s.low as u32); } } } }
        if v.is_none() {
            let t = self.tree_cell; 'search: for cz in (z - RT - 4).div_euclid(t)..=(z + RT).div_euclid(t) { for cx in (x - RT - 4).div_euclid(t)..=(x + RT).div_euclid(t) { if let Some(t) = self.tree(cx, cz) { v = t.v.at(x - t.x, y - t.h, z - t.z); if v.is_some() { break 'search; } } } }
            if v.is_none() && y == h + 1 && !self.holed(x, z, h) { let p = self.plant_at(x, z, h); if p != 0 { v = Some(p as u32); } } if v.is_none() && c.r1 != 0 && y == c.r1 as i32 + 1 { let p = self.plant_of(c.biome as usize, x, z); if p != 0 { v = Some(p as u32); } }
        }
        let wet = y <= c.water as i32 && y > h; match v { None => pack(0, 0, if wet { self.wet_cell(&c, y) } else if y > h { self.fall_cell(&c, y) } else { 0 }), Some(v) => if wet && self.aqua[(v & 255) as usize] { pack(v as u8, 0, self.wet_cell(&c, y)) } else { v } }
    }
    /// the ground of a column at y <= its height, without caves
    fn ground(&mut self, x: i32, y: i32, z: i32, c: &Col) -> u8 { let h = c.h as i32; if y == h { return self.surf(h, x, z, -1); } if y > h - 4 { return self.under(h, x, z); } let d = self.deep(y, c); if d == self.b.stone && self.ore_at(x, y, z) { self.b.ore } else { d } }
    fn classic_block(&mut self, x: i32, y: i32, z: i32, h: i32) -> u8 {
        let ids = self.b; if y <= h { let c = self.col(x, z); return self.ground(x, y, z, &c); } if y == self.water_at(x, z) && self.cold(x, z) { return ids.ice; } let c = self.tree_cell;
        if let Some(t) = self.oak(x.div_euclid(c), z.div_euclid(c)) { let (dx, dz, dy) = ((x - t.0).abs(), (z - t.2).abs(), y - t.1); if dx == 0 && dz == 0 && dy > 0 && dy <= 5 { return ids.wood; } let r = if dy > 5 { 1 } else { 2 }; if (4..=7).contains(&dy) && dx <= r && dz <= r { return ids.leaves; } }
        if y == h + 1 && self.grass_at(x, z, h) { ids.tall_grass } else { 0 }
    }
    // ---- areas
    /// fill the columns x0..=x1, z0..=z1 into empty arrays. Returns (lowest surface, highest cell that is not air + 8)
    pub fn fill(&mut self, x0: i32, z0: i32, x1: i32, z1: i32, o: &Buf) -> (i32, i32) {
        let (mut low, mut max) = (self.h, 0); let ids = self.b; let (hmax, sy) = (self.h, o.sy); let depth = self.modern.as_ref().map_or(0, |m| m.body_depth.max(m.strata.as_ref().map_or(0, |s| s.depth)) + 1);
        for z in z0..=z1 { for x in x0..=x1 {
            let c = self.col(x, z); let h = c.h as i32; let b = o.base(x, z); let (s, u) = (self.surf(h, x, z, -1), self.under(h, x, z)); let st = (h - 3).max(0); let w = if c.water as i32 > h { c.water as i32 } else { 0 }; low = low.min(h); max = max.max(h.max(w) + 8);
            let plain = (h - 3 - depth).max(0).min(st); o.ids_to(b, 0, plain, ids.stone); for y in plain..st { o.set_id(b + y as usize * sy, self.deep(y, &c)); } o.ids_to(b, st, h, u); o.set_id(b + h as usize * sy, s);
            if self.flow != 0 { if u == ids.sand { for y in st..h { o.set_st(b + y as usize * sy, self.flow); } } if s == ids.sand { o.set_st(b + h as usize * sy, self.flow); } }
            if w != 0 {
                for y in h + 1..=w { o.set_lq(b + y as usize * sy, self.wet_cell(&c, y)); } if c.fall != 0.0 { let mut y = h.max(w) + 1; while self.fall_cell(&c, y) != 0 { o.set_lq(b + y as usize * sy, self.fall_liq); y += 1; } }
                if self.cold(x, z) { o.set_id(b + w as usize * sy, ids.ice); o.set_lq(b + w as usize * sy, 0); }
            }
        } }
        if self.modern.is_none() { self.classic_dress(x0, z0, x1, z1, o, max); return (low, max); }
        low = low.min(self.cave_fill(x0, z0, x1, z1, o));
        if self.m().sky { for z in z0..=z1 { for x in x0..=x1 { let c = self.col(x, z); if c.r1 == 0 { continue; } if c.r1 as i32 + 10 > max { max = (hmax - 1).min(c.r1 as i32 + 10); } for y in c.r0 as i32..=c.r1 as i32 { let i = o.base(x, z) + y as usize * sy; let id = self.roof_block(y, &c); o.set_id(i, id); o.set_st(i, self.state_of(id)); o.set_lq(i, 0); } } } }
        let aqua = self.aqua; let mut put = |x: i32, y: i32, z: i32, v: u32, over: bool| {
            if y < 0 || y >= hmax { return; } let i = o.base(x, z) + y as usize * sy; if o.id(i) != 0 && !over { return; } let id = v as u8;
            if over || !(o.lq(i) != 0 && id == 0) { o.set_id(i, id); o.set_st(i, (v >> 12) as u8); if !(aqua[id as usize] && o.lq(i) != 0) { o.set_lq(i, (v >> 20) as u16); } } if y + 2 > max { max = y + 2; }
        };
        let inside = |x: i32, z: i32| x >= x0 && x <= x1 && z >= z0 && z <= z1; let off = |t: &Thing| t.x + t.v.radius < x0 || t.x - t.v.radius > x1 || t.z + t.v.radius < z0 || t.z - t.v.radius > z1; let lc = self.m().land_cell;
        for cz in z0.div_euclid(lc)..=z1.div_euclid(lc) { for cx in x0.div_euclid(lc)..=x1.div_euclid(lc) {
            let Some(l) = self.landmark(cx, cz) else { continue }; if off(&l) { continue; } for q in &l.v.list { let (x, z) = (l.x + q[0], l.z + q[2]); if inside(x, z) { put(x, l.h + q[1], z, q[3] as u32, q[1] <= 0); } }
            if l.v.down { for (dx, dz, s) in l.v.stems() { let (x, z) = (l.x + dx, l.z + dz); if s.lo > 1 || !inside(x, z) { continue; } let g = self.height(x, z); let mut y = l.h + s.lo as i32 - 1; while y > g { put(x, y, z, s.low as u32, false); y -= 1; } } }
        } }
        const RT: i32 = 9; let c = self.tree_cell;
        for cz in (z0 - RT - 4).div_euclid(c)..=(z1 + RT).div_euclid(c) { for cx in (x0 - RT - 4).div_euclid(c)..=(x1 + RT).div_euclid(c) { let Some(t) = self.tree(cx, cz) else { continue }; if off(&t) { continue; } for q in &t.v.list { let (x, z) = (t.x + q[0], t.z + q[2]); if inside(x, z) { put(x, t.h + q[1], z, q[3] as u32, false); } } } }
        for z in z0..=z1 { for x in x0..=x1 { let c = self.col(x, z); let h = c.h as i32; let p = self.plant_at(x, z, h); if p != 0 && !self.holed(x, z, h) { put(x, h + 1, z, p as u32, false); } if c.r1 != 0 { let q = self.plant_of(c.biome as usize, x, z); if q != 0 { put(x, c.r1 as i32 + 1, z, q as u32, false); } } } }
        let hs: Vec<i32> = { let mut v = Vec::with_capacity(((x1 - x0 + 1) * (z1 - z0 + 1)) as usize); for z in z0..=z1 { for x in x0..=x1 { v.push(self.height(x, z)); } } v }; let w = x1 - x0 + 1;
        self.ores(x0, z0, x1, z1, max, |x, y, z| { let i = o.base(x, z) + y as usize * sy; if o.id(i) == ids.stone && y <= hs[(x - x0 + (z - z0) * w) as usize] - 4 { o.set_id(i, ids.ore); } }); (low, max)
    }
    /// trees, grass and ore of the classic terrain
    fn classic_dress(&mut self, x0: i32, z0: i32, x1: i32, z1: i32, o: &Buf, max: i32) {
        let (c, ids, sy) = (self.tree_cell, self.b, o.sy);
        for cz in (z0 - 5).div_euclid(c)..=(z1 + 5).div_euclid(c) { for cx in (x0 - 5).div_euclid(c)..=(x1 + 5).div_euclid(c) {
            let Some(t) = self.oak(cx, cz) else { continue }; for dy in 1..=7 { let y = t.1 + dy; if y >= self.h { continue; } let r: i32 = if dy > 5 { 1 } else { 2 }; for dx in -2i32..=2 { for dz in -2i32..=2 { let (x, z) = (t.0 + dx, t.2 + dz); if x < x0 || x > x1 || z < z0 || z > z1 { continue; } let v = if dx == 0 && dz == 0 && dy <= 5 { ids.wood } else if dy >= 4 && dx.abs() <= r && dz.abs() <= r { ids.leaves } else { 0 }; let i = o.base(x, z) + y as usize * sy; if v != 0 && o.id(i) == 0 { o.set_id(i, v); } } } }
        } }
        for z in z0..=z1 { for x in x0..=x1 { let h = self.height(x, z); if self.grass_at(x, z, h) { let i = o.base(x, z) + (h + 1) as usize * sy; if o.id(i) == 0 { o.set_id(i, ids.tall_grass); } } } }
        self.ores(x0, z0, x1, z1, max, |x, y, z| { let i = o.base(x, z) + y as usize * sy; if o.id(i) == ids.stone { o.set_id(i, ids.ore); } });
    }
}

/// a name out of [(name, share up to here)]: the first whose share is above r; none = the first of all, or the last
pub fn pick(l: &[(i32, f64)], r: f64, last: bool) -> i32 { l.iter().find(|e| r < e.1).unwrap_or(if last { &l[l.len() - 1] } else { &l[0] }).0 }

/// a second layer of ground over some columns: floating islands, and bridges of rock that join mountains over valleys (off: worldgen.json relief.sky)
fn roof(c: &mut Col, isle: f64, bridge: f64, n: Noise, hmax: i32) {
    let (x, z, h) = (c.x as f64, c.z as f64, c.h as f64); let top_of_all = (hmax - 24) as f64;
    if isle > 0.0 {
        let q = (n.at(x / 74.0 + 9.0, z / 74.0) * 0.72 + n.at(x / 23.0, z / 23.0 - 60.0) * 0.28) * (0.7 + 0.3 * isle); let t = (q - 0.56) / 0.3;
        if t > 0.0 { let lvl = 172.0 + (n.at(x / 420.0 + 5.0, z / 420.0) * 5.0).floor() * 9.0; let top = round(lvl + (t * 2.2).min(1.0) * 5.0 + n.at(x / 17.0, z / 17.0) * 3.0); let bot = round(top - 3.0 - t.min(1.0).powf(0.75) * 46.0 * (0.72 + 0.5 * n.at(x / 9.0 + 3.0, z / 9.0)) - n.at(x / 4.0, z / 4.0) * 3.0); if bot > h + 12.0 && top < top_of_all { c.r0 = bot as u8; c.r1 = top as u8; return; } }
    }
    if c.mount > 0.5 && c.water == 0 {
        let g = (n.at(x / 205.0 + 41.0, z / 205.0 - 13.0) * 0.8 + n.at(x / 47.0, z / 47.0 + 5.0) * 0.2 - 0.5).abs() / 0.03; if g < 1.0 { let mid = 1.0 - g * g; let top = round(bridge + mid * 3.0 + n.at(x / 21.0, z / 21.0) * 4.0); let bot = round(top - 3.0 - 7.0 * mid - n.at(x / 7.0, z / 7.0) * 4.0); if bot > h + 5.0 && top < top_of_all { c.r0 = bot as u8; c.r1 = top as u8; } }
    }
}

impl Biome {
    pub fn read(b: &J) -> Biome {
        let at = b.get("at").arr(); let pairs = |k: &str| b.get(k).arr().iter().map(|a| (a.arr()[0].int(), a.arr()[1].num())).collect();
        Biome { water: b.get("water").is(), sandy: b.get("sandy").is(), wet: b.get("wet").is(), snow: b.get("snow").is(), nogoblins: b.get("nogoblins").is(), top: b.i("top") as u8, soil: b.i("soil") as u8, body: b.i("body"), bed: b.i("bed") as u8, crater: b.i("crater") as u8, cliff: b.i("cliff") as u8, weight: b.n("weight"), at: std::array::from_fn(|i| at[i].is().then(|| [at[i].arr()[0].num(), at[i].arr()[1].num()])), density: b.n("density"),
            trees: pairs("trees"), plants: b.get("plants").arr().iter().map(|p| { let p = p.arr(); Plant { id: p[0].int() as u8, p: p[1].num(), grass: p[2].is() } }).collect(), plant_max: b.n("plantMax") }
    }
}
const STEEPS: usize = 2048;
impl Modern {
    /// The biome of a column. Of those that list this kind of place, those whose ranges fit it share the land: it is cut into bent cells, each cell ranks all biomes at
    /// random (by weight), and a column takes the best ranked that fits. None fits: the nearest in its numbers.
    fn choose(&self, cls: usize, p: &mut [f64; 6], ci: i32, cj: i32, n: Noise) -> u8 {
        let mut l = &self.by_class[cls]; if l.is_empty() { l = &self.by_class[Cls::Lowland as usize]; } let (mut best, mut br) = (None, f64::NEG_INFINITY);
        for &i in l { let b = &self.biomes[i as usize]; if b.at.iter().zip(p.iter()).any(|(r, v)| r.is_some_and(|r| *v < r[0] || *v > r[1])) { continue; } let r = (n.hash(ci * 977 + i as i32 * 31, cj * 613 - i as i32 * 17) + 1e-9).ln() / b.weight; if best.is_none() || r > br { br = r; best = Some(i as u8); } }
        if let Some(b) = best { return b; } let (mut near, mut bd) = (l[0] as u8, f64::INFINITY);
        for &i in l { let mut d = 0.0; for (k, r) in self.biomes[i as usize].at.iter().enumerate() { let Some(r) = r else { continue }; let g = if p[k] < r[0] { r[0] - p[k] } else if p[k] > r[1] { p[k] - r[1] } else { 0.0 }; let g = if k == 5 { g * (1.0 / 60.0) } else { g }; d += g * g; } if d < bd { bd = d; near = i as u8; } } near
    }
    /// height of the land (before rivers) on a lattice of 8 blocks: what steepness is measured on
    #[inline] fn lat(&mut self, i: i32, j: i32) -> f64 { let k = (i.wrapping_mul(83492791) ^ j.wrapping_mul(2971215073u32 as i32)) as usize & 16383; let e = self.lat[k]; if e.0 == i && e.1 == j { return e.2 as f64; } let h = self.relief.land(i as f64 * 8.0, j as f64 * 8.0).h as f32; self.lat[k] = (i, j, h); h as f64 }
    /// of a column: (the land's height at a broader scale, how steep it is, how steep the land around it is), the last two in blocks per block.
    /// What they follow from is the same for all 64 columns of a lattice cell, so it is kept: the mean height, and the slopes at the corners of this cell and of those 16 blocks away
    fn steepness(&mut self, x: i32, z: i32) -> (f64, f64, f64) {
        let (i, j) = (x.div_euclid(8), z.div_euclid(8)); let k = (i.wrapping_mul(83492791) ^ j.wrapping_mul(2971215073u32 as i32)) as usize & (STEEPS - 1);
        if self.steeps[k].0 != i || self.steeps[k].1 != j {
            let mut t = 0.0; for b in -1..=2 { for a in -1..=2 { t += self.lat(i + a, j + b); } } let mut s = [[0.0; 4]; 5];
            for (n, (a, b)) in [(0, 0), (2, 0), (-2, 0), (0, 2), (0, -2)].into_iter().enumerate() { for q in 0..4 { let (i, j) = (i + a + (q & 1), j + b + (q >> 1)); s[n][q as usize] = ((self.lat(i + 1, j) - self.lat(i - 1, j)).abs() + (self.lat(i, j + 1) - self.lat(i, j - 1)).abs()) / 16.0; } }
            self.steeps[k] = (i, j, t / 16.0, s);
        }
        let e = &self.steeps[k]; let (u, v) = (x.rem_euclid(8) as f64 / 8.0, z.rem_euclid(8) as f64 / 8.0); let at = |s: &[f64; 4]| (s[0] * (1.0 - u) + s[1] * u) * (1.0 - v) + (s[2] * (1.0 - u) + s[3] * u) * v; let near = at(&e.3[0]);
        (e.2, near, (near * 2.0 + at(&e.3[1]) + at(&e.3[2]) + at(&e.3[3]) + at(&e.3[4])) / 6.0)
    }
}
