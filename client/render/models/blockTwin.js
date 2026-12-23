// A block of the world as an object that can move: it looks exactly like the block the terrain draws at (x, y, z), so the two can change places without
// anybody noticing (the animation of placing: game/ambience/client/building.js). Atlas.blockModel is the block for the hand: evenly lit, textures upright.
//   texture   laid out like the terrain's (TerrainPass.js: v), with the same random turn per block
//   light     per corner from the cells in FRONT of each face, face shade and corner shading (TerrainPass.js, workers/lib/lighting.js). Never from one point
//             beside the block: that may lie inside another block, where it is dark
import { THREE } from '../../lib/three.js';
import { SHAPE, RENDER } from '../../../shared/registry/BlockRegistry.js';

const SHADE = [.8, .7, 1, .5, .9, .65], ROTATE = 1, MIRROR = 2, GLOW = 8;
/** TerrainPass.js hsh() */
export function turnHash(x, y, z) { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791); h ^= h >>> 13; h = Math.imul(h, 1274126177); return (h ^ h >>> 16) >>> 0; }
/** where the point (x, y, z) (0..1 in the cell) of a face along axis ax lies in the tile, for the block at X, Y, Z -> out [u, v] */
export function terrainUV(flags, ax, x, y, z, X, Y, Z, out) {
  let u = (ax === 2 ? x : z) - .5, v = (ax === 1 ? x : y) - .5;
  if (flags & (ROTATE | MIRROR)) {
    const h = ax === 0 ? turnHash(Z, Y, X) : ax === 1 ? turnHash(Z, X, Y + 7919) : turnHash(X, Y, Z + 2 * 7919); if (h & 4) u = -u;
    if (flags & ROTATE) { const r = h & 3; if (r === 1) [u, v] = [-v, u]; else if (r === 2) { u = -u; v = -v; } else if (r === 3) [u, v] = [v, -u]; }
  }
  out[0] = u + .5; out[1] = v + .5; return out;
}
const br = l => { const f = Math.min(1, Math.max(0, l / 15)); return f / (4 - 3 * f); };

/** colour = texture * light * openness (vColor.a); bright pixels of blocks that shine ignore the dark (TerrainPass.js: fl & 8) */
const shineShader = s => {
  s.vertexShader = 'attribute float shine; varying float vShine;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vShine = shine;');
  s.fragmentShader = 'varying float vShine;\n' + s.fragmentShader.replace('#include <color_fragment>', `vec3 tl = vColor.rgb; if (vShine > .5) { float lu = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)); tl = max(tl, vec3(.3 + smoothstep(.22, .72, lu) * .855)); }
    diffuseColor.rgb *= tl * vColor.a;`);
};
/** -> {object (its origin is the middle of what is there of the block), mid [x, y, z] in the world, light()} or null (plants, torches, models: no twin) */
export function blockTwin({ atlas, registry, world, lighting }, id, state, X, Y, Z) {
  if (registry.render[id] === RENDER.MODEL || registry.shape[id] === SHAPE.CROSS || registry.shape[id] === SHAPE.TORCH) return null;
  const g = atlas.blockModel(id, 1, state), turned = lighting.tr.pass.rotate > .5, B = new THREE.Box3(), uvq = [0, 0], lit = [0, 0, 0, 0], sum = [0, 0, 0, 0, 0], col = [0, 0, 0], q = [0, 0, 0], wall = [0, 0, 0, 0]; let open = 1;
  g.traverse(m => {
    if (!m.isMesh) return; const pos = m.geometry.attributes.position, uv = m.geometry.attributes.uv, at = m.position; m.userData.noTint = true; m.material.vertexColors = true;
    m.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.count * 4).fill(1), 4)); const tile = [], shine = new Float32Array(pos.count); m.material.onBeforeCompile = shineShader; m.material.customProgramCacheKey = () => 'twin';
    for (let i = 0; i < pos.count; i++) {
      const f = i >> 2, x = pos.getX(i) + at.x + .5, y = pos.getY(i) + at.y + .5, z = pos.getZ(i) + at.z + .5; if (i % 4 === 0) tile[f] = Math.floor(uv.getX(i) * atlas.NT); B.expandByPoint(q3.set(x, y, z));
      terrainUV(turned ? registry.tileFlags[tile[f]] : 0, f >> 1, x, y, z, X, Y, Z, uvq); uv.setXY(i, atlas.stripU(tile[f], uvq[0]), Math.min(.998, Math.max(.002, uvq[1])));
    }
    for (let i = 0; i < pos.count; i++) shine[i] = registry.tileFlags[tile[i >> 2]] & GLOW ? 1 : 0; m.geometry.setAttribute('shine', new THREE.Float32BufferAttribute(shine, 1));
  });
  const c = B.getCenter(new THREE.Vector3()); for (const m of g.children) m.position.set(m.position.x + .5 - c.x, m.position.y + .5 - c.y, m.position.z + .5 - c.z);
  const solid = (x, y, z) => registry.isOpaqueCube(world.id(x, y, z)), O = [X, Y, Z], cells = [[], [], [], []], whole = [0, 0, 0, 0, 0];
  /** light (sky, r, g, b levels) and openness (0..3) of one corner (a, b = 0 or 1) of the whole cell face in front of layer h, added to `sum` with weight w */
  function cellCorner(ax, h, a, b, w) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3; let n = 0, dark = 0; q[ax] = h; whole.fill(0);
    for (let i = 0; i < 4; i++) { q[u] = a - (i & 1 ? 0 : 1); q[v] = b - (i & 2 ? 0 : 1); const C = cells[i]; for (let k = 0; k < 3; k++) C[k] = q[k] + O[k]; wall[i] = (q[0] || q[1] || q[2]) && solid(C[0], C[1], C[2]) ? 1 : 0; dark += wall[i]; }
    for (let i = 0; i < 4; i++) { if (wall[i] || wall[i ^ 1] && wall[i ^ 2]) continue; lighting.levels(cells[i][0] + .5, cells[i][1] + .5, cells[i][2] + .5, lit); for (let k = 0; k < 4; k++) whole[k] += lit[k]; n++; }
    for (let k = 0; k < 4; k++) sum[k] += w * whole[k] / Math.max(1, n); sum[4] += w * (wall[1] && wall[2] || wall[0] && wall[3] ? 0 : 3 - dark);
  }
  /** colour of the corner p (cell coordinates) of a face along ax, side s, shade sh -> col */
  function corner(p, ax, s, sh) {
    const L = lighting.tr.pass.light, x = p[(ax + 1) % 3], y = p[(ax + 2) % 3], h = Math.floor(p[ax] + s * .01); sum.fill(0);
    for (let i = 0; i < 4; i++) { const w = (i & 1 ? x : 1 - x) * (i & 2 ? y : 1 - y); if (w > .001) cellCorner(ax, h, i & 1, i >> 1, w); }
    const sky = br(sum[3]) * L.sun, ao = Math.round(sum[4]); let nl = 0;
    if (L.dir > .5) { nl = Math.max(0, s * L.sunDir[ax]); if (nl > 0 && lighting.tr.pass.shadowOn) nl *= lighting.shadows.lit(X + p[0] + (ax === 0 ? s * .5 : 0), Y + p[1] + (ax === 1 ? s * .5 : 0), Z + p[2] + (ax === 2 ? s * .5 : 0)); }
    for (let k = 0; k < 3; k++) {
      let l = Math.min(1, sky * (L.skyAmb[k] * (L.dir > .5 ? 1 - .45 * (1 - sh) : sh) + L.sunCol[k] * nl) + br(sum[k]) * sh); l += (1 - (1 - l) ** 4 - l) * L.gamma; col[k] = l * .96 + .03;
    }
    open = 1 + (.4 + .2 * ao - 1) * L.ao;
  }
  function light() {
    for (const m of g.children) {
      const pos = m.geometry.attributes.position, a = m.geometry.attributes.color, w = m.position;
      for (let i = 0; i < pos.count; i++) { const f = i >> 2; corner([pos.getX(i) + w.x + c.x, pos.getY(i) + w.y + c.y, pos.getZ(i) + w.z + c.z].map(r => Math.abs(r - Math.round(r)) < 1e-4 ? Math.round(r) : r), f >> 1, f & 1 ? -1 : 1, SHADE[f]); a.setXYZW(i, col[0], col[1], col[2], open); }
      a.needsUpdate = true;
    }
  }
  light(); return { object: g, mid: [X + c.x, Y + c.y, Z + c.z], light };
}
const q3 = new THREE.Vector3();
