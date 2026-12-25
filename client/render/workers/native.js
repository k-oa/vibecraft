// What the terrain's workers do with the Rust part (rust/src: mesh, far, light): meshes, the light of things in the hand, shadows, culling. The generator itself comes along:
// each worker has its own copy of the world (shared/worldgen/Terrain.js). `create(init)` takes the init message of a worker: {blocks, liquids, worldgen, seed, native}.
import { BlockRegistry, SHAPE, RENDER, TILE } from '../../../shared/registry/BlockRegistry.js';
import { LiquidRegistry } from '../../../shared/registry/LiquidRegistry.js';
import { Shapes } from '../../../shared/world/shapes.js';
import { createTerrain } from '../../../shared/worldgen/Terrain.js';
import { use } from '../../../shared/native/native.js';
import { shareTiles } from '../../../shared/worldgen/TileShare.js';

/** the messages of a worker: 'init' makes its world, river tiles are taken and told (TileShare.js), f(world, message) does the rest */
export function serve(f) { let W = null; const on = shareTiles(self, () => W.T, m => f(W, m)); self.onmessage = ({ data }) => { if (data.type === 'init') W = create(data); else on(data); }; }

const OPAQUE = 64, NOTHING = new Int32Array(0);
export function create({ blocks, liquids: liq, worldgen, seed, native }) {
  use(native); const reg = new BlockRegistry(blocks), liquids = new LiquidRegistry(liq, reg), shapes = new Shapes(reg), T = createTerrain({ ...worldgen, seed }, reg, liquids), N = T.native, { ex, lend, f64, f32, i32, i16, u16, u8, io } = N;
  // ---- what Rust has to know about blocks (rust/src/blocks.rs)
  /** what follows from the boxes of a block: [length, faces light cannot cross, room for liquid, free area of 8 slices, per face its covered rectangles, the faces to draw] */
  N.env.shape = (id, st, above) => {
    const s = shapes.info(id, st, !!above), full = s.full.reduce((m, f, i) => m | (f ? 1 << i : 0), 0), out = [0, reg.shapeOf(id).light === 'through' ? 0 : full === 63 ? full | OPAQUE : full, s.liquid.cap, ...s.liquid.area];
    for (const c of s.cover) { out.push(c.length); for (const r of c) out.push(...r); }
    out.push(s.faces.length); for (const f of s.faces) out.push(f.f, f.boundary ? 1 : 0, f.box.length > 6 ? reg.boxTile(id, f.box, f.f) : reg.faceTile[id * 6 + f.f], ...f.box.slice(0, 6), ...f.rect);
    return Float64Array.from(out);
  };
  const pad = (a, n) => { const o = new Array(n).fill(0); for (let i = 0; i < Math.min(n, a.length); i++) o[i] = a[i] || 0; return o; }, all = f => Array.from({ length: 256 }, (_, i) => reg.def(i) ? f(i) : 0);
  lend(Float64Array.from([...pad(reg.faceTile, 1536), ...all(i => reg.render[i]), ...all(i => reg.shape[i] === SHAPE.FLUID ? 1 : reg.shape[i] === SHAPE.CROSS ? 2 : 0), ...all(i => reg.lightOpacity[i]), ...all(i => reg.lightEmit[i]), ...pad([], 256), ...pad(liquids.lightOpacity, 8), ...pad(liquids.tile, 8), liquids.WATER, liquids.FALLING]), (p, n) => ex.blocks(p, n));
  /** kinds for the mesher: 1 = solid cube, 4 = cube with holes (see-through leaves), 3 = cube when full (sand in layers), 2 = everything else, 0 = not drawn here (torches). Not fancy: leaves are solid cubes, their holes drawn dark */
  let fancyNow = null;
  function leaves(fancy) {
    if (fancy === fancyNow) return; fancyNow = fancy; const a = new Uint8Array(768); a.set(reg.tileFlags, 256);
    for (let id = 1; id < 256; id++) if (reg.def(id)) { a[id] = reg.render[id] === RENDER.MODEL || reg.render[id] === RENDER.NONE ? 0 : reg.isOpaqueCube(id) ? 1 : reg.isCutoutCube(id) ? (fancy ? 4 : 1) : reg.shape[id] === SHAPE.FLUID && reg.render[id] === RENDER.OPAQUE ? 3 : 2; if (!fancy && reg.isCutoutCube(id)) for (let f = 0; f < 6; f++) a[256 + reg.faceTile[id * 6 + f]] &= ~TILE.CUTOUT; }
    lend(a, p => ex.kinds(p));
  }
  return {
    T, reg, liquids,
    /** one chunk (sc 1, with the players' edits [x, y, z, cell]...) or one far node (sc 2..64) of n x n cells. out: [{p: quads (rust/src/quads.rs), gr: 6 x [first, count, plane], bb, tr, lit, cave, sec: section from below}], probe: light of the chunk's own cells or null, links: which faces of a section are connected (six bytes each, TerrainRenderer.reach) or null */
    mesh({ x0, z0, sc, edits = NOTHING, N: n, merge = true, trees = true, smooth = true, fancy = true, leafDepth = 0 }) {
      leaves(fancy); const k = lend(edits, (p, m) => ex.mesh(x0, z0, sc, n, (merge ? 1 : 0) | (trees !== false ? 2 : 0) | (smooth !== false ? 4 : 0) | leafDepth << 4, p, m)), o = io(), out = [];
      for (let i = 0; i < k; i++) { const q = o.subarray(i * 32, i * 32 + 32), m = { p: i16(q[0], q[1]).slice(), gr: Float32Array.from(q.subarray(12, 30)), bb: [...q.subarray(6, 12)], tr: !!q[2], lit: !!q[3], sec: q[5] }; if (q[4]) m.cave = true; out.push(m); }
      const q = k * 32; return { out, links: sc === 1 ? u8(o[q + 4], o[q + 5]).slice() : null, wooded: sc === 1 ? 1 : o[q + 6], probe: sc === 1 ? { y0: o[q], y1: o[q + 1], n, d: u16(o[q + 2], o[q + 3]).slice() } : null };
    },
    /** light of things held in the hand (src: [x, y, z, r, g, b]...) in a box of S^3: rgba per cell, 1/16 levels. same: nothing changed but where they are */
    held: ({ x0, y0, z0, S, src, edits, same }) => { lend(Float64Array.from(src), (p, n) => lend(edits, (e, m) => ex.held(x0, y0, z0, S, p, n, e, m, same ? 1 : 0))); return u8(ex.bytes(), S * S * S * 4).slice(); },
    /** heights of a shadow map, then the map itself for the sun at `dir` (coarse level 1 first) */
    shadeHeights: ({ level, x0, z0, N: n, cell, cols }) => { lend(cols, (p, m) => ex.shade_heights(level, x0, z0, n, cell, p, m)); }, shade: (level, dir, n) => f32(ex.shade_sweep(level, ...dir), n * n).slice(),
    /** what of the land can be seen from the eye, up to `far` blocks: [level, i, j]... of nodes (chunk << level blocks wide). edits: [chunk x, chunk z, lowest, highest cell changed]... */
    look: (eye, chunk, far, edits) => { const n = lend(edits, (p, m) => ex.look(...eye, chunk, far, p, m)); return i32(ex.words(), n).slice(); },
  };
}
