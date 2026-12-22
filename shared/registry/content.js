// Registers the content registries (all built from shared/resources/*.json) in a Container. Used by the server, the
// client and the tests, so they can never be wired differently.
import { BlockRegistry } from './BlockRegistry.js';
import { LiquidRegistry } from './LiquidRegistry.js';
import { ItemRegistry } from './ItemRegistry.js';
import { MaterialRegistry } from './MaterialRegistry.js';
import { PrefabRegistry } from './PrefabRegistry.js';
import { Shapes } from '../world/shapes.js';

export function registerContent(k, resources) {
  k.value('resources', resources).value('rules', resources.rules).value('serverConfig', resources.server)
    .register('materials', () => new MaterialRegistry(resources.materials))
    .register('registry', k => new BlockRegistry(resources.blocks, k.get('materials')))
    .register('liquids', k => new LiquidRegistry(resources.liquids, k.get('registry'), k.get('materials')))
    .register('items', k => new ItemRegistry(resources.items, k.get('registry'), k.get('materials')))
    .register('prefabs', k => new PrefabRegistry(resources.entities, k.get('materials')))
    .register('shapes', k => new Shapes(k.get('registry')));
  return k;
}
