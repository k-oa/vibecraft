// Loads the JSON resources. The reader is injected so the same code works in the browser, in workers and in Node:
//   browser/worker: loadResources()                                   (fetch, relative to this file)
//   node:           loadResources(names, name => JSON.parse(fs.readFileSync(...)))   (see nodeReader in tools/ and server/node/)
// Modules can ask for more resources (module.js "resources": [...]); loadModules() returns those names.
import { applyDefinitions } from '../registry/extensions.js';

export async function loadGameResources(game, read = fetchReader) {
  const resources = await loadResources(game.resources, read);
  return applyDefinitions(resources, game.manifests);
}

export const RESOURCE_NAMES = ['blocks', 'liquids', 'items', 'materials', 'entities', 'worldgen', 'rules', 'server', 'sky', 'biomes'];

const BASE = new URL('./', import.meta.url);
export const fetchReader = name => fetch(new URL(name + '.json', BASE)).then(r => {
  if (!r.ok) throw new Error('Cannot load resource ' + name + ': ' + r.status);
  return r.json();
});

export async function loadResources(extra = [], read = fetchReader) {
  const out = {}, names = [...new Set([...RESOURCE_NAMES, ...extra])];
  await Promise.all(names.map(async n => { out[n] = await read(n); }));
  out.worldgen = { ...out.worldgen, biomes: out.biomes };   // the generator, its workers and the server read one object
  return out;
}
