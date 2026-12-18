// Test helper: loads resources from disk (Node) and builds the shared services.
import fs from 'node:fs';
import { loadResources } from '../../shared/resources/index.js';
import { BlockRegistry } from '../../shared/registry/BlockRegistry.js';
import { LiquidRegistry } from '../../shared/registry/LiquidRegistry.js';
import { Shapes } from '../../shared/world/shapes.js';
import { createTerrain } from '../../shared/worldgen/Terrain.js';
const dir = new URL('../../shared/resources/', import.meta.url);
export async function shared() {
  const res = await loadResources(n => JSON.parse(fs.readFileSync(new URL(n + '.json', dir), 'utf8')));
  const registry = new BlockRegistry(res.blocks), liquids = new LiquidRegistry(res.liquids, registry), shapes = new Shapes(registry), terrain = createTerrain(res.worldgen, registry, liquids);
  return { res, registry, liquids, shapes, terrain };
}
