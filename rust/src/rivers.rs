//! Rivers: from the mountains to the sea, wider downstream, joining, with waterfalls. The land is made first (Relief::land); rivers only cut into it.
//!
//! Drainage: on a grid of nodes (each nudged a little off the grid) every node flows to its lowest neighbour on the land smoothed over a few nodes; out of a hollow
//! straight to the nearest lower node (a gorge through the rim), and where there is none it ends in a pool. Only nearby land decides, so tiles agree. Rain gathers
//! downstream; where enough has gathered there is a river, as wide as the square root of what it carries. Worked out in tiles with a margin around them.
//!
//! Shape: each node owns a piece from halfway after the node upstream to halfway before the node downstream. The surface never rises downstream; where it would have to
//! drop faster than `slope` it falls at the end of the piece: a waterfall, which also starts a new stretch (`part`) of the river.
//!
//! A tile is the dearest thing of the whole generator (20,000 heights). Threads hand them around: Tile::bytes / Tile::read (client/render/workers/Pool.js).
use crate::js::*; use crate::relief::{Relief, RiverCfg}; use std::rc::Rc;

#[derive(Clone, Copy, Default, Debug)]
pub struct Fall { pub top: f64, pub x: f64, pub z: f64, pub key: f64 }
/// the river near a column: distance to its middle, half its width, its surface, the way it runs (length 1), how hard...
#[derive(Clone, Copy, Default)]
pub struct River { pub d: f64, pub w: f64, pub top: f64, pub dx: f64, pub dz: f64, pub k: f64, pub part: f64, pub source: bool, pub mouth: bool, pub wall: f64, pub pool: bool, pub fall: Option<Fall> }
pub struct Piece { len: f64, s0: f64, slope: f64, w0: f64, w1: f64, part: f64, key: f64, fall_top: f64, k: f64, wall: f64, source: bool, mouth: bool, pool: bool, pts: Vec<[f64; 2]>, box4: [f64; 4] }
const PAD: i32 = 8;
/// the pieces that reach a tile, and which of them reach each cell of it (and PAD cells around)
pub struct Tile { pieces: Vec<Piece>, start: Vec<u32>, list: Vec<u16>, c0: i32, d0: i32, n: i32 }
impl Tile {
    fn new(ti: i32, tj: i32, mut pieces: Vec<Piece>, grid: i32, tile: i32, valley: f64) -> Tile {
        let (c0, d0, n) = (ti * tile - PAD, tj * tile - PAD, tile + 2 * PAD); let g = grid as f64; let mut count = vec![0u32; (n * n) as usize + 1]; let mut list = vec![];
        for q in &mut pieces { let (mut a0, mut a1, mut b0, mut b1) = (f64::INFINITY, f64::NEG_INFINITY, f64::INFINITY, f64::NEG_INFINITY); for p in &q.pts { a0 = a0.min(p[0]); a1 = a1.max(p[0]); b0 = b0.min(p[1]); b1 = b1.max(p[1]); } q.box4 = [a0, a1, b0, b1]; }
        for pass in 0..2 {
            for (k, q) in pieces.iter().enumerate() {
                let [a0, a1, b0, b1] = q.box4; let r = q.w0.max(q.w1) + valley + 2.0;
                for cz in (((b0 - r) / g).floor() as i32 - d0).max(0)..=(((b1 + r) / g).floor() as i32 - d0).min(n - 1) { for cx in (((a0 - r) / g).floor() as i32 - c0).max(0)..=(((a1 + r) / g).floor() as i32 - c0).min(n - 1) {
                    let c = (cx + cz * n) as usize; if pass == 0 { count[c + 1] += 1; } else { list[count[c] as usize] = k as u16; count[c] += 1; }
                } }
            }
            if pass == 0 { for c in 0..(n * n) as usize { count[c + 1] += count[c]; } list = vec![0u16; count[(n * n) as usize] as usize]; }
        }
        for c in (1..=(n * n) as usize).rev() { count[c] = count[c - 1]; } count[0] = 0; Tile { pieces, start: count, list, c0, d0, n }
    }
    #[inline]
    fn at(&self, cx: i32, cz: i32) -> &[u16] { let (a, b) = (cx - self.c0, cz - self.d0); if a < 0 || b < 0 || a >= self.n || b >= self.n { return &[]; } let c = (a + b * self.n) as usize; &self.list[self.start[c] as usize..self.start[c + 1] as usize] }
    /// the tile as numbers, to be sent to another thread
    pub fn numbers(&self) -> Vec<f64> { let mut o = vec![self.pieces.len() as f64]; for p in &self.pieces { o.extend([p.len, p.s0, p.slope, p.w0, p.w1, p.part, p.key, p.fall_top, p.k, p.wall, p.source as i32 as f64, p.mouth as i32 as f64, p.pool as i32 as f64, p.pts.len() as f64]); for q in &p.pts { o.extend(q); } } o }
    pub fn read(ti: i32, tj: i32, a: &[f64], c: &RiverCfg) -> Tile {
        let mut i = 1; let mut pieces = vec![]; for _ in 0..a[0] as usize { let p = &a[i..]; let n = p[13] as usize; pieces.push(Piece { len: p[0], s0: p[1], slope: p[2], w0: p[3], w1: p[4], part: p[5], key: p[6], fall_top: p[7], k: p[8], wall: p[9], source: p[10] != 0.0, mouth: p[11] != 0.0, pool: p[12] != 0.0, pts: (0..n).map(|q| [p[14 + q * 2], p[15 + q * 2]]).collect(), box4: [0.0; 4] }); i += 14 + n * 2; }
        Tile::new(ti, tj, pieces, c.grid, c.tile, c.valley)
    }
}

const NODES: usize = 1 << 17;
/// tiles are small (some 100 KB): enough of them for the farthest view, or they would be worked out again and again
const KEEP: usize = 160;
pub struct Rivers { pub tiles: Vec<(i32, i32, Rc<Tile>)>, last: Option<(i32, i32, Rc<Tile>)>, nodes: Vec<(i32, i32, f32, f32)>, span: f64, reach: f64, pub made: Vec<(i32, i32)> }
impl Rivers { pub fn new(c: &RiverCfg) -> Rivers { Rivers { tiles: vec![], last: None, nodes: vec![], span: (c.tile * c.grid) as f64, reach: c.widest.max(c.pool[1] * 1.5) + c.valley, made: vec![] } } }

/// a node's own piece: where it starts and ends, the surface at both ends
#[derive(Clone, Copy)]
struct Ends { st: [f64; 2], e: [f64; 2], s0: f64, s1: f64, l: f64, falls: bool, slope: f64, end: f64 }
struct Net<'a> { p: Vec<[f64; 2]>, up: Vec<i32>, down: Vec<i32>, s: Vec<f32>, acc: Vec<f32>, h: Vec<f32>, c: &'a RiverCfg, sea: f64 }
impl Net<'_> {
    #[inline]
    fn riv(&self, k: i32) -> bool { k >= 0 && self.acc[k as usize] as f64 >= self.c.min && self.h[k as usize] as f64 >= self.sea - 1.0 }
    fn ends(&self, k: usize) -> Ends {
        let (u, d, p, sea, c) = (self.up[k], self.down[k], self.p[k], self.sea, self.c); let s = |i: i32| self.s[i as usize] as f64; let sk = self.s[k] as f64; let s0 = if u >= 0 { (s(u) + sk) / 2.0 } else { sk };
        let on = if u >= 0 { let q = self.p[u as usize]; [p[0] - q[0], p[1] - q[1]] } else { [c.grid as f64, 0.0] };   // the way it came: on along it where it has nowhere to go
        let (e, s1);
        if self.riv(d) { let q = self.p[d as usize]; if self.up[d as usize] == k as i32 { e = [(p[0] + q[0]) / 2.0, (p[1] + q[1]) / 2.0]; s1 = (sk + s(d)) / 2.0; } else { e = q; s1 = s(d); } }
        else if d >= 0 { let q = self.p[d as usize]; e = [q[0] + (q[0] - p[0]) * 0.9, q[1] + (q[1] - p[1]) * 0.9]; s1 = sea; }   // into the sea: on past the node, which may still stand on the beach
        else { let f = if d == -2 { 1.6 } else { 1.0 }; e = [p[0] + on[0] * f, p[1] + on[1] * f]; s1 = if d == -2 { sea } else { sk }; }
        let st = if u >= 0 { let q = self.p[u as usize]; [(q[0] + p[0]) / 2.0, (q[1] + p[1]) / 2.0] } else { p }; let l = hypot(e[0] - p[0], e[1] - p[1]) + hypot(p[0] - st[0], p[1] - st[1]); let drop = s0 - s1; let falls = drop > c.slope * l + c.fall;
        Ends { st, e, s0, s1, l, falls, slope: if falls { c.slope } else { (drop / l.max(1.0)).max(0.0) }, end: if falls { s0 - c.slope * l } else { s1 } }
    }
}

impl Relief {
    fn node_at(&self, i: i32, j: i32) -> [f64; 2] { let g = self.cfg.rivers.grid as f64; [(i as f64 + 0.5 + (self.no.hash(i * 7 + 3, j * 11 - 5) - 0.5) * 0.5) * g, (j as f64 + 0.5 + (self.no.hash(i * 13 - 9, j * 5 + 7) - 0.5) * 0.5) * g] }
    /// height and rain of a node (tiles overlap by their margins: each node is worked out once)
    fn node(&mut self, i: i32, j: i32) -> (f32, f32) {
        if self.riv.nodes.is_empty() { self.riv.nodes = vec![(i32::MAX, 0, 0.0, 0.0); NODES]; }
        let k = (i.wrapping_mul(73856093) ^ j.wrapping_mul(19349663)) as usize & (NODES - 1); let n = self.riv.nodes[k]; if n.0 == i && n.1 == j { return (n.2, n.3); }
        let [x, z] = self.node_at(i, j); let h = self.land(x, z).h; let m = self.fields(x, z).m; let r = 0.2 + 1.3 * m + self.cfg.rivers.high_rain * ((h - self.sea - 40.0) / 100.0).max(0.0).min(1.0);   // mountains catch more rain
        self.riv.nodes[k] = (i, j, h as f32, r as f32); (h as f32, r as f32)
    }
    fn width(&self, acc: f32) -> f64 { let c = &self.cfg.rivers; c.widest.min(c.narrowest + c.widen * (acc as f64 - c.min).max(0.0).sqrt()) }
    fn build(&mut self, ti: i32, tj: i32) -> Tile {
        let (tn, m, g, esc) = { let c = &self.cfg.rivers; (c.tile, c.margin, c.grid, c.escape) }; let w = tn + 2 * m; let (i0, j0, n) = (ti * tn - m, tj * tn - m, (w * w) as usize); let wu = w as usize; let sea = self.sea;
        let (mut h, mut rain) = (vec![0f32; n], vec![0f32; n]); for b in 0..w { for a in 0..w { let q = self.node(i0 + a, j0 + b); let k = (a + b * w) as usize; h[k] = q.0; rain[k] = q.1; } }
        // where each node runs to (-2 = it is in the sea, -1 = nowhere), on the land smoothed over 5 x 5 nodes: few hollows are left in it
        let mut hs = vec![0f32; n]; for b in 0..w { for a in 0..w { let (mut t, mut c) = (0f64, 0f64); for q in (b - 2).max(0)..=(b + 2).min(w - 1) { for p in (a - 2).max(0)..=(a + 2).min(w - 1) { t += h[(p + q * w) as usize] as f64; c += 1.0; } } hs[(a + b * w) as usize] = (t / c) as f32; } }
        let mut down = vec![-1i32; n]; let hsf = |i: usize| hs[i] as f64;
        // the cells around a hollow, the nearest first, in the order they would be looked at (ties: the first one)
        let mut around: Vec<(f64, i32, i32)> = vec![]; for q in -esc..=esc { for p in -esc..=esc { if p.abs().max(q.abs()) >= 2 { around.push((hypot(p as f64, q as f64), p, q)); } } } around.sort_by(|a, b| a.0.total_cmp(&b.0));
        for b in 0..w { for a in 0..w {
            let k = (a + b * w) as usize; if (h[k] as f64) < sea { down[k] = -2; continue; } let (mut best, mut bs) = (-1i32, 0f64);
            for q in -1..=1 { for p in -1..=1 { if p == 0 && q == 0 { continue; } let (c, d) = (a + p, b + q); if c < 0 || d < 0 || c >= w || d >= w { continue; } let o = (c + d * w) as usize; let s = (hsf(k) - hsf(o)) / if p != 0 && q != 0 { 1.414 } else { 1.0 }; if s > bs { bs = s; best = o as i32; } } }
            if best < 0 {   // a hollow: straight to the nearest lower one, through the rim. It is lower, so no river ever runs in a circle
                let (mut lo, mut to) = (f64::INFINITY, (-1i32, 0i32));
                for &(d, p, q) in &around { if d - 5.12 >= lo { break; } let (c, e) = (a + p, b + q); if c < 0 || e < 0 || c >= w || e >= w { continue; } let o = (c + e * w) as usize; if hsf(o) >= hsf(k) - 0.5 { continue; } let v = d + (hsf(o) - hsf(k)) * 0.02; let at = (o as i32, 0); if v < lo || (v == lo && o as i32 > -1 && (o as i32) < to.0) { lo = v; to = at; } }
                best = to.0;
            }
            down[k] = best;
        } }
        for k in 0..n { let d = down[k]; if d >= 0 && down[d as usize] == k as i32 { down[k] = if hsf(k) < hsf(d as usize) { -1 } else { down[k] }; } }   // two that would run into each other: the lower is the end
        // rain gathers downstream (every node after all that run into it)
        let mut indeg = vec![0i32; n]; let mut acc = rain; let mut order: Vec<u32> = Vec::with_capacity(n); for k in 0..n { if down[k] >= 0 { indeg[down[k] as usize] += 1; } } for k in 0..n { if indeg[k] == 0 { order.push(k as u32); } }
        let mut head = 0; while head < order.len() { let k = order[head] as usize; head += 1; let d = down[k]; if d >= 0 { let d = d as usize; acc[d] = (acc[d] as f64 + acc[k] as f64) as f32; indeg[d] -= 1; if indeg[d] == 0 { order.push(d as u32); } } }
        // surfaces, the biggest stream into each node, stretches
        let p: Vec<[f64; 2]> = (0..n).map(|k| self.node_at(i0 + (k % wu) as i32, j0 + (k / wu) as i32)).collect();
        let me = &*self; let c = &me.cfg.rivers; let mut t = Net { p, up: vec![-1; n], down, s: vec![f32::INFINITY; n], acc, h, c, sea }; let id = |k: usize| (i0 as f64 + (k % wu) as f64) * 1048576.0 + (j0 as f64 + (k / wu) as f64);
        for &k in &order { let k = k as usize; if !t.riv(k as i32) { continue; } t.s[k] = sea.max((t.s[k] as f64).min(t.h[k] as f64 - c.incision)) as f32; let d = t.down[k]; if t.riv(d) { let d = d as usize; t.s[d] = t.s[d].min(t.s[k]); if t.up[d] < 0 || t.acc[k] > t.acc[t.up[d] as usize] { t.up[d] = k as i32; } } }
        let (mut part, mut fall_in) = (vec![0f64; n], vec![false; n]);
        for &k in &order { let k = k as usize; if !t.riv(k as i32) { continue; } let u = t.up[k]; fall_in[k] = u >= 0 && t.ends(u as usize).falls; part[k] = if u < 0 || fall_in[k] { id(k) } else { part[u as usize] }; }
        let (span, reach) = (me.riv.span, me.riv.reach); let gf = g as f64; let (x0, x1, z0, z1) = (ti as f64 * span - reach - gf, (ti + 1) as f64 * span + reach + gf, tj as f64 * span - reach - gf, (tj + 1) as f64 * span + reach + gf); let mut pieces = vec![];
        for k in 0..n {
            if !t.riv(k as i32) { continue; } let (p, f) = (t.p[k], t.ends(k));   // every piece that reaches the tile (one that cuts out of a hollow can come from far)
            if p[0].max(f.st[0]).max(f.e[0]) < x0 || p[0].min(f.st[0]).min(f.e[0]) > x1 || p[1].max(f.st[1]).max(f.e[1]) < z0 || p[1].min(f.st[1]).min(f.e[1]) > z1 { continue; }
            let (u, d) = (t.up[k], t.down[k]);
            // the curve, with a meander across it: whole waves (zero at both ends and in the middle, where side rivers come in)
            let mw = round(f.l / c.meander[1]).min(6.0).max(1.0); let nn = (6.0 * mw + 2.0 * round(f.l / 32.0)).min(40.0).max(6.0) as usize; let (cx, cz) = (f.e[0] - f.st[0], f.e[1] - f.st[1]); let cl = { let l = hypot(cx, cz); if l == 0.0 { 1.0 } else { l } };
            let hid = |m: f64, s: i32| me.no.hash((id(k) % m) as i32, s); let ma = (f.l * c.meander[0]).min(c.meander[2] + f.l * c.meander[3]) * (0.45 + 0.55 * hid(65521.0, 17)) * if hid(65519.0, 3) < 0.5 { -1.0 } else { 1.0 };
            let mut pts = Vec::with_capacity(nn + 1); for s in 0..=nn { let q = s as f64 / nn as f64; let (a, b, cc) = ((1.0 - q) * (1.0 - q), 2.0 * q * (1.0 - q), q * q); let m = ma * (6.283 * mw * q).sin(); pts.push([a * f.st[0] + b * p[0] + cc * f.e[0] - cz / cl * m, a * f.st[1] + b * p[1] + cc * f.e[1] + cx / cl * m]); }
            let mut pl = 0.0; for s in 0..nn { pl += hypot(pts[s + 1][0] - pts[s][0], pts[s + 1][1] - pts[s][1]); }
            let wk = me.width(t.acc[k]); let w0 = if u >= 0 { (me.width(t.acc[u as usize]) + wk) / 2.0 } else { wk * 0.7 }; let w1 = if t.riv(d) && t.up[d as usize] == k as i32 { (wk + me.width(t.acc[d as usize])) / 2.0 } else { wk }; let fall_top = if fall_in[k] { t.ends(u as usize).end } else { 0.0 };
            if d == -1 {   // it ends in a hollow of the land: there it stands as a lake (no rain escapes it), as big as what flows in
                let on = [f.e[0] - p[0], f.e[1] - p[1]]; let l = { let l = hypot(on[0], on[1]); if l == 0.0 { 1.0 } else { l } }; let r = c.pool[1].min(c.pool[0] + wk * c.pool[2]); let mid = [f.e[0] + on[0] / l * r * 0.45, f.e[1] + on[1] / l * r * 0.45]; let mut lp = vec![];
                for s in 0..=6 { let q = s as f64 / 6.0 - 0.5; let side = (q * 6.283).sin() * r * 0.25 * (hid(65521.0, 29) - 0.5); lp.push([mid[0] + on[0] / l * q * r * 0.9 - on[1] / l * side, mid[1] + on[1] / l * q * r * 0.9 + on[0] / l * side]); }   // long, a little bent
                pieces.push(Piece { box4: [0.0; 4], pts: lp, len: 1.0, s0: f.end, slope: 0.0, w0: r * 0.7, w1: r * 0.7, part: part[k], key: id(k) + 0.5, source: false, mouth: false, fall_top: 0.0, k: 0.2, wall: c.wall[0], pool: true });
            }
            pieces.push(Piece { box4: [0.0; 4], pts, len: pl, s0: f.s0, slope: f.slope * f.l / pl.max(1.0), w0, w1, part: part[k], key: id(k), source: u < 0, mouth: (d >= 0 && !t.riv(d)) || d == -2 || f.s1 <= sea + 0.3, fall_top, k: (0.35 + f.slope * 9.0).min(1.3), wall: c.wall[0] + (c.wall[1] - c.wall[0]) * ((t.h[k] as f64 - sea - 30.0) / 70.0).max(0.0).min(1.0), pool: false });
        }
        Tile::new(ti, tj, pieces, g, tn, c.valley)
    }
    pub fn tile(&mut self, ti: i32, tj: i32) -> Rc<Tile> {
        if let Some((a, b, t)) = &self.riv.last { if *a == ti && *b == tj { return t.clone(); } }
        let t = if let Some(k) = self.riv.tiles.iter().position(|q| q.0 == ti && q.1 == tj) { let q = self.riv.tiles.remove(k); let t = q.2.clone(); self.riv.tiles.push(q); t } else { let t = Rc::new(self.build(ti, tj)); self.riv.made.push((ti, tj)); self.keep(ti, tj, t.clone()); t };
        self.riv.last = Some((ti, tj, t.clone())); t
    }
    pub fn has_tile(&self, ti: i32, tj: i32) -> bool { self.riv.tiles.iter().any(|q| q.0 == ti && q.1 == tj) }
    pub fn keep(&mut self, ti: i32, tj: i32, t: Rc<Tile>) { if self.has_tile(ti, tj) { return; } if self.riv.tiles.len() >= KEEP { self.riv.tiles.remove(0); } self.riv.tiles.push((ti, tj, t)); }
    fn tile_of(&mut self, x: f64, z: f64) -> Rc<Tile> { let s = self.riv.span; self.tile((x / s).floor() as i32, (z / s).floor() as i32) }
    /// the piece of river nearest to a column, or None when none is near enough to shape it
    pub fn river(&mut self, xi: i32, zi: i32) -> Option<River> {
        if self.cfg.rivers.off { return None; } let t = self.tile_of(xi as f64, zi as f64); let c = &self.cfg.rivers; let list = t.at(xi.div_euclid(c.grid), zi.div_euclid(c.grid)); if list.is_empty() { return None; }
        let (px, pz) = (xi as f64 + 0.5, zi as f64 + 0.5); let (mut best, mut bv, mut bd, mut bu, mut bs, mut bx, mut bz): (Option<&Piece>, f64, f64, f64, f64, f64, f64) = (None, f64::INFINITY, 0.0, 0.0, 0.0, 0.0, 0.0);
        for &n in list {
            let q = &t.pieces[n as usize]; { let b = &q.box4; let (ox, oz) = ((b[0] - px).max(px - b[1]).max(0.0), (b[2] - pz).max(pz - b[3]).max(0.0)); let r = q.w0.max(q.w1) + bv.min(c.valley) + 1e-6; if r < 0.0 || ox * ox + oz * oz > r * r { if ox > 0.0 || oz > 0.0 { continue; } } }   /* too far to be the nearest */
            let mut arc = 0.0; let ql = q.len.max(1.0);
            for s in 0..q.pts.len() - 1 {
                let ([ax, az], [cx, cz]) = (q.pts[s], q.pts[s + 1]); let (vx, vz) = (cx - ax, cz - az); let l2 = { let l = vx * vx + vz * vz; if l == 0.0 { 1.0 } else { l } }; let u = (((px - ax) * vx + (pz - az) * vz) / l2).min(1.0).max(0.0); let (ex, ez) = (px - ax - vx * u, pz - az - vz * u); let d = (ex * ex + ez * ez).sqrt(); let l = l2.sqrt();
                let f = (arc + u * l) / ql; let w = q.w0 + (q.w1 - q.w0) * f; if d - w > bv + 1e-6 && !q.pool { arc += l; continue; } let d = hypot(ex, ez); let v = d - w - if q.pool && d < w { 1e3 } else { 0.0 };   // inside a pool, the pool (level) and not the river running into it
                if v < bv { bv = v; best = Some(q); bd = d; bu = f; bs = arc + u * l; bx = vx / l; bz = vz / l; } arc += l;
            }
        }
        let q = best?; if bv > c.valley { return None; } let along = bx.abs() >= bz.abs(); let sg = |v: f64| if v > 0.0 { 1.0 } else if v < 0.0 { -1.0 } else { 0.0 };
        Some(River { d: bd, w: q.w0 + (q.w1 - q.w0) * bu, top: q.s0 - q.slope * bs.min(q.len), dx: bx, dz: bz, k: q.k, part: q.part, source: q.source && bs < 3.0, mouth: q.mouth && bu > 0.9, wall: q.wall, pool: q.pool,
            fall: (q.fall_top != 0.0 && bs < 1.25).then(|| Fall { top: q.fall_top, x: if along { -sg(bx) } else { 0.0 }, z: if along { 0.0 } else { -sg(bz) }, key: q.key }) })
    }
    /// columns below the edge of a fall within r blocks of a point
    pub fn falls(&mut self, x: f64, z: f64, r: f64) -> Vec<i32> {
        if self.cfg.rivers.off { return vec![]; } let s = self.riv.span; let (mut out, mut seen) = (vec![], vec![]);
        for tz in ((z - r) / s).floor() as i32..=((z + r) / s).floor() as i32 { for tx in ((x - r) / s).floor() as i32..=((x + r) / s).floor() as i32 {
            let t = self.tile(tx, tz); for q in &t.pieces {
                if q.fall_top == 0.0 || seen.contains(&q.key.to_bits()) { continue; } let [sx, sz] = q.pts[0]; if hypot(sx - x, sz - z) > r { continue; } seen.push(q.key.to_bits());
                let e = q.w0.max(q.w1).ceil() as i32 + 2; let (fx, fz) = (sx.floor() as i32, sz.floor() as i32); for b in fz - e..=fz + e { for a in fx - e..=fx + e { if let Some(c) = self.river(a, b) { if c.fall.is_some() && c.d < c.w { out.extend([a, b]); } } } }
            }
        } }
        out
    }
    /// is any river (its channel and banks) within r blocks? (lakes and ponds keep away)
    pub fn river_near(&mut self, x: f64, z: f64, r: f64) -> bool {
        if self.cfg.rivers.off { return false; } let t = self.tile_of(x, z); let g = self.cfg.rivers.grid; let gf = g as f64;
        for b in ((z - r) / gf).floor() as i32..=((z + r) / gf).floor() as i32 { for a in ((x - r) / gf).floor() as i32..=((x + r) / gf).floor() as i32 { if !t.at(a, b).is_empty() { if let Some(q) = self.river(a * g + g / 2, b * g + g / 2) { if q.d - q.w < r { return true; } } } } } false
    }
}
