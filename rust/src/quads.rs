//! Collects quads per direction and packs them. One record per quad, made into 4 corners on the graphics card (render/terrain/TerrainPass.js knows the layout):
//!   0..5   x*8, y*8, z*8, tag, w*8, h*8   with tag = tile | axis << 9 | positive << 11 | tile flags << 12. axis 3 = a diagonal plane of a plant (positive = which side faces front)
//!   6..9   block light of corner ku + 2 kv: r | g << 5 | b << 10 (half levels 0..30)       (only full-detail chunks have 6..11)
//!   10     sky light of corners 0, 1, 2      11   sky light of corner 3 | corner shading 0..3 (2 bits each) << 5 | other diagonal << 13
//!   Water that is not level: bit 14 of 11 is set and 4, 5 hold how high its four corners are, a byte each, (height + .5) * 120
//! Edge directions per axis: x: u = y v = z, y: u = z v = x, z: u = x v = y. 12 groups: 6 directions, solid then see-through.
use crate::js::*;
#[derive(Default)]
struct Group { p: Vec<i16>, n: usize, plane: Option<f64> }
pub struct Mesh { pub p: Vec<i16>, pub gr: [f32; 18], pub bb: [f64; 6], pub tr: bool, pub lit: bool, pub cave: bool, pub sec: i32 }
const EMPTY: [f64; 6] = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
/// cur: the light part of the next quad
pub struct Quads { g: [Group; 12], bb: [[f64; 6]; 2], pub cur: [i16; 6], pub lit: bool, pub flags: Vec<u8>, pub out: Vec<Mesh>, last: usize }
impl Quads {
    pub fn new() -> Quads { Quads { g: Default::default(), bb: [EMPTY; 2], cur: [0; 6], lit: true, flags: vec![0; 512], out: vec![], last: 0 } }
    /// o: origin in blocks, w, h: edge lengths, t: tile, d: axis, s: looks along the axis (+) or against it, tr: see-through pass, back: the other diagonal of a plant
    #[inline]
    pub fn quad(&mut self, o: [f64; 3], w: f64, h: f64, t: u16, d: usize, s: bool, tr: bool, back: bool) {
        self.last = if tr { 6 } else { 0 } + if d == 3 { 2 } else { d * 2 + !s as usize }; let g = &mut self.g[self.last]; let f = |v: f64| round(v * 8.0) as i32 as i16; let tag = (t as i32 | (d as i32) << 9 | if s { 2048 } else { 0 } | (self.flags[t as usize] as i32) << 12) as i16;
        g.p.extend_from_slice(&[f(o[0]), f(o[1]), f(o[2]), tag, if back { -f(w) } else { f(w) }, f(h)]); if self.lit { g.p.extend_from_slice(&self.cur); } g.n += 1;
        let e = match d { 0 => [0.0, w, h], 1 => [h, 0.0, w], 2 => [w, h, 0.0], _ => [if back { -w } else { w }, h, w] }; let pl = o[if d == 3 { 1 } else { d }]; g.plane = Some(match g.plane { None => pl, Some(q) => if s || d == 3 { if pl < q { pl } else { q } } else if pl > q { pl } else { q } });
        let bb = &mut self.bb[tr as usize]; for k in 0..3 { let (a, b) = (o[k], o[k] + e[k]); let (a, b) = if b < a { (b, a) } else { (a, b) }; if a < bb[k] { bb[k] = a; } if b > bb[k + 3] { bb[k + 3] = b; } }
    }
    /// far land only: marks in the three lowest bits of x, y, z, w, h of the quad just made (whole blocks leave them free; far.rs, Marks)
    #[inline] pub fn mark(&mut self, m: [i16; 5]) { let k = self.last; let p = &mut self.g[k].p; let b = p.len() - 6; for (i, v) in m.iter().enumerate() { p[b + if i < 3 { i } else { i + 1 }] |= v; } }
    /// one block of water whose corners (ku + 2 kv) stand at h, in blocks above o (-.5 .. 1.5)
    pub fn slant(&mut self, o: [f64; 3], d: usize, s: bool, t: u16, h: [f64; 4]) {
        self.quad(o, 1.0, 1.0, t, d, s, true, false); let g = &mut self.g[6 + d * 2 + !s as usize]; let b = g.p.len() - 12; let e = |v: f64| round((v + 0.5) * 120.0 + 1e-3).min(255.0).max(0.0) as i32; let bb = &mut self.bb[1];
        g.p[b + 4] = (e(h[0]) | e(h[1]) << 8) as i16; g.p[b + 5] = (e(h[2]) | e(h[3]) << 8) as i16; g.p[b + 11] |= 16384; if d == 1 && g.plane.unwrap() > o[1] - 0.5 { g.plane = Some(o[1] - 0.5); } if o[1] + 1.5 > bb[4] { bb[4] = o[1] + 1.5; } if o[1] - 0.5 < bb[1] { bb[1] = o[1] - 0.5; }
    }
    /// what was collected becomes one mesh per pass (sec: which section of its chunk, from below)
    pub fn take(&mut self, cave: bool, sec: i32) {
        for pass in 0..2 {
            let n: usize = (0..6).map(|k| self.g[pass * 6 + k].p.len()).sum(); if n != 0 { let mut p = Vec::with_capacity(n); let mut gr = [0f32; 18]; let mut q = 0; for k in 0..6 { let g = &self.g[pass * 6 + k]; p.extend_from_slice(&g.p); gr[k * 3] = q as f32; gr[k * 3 + 1] = g.n as f32; gr[k * 3 + 2] = g.plane.unwrap_or(0.0) as f32; q += g.n; } self.out.push(Mesh { p, gr, bb: self.bb[pass], tr: pass == 1, lit: self.lit, cave, sec }); }
            for k in 0..6 { let g = &mut self.g[pass * 6 + k]; g.p.clear(); g.n = 0; g.plane = None; } self.bb[pass] = EMPTY;
        }
    }
}
