//! Terrain far away: flat-topped cells of `sc` blocks, tops merged into rectangles, with the crowns of trees and floating land, without players' changes.
//! It has to look like the near one from afar: a gentle slope shows the side of its top block, a steeper one soil below that, a cliff bare rock.
use crate::blocks::Blocks; use crate::quads::Quads; use crate::terrain::Gen;

/// a pseudo block: the sea seen from far away is a solid flat top
const WATER_FAR: u8 = 255;
const SIDES: [(usize, bool, i32, i32); 4] = [(0, true, 1, 0), (0, false, -1, 0), (2, true, 0, 1), (2, false, 0, -1)];
#[derive(Clone, Copy, Default)]
struct Cell { h: i32, top: i32, block: u8, roof1: i32, roof0: i32, roof: [u8; 3], tree1: i32, tree0: i32, leaf: u8, trunk: u8 }

fn face(o: &mut Quads, d: usize, s: bool, x: i32, z: i32, lo: i32, hi: i32, t: u16, sc: i32) { if hi <= lo { return; } let (a, h, w) = ([x as f64, lo as f64, z as f64], (hi - lo) as f64, sc as f64); if d == 0 { o.quad(a, h, w, t, 0, s, false, false); } else { o.quad(a, w, h, t, 2, s, false, false); } }

pub fn mesh(g: &mut Gen, b: &Blocks, o: &mut Quads, x0: i32, z0: i32, sc: i32, n: i32, trees: bool) {
    let w = n + 2; let half = sc / 2; let mut c = vec![Cell::default(); (w * w) as usize]; let i = |x: i32, z: i32| (x + 1 + (z + 1) * w) as usize; let tile = |id: u8, f: usize| if id == WATER_FAR { b.liquid_tile[b.water as usize & 7] } else { b.tile[id as usize * 6 + f] }; let modern = g.modern.is_some(); let sky = modern && g.m().sky; let ids = g.b; o.lit = false;
    for z in -1..=n { for x in -1..=n { let q = g.base(x0 + x * sc + half, z0 + z * sc + half); let k = &mut c[i(x, z)]; k.h = q.h as i32; k.top = q.water.max(q.h) as i32; } }
    for z in -1..=n { for x in -1..=n {
        let (wx, wz, k) = (x0 + x * sc + half, z0 + z * sc + half, i(x, z)); let mut q = c[k]; let h = q.h; let inside = x >= 0 && x < n && z >= 0 && z < n;
        q.block = if !inside { 0 } else if q.top > h { if g.cold(wx, wz) { ids.ice } else { WATER_FAR } } else {
            // single samples look at their real steepness only where the coarse heights say that it matters
            let st = if modern { let (mut lo, mut hi) = (h, h); for (a, b) in [(1, 0), (-1, 0), (0, 1), (0, -1)] { let v = c[i((x + a).clamp(-1, n), (z + b).clamp(-1, n))].h; lo = lo.min(v); hi = hi.max(v); } if (hi - lo) as f64 >= 1.3 * sc as f64 { -1 } else { 0 } } else { 0 }; g.surf(h, wx, wz, st) };
        if modern {
            let e = if sky { g.col(wx, wz) } else { g.base(wx, wz) }; if e.r1 != 0 { q.roof1 = e.r1 as i32 + 1; q.roof0 = e.r0 as i32; q.roof = [g.roof_block(e.r1 as i32, &e), ids.dirt, ids.stone]; } let base = if e.r1 != 0 { e.r1 as i32 } else { q.top };
            if trees { if let Some((lo, hi, leaf, trunk)) = g.stand(wx, wz) { if hi > base { q.tree1 = hi + 1; q.leaf = leaf; q.trunk = if trunk != 0 { trunk } else { leaf }; let low = lo.max(base + 1); q.tree0 = if low - base - 1 < 26 && sc > 2 { base + 1 } else { low }; } } }   // very far away a crown reaches the ground: trunks are too thin to be hit
        } else if trees && q.top == h { let (hi, lo) = g.canopy(wx, wz); if hi > h { q.tree1 = hi + 1; q.tree0 = lo; } q.leaf = ids.leaves; q.trunk = ids.leaves; }
        c[k] = q;
    } }
    let mut seen = vec![false; (n * n) as usize]; let vi = |x: i32, z: i32| (x + z * n) as usize;
    for z in 0..n { for x in 0..n {
        if seen[vi(x, z)] { continue; } let q = c[i(x, z)]; let same = |x: i32, z: i32| { let p = &c[i(x, z)]; p.top == q.top && p.block == q.block }; let mut mw = 1; while x + mw < n && !seen[vi(x + mw, z)] && same(x + mw, z) { mw += 1; }
        let mut mh = 1; while z + mh < n && (0..mw).all(|d| !seen[vi(x + d, z + mh)] && same(x + d, z + mh)) { mh += 1; } for a in 0..mh { for d in 0..mw { seen[vi(x + d, z + a)] = true; } }
        o.quad([(x * sc) as f64, (q.top + 1) as f64, (z * sc) as f64], (mh * sc) as f64, (mw * sc) as f64, tile(q.block, 2), 1, true, false, false);
    } }
    for z in 0..n { for x in 0..n {
        let q = c[i(x, z)]; if q.top > q.h { continue; } let y = q.h + 1; let mut rock = None;
        for (d, s, dx, dz) in SIDES {
            let real = c[i(x + dx, z + dz)].top + 1; let drop = y - real; let mut low = real; if x + dx < 0 || x + dx >= n || z + dz < 0 || z + dz >= n { low = low.min(y) - sc; } if low >= y { continue; }
            let (ox, oz, f) = ((x + (dx > 0) as i32) * sc, (z + (dz > 0) as i32) * sc, if d == 0 { !s as usize } else { 4 + !s as usize }); let ts = tile(q.block, f); if (drop as f64) < 1.5 * sc as f64 { face(o, d, s, ox, oz, low, y, ts, sc); continue; }
            let r = *rock.get_or_insert_with(|| g.under(q.h, x0 + x * sc + half, z0 + z * sc + half)); let m = y - (if sc > 2 { sc >> 1 } else { 1 }).min(drop >> 1); face(o, d, s, ox, oz, m, y, ts, sc); face(o, d, s, ox, oz, low, m, tile(r, f), sc);
        }
    } }
    // what floats or stands above the ground: top and bottom per cell, sides only where the neighbour's do not cover them. span: (from the top, tile)...
    for crowns in [false, true] { let ends = |k: usize| if crowns { (c[k].tree1, c[k].tree0) } else { (c[k].roof1, c[k].roof0) };
        for z in 0..n { for x in 0..n {
            let k = i(x, z); let q = &c[k]; let (t, b) = ends(k); if t == 0 { continue; } let s = sc as f64; let (px, pz) = ((x * sc) as f64, (z * sc) as f64); let (up, down) = if crowns { (tile(q.leaf, 2), tile(q.trunk, 3)) } else { (tile(q.roof[0], 2), tile(q.roof[2], 3)) };
            o.quad([px, t as f64, pz], s, s, up, 1, true, false, false); o.quad([px, b as f64, pz], s, s, down, 1, false, false, false);
            for (d, s, dx, dz) in SIDES {
                let (nt, nb) = ends(i(x + dx, z + dz)); let (ox, oz, f) = ((x + (dx > 0) as i32) * sc, (z + (dz > 0) as i32) * sc, if d == 0 { !s as usize } else { 4 + !s as usize });
                let m = (sc >> 1).max(1); let span: &[(i32, u16)] = &if crowns { [(0, tile(q.leaf, f)), (2.max(sc), tile(q.trunk, f)), (0, 0)] } else { [(0, tile(q.roof[0], f)), (m, tile(q.roof[1], f)), (m + 3, tile(q.roof[2], f))] }; let span = &span[..if !crowns { 3 } else if q.trunk != q.leaf { 2 } else { 1 }];
                let parts = if nt == 0 { [(b, t), (0, 0)] } else { [(b.max(nt), t), (b, t.min(nb))] }; for (p, e) in &parts[..if nt == 0 { 1 } else { 2 }] { for (k, sp) in span.iter().enumerate() { let u = (*e).min(t - sp.0); let v = (*p).max(if k + 1 < span.len() { t - span[k + 1].0 } else { b }); face(o, d, s, ox, oz, v, u, sp.1, sc); } }
            }
        } }
    }
    o.take(false, 0);
}

// ---- sun shadows as a map of heights above which a point sees the sun (client/render/workers/shadow.worker.js tells more)
#[derive(Default)]
pub struct Level { pub x0: i32, pub z0: i32, pub n: i32, pub cell: i32, ground: Vec<f32>, h: Vec<f32>, pub s: Vec<f32> }
impl Level {
    fn at(&self, x: f64, z: f64) -> f32 { let (i, j) = (((x - self.x0 as f64) / self.cell as f64).floor(), ((z - self.z0 as f64) / self.cell as f64).floor()); let n = self.n as f64; if i < 0.0 || j < 0.0 || i >= n || j >= n { -1.0 } else { self.s[(i + j * n) as usize] } }
    /// heights of a map (generated ones are kept and shifted when it moves), with the columns players changed: (x, z, top)...
    pub fn heights(&mut self, g: &mut Gen, x0: i32, z0: i32, n: i32, cell: i32, cols: &[f32]) {
        let nn = (n * n) as usize; let mut h = vec![f32::NAN; nn]; let (dx, dz) = (x0 - self.x0, z0 - self.z0); if self.n == n && self.cell == cell && dx % cell == 0 && dz % cell == 0 { let (di, dj) = (dx / cell, dz / cell); for j in (-dj).max(0)..n.min(n - dj) { for i in (-di).max(0)..n.min(n - di) { h[(i + j * n) as usize] = self.ground[(i + di + (j + dj) * n) as usize]; } } }
        let mut top = |x: i32, z: i32| { let k = g.height(x, z); k.max(g.canopy(x, z).0) + 1 }; let (o, e) = (cell / 2, cell - 1);
        for j in 0..n { for i in 0..n { let k = (i + j * n) as usize; if !h[k].is_nan() { continue; } let (x, z) = (x0 + i * cell, z0 + j * cell); h[k] = if cell == 1 { top(x, z) } else { top(x + o, z + o).max(top(x, z)).max(top(x + e, z)).max(top(x, z + e)).max(top(x + e, z + e)) } as f32; } }   // coarse cells: the highest of some samples, so thin ridges still cast shadows
        self.ground = h.clone(); self.x0 = x0; self.z0 = z0; self.n = n; self.cell = cell; for c in cols.chunks_exact(3) { let (i, j) = (((c[0] as f64 - x0 as f64) / cell as f64).floor() as i32, ((c[1] as f64 - z0 as f64) / cell as f64).floor() as i32); if i < 0 || j < 0 || i >= n || j >= n { continue; } let k = (i + j * n) as usize; h[k] = if cell == 1 { c[2] } else { h[k].max(c[2]) }; }
        self.h = h; self.s.clear(); self.s.resize(nn, 0.0);
    }
    /// one walk from the sun's side: S = max(own top, S one step towards the sun - what the sun sinks on the way). The walk goes row by row (a map lit from the east or west is turned for it)
    pub fn sweep(&mut self, d: [f64; 3], outer: Option<&Level>) {
        let hor = crate::js::hypot(d[0], d[2]); if d[1] <= 0.0 || hor < 1e-4 { self.s.copy_from_slice(&self.h); return; } let xm = d[0].abs() >= d[2].abs(); let (a, b) = if xm { (d[0], d[2]) } else { (d[2], d[0]) }; let r = b / a.abs(); let n = self.n as usize; let cell = self.cell as f64; let drop = (cell * hor / a.abs() * (d[1] / hor)) as f32;
        let turned = if xm { turn(&self.h, n) } else { vec![] }; let h = if xm { &turned } else { &self.h }; let mut s = std::mem::take(&mut self.s); let (o0, o1) = if xm { (self.x0, self.z0) } else { (self.z0, self.x0) }; let shift = r.floor() as i32; let f = (r - r.floor()) as f32; let g = 1.0 - f; let mut from = vec![0f32; n + 2];
        for k in 0..n {
            let (u, up) = if a > 0.0 { (n - 1 - k, n as i32 - k as i32) } else { (k, k as i32 - 1) };
            if k == 0 { for v in 0..n { let p = outer.map_or(-1.0, |o| { let (wu, wv) = (o0 as f64 + (up as f64 + 0.5) * cell, o1 as f64 + (v as f64 + r + 0.5) * cell); if xm { o.at(wu, wv) } else { o.at(wv, wu) } }); s[u * n + v] = h[u * n + v].max(p - drop); } continue; }
            // the row before, moved by the slant of the light; beyond its ends the last known value counts, or none (-1)
            let row = &s[up as usize * n..up as usize * n + n]; for (v, q) in from.iter_mut().enumerate() { let i = v as i32 + shift; *q = if i >= 0 && i < n as i32 { row[i as usize] } else { -1.0 }; } if shift == -1 { from[0] = from[1]; } else if shift >= 0 { let last = (n as i32 - shift) as usize; if last <= n { from[last] = from[last - 1]; } }
            let (o, hr, from) = (&mut s[u * n..u * n + n], &h[u * n..u * n + n], &from[..n + 1]); for v in 0..n { o[v] = hr[v].max(from[v] * g + from[v + 1] * f - drop); }
        }
        self.s = if xm { turn(&s, n) } else { s };
    }
}
fn turn(a: &[f32], n: usize) -> Vec<f32> { let mut o = vec![0f32; n * n]; for bj in (0..n).step_by(16) { for bi in (0..n).step_by(16) { for j in bj..(bj + 16).min(n) { for i in bi..(bi + 16).min(n) { o[i * n + j] = a[j * n + i]; } } } } o }

// ---- which meshes are hidden behind the land: sight lines over the generated heights (changes by players are left out, and the lowest corner of a cell counts, so nothing visible is lost)
pub struct Sight { cells: Vec<(i32, i32, i32, i16, i16)> }
impl Sight {
    pub fn new() -> Sight { Sight { cells: vec![(i32::MAX, 0, 0, 0, 0); 1 << 16] } }
    /// lowest and highest corner of a cell of c blocks
    #[inline]
    fn cell(&mut self, g: &mut Gen, x: f64, z: f64, c: i32) -> (i16, i16) {
        let (i, j) = ((x / c as f64).floor() as i32, (z / c as f64).floor() as i32); let mut h = (i as u32).wrapping_mul(0x9E3779B1) ^ (j as u32).wrapping_mul(0x85EBCA77) ^ (c as u32).wrapping_mul(0xC2B2AE3D); h ^= h >> 15; let k = h as usize & 0xffff; let e = self.cells[k]; if e.0 == i && e.1 == j && e.2 == c { return (e.3, e.4); }
        let (x, z) = (i * c, j * c); let q = [g.height(x, z), g.height(x + c, z), g.height(x, z + c), g.height(x + c, z + c)]; let (lo, hi) = (*q.iter().min().unwrap() as i16, *q.iter().max().unwrap() as i16); self.cells[k] = (i, j, c, lo, hi); (lo, hi)
    }
    fn sees(&mut self, g: &mut Gen, e: [f64; 3], p: [f64; 3]) -> bool {
        let (dx, dy, dz) = (p[0] - e[0], p[1] - e[1], p[2] - e[2]); let d = crate::js::hypot(dx, dz); let mut t = 12.0; while t < d - 8.0 { let c = if t < 250.0 { 4 } else if t < 900.0 { 16 } else { 64 }; let f = t / d; if self.cell(g, e[0] + dx * f, e[2] + dz * f, c).0 as f64 > e[1] + dy * f + 1.0 { return false; } t += (c as f64).max(t * 0.03); } true
    }
    /// boxes: (id, x0, y0, z0, x1, y1, z1)...; the ids of those that cannot be seen
    pub fn hidden(&mut self, g: &mut Gen, e: [f64; 3], boxes: &[f32]) -> Vec<i32> {
        let sea = g.sea; let mut out = vec![];
        for b in boxes.chunks_exact(7) {
            let v: [f64; 7] = std::array::from_fn(|i| b[i] as f64); if crate::js::hypot((v[1] - e[0]).max(0.0).max(e[0] - v[4]), (v[3] - e[2]).max(0.0).max(e[2] - v[6])) < 64.0 { continue; }
            let n = (((v[4] - v[1]) / 48.0).ceil() as i32).max(4).min(12); let mut vis = false; 'a: for i in 0..=n { for j in 0..=n { let x = v[1] + (v[4] - v[1]) * i as f64 / n as f64; let z = v[3] + (v[6] - v[3]) * j as f64 / n as f64; let y = ((self.cell(g, x, z, 4).1 as i32).max(sea) as f64 + 9.0).min(v[5]).max(v[2]); if self.sees(g, e, [x, y, z]) { vis = true; break 'a; } } } if !vis { out.push(v[0] as i32); }
        }
        out
    }
}
