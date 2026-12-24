//! Full-detail chunks: the voxels of a chunk and 15 blocks around it (light reaches that far) are generated, lit and meshed in sections.
//! Whole cubes are merged into rectangles where their light is the same (binary greedy meshing); see-through leaves in a second pass, hidden only by solid cubes;
//! other shapes box by box; liquids by surface height.
use crate::blocks::*; use crate::js::*; use crate::light::{Queue, Region}; use crate::quads::Quads; use crate::terrain::{Buf, Gen};

pub const MG: usize = 15;
const OPP: [usize; 6] = [1, 0, 3, 2, 5, 4];
const DX: [i32; 6] = [1, -1, 0, 0, 0, 0]; const DY: [i32; 6] = [0, 0, 1, -1, 0, 0]; const DZ: [i32; 6] = [0, 0, 0, 0, 1, -1];
/// bit planes by key, in the order they were first met
#[derive(Default)]
struct Planes { keys: Vec<u64>, bits: Vec<i32>, slots: Vec<u32>, last: u32 }
impl Planes {
    fn clear(&mut self) { self.keys.clear(); self.bits.clear(); self.slots.clear(); self.slots.resize(256, u32::MAX); self.last = u32::MAX; }
    #[inline]
    fn or(&mut self, key: u64, n: usize, row: usize, bit: i32) {
        if self.last != u32::MAX && self.keys[self.last as usize] == key { self.bits[self.last as usize * n + row] |= bit; return; } if self.keys.len() * 2 >= self.slots.len() { let c = self.slots.len() * 2; self.slots.clear(); self.slots.resize(c, u32::MAX); for (k, &q) in self.keys.iter().enumerate() { let mut s = spot(q, c); while self.slots[s] != u32::MAX { s = (s + 1) & (c - 1); } self.slots[s] = k as u32; } }
        let c = self.slots.len(); let mut s = spot(key, c); loop { let k = self.slots[s]; if k == u32::MAX { break; } if self.keys[k as usize] == key { self.last = k; self.bits[k as usize * n + row] |= bit; return; } s = (s + 1) & (c - 1); }
        let k = self.keys.len(); self.slots[s] = k as u32; self.last = k as u32; self.keys.push(key); self.bits.resize((k + 1) * n, 0); self.bits[k * n + row] = bit;
    }
}
#[inline(always)] fn spot(k: u64, c: usize) -> usize { (k.wrapping_mul(0x9E3779B97F4A7C15) >> 40) as usize & (c - 1) }

pub struct Mesher { pub r: Region, pub q: Queue, pub out: Quads, kd: Vec<u8>, planes: Planes, l: [i32; 16], ao: [i32; 4], smooth: bool, w: usize, near9: [f32; 9], crn: [f32; 4], pub probe: Vec<u16>, pub probe_y: [i32; 2], pub leaf_depth: usize, pub links: Vec<u8> }
impl Mesher {
    pub fn new() -> Mesher { Mesher { r: Region::default(), q: Queue::new(), out: Quads::new(), kd: vec![], planes: Planes::default(), l: [0; 16], ao: [0; 4], smooth: true, w: 0, near9: [0.0; 9], crn: [0.0; 4], probe: vec![], probe_y: [0, 0], leaf_depth: 0, links: vec![] } }
    /// put a player's changes (x, y, z, cell)... into the region that starts at (x0, z0); returns (highest changed + 2, lowest - 1)
    pub fn edit(r: &mut Region, x0: i32, z0: i32, edits: &[i32], mut f: impl FnMut(i32, i32, i32)) { let w = r.w as i32; for e in edits.chunks_exact(4) { let (i, y, k, v) = (e[0] - x0, e[1], e[2] - z0, e[3] as u32); if i < 0 || i >= w || k < 0 || k >= w || y < 0 || y >= 256 { continue; } let n = (y + (i + k * w) * 256) as usize; r.ids[n] = v as u8; r.sts[n] = (v >> 12) as u8; r.liq[n] = (v >> 20) as u16; f(i, y, k); } }
    pub fn chunk(&mut self, g: &mut Gen, b: &mut Blocks, x0: i32, z0: i32, n: usize, merge: bool, smooth: bool, edits: &[i32]) {
        let w = n + 2 * MG; self.r.clear(w); let mg = MG as i32; let (ox, oz, ni) = (x0 - mg, z0 - mg, n as i32); let (sx, sz) = (256usize, 256 * w);
        let buf = Buf { ids: self.r.ids.as_mut_ptr(), sts: self.r.sts.as_mut_ptr(), liq: self.r.liq.as_mut_ptr(), ox, oz, sx, sz, sy: 1 }; let (min_h, mut max_y) = g.fill(ox, oz, ox + w as i32 - 1, oz + w as i32 - 1, &buf);
        let (mut e0, mut e1, mut low) = (256, -1, min_h - 1); Mesher::edit(&mut self.r, ox, oz, edits, |i, y, k| { low = low.min(y - 1); let (i, k) = (i - mg, k - mg); if i >= -1 && i <= ni && k >= -1 && k <= ni { e0 = e0.min(y); e1 = e1.max(y); } max_y = max_y.max(y + 2); }); let top = max_y.min(256) as usize;
        // kinds: SOLID = whole cube, CUTOUT = leaves one sees through, CLEAR = needs the shape mesher, NONE = air or drawn elsewhere (torches). Only the chunk and one block around it
        self.kd.resize(w * w * 256, 0); self.w = w; self.smooth = smooth; for z in MG - 1..=MG + n { for x in MG - 1..=MG + n { let o = (x + z * w) * 256; let (kd, ids, sts) = (&mut self.kd[o..o + 256], &self.r.ids[o..o + 256], &self.r.sts[o..o + 256]); kd[top..].fill(0); for y in 0..top { let id = ids[y]; let mut k = b.kind[id as usize]; if k == 3 { k = if sts[y] >= 8 || (y < 255 && ids[y + 1] == id) { SOLID } else { CLEAR }; } kd[y] = k; } } }
        self.r.top = top; self.r.low = low.max(0) as usize; self.r.prepare(b); self.r.light_sky(&mut self.q); self.r.light_blocks(b, &mut self.q); self.out.lit = true;
        // caves are meshes of their own: a section that lies wholly under the ground is only drawn from inside or near an entrance (TerrainRenderer.cull)
        let mut hmin = 256; for z in -1..=ni { for x in -1..=ni { hmin = hmin.min(g.height(x0 + x, z0 + z)); } } let deep = g.modern.is_some();
        self.links.clear(); for c in (0..256).step_by(n) { self.link(n, c); }
        for c in (0..256).step_by(n) { let c = c as i32; let touched = e1 >= 0 && e0 <= c + ni && e1 >= c - 1; if !touched && (c > max_y || c + ni <= min_h - 4) { continue; } self.cubes(b, n, c, merge); self.shapes(b, n, c, x0, z0); self.liquids(b, n, c, merge); self.out.take(deep && c + ni <= hmin, c / ni); }
        self.keep_light(n, top);
    }
    /// the light of the chunk's own cells, sky << 12 | rgb, for y0..y1 (below: 0, above: open sky): things standing there are lit by it
    fn keep_light(&mut self, n: usize, top: usize) {
        let w = self.w; let r = &self.r; let base = |x: usize, z: usize| (x + MG + (z + MG) * w) * 256; let (mut y0, mut y1) = (top as i32, -1i32);
        for z in 0..n { for x in 0..n { let b = base(x, z); for y in 0..(y0.min(top as i32)) as usize { if r.sky[b + y] != 0 || r.blk[b + y] != 0 { y0 = y as i32; break; } } for y in ((y1 + 1) as usize..top).rev() { if r.sky[b + y] != 15 || r.blk[b + y] != 0 { y1 = y as i32; break; } } } }
        if y1 < y0 { y0 = top as i32; y1 = top as i32 - 1; } self.probe.clear(); self.probe_y = [y0, y1]; for z in 0..n { for x in 0..n { let b = base(x, z); for y in y0..=y1 { let i = b + y as usize; self.probe.push((r.sky[i] as u16) << 12 | r.blk[i]); } } }
    }
    // ---- the light of faces: each corner is the mean of the four cells in front of it, the ones that block light left out; corner shading from the same cells
    #[inline(always)] fn id(&self, i: usize) -> u8 { unsafe { *self.r.ids.get_unchecked(i) } }
    #[inline(always)] fn kind(&self, i: usize) -> u8 { unsafe { *self.kd.get_unchecked(i) } }
    #[inline(always)] fn lq(&self, i: usize) -> u16 { unsafe { *self.r.liq.get_unchecked(i) } }
    #[inline(always)]
    fn sample(&self, c: usize, y: i32) -> Option<[i32; 4]> { if y >= 256 { return Some([0, 0, 0, 30]); } if y < 0 { return None; } unsafe { if *self.r.m.get_unchecked(c) & OPAQUE != 0 { return None; } let v = *self.r.blk.get_unchecked(c) as i32; Some([2 * (v >> 8), 2 * (v >> 4 & 15), 2 * (v & 15), 2 * *self.r.sky.get_unchecked(c) as i32]) } }
    #[inline(always)] fn full(&self, c: usize, y: i32) -> bool { y >= 0 && y < 256 && self.kind(c) == SOLID }
    fn flat(&mut self, v: [i32; 4], ao: i32) { let rgb = (v[0] | v[1] << 5 | v[2] << 10) as i16; let s = v[3]; self.out.cur = [rgb, rgb, rgb, rgb, (s | s << 5 | s << 10) as i16, (s | ao << 5) as i16]; }
    /// light of a face of axis d in front of which lies cell p at height py; `own` (at oy) is used instead when p blocks light. Returns a key when all corners are alike, else -1
    fn face_light(&mut self, mut p: usize, mut py: i32, d: usize, own: Option<(usize, i32)>) -> i32 {
        if let Some((o, oy)) = own { if py < 0 || (py < 256 && self.r.m[p] & OPAQUE != 0) { p = o; py = oy; } } let sz = 256 * self.w as isize; let (su, sv) = ([1, sz, 256][d], [sz, 256, 1][d]); let (uy, vy) = ((d == 0) as i32, (d == 2) as i32);
        if !self.smooth { let v = self.sample(p, py).unwrap_or([0; 4]); self.flat(v, 255); return v[0] | v[1] << 5 | v[2] << 10 | v[3] << 15 | 3 << 20; }
        let here = self.sample(p, py); let go = |a: isize, b: isize| (p as isize + a * su + b * sv) as usize;
        let side = |a: isize, b: isize| { let (i, y) = (go(a, b), py + a as i32 * uy + b as i32 * vy); (self.sample(i, y), self.full(i, y)) };
        let us = [side(-1, 0), side(1, 0)]; let vs = [side(0, -1), side(0, 1)]; let mut l = [0i32; 16]; let mut ao = [0i32; 4]; let mut br = [0i32; 4]; let mut same = true; let mut cur = [0i16; 6];
        for c in 0..4 {
            let (s1, s2) = (us[c & 1], vs[c >> 1]); let mut t = [0i32; 4]; let mut n = 0; let mut add = |v: Option<[i32; 4]>| if let Some(v) = v { for k in 0..4 { t[k] += v[k]; } n += 1; }; add(here); add(s1.0); add(s2.0);
            ao[c] = if s1.1 && s2.1 { 0 } else { let s3 = side((c & 1) as isize * 2 - 1, (c >> 1) as isize * 2 - 1); add(s3.0); 3 - (s1.1 as i32 + s2.1 as i32 + s3.1 as i32) }; if n > 1 { for k in 0..4 { t[k] = (2 * t[k] + n) / (2 * n); } }
            l[c * 4..c * 4 + 4].copy_from_slice(&t); cur[c] = (t[0] | t[1] << 5 | t[2] << 10) as i16; if c > 0 && (cur[c] != cur[0] || t[3] != l[3] || ao[c] != ao[0]) { same = false; } br[c] = (ao[c] + 1) * (1 + t[0].max(t[1]).max(t[2]).max(t[3]));
        }
        self.l = l; self.ao = ao; self.out.cur = cur; self.pack(&l, &ao, br[0] + br[3] > br[1] + br[2]); if same { (cur[0] as i32) | l[3] << 15 | ao[0] << 20 } else { -1 }
    }
    #[inline(always)] fn pack(&mut self, l: &[i32; 16], ao: &[i32; 4], flip: bool) { self.out.cur[4] = (l[3] | l[7] << 5 | l[11] << 10) as i16; self.out.cur[5] = (l[15] | (ao[0] | ao[1] << 2 | ao[2] << 4 | ao[3] << 6) << 5 | (flip as i32) << 13) as i16; }
    /// after face_light: the face is only the part b of the cell's, so its corners get the light of where they are in the whole face
    fn part_light(&mut self, d: usize, b: &[f64; 6]) {
        if !self.smooth { return; } let (u, v) = ((d + 1) % 3, (d + 2) % 3); let (u0, u1, v0, v1) = (b[u], b[u + 3], b[v], b[v + 3]); if u0 <= 0.0 && v0 <= 0.0 && u1 >= 1.0 && v1 >= 1.0 { return; } let (l, ao) = (self.l, self.ao); let (mut l2, mut ao2, mut br) = ([0i32; 16], [0i32; 4], [0i32; 4]);
        for c in 0..4 { let (x, y) = (if c & 1 != 0 { u1 } else { u0 }, if c & 2 != 0 { v1 } else { v0 }); let mix = |a: i32, b: i32, c: i32, d: i32| iround((a as f64 * (1.0 - x) + b as f64 * x) * (1.0 - y) + (c as f64 * (1.0 - x) + d as f64 * x) * y); let k = c * 4;
            for q in 0..4 { l2[k + q] = mix(l[q], l[4 + q], l[8 + q], l[12 + q]); } ao2[c] = mix(ao[0], ao[1], ao[2], ao[3]); self.out.cur[c] = (l2[k] | l2[k + 1] << 5 | l2[k + 2] << 10) as i16; br[c] = (ao2[c] + 1) * (1 + l2[k].max(l2[k + 1]).max(l2[k + 2]).max(l2[k + 3])); }
        self.pack(&l2, &ao2, br[0] + br[3] > br[1] + br[2]);
    }
    fn light_from(&mut self, key: i32) { self.flat([key & 31, key >> 5 & 31, key >> 10 & 31, key >> 15 & 31], (key >> 20 & 3) * 85); }
    /// from which face of a section (n^3 cells from height c) one can get to which others through cells that are not solid cubes: six bytes, a bit for each face.
    /// The page follows these from section to section to find what cannot be seen from where the eye is (TerrainRenderer.reach)
    fn link(&mut self, n: usize, c: usize) {
        let mut open = [0u32; 1024]; let mut any_solid = false; for z in 0..n { for x in 0..n { let o = (x + MG + (z + MG) * self.w) * 256 + c; for y in 0..n { if self.kind(o + y) == SOLID { any_solid = true; } else { open[y + z * n] |= 1 << x; } } } }
        let mut to = [0u8; 6]; if !any_solid { self.links.extend_from_slice(&[63; 6]); return; } let mut stack: Vec<(usize, u32)> = vec![];
        for i in 0..n * n { while open[i] != 0 {
            stack.push((i, open[i] & open[i].wrapping_neg())); let mut f = 0u8;
            while let Some((i, b)) = stack.pop() {
                let o = open[i]; let mut b = b & o; if b == 0 { continue; } loop { let k = (b | b << 1 | b >> 1) & o; if k == b { break; } b = k; } open[i] &= !b; let (y, z) = (i % n, i / n);
                if b >> (n - 1) & 1 != 0 { f |= 1; } if b & 1 != 0 { f |= 2; } if y == n - 1 { f |= 4; } else { stack.push((i + 1, b)); } if y == 0 { f |= 8; } else { stack.push((i - 1, b)); } if z == n - 1 { f |= 16; } else { stack.push((i + n, b)); } if z == 0 { f |= 32; } else { stack.push((i - n, b)); }
            }
            for (k, t) in to.iter_mut().enumerate() { if f >> k & 1 != 0 { *t |= f; } }
        } }
        self.links.extend_from_slice(&to);
    }
    // ---- whole cubes
    fn cubes(&mut self, b: &Blocks, n: usize, off: i32, merge: bool) {
        // per axis and row a word with a bit for every cube along it: solid ones, then leaves
        let nn = n * n; let mut rows = [[0i32; 1024]; 6]; let (mut any, mut leaves) = (false, false); let w = self.w;
        for z in 0..n { for x in 0..n { let o = (x + MG + (z + MG) * w) * 256 + off as usize; for y in 0..n { let k = self.kind(o + y); if k != SOLID && k != CUTOUT { continue; } let q = if k == SOLID { any = true; 0 } else { leaves = true; 3 }; rows[q][y + z * n] |= 1 << x; rows[q + 1][z + x * n] |= 1 << y; rows[q + 2][x + y * n] |= 1 << z; } } } let _ = nn;
        let mask = if n < 32 { (1i32 << n) - 1 } else { -1 }; let mut planes = std::mem::take(&mut self.planes); let sz = 256 * w;
        for pass in 0..2 { if !(if pass == 0 { any } else { leaves }) { continue; } for d in 0..3 { for pos in [true, false] {
            let face = d * 2 + !pos as usize; let s: i32 = if pos { 1 } else { -1 }; planes.clear();
            for j in 0..n { for i in 0..n {
                let f = rows[pass * 3 + d][i + j * n]; if f == 0 { continue; } let e = if pos { n as i32 } else { -1 }; let (px, py, pz) = match d { 0 => (e, i as i32, j as i32), 1 => (j as i32, e, i as i32), _ => (i as i32, j as i32, e) };
                let y = py + off; let next = if y < 0 { true } else if y >= 256 { false } else { self.kind((y + 256 * (px + MG as i32) + sz as i32 * (pz + MG as i32)) as usize) == SOLID }; let o = rows[d][i + j * n]; let mut hide = if pos { (o as u32 >> 1) as i32 | (next as i32) << (n - 1) } else { o << 1 | next as i32 };
                // leaves deep inside a crown: a face is left out when the next `leaf_depth` blocks that way are leaves too (at the edge of a section only what is inside it counts)
                if pass == 1 && self.leaf_depth > 0 { let mut q = f; for k in 1..=self.leaf_depth { q &= if pos { (f as u32 >> k) as i32 } else { f << k }; } hide |= q; } let mut open = f & !hide & mask;
                while open != 0 {
                    let k = open.trailing_zeros() as usize; open &= open - 1; let (vx, vy, vz) = match d { 0 => (k, i, j), 1 => (j, k, i), _ => (i, j, k) }; let ci = off as usize + vy + 256 * (vx + MG) + sz * (vz + MG); let t = b.tile[self.id(ci) as usize * 6 + face];
                    let fy = off + vy as i32 + if d == 1 { s } else { 0 }; let lk = self.face_light((ci as isize + s as isize * [256, 1, sz as isize][d]) as usize, fy, d, None); if lk < 0 || !merge { self.cube(d, pos, i, j, k, 1, 1, t, off); continue; }   // corners differ: a quad of its own
                    planes.or((t as u64 * n as u64 + k as u64) + lk as u64 * 512 * n as u64, n, j, 1 << i);
                }
            } }
            for p in 0..planes.keys.len() {
                let key = planes.keys[p]; let k = (key % n as u64) as usize; let tk = key / n as u64; let t = (tk % 512) as u16; self.light_from((tk / 512) as i32); let m = &mut planes.bits[p * n..(p + 1) * n];
                for j in 0..n { while m[j] != 0 { let i = m[j].trailing_zeros(); let run = if merge { (!((m[j] as u32) >> i)).trailing_zeros().min(32) } else { 1 }; let bits = if run == 32 { -1 } else { ((1i32 << run) - 1) << i }; m[j] &= !bits; let mut h = 1; while merge && j + h < n && m[j + h] & bits == bits { m[j + h] &= !bits; h += 1; } self.cube(d, pos, i as usize, j, k, run as usize, h, t, off); } }
            }
        } } }
        self.planes = planes;
    }
    #[inline] fn cube(&mut self, d: usize, pos: bool, i: usize, j: usize, k: usize, w: usize, h: usize, t: u16, off: i32) { let o = (k + pos as usize) as f64; let (i, j, c) = (i as f64, j as f64, off as f64); self.out.quad(match d { 0 => [o, i + c, j], 1 => [j, o + c, i], _ => [i, j + c, o] }, w as f64, h as f64, t, d, pos, false, false); }
    // ---- everything else: each face of each box unless the neighbour hides it
    fn hidden(&self, b: &mut Blocks, j: usize, ny: i32, f: usize, r: &[f64; 4], id: u8, tr: bool) -> bool {
        if ny < 0 { return true; } if ny >= 256 { return false; } let q = self.id(j); if q == 0 { return false; } if self.kind(j) == SOLID { return true; } if b.render[q as usize] != 1 && !(tr && q == id) { return false; } covered(r, &b.shape(q, self.r.sts[j], ny < 255 && self.id(j + 1) == q).cover[OPP[f]])
    }
    /// face f of a box of the cell (x, y, z)
    fn box_face(&mut self, c: [f64; 3], b: &[f64; 6], f: usize, t: u16, tr: bool) {
        let (d, s) = (f >> 1, f & 1 == 0); let mut o = [c[0] + b[0], c[1] + b[1], c[2] + b[2]]; o[d] = c[d] + if s { b[d + 3] } else { b[d] }; let (w, h) = match d { 0 => (b[4] - b[1], b[5] - b[2]), 1 => (b[5] - b[2], b[3] - b[0]), _ => (b[3] - b[0], b[4] - b[1]) }; self.out.quad(o, w, h, t, d, s, tr, false);
    }
    /// a plant: two diagonal planes, seen from both sides, moved a little and 3/4 to 1 block tall, always the same at the same place
    fn plant(&mut self, x: i32, y: i32, z: i32, t: u16, wx: i32, wz: i32, i: usize) {
        let h = (wx.wrapping_mul(73856093) ^ wz.wrapping_mul(19349663) ^ y.wrapping_mul(83492791)) as u32; let h = (h ^ h >> 13).wrapping_mul(1274126177); let f = |v: u32| ((v & 3) as f64 - 1.5) / 6.0; let (ox, oz, ht, e) = (x as f64 + f(h), z as f64 + f(h >> 2), 0.75 + (h >> 4 & 3) as f64 / 12.0, 0.0625);
        let v = self.sample(i, y).unwrap_or([0; 4]); self.flat(v, 1 | 1 << 2 | 3 << 4 | 3 << 6); let y = y as f64; for s in [true, false] { self.out.quad([ox + e, y, oz + e], 1.0 - 2.0 * e, ht, t, 3, s, false, false); self.out.quad([ox + 1.0 - e, y, oz + e], 1.0 - 2.0 * e, ht, t, 3, s, false, true); }
    }
    fn shapes(&mut self, b: &mut Blocks, n: usize, off: i32, x0: i32, z0: i32) {
        let w = self.w; let sz = 256 * w as i32; let fluid = |s: u8, above: bool| if above { 1.0 } else { s.min(8) as f64 / 8.0 };
        for z in 0..n { for x in 0..n { let o = (x + MG + (z + MG) * w) * 256; for y in off..off + n as i32 {
            let i = o + y as usize; if self.kind(i) != CLEAR { continue; } let (id, s) = (self.id(i), self.r.sts[i]); let tr = b.render[id as usize] == 2; let tb = id as usize * 6; let c = [x as f64, y as f64, z as f64]; let side = |f: usize| (i as i32 + DY[f] + 256 * DX[f] + sz * DZ[f]) as usize;
            if b.cross[id as usize] { self.plant(x as i32, y, z as i32, b.tile[tb], x0 + x as i32, z0 + z as i32, i); continue; }
            if b.fluid[id as usize] {
                let h = fluid(s, y < 255 && self.id(i + 1) == id); if h <= 0.0 { continue; } let mut bx = [0.0, 0.0, 0.0, 1.0, h, 1.0];
                for f in 0..6 {
                    let (ny, j) = (y + DY[f], side(f)); let q = if ny < 0 { -1 } else if ny >= 256 { 0 } else { self.id(j) as i32 };
                    if f == 2 { if h >= 1.0 && q != 0 { continue; } bx[1] = 0.0; if h >= 1.0 { self.face_light(j, ny, 1, Some((i, y))); } else { self.face_light(i, y, 1, Some((i, y))); } self.box_face(c, &bx, f, b.tile[tb + f], tr); continue; }
                    if self.hidden(b, j, ny, f, &[0.0, 0.0, 1.0, if f == 3 { 1.0 } else { h }], id, false) { continue; } let mut low = 0.0; if q == id as i32 { if f == 3 { continue; } low = fluid(self.r.sts[j], ny < 255 && self.id(j + 1) == id); if low >= h { continue; } } bx[1] = low; self.face_light(j, ny, f >> 1, Some((i, y))); self.box_face(c, &bx, f, b.tile[tb + f], tr);
                }
                continue;
            }
            for q in &b.shape(id, s, false).faces { let f = q.f as usize; let (ny, j) = (y + DY[f], side(f)); if q.edge { if self.hidden(b, j, ny, f, &q.rect, id, tr) { continue; } self.face_light(j, ny, f >> 1, Some((i, y))); } else { self.face_light(i, y, f >> 1, None); } self.part_light(f >> 1, &q.b); self.box_face(c, &q.b, f, q.tile, tr); }
        } } }
    }
    // ---- liquids: a box from the cell's bottom to the surface. Where neighbours stand a little differently their surfaces run into each other: every corner is as high as the
    // mean of the cells around it. Open surfaces are merged like the ground. The 8 bits of corner shading tell which way the water goes: 32 directions, speed 0..7
    fn same(&self, b: &Blocks, i: usize) -> u16 { let l = self.lq(i) >> 8; if l == b.falling { b.water } else { l } }   // water and falling water are one body
    fn onto(&self, b: &Blocks, i: usize) -> bool { self.lq(i) >> 8 != b.falling && self.lq(i + 1) >> 8 == b.falling }   // falling water stands on what it falls into
    fn surface(&self, b: &mut Blocks, i: usize, y: i32) -> f64 { let l = self.lq(i); if l == 0 { return 0.0; } let id = self.id(i); let a = (l & 255) as i32; let up = y < 255 && self.lq(i + 1) >> 8 == l >> 8; if id == 0 { return if up { 1.0 } else { round(a as f64 / 240.0 * 8.0).max(1.0).min(8.0) / 8.0 }; } let s = b.shape(id, self.r.sts[i], false); if up && a >= s.cap { return 1.0; } round(s.height(a) * 8.0).max(1.0) / 8.0 }
    fn covers(&self, b: &mut Blocks, j: usize, ny: i32, f: usize, r: &[f64; 4]) -> bool { let q = self.id(j); q != 0 && b.render[q as usize] == 1 && covered(r, &b.shape(q, self.r.sts[j], ny < 255 && self.id(j + 1) == q).cover[OPP[f]]) }
    /// how high the same liquid stands in the column of i, against the bottom of layer y (NaN: none)
    fn stand(&self, b: &mut Blocks, i: usize, y: i32, t: u16) -> f64 {
        if y < 255 && self.same(b, i + 1) == t && !(self.lq(i) != 0 && self.onto(b, i)) { return if y < 254 && self.same(b, i + 2) == t && !self.onto(b, i + 1) { f64::NAN } else { 1.0 + self.surface(b, i + 1, y + 1) }; }
        if self.same(b, i) == t { return self.surface(b, i, y); } if y > 0 && self.id(i) == 0 && self.same(b, i - 1) == t { self.surface(b, i - 1, y - 1) - 1.0 } else { f64::NAN }
    }
    /// the corners of the surface of cell i (crn: x + 2 z); false = it is level
    fn corners(&mut self, b: &mut Blocks, i: usize, y: i32, h: f64, t: u16) -> bool {
        let sz = 256 * self.w as i32; let mut level = true; for q in 0..9 { let v = if q == 4 { h } else { self.stand(b, (i as i32 + 256 * (q % 3 - 1) + sz * (q / 3 - 1)) as usize, y, t) }; let k = if (v - h).abs() < 0.65 { v as f32 } else { f32::NAN }; self.near9[q as usize] = k; if (k as f64 - h).abs() > 1e-4 { level = false; } }
        let falls = self.lq(i) >> 8 == b.falling; if level && !falls { return false; } for c in 0..4 { let q = (c & 1) + 3 * (c >> 1); let (mut s, mut m) = (0f64, 0.0); for e in [q, q + 1, q + 3, q + 4] { let v = self.near9[e]; if !v.is_nan() { s += v as f64; m += 1.0; } } self.crn[c] = (s / m) as f32; }
        if falls { for c in 0..4i32 { let mut held = false; let (x, z) = ((c & 1) - 1, (c >> 1) - 1); for p in 0..4 { let j = (i as i32 + 256 * (x + (p & 1)) + sz * (z + (p >> 1))) as usize; let l = self.lq(j); if l != 0 && l >> 8 != b.falling { held = true; } if y > 0 { let d = self.lq(j - 1); if d != 0 && d >> 8 != b.falling && l == 0 && self.id(j - 1) == 0 && self.surface(b, j - 1, y - 1) > 0.5 { held = true; } } } if !held { self.crn[c as usize] = (self.crn[c as usize] as f64 - 0.3) as f32; } } }   // the outer edge of a fall is round
        true
    }
    /// which way the water of a cell runs: from where it stands higher to where it stands lower
    fn flow(&self, b: &mut Blocks, i: usize, y: i32, h: f64, t: u16) -> i32 {
        let sz = 256 * self.w as i32; let (mut fx, mut fz) = (0.0, 0.0); for f in [0usize, 1, 4, 5] { let j = (i as i32 + 256 * DX[f] + sz * DZ[f]) as usize; let l = self.lq(j); let d = if l != 0 && self.same(b, j) == t { h - self.surface(b, j, y) } else if self.id(j) == 0 && y > 0 { if self.lq(j - 1) != 0 { h } else if self.id(j - 1) == 0 { 1.0 } else { 0.0 } } else { 0.0 }; fx += DX[f] as f64 * d; fz += DZ[f] as f64 * d; }
        let g = hypot(fx, fz); if g > 0.3 { let s = round(2.0 + g * 4.0).min(7.0).max(1.0) as i32; (iround(fz.atan2(fx) / 6.28319 * 32.0) + 64) % 32 | s << 5 } else { 0 }
    }
    fn mark(&mut self, f: i32) { let c = &mut self.out.cur[5]; *c = (*c as i32 & !(255 << 5) | f << 5) as i16; }
    fn liquids(&mut self, b: &mut Blocks, n: usize, off: i32, merge: bool) {
        let w = self.w; let sz = 256 * w as i32; let mut planes = std::mem::take(&mut self.planes); planes.clear(); let mut foot = [0f32; 4];
        for z in 0..n { for x in 0..n { let o = (x + MG + (z + MG) * w) * 256; for y in off..off + n as i32 {
            let i = o + y as usize; let l = self.lq(i); if l == 0 { continue; } let t = self.same(b, i); let falls = l >> 8 == b.falling; let tile = b.liquid_tile[t as usize & 7]; let h = self.surface(b, i, y); if h <= 0.0 { continue; } let c = [x as f64, y as f64, z as f64]; let mut rect = [0.0, 0.0, 1.0, 1.0]; let mut bx = [0.0, 0.0, 0.0, 1.0, h, 1.0];
            let mut sole = 0; if falls && y > 0 { let d = self.lq(i - 1); if d != 0 && d >> 8 != b.falling { let s = self.surface(b, i - 1, y - 1); if self.id(i - 1) == 0 && self.corners(b, i - 1, y - 1, s, t) { foot = self.crn; sole = 2; } else if s < 1.0 { foot = [s as f32; 4]; sole = 1; } } }   // a waterfall goes down to the water, wherever that stands
            let slant = self.id(i) == 0 && !(y < 255 && self.same(b, i + 1) == t && !self.onto(b, i)) && self.corners(b, i, y, h, t); let crn = self.crn; let near9 = self.near9; let own = Some((i, y));
            for f in 0..6usize {
                let ny = y + DY[f]; if ny < 0 { continue; } let j = (i as i32 + DY[f] + 256 * DX[f] + sz * DZ[f]) as usize; let inside = ny < 256; let same = inside && self.lq(j) != 0 && self.same(b, j) == t;
                if slant && f == 2 { if h >= 1.0 && inside && self.covers(b, j, ny, f, &rect) { continue; } if h >= 1.0 { self.face_light(j, ny, 1, own); } else { self.face_light(i, y, 1, None); } let k = self.flow(b, i, y, h, t); self.mark(k); self.out.slant(c, 1, true, tile, [crn[0] as f64, crn[2] as f64, crn[1] as f64, crn[3] as f64]); continue; }
                if slant && f != 3 && !near9[(4 + DX[f] + 3 * DZ[f]) as usize].is_nan() { continue; }   // the two surfaces meet
                if f == 2 {
                    if h >= 1.0 && inside && (same && !self.onto(b, i) || self.covers(b, j, ny, f, &rect)) { continue; } bx[1] = 0.0; let lk = if h >= 1.0 { self.face_light(j, ny, 1, own) } else { self.face_light(i, y, 1, None) }; let run = self.flow(b, i, y, h, t);
                    if merge && lk >= 0 { planes.or((((run as u64 * 4194304 + lk as u64) * 512 + tile as u64) * 4096 + iround((y as f64 + h) * 8.0) as u64) * 2 + 1, n, x, 1 << z); } else { self.mark(run); self.box_face(c, &bx, f, tile, true); } continue;
                }
                if f == 3 { if same && (falls || self.surface(b, j, ny) >= 1.0) { continue; } rect[3] = 1.0; if inside && self.covers(b, j, ny, f, &rect) { continue; } bx[1] = 0.0; let lk = self.face_light(j, ny, 1, own); if merge && lk >= 0 { planes.or(((lk as u64 * 512 + tile as u64) * 4096 + y as u64 * 8) * 2, n, x, 1 << z); } else { self.mark(0); self.box_face(c, &bx, f, tile, true); } continue; }
                let mut low = 0.0; if same { low = self.surface(b, j, ny); if low >= h { continue; } } rect[1] = low; rect[3] = h; if inside && self.covers(b, j, ny, f, &rect) { continue; }
                bx[1] = low; self.face_light(j, ny, f >> 1, own); let fast = falls || self.flow(b, i, y, h, t) >> 5 > 2 || y < 255 && self.lq(i + 1) != 0; self.mark(if fast { 6 << 5 } else { 0 }); let e = f < 2; let at = [c[0] + (f == 0) as i32 as f64, c[1], c[2] + (f == 4) as i32 as f64];
                if slant { let mut h4 = [0.0; 4]; for k in 0..2 { let top = crn[if e { (f == 0) as usize + 2 * k } else { k + if f == 4 { 2 } else { 0 } }] as f64; h4[if e { k * 2 } else { k }] = low.min(top); h4[if e { k * 2 + 1 } else { k + 2 }] = top; } self.out.slant(at, f >> 1, f & 1 == 0, tile, h4); } else { self.box_face(c, &bx, f, tile, true); }
                if sole != 0 { let s0 = foot[match f { 0 => 1, 4 => 2, _ => 0 }] as f64; let s1 = foot[match f { 0 => 3, 1 => 2, 4 => 3, _ => 1 }] as f64; if s0 < 1.0 || s1 < 1.0 { let mut h4 = [1.0; 4]; h4[0] = s0.min(1.0); h4[if e { 2 } else { 1 }] = s1.min(1.0); self.out.slant([at[0], at[1] - 1.0, at[2]], f >> 1, f & 1 == 0, tile, h4); } }
            }
        } } }
        for p in 0..planes.keys.len() {
            let key = planes.keys[p]; let up = key & 1 == 1; let r = key >> 1; let y8 = r % 4096; let r = r / 4096; let t = (r % 512) as u16; let lk = r / 512; self.light_from((lk % 4194304) as i32); self.mark((lk / 4194304) as i32); let m = &mut planes.bits[p * n..(p + 1) * n];
            for x in 0..n { while m[x] != 0 { let z = m[x].trailing_zeros(); let run = (!((m[x] as u32) >> z)).trailing_zeros().min(32); let bits = if run == 32 { -1 } else { ((1i32 << run) - 1) << z }; m[x] &= !bits; let mut k = 1; while x + k < n && m[x + k] & bits == bits { m[x + k] &= !bits; k += 1; } self.out.quad([x as f64, y8 as f64 / 8.0, z as f64], run as f64, k as f64, t, 1, up, true, false); } }
        }
        self.planes = planes;
    }
}
