//! The shape of the land: one height per column. What it does and why is told in ARCHITECTURE.md §7d; the numbers are in worldgen.json (relief).
//! Everything here follows from the seed and the place alone, never from what was asked before: all threads and both sides must agree.
use crate::js::*; use crate::json::J; use crate::noise::{Corners, Noise}; 

pub struct Terrace { pub step: f64, pub flat: f64, pub scale: f64, pub strength: f64 }
pub struct Shadow { pub reach: Vec<f64>, pub dry: f64, pub wet: f64 }
pub struct RiverCfg { pub grid: i32, pub tile: i32, pub margin: i32, pub min: f64, pub high_rain: f64, pub escape: i32, pub pool: [f64; 3], pub narrowest: f64, pub widen: f64, pub widest: f64, pub incision: f64, pub levee: f64, pub meander: [f64; 4], pub slope: f64, pub fall: f64, pub valley: f64, pub wall: [f64; 2], pub depth: [f64; 2], pub off: bool }
pub struct Cfg {
    pub continent: f64, pub erosion: f64, pub weird: f64, pub climate: f64, pub variant: f64, pub coast: Vec<[f64; 2]>, pub mcoast: [f64; 2], pub mero: [f64; 2], pub peak: f64, pub range: f64, pub erode: f64,
    pub lake_cell: i32, pub lake_chance: f64, pub lake_radius: [f64; 2], pub pond_cell: i32, pub pond_chance: f64, pub pond_radius: [f64; 2], pub spot_cell: i32, pub spot_chance: f64, pub sky: bool, pub terrace: Option<Terrace>, pub shadow: Option<Shadow>, pub rivers: RiverCfg,
}
impl Cfg {
    pub fn read(r: &J) -> Cfg {
        let v = r.get("rivers"); let p = v.list("pool"); let m = v.list("meander"); let t = r.get("terrace"); let s = r.get("shadow");
        Cfg { continent: r.n("continent"), erosion: r.n("erosion"), weird: r.n("weird"), climate: r.n("climate"), variant: r.n("variant"), coast: r.get("coast").arr().iter().map(|a| [a.arr()[0].num(), a.arr()[1].num()]).collect(), mcoast: r.pair("mountainCoast"), mero: r.pair("mountainErosion"), peak: r.n("peak"), range: r.n("range"), erode: r.n("erode"),
            lake_cell: r.i("lakeCell"), lake_chance: r.n("lakeChance"), lake_radius: r.pair("lakeRadius"), pond_cell: r.i("pondCell"), pond_chance: r.n("pondChance"), pond_radius: r.pair("pondRadius"), spot_cell: r.i("spotCell"), spot_chance: r.n("spotChance"), sky: r.get("sky").is(),
            terrace: t.is().then(|| Terrace { step: t.n("step"), flat: t.n("flat"), scale: t.n("scale"), strength: t.n("strength") }), shadow: s.is().then(|| Shadow { reach: s.list("reach"), dry: s.n("dry"), wet: s.n("wet") }),
            rivers: RiverCfg { grid: v.i("grid"), tile: v.i("tile"), margin: v.i("margin"), min: v.n("min"), high_rain: v.n("highRain"), escape: v.i("escape"), pool: [p[0], p[1], p[2]], narrowest: v.n("narrowest"), widen: v.n("widen"), widest: v.n("widest"), incision: v.n("incision"), levee: v.n("levee"), meander: [m[0], m[1], m[2], m[3]], slope: v.n("slope"), fall: v.n("fall"), valley: v.n("valley"), wall: v.pair("wall"), depth: v.pair("depth"), off: v.get("off").is() } }
    }
}

/// the slow maps at a point (0..1): continent, erosion, weirdness, temperature, humidity, sky islands, bridge height, variant
#[derive(Clone, Copy, Default)]
pub struct Fields { pub c: f64, pub e: f64, pub w: f64, pub t: f64, pub m: f64, pub isle: f64, pub bridge: f64, pub v: f64 }
#[derive(Clone, Copy, PartialEq, Eq, Default, Debug)]
pub enum Kind { #[default] None, Dome, Volcano, Caldera }
/// the land before rivers and lakes
#[derive(Clone, Copy, Default)]
pub struct Land { pub h: f64, pub mount: f64, pub slope: f64, pub plateau: f64, pub spot: Kind, pub spot_d: f64, pub crater: f64 }
/// a rare landform: a volcano, or a dome of rock
#[derive(Clone, Copy, Default)]
pub struct Spot { pub kind: Kind, pub x: i32, pub z: i32, pub r: f64, pub top: f64 }
#[derive(Clone, Copy, Default)]
pub struct Lake { x: i32, z: i32, r: f64, level: f64, depth: f64 }
/// a column with its water
#[derive(Clone, Copy, Default)]
pub struct Shaped { pub h: i32, pub water: i32, pub river: bool, pub top: f64, pub fall: f64, pub bank: bool, pub lake: bool, pub pond: bool, pub land: Land }

const SLOW: usize = 16384;
#[derive(Clone, Copy)]
struct Slow { i: i32, j: i32, v: [f32; 8] }
/// the 3 x 3 cells around the last one asked for, without the empty ones
struct Near<T> { i: i32, j: i32, n: usize, l: [T; 9] }
impl<T: Copy + Default> Near<T> { fn new() -> Self { Near { i: i32::MAX, j: 0, n: 0, l: [T::default(); 9] } } }

pub struct Relief {
    pub no: Noise, pub cfg: Cfg, pub sea: f64, pub h: i32, slow: Vec<Slow>, memo: Box<Memo>, lm: Box<LandMemo>, spots: Map<(i32, i32), Option<Spot>>, rims: Map<(i32, i32), i32>, lakes: Map<(i32, i32), Option<Lake>>, ponds: Map<(i32, i32), Option<Lake>>,
    nspot: Near<Spot>, nlake: Near<Lake>, npond: Near<Lake>, pub riv: crate::rivers::Rivers,
}

/// value noise clusters around .5: spread it so that all of 0..1 is used
#[inline(always)]
fn spread(v: f64, k: f64) -> f64 { ((v - 0.5) * k + 0.5).min(1.0).max(0.0) }
#[inline(always)]
pub fn cell(x: f64, c: i32) -> i32 { (x / c as f64).floor() as i32 }

/// what the noises of `land` remember: hills, the bends and octaves of mountains, the points that gullies run from (a cell of each size), terraces, dunes...
#[derive(Default)]
struct LandMemo { hills: [Corners; 4], small: Corners, bend: [Corners; 2], ridge: [Corners; 6], gully: [Gully; 2], beds: [Corners; 2], table: [Corners; 2], dune: [Corners; 3] }
struct Gully { i: i32, j: i32, p: [[f64; 2]; 9] }
impl Default for Gully { fn default() -> Self { Gully { i: i32::MAX, j: 0, p: [[0.0; 2]; 9] } } }

// ---- the slow maps, worked out on a grid of 16 blocks
/// what the noises of the slow maps remember. One set for the place itself and for each place that its rain shadow looks at
#[derive(Default)]
struct Memo { place: [Bent; 5], weird: [Corners; 3], variant: [Corners; 3], temp: [Corners; 4], wet: [Corners; 4] }
#[derive(Default)]
struct Bent { x: [Corners; 3], z: [Corners; 3], xs: Corners, zs: Corners, cont: [Corners; 5], eros: [Corners; 4] }
/// bent coordinates: coasts and ranges curve
#[inline]
fn bend(n: Noise, r: &Cfg, m: &mut Bent, x0: f64, z0: f64) -> (f64, f64) {
    let s = r.continent; let k = s * 0.45; (x0 + (n.fbm_near(&mut m.x, x0 / k + 7.1, z0 / k) - 0.5) * s * 0.5 + (n.near(&mut m.xs, x0 / 260.0 - 3.0, z0 / 260.0 + 8.0) - 0.5) * 90.0, z0 + (n.fbm_near(&mut m.z, x0 / k - 90.0, z0 / k + 33.0) - 0.5) * s * 0.5 + (n.near(&mut m.zs, x0 / 260.0 + 61.0, z0 / 260.0) - 0.5) * 90.0)
}
#[inline]
fn cont(n: Noise, r: &Cfg, m: &mut Bent, x: f64, z: f64) -> f64 { let s = r.continent; spread(n.fbm_near(&mut m.cont, x / s + 3.3, z / s - 5.5), 2.1) }
#[inline]
fn eros(n: Noise, r: &Cfg, m: &mut Bent, x: f64, z: f64) -> f64 { let s = r.erosion; spread(n.fbm_near(&mut m.eros, x / s + 60.0, z / s + 11.0), 2.2) }
/// `ranges` somewhere: most places are not, which the erosion alone tells mostly
fn ranges_at(n: Noise, r: &Cfg, m: &mut Bent, x0: f64, z0: f64) -> f64 { let (x, z) = bend(n, r, m, x0, z0); let e = eros(n, r, m, x, z); if e >= r.mero[1] { 0.0 } else { ranges(r, cont(n, r, m, x, z), e) } }
/// how much a place is in high mountain ranges, 0..1
fn ranges(r: &Cfg, c: f64, e: f64) -> f64 { (1.0 - step(r.mero[0], r.mero[1], e)) * step(r.mcoast[0], r.mcoast[1], c) }
fn slow_map(n: Noise, r: &Cfg, m: &mut Memo, i: i32, j: i32) -> [f32; 8] {
    let (x0, z0) = (i as f64 * 16.0, j as f64 * 16.0); let mut v = [0f32; 8]; let p = &mut m.place[0]; let (x, z) = bend(n, r, p, x0, z0); let (c, e) = (cont(n, r, p, x, z), eros(n, r, p, x, z)); v[0] = c as f32; v[1] = e as f32; let k = r.climate * 0.8;
    v[2] = spread(n.fbm_near(&mut m.weird, x / r.weird - 31.0, z / r.weird + 70.0), 2.2) as f32; v[3] = spread(n.fbm_near(&mut m.temp, x0 / r.climate + 101.0, z0 / r.climate - 47.0), 2.3) as f32; v[7] = spread(n.fbm_near(&mut m.variant, x0 / r.variant + 77.0, z0 / r.variant - 140.0), 2.4) as f32;
    let mut w = spread(n.fbm_near(&mut m.wet, x0 / k - 233.0, z0 / k + 19.0), 2.3);
    // rain shadow: the wind comes from the west, rains out on the mountains, and the land east of them is dry
    if let Some(s) = &r.shadow {
        let here = ranges(r, v[0] as f64, v[1] as f64); let mut up = 0.0f64; for (q, &d) in s.reach.iter().enumerate() { let k = 1.0 - d / 1200.0; if k <= up { continue; } up = up.max(ranges_at(n, r, &mut m.place[1 + q.min(3)], x0 - d, z0) * k); }
        w = (w - s.dry * (up - here).max(0.0) + s.wet * here).min(1.0).max(0.0);
    }
    v[4] = w as f32; if r.sky { v[5] = step(0.7, 0.8, n.at(x0 / 760.0 + 19.0, z0 / 760.0 - 44.0)) as f32; v[6] = (116.0 + n.at(x0 / 330.0 - 8.0, z0 / 330.0 + 3.0) * 46.0) as f32; } v
}

impl Relief {
    pub fn new(no: Noise, cfg: Cfg, sea: i32, h: i32) -> Relief {
        let riv = crate::rivers::Rivers::new(&cfg.rivers);
        Relief { no, cfg, sea: sea as f64, h, slow: vec![Slow { i: i32::MAX, j: 0, v: [0.0; 8] }; SLOW], memo: Default::default(), lm: Default::default(), spots: Map::default(), rims: Map::default(), lakes: Map::default(), ponds: Map::default(), nspot: Near::new(), nlake: Near::new(), npond: Near::new(), riv }
    }
    #[inline]
    fn slow_at(&mut self, i: i32, j: i32) -> [f32; 8] {
        let k = (i.wrapping_mul(73856093) ^ j.wrapping_mul(19349663)) as usize & (SLOW - 1); let s = &self.slow[k]; if s.i == i && s.j == j { return s.v; }
        let v = slow_map(self.no, &self.cfg, &mut self.memo, i, j); self.slow[k] = Slow { i, j, v }; v
    }
    /// the slow maps at a point: worked out on a 16-block grid and blended
    pub fn fields(&mut self, x: f64, z: f64) -> Fields {
        let (tx, tz) = (x / 16.0, z / 16.0); let (i, j) = (tx.floor(), tz.floor()); let (fx, fz) = (tx - i, tz - j); let (i, j) = (i as i32, j as i32);
        let (a, b, c, d) = (self.slow_at(i, j), self.slow_at(i + 1, j), self.slow_at(i, j + 1), self.slow_at(i + 1, j + 1)); let (w0, w1, w2, w3) = ((1.0 - fx) * (1.0 - fz), fx * (1.0 - fz), (1.0 - fx) * fz, fx * fz);
        let ch = |n: usize| a[n] as f64 * w0 + b[n] as f64 * w1 + c[n] as f64 * w2 + d[n] as f64 * w3;
        Fields { c: ch(0), e: ch(1), w: ch(2), t: ch(3), m: ch(4), isle: ch(5), bridge: ch(6), v: ch(7) }
    }
    /// height above the sea for a continentalness
    fn coast(&self, v: f64) -> f64 { let s = &self.cfg.coast; for i in 1..s.len() { if v < s[i][0] { let (a, b) = (s[i - 1], s[i]); let t = (v - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t; } } s[s.len() - 1][1] }
    /// ridged multifractal whose octaves are damped where it is steep already: (height, slope x, slope z)
    fn mountains(&mut self, x: f64, z: f64) -> (f64, f64, f64) {
        let (n, r, m) = (self.no, &self.cfg, &mut self.lm); let wx = x + (n.near(&mut m.bend[0], x / 170.0 + 5.0, z / 170.0) - 0.5) * 70.0; let wz = z + (n.near(&mut m.bend[1], x / 170.0, z / 170.0 + 50.0) - 0.5) * 70.0;
        let (mut h, mut a, mut f, mut gx, mut gz, mut w) = (0.0, 0.5, 1.0 / r.range, 0.0, 0.0, 1.0);
        for (k, c) in m.ridge.iter_mut().enumerate() {
            let k = k as f64; let (v, d0, d1) = n.near_slope(c, wx * f + k * 17.3, wz * f - k * 9.1); let q = 2.0 * v - 1.0; let aq = (q * q + 0.004).sqrt(); let r1 = 1.06 - aq;   /* soft |.|: the crest is a hair round, so the slope has no jump there */
            let dr0 = -2.0 * q / aq * d0 * f; let dr1 = -2.0 * q / aq * d1 * f; let v = r1 * r1 * w; let damp = 1.0 / (1.0 + (gx * gx + gz * gz) * r.range * r.range * r.erode);
            h += a * v * damp; gx += a * 2.0 * r1 * dr0 * w * damp; gz += a * 2.0 * r1 * dr1 * w * damp; w = (r1 * 1.8).min(1.0); a *= 0.5; f *= 2.05;
        }
        (h, gx, gz)
    }
    /// stripes that run down the slope, -1..1 (k: which of the two sizes)
    fn gullies(&mut self, k: usize, x: f64, z: f64, gx: f64, gz: f64, cell: f64) -> f64 {
        let g = hypot(gx, gz); if g < 1e-6 { return 0.0; } let (px, pz) = (-gz / g, gx / g); let (ci, cj) = ((x / cell).floor() as i32, (z / cell).floor() as i32); let (mut s, mut ws) = (0.0, 0.0f64); let n = self.no; let m = &mut self.lm.gully[k];
        if m.i != ci || m.j != cj { m.i = ci; m.j = cj; let mut q = 0; for j in cj - 1..=cj + 1 { for i in ci - 1..=ci + 1 { m.p[q] = [(i as f64 + n.hash(i * 7 + 3, j * 13 - 5)) * cell, (j as f64 + n.hash(i * 11 - 9, j * 5 + 1)) * cell]; q += 1; } } }
        for [ox, oz] in m.p { let (dx, dz) = (x - ox, z - oz); let d2 = (dx * dx + dz * dz) / (cell * cell); if d2 >= 1.0 { continue; } let q = 1.0 - d2; let w = q * q * q; s += w * ((dx * px + dz * pz) / cell * 6.2832 * 1.6).cos(); ws += w; }
        s / ws.max(0.35)
    }
    fn spot(&mut self, i: i32, j: i32) -> Option<Spot> {
        if let Some(s) = self.spots.get(&(i, j)) { return *s; } if self.spots.len() > 2000 { self.spots.clear(); } let (n, sc) = (self.no, self.cfg.spot_cell as f64); let mut s = None;
        if n.hash(i * 13 + 5, j * 29 - 11) < self.cfg.spot_chance {
            let x = ((i as f64 + 0.25 + 0.5 * n.hash(i * 7 - 3, j + 17)) * sc).floor(); let z = ((j as f64 + 0.25 + 0.5 * n.hash(i + 23, j * 7 - 1)) * sc).floor(); let f = self.fields(x, z); let (xi, zi) = (x as i32, z as i32);
            if f.c > self.cfg.mcoast[0] {
                let flat = f.e > 0.5 && f.m < 0.35 && f.t > 0.55; let k = n.hash(i - 41, j + 63);
                if flat && k < 0.5 { s = Some(Spot { kind: Kind::Dome, x: xi, z: zi, r: 34.0 + n.hash(i, j * 3) * 30.0, top: 38.0 + n.hash(i * 3, j) * 30.0 }); }
                else if k < 0.9 || !flat { s = Some(Spot { kind: if n.hash(i * 5 + 2, j - 9) < 0.3 { Kind::Caldera } else { Kind::Volcano }, x: xi, z: zi, r: 110.0 + n.hash(i + 1, j - 1) * 90.0, top: 70.0 + n.hash(i - 2, j + 2) * 70.0 }); }
            }
        }
        self.spots.insert((i, j), s); s
    }
    /// the landform that owns a point and how far it is from its middle, in radii
    fn spot_at(&mut self, x: f64, z: f64) -> Option<(Spot, f64)> {
        let (i, j) = (cell(x, self.cfg.spot_cell), cell(z, self.cfg.spot_cell));
        if self.nspot.i != i || self.nspot.j != j { let mut n = 0; for b in j - 1..=j + 1 { for a in i - 1..=i + 1 { if let Some(s) = self.spot(a, b) { self.nspot.l[n] = s; n += 1; } } } self.nspot.n = n; self.nspot.i = i; self.nspot.j = j; }
        for s in &self.nspot.l[..self.nspot.n] { let d = hypot(x - s.x as f64, z - s.z as f64) / s.r; if d < 2.2 { return Some((*s, d)); } } None
    }
    /// the land before rivers and lakes
    pub fn land(&mut self, x: f64, z: f64) -> Land {
        let f = self.fields(x, z); let n = self.no; let (c, e, sea) = (f.c, f.e, self.sea); let mut b = Land { spot_d: 9.0, ..Default::default() }; let mut h = sea + self.coast(c); let inland = step(self.cfg.mcoast[0], self.cfg.mcoast[1], c);
        // hills: low where erosion is high
        let hills = 1.0 - step(0.35, 0.8, e); h += (n.fbm_near(&mut self.lm.hills, x / 160.0, z / 160.0) - 0.5) * (6.0 + 34.0 * hills) + (n.near(&mut self.lm.small, x / 37.0, z / 37.0) - 0.5) * (2.0 + 5.0 * hills);
        // mountains where erosion is low, only inland
        let mt = (1.0 - step(self.cfg.mero[0], self.cfg.mero[1], e)) * inland; b.mount = mt;
        if mt > 0.0 {
            let (m, g0, g1) = self.mountains(x, z); let amp = self.cfg.peak * mt; let (gx, gz) = (g0 * amp, g1 * amp); let g = hypot(gx, gz); b.slope = g;
            let k = (g * 1.3).min(1.0) * mt; let q1 = self.gullies(0, x, z, gx, gz, 46.0); h += 6.0 + m.powf(1.3) * amp - k * (q1 + 1.0) * 5.0; h -= k * (self.gullies(1, x, z, gx - k * 3.0 * q1, gz, 19.0) + 1.0) * 2.2;   // gullies, strongest on middling slopes; the finer ones follow the slope the first ones make
            // cliffs: in some ranges the rock lies in beds, and the slope breaks into steps with them
            if let Some(t) = &self.cfg.terrace { if h > sea + 24.0 {
                let tm = step(0.45, 0.62, n.near(&mut self.lm.beds[0], x / t.scale - 71.0, z / t.scale + 23.0)) * mt * t.strength * step(sea + 24.0, sea + 44.0, h);
                if tm > 0.0 { let s = t.step; let tilt = (n.near(&mut self.lm.beds[1], x / 400.0 + 5.0, z / 400.0 - 9.0) - 0.5) * 14.0; let v = (h + tilt) / s; let i = v.floor(); let f = v - i; let g = if f < t.flat { f * 0.22 / t.flat } else { 0.22 + (f - t.flat) / (1.0 - t.flat) * 0.78 }; h += ((i + g) * s - tilt - h) * tm; }
            } }
        }
        // plateaus: tablelands with cliff edges
        let pl = step(0.66, 0.72, f.w) * inland * (1.0 - mt) * (1.0 - step(0.55, 0.75, e)); b.plateau = pl;
        if pl > 0.0 { let top = sea + 40.0 + (n.near(&mut self.lm.table[0], x / 90.0, z / 90.0) - 0.5) * 8.0 + step(0.6, 0.64, n.near(&mut self.lm.table[1], x / 70.0 + 12.0, z / 70.0)) * 18.0; h += (top - h).max(0.0) * pl; }
        // dunes: long swells where it is hot, dry and low
        let dune = step(0.72, 0.82, f.t) * (1.0 - step(0.14, 0.26, f.m)) * (1.0 - mt) * (1.0 - pl) * step(0.47, 0.52, c);
        if dune > 0.0 { let q = n.near(&mut self.lm.dune[0], x / 60.0 + z / 140.0, z / 60.0 - x / 300.0) * 0.7 + n.near(&mut self.lm.dune[1], x / 23.0, z / 31.0) * 0.3; let ridge = q - (q * 3.0).floor() / 3.0; h += dune * (ridge * 3.0 * 9.0 + (n.near(&mut self.lm.dune[2], x / 200.0, z / 200.0) - 0.5) * 6.0); }
        if let Some((s, d)) = self.spot_at(x, z) {
            let base = h; b.spot = s.kind; b.spot_d = d;
            if s.kind == Kind::Dome { if d < 1.0 { let u = (1.0 - d * d).sqrt(); h = h.max(base + s.top * u.powf(0.55) + (n.at(x / 9.0, z / 9.0) - 0.5) * 4.0 * u); } }
            else if d < 1.6 {
                let cone = if d < 1.0 { (1.0 - d).powf(1.25) } else { 0.0 }; let apron = (1.0 - step(0.8, 1.6, d)) * 4.0; let rim = s.top * (1.0f64 - 0.22).powf(1.25); let cr = 0.2; let mut v = base + s.top * cone + apron + (n.at(x / 13.0, z / 13.0) - 0.5) * 5.0 * cone;
                if d < cr { let floor = base + rim - if s.kind == Kind::Caldera { 26.0 } else { 14.0 }; v = v.min(floor + (base + rim - floor) * (d / cr).powf(3.0)); b.crater = 1.0 - d / cr; } else if d < 0.26 { v = v.max(base + rim); }   // the rim holds whatever is inside
                h = h.max(v);
            }
        }
        if h > 200.0 { h = 200.0 + 40.0 * (1.0 - ((200.0 - h) / 60.0).exp()); }   // summits eased in below the top of the world
        b.h = h; b
    }
    fn lake(&mut self, i: i32, j: i32) -> Option<Lake> {
        if let Some(l) = self.lakes.get(&(i, j)) { return *l; } if self.lakes.len() > 4000 { self.lakes.clear(); } let n = self.no; let mut l = None;
        if n.hash(i * 31 + 7, j * 17 - 3) < self.cfg.lake_chance {
            let lc = self.cfg.lake_cell as f64; let x = ((i as f64 + 0.3 + 0.4 * n.hash(i * 3 + 1, j - 5)) * lc).floor(); let z = ((j as f64 + 0.3 + 0.4 * n.hash(i - 7, j * 3 + 2)) * lc).floor(); let [r0, r1] = self.cfg.lake_radius; let r = r0 + n.hash(i + 9, j * 5) * (r1 - r0);
            let b = self.land(x, z); let c = b.h; let (mut lo, mut hi) = (c, c); let ok = b.mount < 0.35 && b.plateau < 0.2 && c > self.sea + 6.0 && c < self.sea + 100.0;
            if ok { for a in 0..12 { let a = a as f64; let q = self.land(x + round((a * 0.5236).cos() * r * 1.2), z + round((a * 0.5236).sin() * r * 1.2)).h; lo = lo.min(q); hi = hi.max(q); if hi - lo >= 16.0 { break; } }
                if hi - lo < 16.0 && !self.river_near(x, z, r + 30.0) { l = Some(Lake { x: x as i32, z: z as i32, r, level: lo.floor() - 1.0, depth: 3.0 + n.hash(i * 5, j + 3) * 6.0 }); } }
        }
        self.lakes.insert((i, j), l); l
    }
    /// the lake that owns a column and how far it is from its middle (< 1 inside)
    fn lake_at(&mut self, x: f64, z: f64) -> Option<(Lake, f64)> {
        let (i, j) = (cell(x, self.cfg.lake_cell), cell(z, self.cfg.lake_cell));
        if self.nlake.i != i || self.nlake.j != j { let mut n = 0; for b in j - 1..=j + 1 { for a in i - 1..=i + 1 { if let Some(s) = self.lake(a, b) { self.nlake.l[n] = s; n += 1; } } } self.nlake.n = n; self.nlake.i = i; self.nlake.j = j; }
        for l in &self.nlake.l[..self.nlake.n] {
            let (lx, lz) = (l.x as f64, l.z as f64); let far = l.r * 1.32 * 1.36; if (x - lx).abs() > far || (z - lz).abs() > far { continue; }   /* wob is at most 1.31 */
            let ang = (z - lz).atan2(x - lx); let wob = 1.0 + (self.no.at(ang * 1.3 + lx * 0.01, lz * 0.01) - 0.5) * 0.5 + (self.no.at(x / 9.0, z / 9.0) - 0.5) * 0.12; let d = hypot(x - lx, z - lz) / (l.r * wob); if d < 1.35 { return Some((*l, d)); }
        }
        None
    }
    fn pond(&mut self, i: i32, j: i32) -> Option<Lake> {
        if let Some(l) = self.ponds.get(&(i, j)) { return *l; } if self.ponds.len() > 20000 { self.ponds.clear(); } let n = self.no; let mut p = None; let pc = self.cfg.pond_cell as f64;
        let x = ((i as f64 + 0.2 + 0.6 * n.hash(i * 3 - 7, j + 41)) * pc).floor(); let z = ((j as f64 + 0.2 + 0.6 * n.hash(i + 13, j * 3 - 2)) * pc).floor(); let f = self.fields(x, z);
        let wet = step(0.55, 0.75, f.m) * step(0.3, 0.5, f.t) + step(0.45, 0.6, f.m) * step(0.12, 0.3, f.t) * 0.6;   // cold wet land has bogs too
        if n.hash(i * 17 + 3, j * 23 - 9) < wet * self.cfg.pond_chance {
            let [r0, r1] = self.cfg.pond_radius; let r = r0 + n.hash(i + 5, j * 7) * (r1 - r0); let b = self.land(x, z); let c = b.h; let (mut lo, mut hi) = (c, c); let ok = b.mount < 0.1 && b.plateau < 0.1 && b.spot == Kind::None && c > self.sea + 1.0 && c < self.sea + 14.0;
            if ok { for a in 0..8 { let a = a as f64; let q = self.land(x + round((a * 0.785).cos() * r * 1.3), z + round((a * 0.785).sin() * r * 1.3)).h; lo = lo.min(q); hi = hi.max(q); if hi - lo >= 4.0 { break; } }
                if hi - lo < 4.0 && !self.river_near(x, z, r + 8.0) { p = Some(Lake { x: x as i32, z: z as i32, r, level: lo.floor(), depth: 1.0 + n.hash(i * 9, j + 1) * 2.0 }); } }
        }
        self.ponds.insert((i, j), p); p
    }
    fn pond_at(&mut self, x: f64, z: f64) -> Option<(Lake, f64)> {
        let (i, j) = (cell(x, self.cfg.pond_cell), cell(z, self.cfg.pond_cell));
        if self.npond.i != i || self.npond.j != j { let mut n = 0; for b in j - 1..=j + 1 { for a in i - 1..=i + 1 { if let Some(s) = self.pond(a, b) { self.npond.l[n] = s; n += 1; } } } self.npond.n = n; self.npond.i = i; self.npond.j = j; }
        for p in &self.npond.l[..self.npond.n] {
            let (px, pz) = (p.x as f64, p.z as f64); let far = p.r * 1.26 * 1.41; if (x - px).abs() > far || (z - pz).abs() > far { continue; }
            let d = hypot(x - px, z - pz) / (p.r * (1.0 + (self.no.at(x / 6.0 + px, z / 6.0) - 0.5) * 0.5)); if d < 1.4 { return Some((*p, d)); }
        }
        None
    }
    /// the finished height of a column and its water. Levels: the sea's for the sea and the mouths of rivers, a river's own, a lake's own inside its bowl
    pub fn column(&mut self, xi: i32, zi: i32) -> Shaped {
        let (x, z) = (xi as f64, zi as f64); let land = self.land(x, z); let mut h = land.h; let mut o = Shaped { land, ..Default::default() }; let sea = self.sea;
        let lake = self.lake_at(x, z);
        // a river: its valley walls slope down to the banks, the banks hold the water, the channel is a trough under its surface. In the sea or a lake the river is that water
        if h >= sea && lake.is_none() { if let Some(q) = self.river(xi, zi) {
            let (top, d, w) = (q.top, q.d, q.w); let rim = top.ceil(); let high = top > sea + 0.35; let c = &self.cfg.rivers;
            if d >= w { h = h.min(rim + (d - w) * q.wall); if high { h = h.max(rim - (d - w - 1.2).max(0.0) * c.levee); } if d < w + 2.5 && high && !q.pool { o.bank = true; } }
            else if high { let depth = c.depth[0] + w * c.depth[1] + if q.fall.is_some() { 2.0 } else { 0.0 }; h = h.min(rim - 1.0 - round(depth * (1.0 - (d / w) * (d / w))).max(1.0)); o.river = true; o.top = top; o.fall = q.fall.map_or(0.0, |f| f.top); }
            else { h = h.min(sea - 1.0 - (2.0 * (1.0 - (d / w) * (d / w))).floor()); o.river = true; }   // the mouth: one with the sea
        } }
        if let Some((l, d)) = lake { if d < 1.0 { h = h.min(l.level - l.depth * (1.0 - d * d)); o.lake = true; } else if h < l.level + 1.0 { h = l.level + 1.0; } }   // the bowl; the rim is never below the level + 1, so the lake is closed
        // a crater lake: the crater is closed by its rim, its water stands a few blocks under the rim's lowest point
        let mut crater = 0; if land.crater > 0.0 && land.spot == Kind::Caldera && lake.is_none() { if let Some((s, _)) = self.spot_at(x, z) { crater = self.rim(s); if h >= crater as f64 { crater = 0; } } }
        let pond = if lake.is_none() && crater == 0 && !o.river && h > sea { self.pond_at(x, z) } else { None };
        if let Some((p, d)) = pond { if d < 1.0 { h = h.min(p.level - p.depth * (1.0 - d * d) + 0.5); o.pond = true; } else if h < p.level + 1.0 { h = p.level + 1.0; } }
        o.h = (h.floor() as i32).min(self.h - 10).max(4); let hf = o.h as f64; let s = sea as i32;
        o.water = match (lake, pond) { (Some((l, _)), _) if o.lake && hf < l.level => l.level as i32, _ if crater != 0 && o.h < crater => crater, (_, Some((p, _))) if o.pond && hf < p.level => p.level as i32, _ if o.top != 0.0 => o.top.ceil() as i32 - 1, _ => if o.h < s { s } else { 0 } };
        if o.water != 0 && o.water != s && !o.lake { o.lake = !o.pond; }   // a crater lake counts as a lake
        o
    }
    /// the water level of a caldera: its rim's lowest point minus 3, the same for every column of it
    fn rim(&mut self, s: Spot) -> i32 { if let Some(&l) = self.rims.get(&(s.x, s.z)) { return l; } let mut lo = f64::INFINITY; for a in 0..16 { let a = a as f64; let d = 0.23 * s.r; lo = lo.min(self.land(s.x as f64 + round((a * 0.3927).cos() * d), s.z as f64 + round((a * 0.3927).sin() * d)).h); } let l = lo.floor() as i32 - 3; self.rims.insert((s.x, s.z), l); l }
    /// the rare landforms within r blocks of a point, nearest first
    pub fn spots_within(&mut self, x: f64, z: f64, r: f64) -> Vec<Spot> {
        let sc = self.cfg.spot_cell; let n = (r / sc as f64).ceil() as i32; let mut out = vec![]; for j in cell(z, sc) - n..=cell(z, sc) + n { for i in cell(x, sc) - n..=cell(x, sc) + n { if let Some(s) = self.spot(i, j) { if hypot(s.x as f64 - x, s.z as f64 - z) <= r { out.push(s); } } } }
        out.sort_by(|a, b| hypot(a.x as f64 - x, a.z as f64 - z).total_cmp(&hypot(b.x as f64 - x, b.z as f64 - z))); out
    }
}
