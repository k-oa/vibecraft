import { MAX_BLOCKS } from './BlockRegistry.js';

// Merge named contributions before registry construction and compatibility checks.
// Preserve explicit legacy IDs. Allocate new slots in stable name order only
// after all reservations are known. Retired base slots stay reserved.
export function applyDefinitions(resources, manifests) {
  const packs = manifests.filter(m => m.definitions).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  if (!packs.length) return resources;

  const materials = { ...resources.materials.materials };
  const blocks = [...resources.blocks.blocks];
  const names = new Set(blocks.map(block => block.name));
  const ids = new Set(blocks.map(block => block.id));
  const firstFree = Math.max(...ids) + 1;
  const pending = [];

  for (const pack of packs) {
    const { name, definitions } = pack;
    for (const [id, properties] of Object.entries(definitions.materials ?? {})) {
      if (!id.startsWith(name + ':') || Object.hasOwn(materials, id)) {
        throw new Error('Invalid or duplicate material ' + id);
      }
      materials[id] = properties;
    }
    for (const block of definitions.blocks ?? []) {
      if (!block.name.startsWith(name + ':') || names.has(block.name)) {
        throw new Error('Invalid or duplicate block ' + block.name);
      }
      names.add(block.name);
      if (block.id === undefined) {
        pending.push(block);
        continue;
      }
      if (!Number.isInteger(block.id) || block.id < 1 || block.id >= MAX_BLOCKS || ids.has(block.id)) {
        throw new Error('Invalid or occupied block ID ' + block.id);
      }
      ids.add(block.id);
      blocks.push(block);
    }
  }
  let slot = firstFree;
  pending.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const block of pending) {
    while (ids.has(slot)) slot++;
    if (slot >= MAX_BLOCKS) throw new Error('No free block ID for ' + block.name);
    blocks.push({ ...block, id: slot++ });
  }

  return {
    ...resources,
    materials: { ...resources.materials, materials },
    blocks: { ...resources.blocks, blocks },
  };
}
