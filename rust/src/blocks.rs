//! What the mesher and the light need to know about blocks. The rules are JavaScript's (shared/registry, shared/world/shapes): plain tables come once, what follows from a
//! block's boxes (faces, what they cover, room for liquid) is asked for per (block, state) when it is first met.
pub const OPAQUE: u8 = 64;
pub const SOLID: u8 = 1; pub const CLEAR: u8 = 2; pub const CUTOUT: u8 = 4;
pub struct Face { pub f: u8, pub edge: bool, pub tile: u16, pub b: [f64; 6], pub rect: [f64; 4] }
/// light: faces light cannot cross; cover: what a neighbour sees at each face; cap, area: room for liquid (LIQ_FULL units, free area of 8 slices)
pub struct Shape { pub light: u8, pub cap: i32, area: [f64; 8], total: f64, pub cover: [Vec<[f64; 4]>; 6], pub faces: Vec<Face> }
impl Shape {
    /// how high `amount` of a liquid stands in this cell
    pub fn height(&self, amount: i32) -> f64 { let mut rest = (amount as f64 / 240.0 * 8.0).min(self.total); let mut h = 0.0; for k in 0..8 { if rest <= 1e-9 { break; } let a = self.area[k]; if a < 1e-6 { continue; } if rest >= a { rest -= a; h = (k as f64 + 1.0) / 8.0; } else { h = k as f64 / 8.0 + rest / a / 8.0; rest = 0.0; } } h }
}
#[link(wasm_import_module = "env")]
extern "C" { fn shape(id: i32, st: i32, above: i32) -> *mut f64; }

pub struct Blocks { pub tile: Vec<u16>, pub render: [u8; 256], pub fluid: [bool; 256], pub cross: [bool; 256], pub opacity: [u8; 256], pub emit: [u16; 256], pub liquid_opacity: [u8; 8], pub liquid_tile: [u16; 8], pub water: u16, pub falling: u16, pub kind: [u8; 256], pub thin: [bool; 256], shapes: Vec<Option<&'static Shape>> }
impl Blocks {
    /// a: the tables one after the other (client/render/workers/native.js `tables`)
    pub fn read(a: &[f64]) -> Blocks {
        let t = |k: usize| -> [f64; 256] { std::array::from_fn(|i| a[1536 + k * 256 + i]) }; let r = &a[1536 + 5 * 256..];
        Blocks { tile: a[..1536].iter().map(|&x| x as u16).collect(), render: t(0).map(|x| x as u8), fluid: t(1).map(|x| x == 1.0), cross: t(1).map(|x| x == 2.0), opacity: t(2).map(|x| x as u8), emit: t(3).map(|x| x as u16), kind: [0; 256], thin: [false; 256], liquid_opacity: std::array::from_fn(|i| r[i] as u8), liquid_tile: std::array::from_fn(|i| r[8 + i] as u16), water: r[16] as u16, falling: r[17] as u16, shapes: vec![None; 1 << 17] }
    }
    #[inline] pub fn shape(&mut self, id: u8, st: u8, above: bool) -> &'static Shape { let k = (id as usize) << 9 | (st as usize) << 1 | (above && self.fluid[id as usize]) as usize; if let Some(s) = self.shapes[k] { return s; } let s = load(id, st, above); self.shapes[k] = Some(s); s }
    /// which blocks are posts, less than half a block wide both ways (bamboo): asked for once, when `kind` is there
    pub fn find_thin(&mut self) {
        for id in 1..256usize { if self.kind[id] == 0 || self.cross[id] || self.fluid[id] || self.opacity[id] >= 15 { continue; } let s = self.shape(id as u8, 0, false); if s.faces.is_empty() { continue; }
            self.thin[id] = [0, 2].iter().all(|&k| { let lo = s.faces.iter().fold(1.0f64, |a, f| a.min(f.b[k])); let hi = s.faces.iter().fold(0.0f64, |a, f| a.max(f.b[k + 3])); hi - lo < 0.5 }); }
    }
    #[inline] pub fn mask(&mut self, id: u8, st: u8, above: bool) -> u8 { if self.opacity[id as usize] >= 15 { return OPAQUE | 63; } self.shape(id, st, above).light }
}
fn load(id: u8, st: u8, above: bool) -> &'static Shape {
    let v = unsafe { let p = shape(id as i32, st as i32, above as i32); let n = *p as usize; let v = std::slice::from_raw_parts(p, n).to_vec(); crate::free(p as *mut u8, n * 8); v };
    let area: [f64; 8] = std::array::from_fn(|i| v[3 + i]); let mut i = 11; let mut cover: [Vec<[f64; 4]>; 6] = Default::default(); for c in &mut cover { let n = v[i] as usize; i += 1; for _ in 0..n { c.push([v[i], v[i + 1], v[i + 2], v[i + 3]]); i += 4; } }
    let n = v[i] as usize; i += 1; let faces = (0..n).map(|k| { let q = &v[i + k * 13..]; Face { f: q[0] as u8, edge: q[1] != 0.0, tile: q[2] as u16, b: std::array::from_fn(|j| q[3 + j]), rect: std::array::from_fn(|j| q[9 + j]) } }).collect(); let mut total = 0.0; for a in area { total += a; }
    Box::leak(Box::new(Shape { light: v[1] as u8, cap: v[2] as i32, area, total, cover, faces }))
}
const EPS: f64 = 1e-6;
/// is a rectangle covered by the others together? (exact: every piece between their edges is tested)
pub fn covered(r: &[f64; 4], l: &[[f64; 4]]) -> bool {
    if l.is_empty() { return false; } if l.iter().any(|o| r[0] >= o[0] - EPS && r[1] >= o[1] - EPS && r[2] <= o[2] + EPS && r[3] <= o[3] + EPS) { return true; } if l.len() == 1 { return false; }
    let (mut us, mut vs) = (vec![r[0], r[2]], vec![r[1], r[3]]); for o in l { for k in [0, 2] { if o[k] > r[0] && o[k] < r[2] { us.push(o[k]); } } for k in [1, 3] { if o[k] > r[1] && o[k] < r[3] { vs.push(o[k]); } } } us.sort_by(f64::total_cmp); vs.sort_by(f64::total_cmp);
    us.windows(2).all(|u| vs.windows(2).all(|v| { if u[1] - u[0] < EPS || v[1] - v[0] < EPS { return true; } let (cu, cv) = ((u[0] + u[1]) / 2.0, (v[0] + v[1]) / 2.0); l.iter().any(|o| cu > o[0] && cu < o[2] && cv > o[1] && cv < o[3]) }))
}
