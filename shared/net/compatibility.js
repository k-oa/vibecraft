import { hashString } from './codec.js';
import { VERSION } from '../version.js';

// Only compare resources a client must interpret in the same way as the server.
// Server settings, documentation and cosmetic assets may differ.
const SHARED_TABLES = [
  'blocks', 'items', 'materials', 'liquids', 'entities', 'rules', 'worldgen',
  'critters', 'effects', 'harm', 'status', 'appearance', 'weather', 'sky',
];

export function gameFingerprint(game, resources) {
  const names = new Set(SHARED_TABLES);
  const modules = game.manifests.filter(m => !m.serverOnly).map(module => {
    for (const name of module.sharedTables || []) names.add(name);
    return [module.name, module.simulationVersion ?? 1];
  });
  modules.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  // Keep the order inside tables. Some registries assign numeric IDs in declaration order.
  const tables = [...names].sort().map(name => [name, resources[name]]);
  const signature = [VERSION, game.schema.protocolFingerprint, modules, tables];
  return hashString(JSON.stringify(signature, (key, value) => key === '_doc' ? undefined : value));
}

export function bindGameContent(game, resources) {
  game.schema.fingerprint = gameFingerprint(game, resources);
}
