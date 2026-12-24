//! Seeded hashes and value noise. Everything the world is made of comes from these.
#[cfg(target_arch = "wasm32")]
use core::arch::wasm32::*;

#[derive(Clone, Copy)]
pub struct Noise { pub seed: i32 }

/// the corners of a lattice cell, ready to be blended
#[derive(Clone, Copy)]
pub struct Corners { x: f64, z: f64, a: f64, ba: f64, ca: f64, k: f64 }
impl Default for Corners { fn default() -> Self { Corners { x: f64::NAN, z: 0.0, a: 0.0, ba: 0.0, ca: 0.0, k: 0.0 } } }

#[inline(always)]
pub fn hash3(x: i32, y: i32, z: i32, seed: i32) -> f64 {
    let h = x.wrapping_mul(374761393) ^ y.wrapping_mul(1103515245) ^ z.wrapping_mul(668265263) ^ seed.wrapping_mul(2246822519u32 as i32);
    let h = h as u32; let h = (h ^ h >> 13).wrapping_mul(1274126177); (h ^ h >> 16) as f64 / 4294967296.0
}

impl Noise {
    /// 0..1 from two whole numbers
    #[inline(always)]
    pub fn hash(&self, x: i32, z: i32) -> f64 {
        let h = (x.wrapping_mul(374761393) ^ z.wrapping_mul(668265263) ^ self.seed) as u32; let h = (h ^ h >> 13).wrapping_mul(1274126177); (h ^ h >> 16) as f64 / 4294967296.0
    }
    /// the hashes of the four corners of a lattice cell: (X, Z) (X+1, Z) (X, Z+1) (X+1, Z+1), all at once
    #[inline(always)]
    fn corners(&self, x: i32, z: i32) -> [f64; 4] {
        #[cfg(target_arch = "wasm32")]
        {
            let (a, b) = (x.wrapping_mul(374761393), z.wrapping_mul(668265263)); let (a1, b1) = (a.wrapping_add(374761393), b.wrapping_add(668265263)); let s = self.seed;
            let h = i32x4(a ^ b ^ s, a1 ^ b ^ s, a ^ b1 ^ s, a1 ^ b1 ^ s);
            let h = i32x4_mul(v128_xor(h, u32x4_shr(h, 13)), i32x4_splat(1274126177)); let h = v128_xor(h, u32x4_shr(h, 16));
            let k = f64x2_splat(1.0 / 4294967296.0); let lo = f64x2_mul(f64x2_convert_low_u32x4(h), k); let hi = f64x2_mul(f64x2_convert_low_u32x4(i32x4_shuffle::<2, 3, 2, 3>(h, h)), k);
            [f64x2_extract_lane::<0>(lo), f64x2_extract_lane::<1>(lo), f64x2_extract_lane::<0>(hi), f64x2_extract_lane::<1>(hi)]
        }
        #[cfg(not(target_arch = "wasm32"))]
        { [self.hash(x, z), self.hash(x.wrapping_add(1), z), self.hash(x, z.wrapping_add(1)), self.hash(x.wrapping_add(1), z.wrapping_add(1))] }
    }
    /// value noise, 0..1
    #[inline]
    pub fn at(&self, x: f64, z: f64) -> f64 {
        let (fx, fz) = (x.floor(), z.floor()); let (f, g) = (x - fx, z - fz); let (u, v) = (f * f * (3.0 - 2.0 * f), g * g * (3.0 - 2.0 * g));
        let [a, b, c, d] = self.corners(fx as i32, fz as i32); a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
    }
    /// two places at once: twice as fast on the processors of phones and computers alike, and the same numbers to the last bit
    #[inline]
    pub fn two(&self, x: [f64; 2], z: [f64; 2]) -> [f64; 2] {
        #[cfg(target_arch = "wasm32")]
        {
            let (x, z) = (f64x2(x[0], x[1]), f64x2(z[0], z[1])); let (fx, fz) = (f64x2_floor(x), f64x2_floor(z)); let (f, g) = (f64x2_sub(x, fx), f64x2_sub(z, fz)); let (c3, c2) = (f64x2_splat(3.0), f64x2_splat(2.0));
            let u = f64x2_mul(f64x2_mul(f, f), f64x2_sub(c3, f64x2_mul(c2, f))); let v = f64x2_mul(f64x2_mul(g, g), f64x2_sub(c3, f64x2_mul(c2, g)));
            // both places' lattice corners in one register each: (X0, X0 + 1, X1, X1 + 1)
            let (ix, iz) = (i32x4_trunc_sat_f64x2_zero(fx), i32x4_trunc_sat_f64x2_zero(fz)); let (kx, kz) = (i32x4_splat(374761393), i32x4_splat(668265263));
            let px = i32x4_add(i32x4_mul(i32x4_shuffle::<0, 0, 1, 1>(ix, ix), kx), i32x4(0, 374761393, 0, 374761393)); let pz = v128_xor(i32x4_mul(i32x4_shuffle::<0, 0, 1, 1>(iz, iz), kz), i32x4_splat(self.seed)); let pz1 = v128_xor(i32x4_add(i32x4_mul(i32x4_shuffle::<0, 0, 1, 1>(iz, iz), kz), kz), i32x4_splat(self.seed));
            let mix = |h: v128| { let h = i32x4_mul(v128_xor(h, u32x4_shr(h, 13)), i32x4_splat(1274126177)); v128_xor(h, u32x4_shr(h, 16)) }; let (r0, r1) = (mix(v128_xor(px, pz)), mix(v128_xor(px, pz1)));
            let n = f64x2_splat(1.0 / 4294967296.0); let lane = |h: v128| f64x2_mul(f64x2_convert_low_u32x4(h), n);
            let (a, b) = (lane(i32x4_shuffle::<0, 2, 0, 2>(r0, r0)), lane(i32x4_shuffle::<1, 3, 1, 3>(r0, r0))); let (c, d) = (lane(i32x4_shuffle::<0, 2, 0, 2>(r1, r1)), lane(i32x4_shuffle::<1, 3, 1, 3>(r1, r1)));
            let k = f64x2_add(f64x2_sub(f64x2_sub(a, b), c), d); let r = f64x2_add(f64x2_add(f64x2_add(a, f64x2_mul(f64x2_sub(b, a), u)), f64x2_mul(f64x2_sub(c, a), v)), f64x2_mul(f64x2_mul(k, u), v));
            [f64x2_extract_lane::<0>(r), f64x2_extract_lane::<1>(r)]
        }
        #[cfg(not(target_arch = "wasm32"))]
        { [self.at(x[0], z[0]), self.at(x[1], z[1])] }
    }
    /// `at` with the lattice corners of the last question of the same kind kept: slow maps are asked for at places close together, which nearly always lie in the same cell
    #[inline(always)]
    pub fn near(&self, m: &mut Corners, x: f64, z: f64) -> f64 {
        let (fx, fz) = (x.floor(), z.floor()); if m.x != fx || m.z != fz { let [a, b, c, d] = self.corners(fx as i32, fz as i32); *m = Corners { x: fx, z: fz, a, ba: b - a, ca: c - a, k: a - b - c + d }; }
        let (f, g) = (x - fx, z - fz); let (u, v) = (f * f * (3.0 - 2.0 * f), g * g * (3.0 - 2.0 * g)); m.a + m.ba * u + m.ca * v + m.k * u * v
    }
    /// `near` with the slope: (n, dn/dx, dn/dz) per lattice unit
    #[inline(always)]
    pub fn near_slope(&self, m: &mut Corners, x: f64, z: f64) -> (f64, f64, f64) {
        let (fx, fz) = (x.floor(), z.floor()); if m.x != fx || m.z != fz { let [a, b, c, d] = self.corners(fx as i32, fz as i32); *m = Corners { x: fx, z: fz, a, ba: b - a, ca: c - a, k: a - b - c + d }; }
        let (f, g) = (x - fx, z - fz); let (u, v) = (f * f * (3.0 - 2.0 * f), g * g * (3.0 - 2.0 * g)); let (du, dv) = (6.0 * f * (1.0 - f), 6.0 * g * (1.0 - g)); (m.a + m.ba * u + m.ca * v + m.k * u * v, du * (m.ba + m.k * v), dv * (m.ca + m.k * u))
    }
    /// octaves, 0..1, with a memory for each
    #[inline]
    pub fn fbm_near(&self, m: &mut [Corners], mut x: f64, mut z: f64) -> f64 { let (mut s, mut a, mut n) = (0.0, 0.5, 0.0); for q in m { s += a * self.near(q, x, z); n += a; x = x * 2.03 + 17.1; z = z * 2.03 - 9.7; a *= 0.5; } s / n }
    /// octaves of the classic terrain (not scaled to 0..1)
    pub fn fbm0(&self, mut x: f64, mut z: f64, o: i32) -> f64 { let (mut s, mut a) = (0.0, 0.5); for _ in 0..o { s += a * self.at(x, z); x *= 2.03; z *= 2.03; a *= 0.5; } s }
}
