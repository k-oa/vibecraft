//! What JavaScript's Math does, bit for bit: the generator was JavaScript first, and worlds (and tests) must stay the same.

/// Math.round: halves go up
#[inline(always)]
pub fn round(x: f64) -> f64 { let c = x.ceil(); if c - 0.5 > x { c - 1.0 } else { c } }
#[inline(always)]
pub fn iround(x: f64) -> i32 { round(x) as i32 }
#[inline(always)]
pub fn ifloor(x: f64) -> i32 { x.floor() as i32 }
/// Math.hypot of two numbers as V8 does it (scaled, with Kahan's sum)
#[inline(always)]
pub fn hypot(a: f64, b: f64) -> f64 {
    let (a, b) = (a.abs(), b.abs()); let m = a.max(b); if m == 0.0 { return 0.0; }
    let (p, q) = (a / m, b / m); let s = p * p; let t = q * q; let sum = s + t; sum.sqrt() * m
}
/// Math.hypot of three numbers
pub fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    let m = a.abs().max(b.abs()).max(c.abs()); if m == 0.0 { return 0.0; }
    let (mut sum, mut comp) = (0.0f64, 0.0f64); for v in [a, b, c] { let n = v.abs() / m; let t = n * n - comp; let p = sum + t; comp = (p - sum) - t; sum = p; } sum.sqrt() * m
}
/// 0..1, smooth, between a and b
#[inline(always)]
pub fn step(a: f64, b: f64, v: f64) -> f64 { let v = ((v - a) / (b - a)).min(1.0).max(0.0); v * v * (3.0 - 2.0 * v) }

/// a fast hasher for small integer keys
#[derive(Default, Clone, Copy)]
pub struct Fx(u64);
impl std::hash::Hasher for Fx {
    fn finish(&self) -> u64 { self.0 ^ self.0 >> 29 }
    fn write(&mut self, b: &[u8]) { for &x in b { self.write_u64(x as u64); } }
    #[inline] fn write_u64(&mut self, x: u64) { self.0 = (self.0.rotate_left(5) ^ x).wrapping_mul(0x517cc1b727220a95); }
    #[inline] fn write_i32(&mut self, x: i32) { self.write_u64(x as u32 as u64); }
    #[inline] fn write_u32(&mut self, x: u32) { self.write_u64(x as u64); }
    #[inline] fn write_i64(&mut self, x: i64) { self.write_u64(x as u64); }
}
pub type Map<K, V> = std::collections::HashMap<K, V, std::hash::BuildHasherDefault<Fx>>;
