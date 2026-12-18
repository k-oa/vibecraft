// Loads the JSON resources. The reader is injected so the same code works in the browser, in workers and (later) in Node:
//   browser/worker: loadResources()                      (fetch, relative to this file)
//   node:           loadResources(name => JSON.parse(fs.readFileSync(...)))
export const RESOURCE_NAMES = ['blocks', 'liquids', 'items', 'worldgen', 'rules', 'server'];

const BASE = new URL('./', import.meta.url);
export const fetchReader = name => fetch(new URL(name + '.json', BASE)).then(r => {
  if (!r.ok) throw new Error('Cannot load resource ' + name + ': ' + r.status);
  return r.json();
});

export async function loadResources(read = fetchReader) {
  const out = {};
  await Promise.all(RESOURCE_NAMES.map(async n => { out[n] = await read(n); }));
  return out;
}
