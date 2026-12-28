import { Reader, Writer } from '../../shared/net/codec.js';

// A network component ID is only stable for one module set. Column snapshots
// identify each payload by its owner, name and layout instead.
export function entitySnapshots(schema) {
  const persisted = [...schema.components.values()].filter(def => def.persist);
  const layout = def => JSON.stringify([def.module, def.fields]);
  const layouts = new Map(persisted.map(def => [def.name, layout(def)]));

  function save(prefab, stores, entity) {
    const components = [];
    for (const def of persisted) {
      if (!stores[def.name].has(entity)) continue;
      const writer = new Writer(64);
      def.codec.write(writer, stores[def.name].get(entity));
      components.push({ name: def.name, layout: layouts.get(def.name), bytes: writer.finish() });
    }
    return { version: 1, prefab, components };
  }

  // Restore atomically. A partial entity could run behaviors without required state.
  function read(record) {
    if (record.version !== 1) return null;
    const components = Object.create(null);
    for (const { name, layout, bytes } of record.components) {
      if (!layouts.has(name) || layouts.get(name) !== layout) return null;
      components[name] = schema.components.get(name).codec.read(new Reader(bytes));
    }
    return components;
  }

  return { save, read };
}
