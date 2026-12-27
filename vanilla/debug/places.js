// Where things of the landscape are: the nearest biome, cave, structure, river, volcano or way down, seen from a point. All of it is asked from the generator, nothing has to be loaded.
//   places(terrain, registry) -> { names: {above, below, structures, also}, find(name, {x, z}) -> {x, y, z, label} (a spot to stand on) or null }
const FAR = 40000, DIRS = [[24, 0], [-24, 0], [0, 24], [0, -24]];
export function places(terrain, registry) {
  const C = terrain.caves; if (!C) return null; const solid = (x, y, z) => registry.collision[terrain.gen(x, y, z)], biome = new Map([...terrain.biomes, ...C.list].map(b => [b.name, b])), marks = new Set(['goblin_camp', 'mermaid_rock']);
  const up = (x, y, z, most = 60) => { let h = y; while (h < y + most && (solid(x, h, z) || solid(x, h + 1, z))) h++; return h; }, spot = (x, y, z, label) => ({ x: x + .5, y, z: z + .5, label });
  const near = (list, p) => list.reduce((a, b) => !a || Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a, null);
  /** the points around p, from near to far, until f finds something */
  const around = (p, far, step, part, f) => { for (let r = 0; r < far; r += step) for (let i = 0, m = Math.max(1, Math.round(r / part)); i < m; i++) { const a = i / m * 6.283, q = f(Math.round(p.x + Math.cos(a) * r), Math.round(p.z + Math.sin(a) * r)); if (q) return q; } return null; };
  function entrance(p) {
    const list = [], ci = Math.floor(p.x / C.entranceCell), cj = Math.floor(p.z / C.entranceCell); for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) { const e = C.entrance(ci + i, cj + j); if (e) list.push(e); } const b = near(list, p); if (!b) return null;
    const x = Math.round(b.shaft ? b.x + b.R + 3 : b.ex + b.dx * 6), z = Math.round(b.shaft ? b.z : b.ez + b.dz * 6); return spot(x, up(x, terrain.height(x, z) + 1, z), z, b.shaft ? 'A shaft down' : 'A stairway down');
  }
  /** the bank of the nearest river that runs well */
  const river = p => around(p, 6000, 12, 6, (x, z) => {
    const q = terrain.course(x, z); if (!q || q.pool || q.k < .5) return null;
    for (let s = 1; s < 30; s++) for (const d of [1, -1]) { const X = Math.round(x - q.z * s * d), Z = Math.round(z + q.x * s * d), h = terrain.height(X, Z); if (!terrain.course(X, Z) && !terrain.waterAt(X, Z) && h >= Math.ceil(q.top) - 1) return spot(X, up(X, h + 1, Z, 30), Z, 'River'); } return null;
  });
  function structure(name, p) {   // ring by ring; the next ring may still have a nearer one
    const L = terrain.landmarkCell, ci = Math.floor(p.x / L), cj = Math.floor(p.z / L), d = m => Math.hypot(m.x - p.x, m.z - p.z); let best = null;
    for (let r = 0; r * L < 6000 && !(best && d(best) < (r - 1) * L); r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j += Math.abs(i) === r ? 1 : 2 * r || 1) { const m = terrain.landmark(ci + i, cj + j); if (m && m.name === name && (!best || d(m) < d(best))) best = m; }
    if (!best) return null; const label = name.replace(/_/g, ' ').replace(/^./, a => a.toUpperCase());
    const x = best.x, z = best.z + Math.min(16, best.v.radius) + 2; return spot(x, up(x, Math.max(terrain.SEA, terrain.height(x, z)) + 1, z), z, label);   // in front of it
  }
  /** the first place inside a biome (the same one 24 blocks round), else its first edge */
  function region(b, p) {
    if (b.cave) return around(p, 12000, 32, 12, (x, z) => { const q = C.at(x, z); return q && q.b === b && q.f >= C.waterLevel && !(b.lava && q.f <= C.waterLevel) && q.k - q.f > 9 && ![1, 2, 3].some(y => solid(x, q.f + y, z)) ? spot(x, q.f + 1, z, b.label) : null; });
    const kinds = b.at?.class || [], any = (...l) => kinds.some(c => l.includes(c)), wet = any('sea', 'deepsea', 'river', 'lake', 'crater'), ta = terrain.climate && b.at?.t, ma = b.at?.m; let edge = null, stop = 0;
    const land = (x, z) => { const h = terrain.height(x, z), w = terrain.waterAt(x, z); return w && !wet ? null : spot(x, wet ? Math.max(h, w) + 1 : up(x, h + 1, z), z, b.label); };
    // all but river biomes are looked for in the world without rivers (much faster: rivers are worked out in tiles), then checked in the real one
    const W = (!any('river') && terrain.dry?.()) || terrain, is = (x, z) => W.biome(x, z).index === b.index;
    if (any('volcano', 'crater', 'dome', 'ashland')) for (const S of W.spots(p.x, p.z, FAR)) for (const d of [0, .1, .5, .8, 1.2, 1.5, 1.8]) for (let a = 0; a < 16; a++) {   // rare landforms: look at them, not everywhere
      const x = Math.round(S.x + Math.cos(a * .3927) * d * S.r), z = Math.round(S.z + Math.sin(a * .3927) * d * S.r); if (!is(x, z) || terrain.biome(x, z) !== b) continue; const q = land(x, z); if (q) return q;
    }
    for (let r = 0; r < FAR && !(edge && r > stop); r += r < 4000 ? 32 : 64) for (let i = 0, m = Math.max(1, Math.round(r * 6.283 / (r < 4000 ? 24 : 48))); i < m; i++) {
      const x = Math.round(p.x + Math.cos(i / m * 6.283) * r), z = Math.round(p.z + Math.sin(i / m * 6.283) * r);
      if (ta) { const f = W.climate(x, z); if (f.t < ta[0] - .03 || f.t - .6 > ta[1] || ma && (f.m < ma[0] - .03 || f.m > ma[1] + .03)) continue; }   // the climate rules it out: no need to make the column
      if (!is(x, z) || terrain.biome(x, z) !== b) continue; const q = land(x, z); if (!q) continue; if (!edge) { edge = q; stop = r + 1500; } if (DIRS.every(([i, j]) => is(x + i, z + j))) return q;
    }
    return edge;
  }
  const find = (name, p) => name === 'entrance' ? entrance(p) : name === 'river' ? river(p) || region(biome.get(name), p) : biome.has(name) ? region(biome.get(name), p) : marks.has(name) ? structure(name, p) : null;
  return { names: { above: terrain.biomes.map(b => b.name), below: C.list.map(b => b.name), structures: [...marks].sort(), also: ['entrance'] }, find };
}
