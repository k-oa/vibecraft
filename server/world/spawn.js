// Spawn point: the first warm, dry land on a spiral around the origin (the origin itself is open sea with seed 0).
export function findSpawn(terrain, cold = terrain.coldBelow) {
  for (let r = 0; r < 20000; r += 8) {
    const n = Math.max(8, Math.ceil(r / 4));
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), h = terrain.height(x, z);
      if (h > terrain.SEA + 2 && h < 140 && terrain.surf(h, x, z) === terrain.B.GRASS && !terrain.caves?.mouthNear(x, z, 6) && terrain.temperature(x, z) > cold + .04 && open(terrain, x, h, z))
        return [x + .5, h + 1, z + .5];
    }
  }
  return [0.5, terrain.height(0, 0) + 2, 0.5];
}
// open sky above the spawn column and its neighbours (not under a tree; tall grass does not count)
function open(terrain, x, h, z) {
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let y = 1; y <= 9; y++) { const b = terrain.gen(x + dx, h + y, z + dz); if (b !== 0 && b !== terrain.B.TALL_GRASS && (dx || dz ? y > 1 : true)) return false; }
  return true;
}
