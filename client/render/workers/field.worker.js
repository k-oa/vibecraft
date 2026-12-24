// Field worker (debug view "Colour the land by"): paints a map of one of the generator's numbers around the camera,
// as RGBA8 texels, for the terrain shader (TerrainPass fd0 / fd1). Fields: 1 temperature, 2 humidity, 3 continentalness,
// 4 erosion, 5 weirdness, 6 height, 7 biome, 8 mountains. Colours are the legend in client/render/terrain/FieldView.js.
// type 'tint': the grass and leaf colours of the biomes (biomes.json grass, leaves), blurred so biomes fade into each other,
// as one RGBA8 map 2N wide: grass on the left half, leaves on the right (client/render/terrain/TintView.js).
import { BlockRegistry } from '../../../shared/registry/BlockRegistry.js';
import { LiquidRegistry } from '../../../shared/registry/LiquidRegistry.js';
import { createTerrain } from '../../../shared/worldgen/Terrain.js';
import { FIELD_RAMPS, biomeColour } from '../terrain/fieldColours.js';

let T = null;
const lerp = (r, v) => { v = Math.max(0, Math.min(.9999, v)) * (r.length - 1); const i = Math.floor(v), f = v - i, a = r[i], b = r[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };
self.onmessage = ({ data }) => {
  if (data.type === 'init') { const reg = new BlockRegistry(data.blocks); T = createTerrain({ ...data.worldgen, seed: data.seed }, reg, new LiquidRegistry(data.liquids, reg)); return; }
  if (data.type === 'tint') return tint(data);
  const { id, level, field, x0, z0, N, cell } = data, out = new Uint8Array(N * N * 4);
  if (T && T.fieldsAt) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = Math.floor(x0 + (i + .5) * cell), z = Math.floor(z0 + (j + .5) * cell), f = T.fieldsAt(x, z), o = (i + j * N) * 4; let c;
    switch (field) {
      case 1: c = lerp(FIELD_RAMPS.temperature, f.t); break;
      case 2: c = lerp(FIELD_RAMPS.humidity, f.m); break;
      case 3: c = lerp(FIELD_RAMPS.continent, f.c); break;
      case 4: c = lerp(FIELD_RAMPS.erosion, f.e); break;
      case 5: c = lerp(FIELD_RAMPS.weirdness, f.w); break;
      case 6: c = f.water ? lerp(FIELD_RAMPS.depth, (T.SEA - f.h) / 60) : lerp(FIELD_RAMPS.height, (f.h - T.SEA) / 180); break;
      case 7: c = biomeColour(f.biome); break;
      case 8: c = lerp(FIELD_RAMPS.mountains, f.mount); break;
      default: c = [128, 128, 128];
    }
    out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
  }
  self.postMessage({ id, level, x0, z0, N, cell, data: out }, [out.buffer]);
};

// ---- grass and leaf colours: each texel the colour of its biome, then a blur that leaves the water out (it has no grass)
function tint({ id, level, x0, z0, N, cell, blur }) {
  const n = N * N, G = new Float32Array(n * 3), F = new Float32Array(n * 3), W = new Float32Array(n);
  if (T && T.fieldsAt) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = Math.floor(x0 + (i + .5) * cell), z = Math.floor(z0 + (j + .5) * cell), f = T.fieldsAt(x, z), b = T.biomes[f.biome], k = i + j * N, w = f.water ? .02 : 1;
    W[k] = w; for (let c = 0; c < 3; c++) { G[k * 3 + c] = b.grassRGB[c] * w; F[k * 3 + c] = b.leafRGB[c] * w; }
  }
  for (let pass = 0; pass < 2; pass++) for (const A of [G, F, W]) { box(A, N, blur, A === W ? 1 : 3, true); box(A, N, blur, A === W ? 1 : 3, false); }
  const out = new Uint8Array(n * 8);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = i + j * N, w = Math.max(W[k], 1e-4), a = (j * N * 2 + i) * 4, b = (j * N * 2 + N + i) * 4;
    for (let c = 0; c < 3; c++) { out[a + c] = Math.min(255, G[k * 3 + c] / w); out[b + c] = Math.min(255, F[k * 3 + c] / w); }
    out[a + 3] = out[b + 3] = 255;
  }
  self.postMessage({ type: 'tint', id, level, x0, z0, N, cell, data: out }, [out.buffer]);
}
/** box blur of radius r along x (rows) or z (columns), in place; ch values per texel */
function box(A, N, r, ch, rows) {
  const line = new Float32Array(N * ch), win = 2 * r + 1;
  for (let a = 0; a < N; a++) {
    for (let b = 0; b < N; b++) { const k = (rows ? a * N + b : b * N + a) * ch; for (let c = 0; c < ch; c++) line[b * ch + c] = A[k + c]; }
    for (let c = 0; c < ch; c++) {
      let s = 0; for (let b = -r; b <= r; b++) s += line[Math.min(N - 1, Math.max(0, b)) * ch + c];
      for (let b = 0; b < N; b++) {
        const k = (rows ? a * N + b : b * N + a) * ch; A[k + c] = s / win;
        s += line[Math.min(N - 1, b + r + 1) * ch + c] - line[Math.max(0, b - r) * ch + c];
      }
    }
  }
}
