// Where things of the landscape are: the nearest biome, cave, structure, river, volcano or way down, seen from a point. All of it is asked from the generator, nothing has to be loaded.
//   places(terrain, registry) -> { names: {above, below, structures, also}, find(name, {x, z}) -> {x, y, z, label} (a spot to stand on) or null }
const FAR = 12000;
export function places(terrain, registry) {
  const C = terrain.caves; if (!C) return null; const solid = (x, y, z) => registry.collision[terrain.gen(x, y, z)], biome = new Map([...terrain.biomes, ...C.list].map(b => [b.name, b])), marks = new Set(['goblin_camp']); for (const b of terrain.biomes) for (const m of b.markList || []) marks.add(m);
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
    const q = terrain.river(x, z); if (!q || q.k < .7 || terrain.height(x, z) > terrain.SEA - 3) return null;
    for (let s = 1; s < 30; s++) for (const d of [1, -1]) { const X = Math.round(x - q.z * s * d), Z = Math.round(z + q.x * s * d), h = terrain.height(X, Z); if (h >= terrain.SEA && h < terrain.SEA + 4) return spot(X, up(X, h + 1, Z, 30), Z, 'River'); } return null;
  });
  function structure(name, p) {   // ring by ring; the next ring may still have a nearer one
    const L = terrain.landmarkCell, ci = Math.floor(p.x / L), cj = Math.floor(p.z / L), d = m => Math.hypot(m.x - p.x, m.z - p.z); let best = null;
    for (let r = 0; r * L < FAR / 2 && !(best && d(best) < (r - 1) * L); r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j += Math.abs(i) === r ? 1 : 2 * r || 1) { const m = terrain.landmark(ci + i, cj + j); if (m && m.name === name && (!best || d(m) < d(best))) best = m; }
    if (!best) return null; const label = name.replace(/_/g, ' ').replace(/^./, a => a.toUpperCase());
    if (best.sky) { let y = 235; while (y > best.h && !solid(best.x, y, best.z)) y--; return spot(best.x, y + 1, best.z, label); }
    const x = best.x, z = best.z + Math.min(16, best.v.radius) + 2; return spot(x, up(x, Math.max(terrain.SEA, terrain.height(x, z)) + 1, z), z, label);   // in front of it
  }
  function region(b, p) {
    if (b.shape === 'volcano') for (let r = 600; r <= 9600; r *= 2) { const v = near(terrain.volcanoes(p.x, p.z, r), p); if (v) { const x = v.x + 128, y = Math.max(terrain.SEA, terrain.height(x, v.z)) + 1; return spot(x, up(x, y, v.z), v.z, b.label); } }
    return around(p, FAR, 48, 12, (x, z) => {
      if (b.cave) { const q = C.at(x, z); return q && q.b === b && q.f >= C.waterLevel && !(b.lava && q.f <= C.waterLevel) && q.k - q.f > 9 && ![1, 2, 3].some(y => solid(x, q.f + y, z)) ? spot(x, q.f + 1, z, b.label) : null; }
      const h = terrain.height(x, z); return terrain.biome(x, z) === b && h > terrain.SEA && [[40, 0], [-40, 0], [0, 40], [0, -40]].every(([i, j]) => terrain.biome(x + i, z + j) === b) ? spot(x, up(x, h + 1, z), z, b.label) : null;
    });
  }
  const find = (name, p) => name === 'entrance' ? entrance(p) : name === 'river' ? river(p) : biome.has(name) ? region(biome.get(name), p) : marks.has(name) ? structure(name, p) : null;
  return { names: { above: terrain.biomes.map(b => b.name), below: C.list.map(b => b.name), structures: [...marks].sort(), also: ['river', 'entrance'] }, find };
}
