//! VibeCraft's heavy arithmetic: the world generator, light, meshes, shadows, culling. Built by tools/rust.mjs into shared/native/wasm.js, which is committed: whoever does not
//! touch Rust needs no Rust. Every thread has its own copy of all this (one instance = one world); JavaScript talks to it in shared/worldgen/Terrain.js (the world) and
//! client/render/workers/native.js (meshes, light, shadows). Numbers go in and out through one array of f64 (`io`) and through plain memory.
#![allow(clippy::missing_safety_doc, static_mut_refs)]
mod blocks; mod caves; mod far; mod feature; mod js; mod json; mod light; mod mesh; mod noise; mod quads; mod relief; mod rivers; mod terrain;
use std::alloc::{alloc as grab, dealloc, Layout}; use terrain::{Buf, Gen};

const IO: usize = 4096;
struct App { g: Gen, b: Option<blocks::Blocks>, m: Option<mesh::Mesher>, held: mesh::Mesher, held_at: [i32; 4], held_out: Vec<[u8; 3]>, levels: [far::Level; 2], sight: Option<far::Sight>, bytes: Vec<u8>, words: Vec<i32>, nums: Vec<f64> }
static mut APP: Option<App> = None; static mut OUT: [f64; IO] = [0.0; IO]; static mut WOODED: f32 = 0.0;
fn app() -> &'static mut App { unsafe { APP.as_mut().unwrap() } }
fn out(a: &[f64]) -> i32 { unsafe { OUT[..a.len()].copy_from_slice(a); } 1 }
unsafe fn slice<'a, T>(p: *const T, n: usize) -> &'a [T] { if n == 0 { &[] } else { std::slice::from_raw_parts(p, n) } }

#[link(wasm_import_module = "env")]
extern "C" { fn fail(p: *const u8, n: usize); }

#[no_mangle] pub extern "C" fn alloc(n: usize) -> *mut u8 { unsafe { grab(Layout::from_size_align_unchecked(n.max(8), 8)) } }
#[no_mangle] pub unsafe extern "C" fn free(p: *mut u8, n: usize) { dealloc(p, Layout::from_size_align_unchecked(n.max(8), 8)) }
#[no_mangle] pub extern "C" fn io() -> *mut f64 { unsafe { OUT.as_mut_ptr() } }
/// settings: JSON (shared/worldgen/Terrain.js, `settings`)
#[no_mangle] pub unsafe extern "C" fn init(p: *const u8, n: usize) {
    std::panic::set_hook(Box::new(|i| { let s = i.to_string(); unsafe { fail(s.as_ptr(), s.len()) } })); let g = Gen::new(&json::J::parse(std::str::from_utf8(slice(p, n)).unwrap()));
    APP = Some(App { g, b: None, m: None, held: mesh::Mesher::new(), held_at: [i32::MIN; 4], held_out: vec![], levels: Default::default(), sight: None, bytes: vec![], words: vec![], nums: vec![] });
}
// ---- the world, one column or cell at a time
#[no_mangle] pub extern "C" fn height(x: i32, z: i32) -> i32 { app().g.height(x, z) }
#[no_mangle] pub extern "C" fn water_at(x: i32, z: i32) -> i32 { app().g.water_at(x, z) }
#[no_mangle] pub extern "C" fn biome(x: i32, z: i32) -> i32 { app().g.col(x, z).biome as i32 }
#[no_mangle] pub extern "C" fn cold(x: i32, z: i32) -> i32 { app().g.cold(x, z) as i32 }
#[no_mangle] pub extern "C" fn temperature(x: i32, z: i32) -> f64 { app().g.temperature(x, z) }
#[no_mangle] pub extern "C" fn mount(x: i32, z: i32) -> f64 { app().g.col(x, z).mount as f64 }
#[no_mangle] pub extern "C" fn surf(h: i32, x: i32, z: i32, st: i32) -> i32 { app().g.surf(h, x, z, st) as i32 }
#[no_mangle] pub extern "C" fn under(h: i32, x: i32, z: i32) -> i32 { app().g.under(h, x, z) as i32 }
#[no_mangle] pub extern "C" fn cell(x: i32, y: i32, z: i32) -> u32 { app().g.cell(x, y, z) }
#[no_mangle] pub extern "C" fn liquid(x: i32, y: i32, z: i32) -> i32 { app().g.gen_liquid(x, y, z) as i32 }
#[no_mangle] pub extern "C" fn ore_at(x: i32, y: i32, z: i32) -> i32 { app().g.ore_at(x, y, z) as i32 }
#[no_mangle] pub extern "C" fn hash(x: i32, z: i32) -> f64 { app().g.no.hash(x, z) }
#[no_mangle] pub extern "C" fn canopy_top(x: i32, z: i32) -> i32 { app().g.canopy(x, z).0 }
#[no_mangle] pub extern "C" fn canopy_bottom(x: i32, z: i32) -> i32 { app().g.canopy(x, z).1 }
/// floor << 8 | ceiling of the floating ground over a column, 0 = none
#[no_mangle] pub extern "C" fn roof(x: i32, z: i32) -> i32 { let c = app().g.col(x, z); (c.r0 as i32) << 8 | c.r1 as i32 }
/// -> io: c, e, w, t (with height), m, v, mount, slope of the land, slope of the ground, height, water, biome, kind of place
#[no_mangle] pub extern "C" fn fields(x: i32, z: i32) { let g = &mut app().g; let c = g.col(x, z); let r = &mut g.m().relief; let f = r.fields(x as f64, z as f64); let l = r.land(x as f64, z as f64); out(&[f.c, f.e, f.w, c.t as f64, f.m, f.v, l.mount, l.slope, c.slope as f64, c.h as f64, if c.water > c.h { c.water as f64 } else { 0.0 }, c.biome as f64, c.cls as f64]); }
/// the slow maps alone, anywhere (looking far and wide) -> io: c, e, w, t, m, isle, bridge, v
#[no_mangle] pub extern "C" fn climate(x: f64, z: f64) { let f = app().g.m().relief.fields(x, z); out(&[f.c, f.e, f.w, f.t, f.m, f.isle, f.bridge, f.v]); }
/// the river in a column -> io: dx, dz, k, top, part, source, mouth, pool, lowest water cell, fall?, its top, x, z, key. 0 = none
#[no_mangle] pub extern "C" fn course(x: i32, z: i32) -> i32 { let g = &mut app().g; let c = g.col(x, z); if c.top == 0.0 { return 0; } let Some(q) = g.m().relief.river(x, z) else { return 0 }; if q.d >= q.w { return 0; } let f = q.fall.unwrap_or_default(); let b = |v: bool| v as i32 as f64; out(&[q.dx, q.dz, q.k, q.top, q.part, b(q.source), b(q.mouth), b(q.pool), c.h as f64 + 1.0, b(q.fall.is_some()), f.top, f.x, f.z, f.key]) }
/// columns under falls near a point: count, the numbers are at `words`
#[no_mangle] pub extern "C" fn falls(x: f64, z: f64, r: f64) -> usize { let a = app(); a.words = a.g.m().relief.falls(x, z, r); a.words.len() }
#[no_mangle] pub extern "C" fn words() -> *const i32 { app().words.as_ptr() }
/// rare landforms near a point -> io: kind, x, z, r, top each; count
#[no_mangle] pub extern "C" fn spots(x: f64, z: f64, r: f64) -> usize { let s = app().g.m().relief.spots_within(x, z, r); let n = s.len().min(IO / 5); let v: Vec<f64> = s[..n].iter().flat_map(|s| [s.kind as i32 as f64, s.x as f64, s.z as f64, s.r, s.top]).collect(); out(&v); n }
fn thing(t: Option<feature::Thing>) -> i32 { t.map_or(0, |t| out(&[t.x as f64, t.h as f64, t.z as f64, t.name as f64, t.vi as f64])) }
#[no_mangle] pub extern "C" fn landmark(cx: i32, cz: i32) -> i32 { thing(app().g.landmark(cx, cz)) }
#[no_mangle] pub extern "C" fn oak(cx: i32, cz: i32) -> i32 { app().g.oak(cx, cz).map_or(0, |t| out(&[t.0 as f64, t.1 as f64, t.2 as f64])) }
// caves
#[no_mangle] pub extern "C" fn cave(x: i32, z: i32) -> i32 { let c = app().g.cave(x, z); (c.k as i32) << 16 | (c.f as i32) << 8 | c.b as i32 }
#[no_mangle] pub extern "C" fn holed(x: i32, z: i32, h: i32) -> i32 { app().g.holed(x, z, h) as i32 }
#[no_mangle] pub extern "C" fn mouth_near(x: f64, z: f64, r: f64) -> i32 { app().g.mouth_near(x, z, r) as i32 }
#[no_mangle] pub extern "C" fn entrance(ci: i32, cj: i32) -> i32 { app().g.entrance(ci, cj).map_or(0, |e| out(&[e.shaft as i32 as f64, e.x as f64, e.z as f64, e.r as f64, e.f as f64, e.k as f64, e.h as f64, e.reach, e.dx, e.dz, e.l, e.ex, e.ez])) }
// ---- areas
/// fill x0..=x1, z0..=z1: bytes for blocks and states, words for liquids, all for `n` cells at `ids`, cleared here. -> lowest surface << 16 | highest cell
#[no_mangle] pub unsafe extern "C" fn fill(x0: i32, z0: i32, x1: i32, z1: i32, ox: i32, oz: i32, sx: usize, sz: usize, sy: usize, n: usize) -> i32 { let a = app(); a.bytes.clear(); a.bytes.resize(n * 4 + 2, 0); let p = a.bytes.as_mut_ptr(); let p = p.add(p as usize & 1); let (lo, hi) = a.g.fill(x0, z0, x1, z1, &Buf { liq: p as *mut u16, ids: p.add(n * 2), sts: p.add(n * 3), ox, oz, sx, sz, sy }); lo << 16 | hi }
#[no_mangle] pub extern "C" fn bytes() -> *const u8 { let p = app().bytes.as_ptr(); unsafe { p.add(p as usize & 1) } }
/// a 16 x 16 column for the server, in sections of 16^3 (x + 16 z + 256 y). -> bit per section that is not all the same; what the others are made of: io
#[no_mangle] pub unsafe extern "C" fn column(cx: i32, cz: i32) -> i32 {
    let (x, z) = (cx * 16, cz * 16); fill(x, z, x + 15, z + 15, x, z, 1, 16, 256, 65536); let p = bytes(); let (liq, ids, sts) = (slice(p as *const u16, 65536), slice(p.add(131072), 65536), slice(p.add(196608), 65536)); let mut mixed = 0;
    for s in 0..16 { let r = s * 4096..s * 4096 + 4096; let (a, b, c) = (ids[r.start], sts[r.start], liq[r.start]); if ids[r.clone()].iter().all(|&v| v == a) && sts[r.clone()].iter().all(|&v| v == b) && liq[r].iter().all(|&v| v == c) { OUT[s] = terrain::pack(a, b, c) as f64; } else { mixed |= 1 << s; } } mixed
}
// ---- rivers handed from thread to thread
/// work out a tile (0 = it was there already)
#[no_mangle] pub extern "C" fn tile_make(i: i32, j: i32) -> i32 { let r = &mut app().g.m().relief; let had = r.has_tile(i, j); r.tile(i, j); !had as i32 }
#[no_mangle] pub extern "C" fn tile_has(i: i32, j: i32) -> i32 { app().g.m().relief.has_tile(i, j) as i32 }
/// a tile as numbers: how many; they are at `nums`
#[no_mangle] pub extern "C" fn tile_numbers(i: i32, j: i32) -> usize { let a = app(); a.nums = a.g.m().relief.tile(i, j).numbers(); a.nums.len() }
#[no_mangle] pub extern "C" fn nums() -> *const f64 { app().nums.as_ptr() }
#[no_mangle] pub unsafe extern "C" fn tile_keep(i: i32, j: i32, p: *const f64, n: usize) { let r = &mut app().g.m().relief; let t = std::rc::Rc::new(rivers::Tile::read(i, j, slice(p, n), &r.cfg.rivers)); r.keep(i, j, t); }
/// all tiles that are known here: i, j each at `words`; how many
#[no_mangle] pub extern "C" fn tile_list() -> usize { let a = app(); a.words = a.g.m().relief.riv.tiles.iter().flat_map(|t| [t.0, t.1]).collect(); a.words.len() / 2 }
/// the next tile that was worked out here since the last question -> io: i, j. 0 = none
#[no_mangle] pub extern "C" fn tile_made() -> i32 { app().g.m().relief.riv.made.pop().map_or(0, |(i, j)| out(&[i as f64, j as f64])) }
// ---- meshes and light
#[no_mangle] pub unsafe extern "C" fn blocks(p: *const f64, n: usize) { app().b = Some(blocks::Blocks::read(slice(p, n))); }
/// what each block is for the mesher (256 bytes) and the flags of each tile (512 bytes): other ones when leaves are solid
#[no_mangle] pub unsafe extern "C" fn kinds(p: *const u8) { let a = app(); a.b.as_mut().unwrap().kind.copy_from_slice(slice(p, 256)); a.b.as_mut().unwrap().find_thin(); a.m.get_or_insert_with(mesh::Mesher::new).out.flags.copy_from_slice(slice(p.add(256), 512)); }
/// one chunk (sc 1) or one far node. bits: 1 merge, 2 trees, 4 smooth light, 16 x leaf depth. -> meshes; each has 32 numbers in io: where, how many shorts, see-through, lit, cave, section, box (6), groups (18); after the last: y0, y1, where, how many (the light of the chunk's cells), where, how many (how the sections hang together, Mesher::link)
#[no_mangle] pub unsafe extern "C" fn mesh(x0: i32, z0: i32, sc: i32, n: i32, bits: i32, edits: *const i32, ne: usize) -> usize {
    let App { g, b, m, .. } = app(); let (b, m) = (b.as_mut().unwrap(), m.as_mut().unwrap()); m.out.out.clear(); m.probe.clear(); m.links.clear(); m.leaf_depth = (bits >> 4 & 7) as usize; if sc == 1 { m.chunk(g, b, x0, z0, n as usize, bits & 1 != 0, bits & 4 != 0, slice(edits, ne)); } else { WOODED = far::mesh(g, b, &mut m.out, x0, z0, sc, n, bits & 2 != 0, slice(edits, ne)); }
    let l = &m.out.out; for (k, q) in l.iter().enumerate() { let o = &mut OUT[k * 32..k * 32 + 32]; o[..6].copy_from_slice(&[q.p.as_ptr() as usize as f64, q.p.len() as f64, q.tr as i32 as f64, q.lit as i32 as f64, q.cave as i32 as f64, q.sec as f64]); o[6..12].copy_from_slice(&q.bb); for i in 0..18 { o[12 + i] = q.gr[i] as f64; } }
    let o = &mut OUT[l.len() * 32..]; o[..6].copy_from_slice(&[m.probe_y[0] as f64, m.probe_y[1] as f64, m.probe.as_ptr() as usize as f64, m.probe.len() as f64, m.links.as_ptr() as usize as f64, m.links.len() as f64]); o[6] = WOODED as f64; l.len()
}
/// light of things held in the hand, in a box of s^3 around them. src: (x, y, z, r, g, b)...; same: nothing but the things moved. -> s^3 x rgba at `bytes`
#[no_mangle] pub unsafe extern "C" fn held(x0: i32, y0: i32, z0: i32, s: i32, src: *const f64, n: usize, edits: *const i32, ne: usize, same: i32) {
    let a = app(); let m = &mut a.held; let at = [x0, y0, z0, s]; let w = s as usize;
    if same == 0 || a.held_at != at { a.held_at = at; m.r.clear(w); let buf = Buf { ids: m.r.ids.as_mut_ptr(), sts: m.r.sts.as_mut_ptr(), liq: m.r.liq.as_mut_ptr(), ox: x0, oz: z0, sx: 256, sz: 256 * w, sy: 1 }; let (lo, mut hi) = a.g.fill(x0, z0, x0 + s - 1, z0 + s - 1, &buf); let mut low = (lo - 1).min(y0 - 1); mesh::Mesher::edit(&mut m.r, x0, z0, slice(edits, ne), |_, y, _| { hi = hi.max(y + 2); low = low.min(y - 1); }); m.r.top = hi.max(y0 + s + 1).clamp(0, 256) as usize; m.r.low = low.max(0) as usize; m.r.prepare(a.b.as_mut().unwrap()); }
    let mut seeds = vec![]; for q in slice(src, n).chunks_exact(6) {   // the cells around each thing: as bright as they are near
        let (px, py, pz) = (q[0] - x0 as f64, q[1], q[2] - z0 as f64); for dz in -1..=1 { for dy in -1..=1 { for dx in -1..=1 { let (cx, cy, cz) = (js::ifloor(px) + dx, js::ifloor(py) + dy, js::ifloor(pz) + dz); if cx < 0 || cx >= s || cz < 0 || cz >= s || cy < 0 || cy >= 256 { continue; } let d = js::hypot3(cx as f64 + 0.5 - px, cy as f64 + 0.5 - py, cz as f64 + 0.5 - pz); if d > 1.75 { continue; } let l = |c: f64| js::round((c - d) * 16.0).max(0.0).min(255.0) as u8; seeds.push(((cy + (cx + cz * s) * 256) as usize, [l(q[3]), l(q[4]), l(q[5])])); } } }
    }
    m.r.light_held(&seeds, &mut a.held_out, &mut m.q); a.bytes.clear(); a.bytes.resize(w * w * w * 4 + 1, 0); let o = a.bytes.as_mut_ptr(); let o = std::slice::from_raw_parts_mut(o.add(o as usize & 1), w * w * w * 4);
    for z in 0..w { for x in 0..w { for y in 0..w { let yy = y0 + y as i32; if yy < 0 || yy >= 256 { continue; } let c = a.held_out[yy as usize + (x + z * w) * 256]; let k = (x + w * (y + w * z)) * 4; o[k..k + 3].copy_from_slice(&c); } } }
}
// ---- shadows and culling
#[no_mangle] pub unsafe extern "C" fn shade_heights(level: usize, x0: i32, z0: i32, n: i32, cell: i32, cols: *const f32, nc: usize) { let a = app(); a.levels[level].heights(&mut a.g, x0, z0, n, cell, slice(cols, nc)); }
/// -> where the map of a level is (after sweeping it; the coarse one, 1, first)
#[no_mangle] pub extern "C" fn shade_sweep(level: usize, dx: f64, dy: f64, dz: f64) -> *const f32 { let [fine, coarse] = &mut app().levels; if level == 1 { coarse.sweep([dx, dy, dz], None); coarse.s.as_ptr() } else { let o = (coarse.n > 0).then_some(&*coarse); fine.sweep([dx, dy, dz], o); fine.s.as_ptr() } }
/// what of the land can be seen from a point: level, i, j of nodes at `words`; how many numbers
#[no_mangle] pub unsafe extern "C" fn look(ex: f64, ey: f64, ez: f64, chunk: i32, far: f64, p: *const i32, n: usize) -> usize { let a = app(); let s = a.sight.get_or_insert_with(far::Sight::new); s.look(&mut a.g, [ex, ey, ez], chunk, far, slice(p, n)); a.words = std::mem::take(&mut s.out); a.words.len() }
