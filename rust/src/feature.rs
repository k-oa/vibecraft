//! Trees, plants, camps: JavaScript draws them (shared/worldgen/features.js), a variant is asked for the first time it is needed and kept.
use crate::js::Map; use std::cell::OnceCell; use std::rc::Rc;

/// what stands over one column of a feature: lowest and highest piece above its foot, the block on top and the lowest one
#[derive(Clone, Copy, Default)]
pub struct Stem { pub any: bool, pub lo: i16, pub hi: i16, pub top: u8, pub low: u8 }
pub struct Var { pub radius: i32, pub top: i32, pub low: i32, pub down: bool, pub pillar: bool, pub list: Vec<[i32; 4]>, cols: Vec<Stem>, cells: OnceCell<Vec<u32>>, trunk: OnceCell<Option<([i32; 4], i32, u8)>>, stalks: OnceCell<Vec<(i32, i32, i32, u8)>> }
impl Var {
    pub fn stem(&self, dx: i32, dz: i32) -> Option<Stem> { let r = self.radius; if dx.abs() > r || dz.abs() > r { return None; } let s = self.cols[(dx + r + (dz + r) * (2 * r + 1)) as usize]; s.any.then_some(s) }
    pub fn stems(&self) -> impl Iterator<Item = (i32, i32, Stem)> + '_ { let (r, w) = (self.radius, 2 * self.radius + 1); self.cols.iter().enumerate().filter(|c| c.1.any).map(move |(i, s)| (i as i32 % w - r, i as i32 / w - r, *s)) }
    /// the trunk: the columns that stand on the ground as wood (hard), as a rectangle [x0, z0, x1, z1], how high the first of them goes up, its block. None: it has none, or is too odd for a rectangle
    pub fn trunk(&self, hard: impl Fn(u8) -> bool) -> Option<([i32; 4], i32, u8)> {
        if let Some(t) = self.trunk.get() { return *t; } let mut r = [99, 99, -99, -99]; let mut high = 0; let mut id = 0; let mut n = 0;
        for q in &self.list { if q[1] != 1 || !hard(q[3] as u8) { continue; } n += 1; r = [r[0].min(q[0]), r[1].min(q[2]), r[2].max(q[0]), r[3].max(q[2])]; let mut y = 1; while self.at(q[0], y + 1, q[2]).is_some_and(|v| v as u8 == q[3] as u8) { y += 1; } if y > high { high = y; id = q[3] as u8; } }
        // it ends where the crown begins: at the first height where leaves surround it on most sides
        if n > 0 { let around = [(r[0] - 1, r[1]), (r[2] + 1, r[1]), (r[0], r[1] - 1), (r[0], r[3] + 1)]; let mut y = 1; while y < high && around.iter().filter(|p| self.at(p.0, y + 1, p.1).is_some_and(|v| v as u8 != 0 && v as u8 != id)).count() < 2 { y += 1; } high = y; }
        let t = (n > 0 && r[2] - r[0] < 4 && r[3] - r[1] < 4 && high >= 2 && n * 2 >= (r[2] - r[0] + 1) * (r[3] - r[1] + 1)).then_some((r, high, id)); let _ = self.trunk.set(t); t
    }
    /// thin posts (bamboo) that stand on the ground: x, z, height and block of each, the highest first and only every other one. Far land has no thinner things than a block, and half of them a block wide cover as much as all of them do
    pub fn stalks(&self, thin: impl Fn(u8) -> bool) -> &[(i32, i32, i32, u8)] {
        self.stalks.get_or_init(|| { let mut l: Vec<_> = self.list.iter().filter(|q| q[1] == 1 && thin(q[3] as u8)).map(|q| { let mut y = 1; while self.at(q[0], y + 1, q[2]).is_some_and(|v| v as u8 == q[3] as u8) { y += 1; } (q[0], q[2], y, q[3] as u8) }).collect(); l.sort_by_key(|q| -q.2); l.into_iter().step_by(2).collect() })
    }
    /// the packed cell at a place from its foot (None: nothing of it there)
    pub fn at(&self, dx: i32, dy: i32, dz: i32) -> Option<u32> {
        let (r, w) = (self.radius, 2 * self.radius + 1); if dx.abs() > r || dz.abs() > r || dy < self.low || dy > self.top { return None; } let i = |x: i32, y: i32, z: i32| ((x + r) + ((z + r) + (y - self.low) * w) * w) as usize;
        let c = self.cells.get_or_init(|| { let mut c = vec![u32::MAX; (w * w * (self.top - self.low + 1)) as usize]; for q in &self.list { c[i(q[0], q[1], q[2])] = q[3] as u32; } c }); let v = c[i(dx, dy, dz)]; (v != u32::MAX).then_some(v)
    }
}
/// one of them standing somewhere (h: the ground, or the ceiling it hangs from)
#[derive(Clone)]
pub struct Thing { pub x: i32, pub z: i32, pub h: i32, pub name: i32, pub vi: i32, pub v: Rc<Var> }

#[link(wasm_import_module = "env")]
extern "C" { fn feature(name: i32) -> *mut i32; }
#[derive(Default)]
pub struct Features { have: Map<i32, Rc<Vec<Rc<Var>>>> }
impl Features {
    pub fn get(&mut self, name: i32) -> Rc<Vec<Rc<Var>>> {
        if let Some(v) = self.have.get(&name) { return v.clone(); }
        // [how long, variants, then for each: radius, top, low, down, pillar, n, n x (x, y, z, packed)]
        let raw = unsafe { let p = feature(name); let n = *p as usize; let v = std::slice::from_raw_parts(p, n).to_vec(); crate::free(p as *mut u8, n * 4); v }; let mut i = 2; let mut out = vec![];
        for _ in 0..raw[1] {
            let q = &raw[i..]; let (r, n) = (q[0], q[5] as usize); let list: Vec<[i32; 4]> = (0..n).map(|k| [q[6 + k * 4], q[7 + k * 4], q[8 + k * 4], q[9 + k * 4]]).collect(); let w = 2 * r + 1; let mut cols = vec![Stem::default(); (w * w) as usize];
            for c in &list { let s = &mut cols[(c[0] + r + (c[2] + r) * w) as usize]; let (y, id) = (c[1] as i16, c[3] as u8); if !s.any { *s = Stem { any: true, lo: y, hi: y, top: id, low: id }; } else { if y < s.lo { s.lo = y; s.low = id; } if y > s.hi { s.hi = y; s.top = id; } } }
            out.push(Rc::new(Var { radius: r, top: q[1], low: q[2], down: q[3] != 0, pillar: q[4] != 0, list, cols, cells: OnceCell::new(), trunk: OnceCell::new(), stalks: OnceCell::new() })); i += 6 + n * 4;
        }
        let out = Rc::new(out); self.have.insert(name, out.clone()); out
    }
}
