//! Light: Minecraft's flood fill with coloured block light, for a whole region at once. Two fields per cell: sky (0..15, straight down through clear cells it stays 15) and
//! blocks (r, g, b, 4 bits each). Entering a cell costs max(1, its opacity); shaped blocks stop light only through faces they fill. Index = y + 256 x + 256 W z.
use crate::blocks::{Blocks, OPAQUE};

const OPP: [u8; 6] = [1, 0, 3, 2, 5, 4];
const QN: usize = 1 << 20;
/// w x w columns of 256 cells. m: faces that light cannot cross (bits 0..5) | OPAQUE; op: what entering the cell costs
#[derive(Default)]
pub struct Region { pub w: usize, pub ids: Vec<u8>, pub sts: Vec<u8>, pub liq: Vec<u16>, pub m: Vec<u8>, pub op: Vec<u8>, pub sky: Vec<u8>, pub blk: Vec<u16>, emitters: Vec<u32>, floor: Vec<i32>, sides: Vec<u8>, pub top: usize, pub low: usize }
pub struct Queue { q: Vec<u32>, h: usize, t: usize }
impl Queue {
    pub fn new() -> Queue { Queue { q: vec![0; QN], h: 0, t: 0 } }
    #[inline(always)] fn push(&mut self, i: usize) { unsafe { *self.q.get_unchecked_mut(self.t & (QN - 1)) = i as u32; } self.t += 1; }
    #[inline(always)] fn pop(&mut self) -> Option<usize> { if self.h == self.t { return None; } let v = unsafe { *self.q.get_unchecked(self.h & (QN - 1)) }; self.h += 1; Some(v as usize) }
}
impl Region {
    /// an empty region of w x w columns (arrays are kept)
    pub fn clear(&mut self, w: usize) {
        let n = w * w * 256; self.ids.clear(); self.ids.resize(n, 0); self.sts.clear(); self.sts.resize(n, 0); self.liq.clear(); self.liq.resize(n, 0); if self.w == w { return; } self.w = w;
        self.m = vec![0; n]; self.op = vec![0; n]; self.sky = vec![0; n]; self.blk = vec![0; n]; self.floor = vec![0; w * w]; self.sides = (0..w * w).map(|t| { let (x, z) = (t % w, t / w); (x + 1 < w) as u8 | ((x > 0) as u8) << 1 | 12 | ((z + 1 < w) as u8) << 4 | ((z > 0) as u8) << 5 }).collect();
    }
    /// what light can cross, for the cells low <= y < top (above: air; below: solid, the caller says how deep it matters)
    pub fn prepare(&mut self, b: &mut Blocks) {
        let (w, top) = (self.w, self.top); let low = self.low.min(top); self.emitters.clear();
        for t in 0..w * w {
            let o = t * 256; let (m, op) = (&mut self.m[o..o + 256], &mut self.op[o..o + 256]); m[top..].fill(0); op[top..].fill(0); m[..low].fill(OPAQUE | 63); op[..low].fill(15); let (ids, sts, liq) = (&self.ids[o..o + 256], &self.sts[o..o + 256], &self.liq[o..o + 256]);
            for y in low..top {
                let id = ids[y]; if id == 0 { m[y] = 0; op[y] = b.liquid_opacity[(liq[y] >> 8) as usize & 7]; continue; } let k = b.mask(id, sts[y], b.fluid[id as usize] && y < 255 && ids[y + 1] == id); m[y] = k; if k & OPAQUE != 0 { op[y] = 15; continue; }
                op[y] = b.opacity[id as usize].max(b.liquid_opacity[(liq[y] >> 8) as usize & 7]); if b.emit[id as usize] != 0 { self.emitters.push((o + y) as u32); }
            }
        }
    }
    pub fn light_sky(&mut self, q: &mut Queue) {
        let w = self.w; q.h = 0; q.t = 0;
        for t in 0..w * w {
            let o = t * 256; let (m, op) = (&self.m[o..o + 256], &self.op[o..o + 256]); let mut y = self.top as i32 - 1;   // 15 goes on down while the cell is clear and no full face is in between
            while y >= 0 && op[y as usize] == 0 && m[y as usize] & 4 == 0 && !(y < 255 && m[y as usize + 1] & 8 != 0) { y -= 1; } let f = (y + 1) as usize; self.floor[t] = f as i32; self.sky[o..o + f].fill(0); self.sky[o + f..o + 256].fill(15);
        }
        for t in 0..w * w {
            let f = self.floor[t]; if f >= 256 { continue; } let s = self.sides[t]; let mut hi = f; if s & 2 != 0 { hi = hi.max(self.floor[t - 1]); } if s & 1 != 0 { hi = hi.max(self.floor[t + 1]); } if s & 32 != 0 { hi = hi.max(self.floor[t - w]); } if s & 16 != 0 { hi = hi.max(self.floor[t + w]); }
            q.push(t * 256 + f as usize); for y in f + 1..hi.min(256) { q.push(t * 256 + y as usize); }   // the lowest 15, and the cells that border a darker neighbour
        }
        let step = steps(w); let (m, op, sky, sides) = (&self.m[..], &self.op[..], &mut self.sky[..], &self.sides[..]);
        while let Some(i) = q.pop() {
            let l = at(sky, i); if l <= 1 { continue; } let y = i & 255; let mi = at(m, i); let s = at(sides, i >> 8);
            for f in 0..6 {
                if (mi >> f) & 1 != 0 || (s >> f) & 1 == 0 || (f == 2 && y == 255) || (f == 3 && y == 0) { continue; } let j = (i as isize + step[f]) as usize; let mj = at(m, j); if mj & OPAQUE != 0 || (mj >> OPP[f]) & 1 != 0 { continue; }
                let o = at(op, j); let cost = if o != 0 { o } else if f == 3 && l == 15 { 0 } else { 1 }; if l > cost + at(sky, j) { set(sky, j, l - cost); q.push(j); }
            }
        }
    }
    pub fn light_blocks(&mut self, b: &Blocks, q: &mut Queue) {
        self.blk.fill(0); q.h = 0; q.t = 0; for &i in &self.emitters { self.blk[i as usize] = b.emit[self.ids[i as usize] as usize]; q.push(i as usize); }
        let step = steps(self.w); let (m, op, blk, sides) = (&self.m[..], &self.op[..], &mut self.blk[..], &self.sides[..]);
        while let Some(i) = q.pop() {
            let l = at(blk, i); if l & 0xEEE == 0 { continue; } let (r, g, bl) = (l >> 8, l >> 4 & 15, l & 15); let y = i & 255; let mi = at(m, i); let s = at(sides, i >> 8);
            for f in 0..6 {
                if (mi >> f) & 1 != 0 || (s >> f) & 1 == 0 || (f == 2 && y == 255) || (f == 3 && y == 0) { continue; } let j = (i as isize + step[f]) as usize; let mj = at(m, j); if mj & OPAQUE != 0 || (mj >> OPP[f]) & 1 != 0 { continue; }
                let d = at(op, j).max(1) as u16; let c = at(blk, j); let n = r.saturating_sub(d).max(c >> 8) << 8 | g.saturating_sub(d).max(c >> 4 & 15) << 4 | bl.saturating_sub(d).max(c & 15); if n != c { set(blk, j, n); q.push(j); }
            }
        }
    }
    /// light of things held in the hand, in 1/16 levels. seeds: (index, r, g, b); out: 3 numbers per cell
    pub fn light_held(&self, seeds: &[(usize, [u8; 3])], out: &mut Vec<[u8; 3]>, q: &mut Queue) {
        let n = self.w * self.w * 256; out.clear(); out.resize(n, [0; 3]); q.h = 0; q.t = 0; for &(i, c) in seeds { if self.m[i] & OPAQUE != 0 { continue; } let o = &mut out[i]; let k = [o[0].max(c[0]), o[1].max(c[1]), o[2].max(c[2])]; if k != *o { *o = k; q.push(i); } }
        let step = steps(self.w);
        while let Some(i) = q.pop() {
            let c = at(out, i); if c[0] <= 16 && c[1] <= 16 && c[2] <= 16 { continue; } let y = i & 255; let mi = self.m[i]; let s = self.sides[i >> 8];
            for f in 0..6 {
                if (mi >> f) & 1 != 0 || (s >> f) & 1 == 0 || (f == 2 && y == 255) || (f == 3 && y == 0) { continue; } let j = (i as isize + step[f]) as usize; let mj = at(&self.m, j); if mj & OPAQUE != 0 || (mj >> OPP[f]) & 1 != 0 { continue; }
                let d = (at(&self.op, j).max(1) as u32 * 16).min(255) as u8; let o = at(out, j); let k = [o[0].max(c[0].saturating_sub(d)), o[1].max(c[1].saturating_sub(d)), o[2].max(c[2].saturating_sub(d))]; if k != o { set(out, j, k); q.push(j); }
            }
        }
    }
}
fn steps(w: usize) -> [isize; 6] { let w = w as isize * 256; [256, -256, 1, -1, w, -w] }
#[inline(always)] fn at<T: Copy>(a: &[T], i: usize) -> T { debug_assert!(i < a.len()); unsafe { *a.get_unchecked(i) } }
#[inline(always)] fn set<T>(a: &mut [T], i: usize, v: T) { debug_assert!(i < a.len()); unsafe { *a.get_unchecked_mut(i) = v } }
