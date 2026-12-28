// Resolve module dependencies and install only the requested side. The application supplies the catalog.
import { GameSchema } from './net/Schema.js';

export function moduleSource(name, directory) {
  return {
    name,
    manifest: async () => (await import(new URL('module.js', directory).href)).default,
    implementation: async side => (await import(new URL(side + '.js', directory).href)).default,
  };
}

/**
 * side: 'server' | 'client' | null (declarations only). Returns
 *   manifests  every module.js, dependencies first
 *   parts      [{ module, systems }] for that side
 *   schema     the GameSchema (protocol, components, cell layers)
 *   resources  extra resource names the modules need
 */
export async function resolveModules(side, sources) {
  const loaded = new Map();
  const catalog = new Map();
  if (![null, 'client', 'server'].includes(side)) throw new Error('Unknown module side ' + side);
  // A game may pin its built-in registration order. Independent packs use stable names.
  const ordered = [...sources].sort((a, b) =>
    (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
    (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const source of ordered) {
    const n = source.name;
    catalog.set(n, source);
    if (loaded.has(n)) throw new Error("Duplicate module " + n);
    const m = await source.manifest();
    if (m.name !== n) throw new Error(`Module ${n} must have name "${n}"`);
    if (m.serverOnly && (m.sides?.includes('client') || m.definitions || m.sharedTables?.length ||
        m.messages || m.cellStates || m.components)) {
      throw new Error('Server-only module declares shared content: ' + n);
    }
    loaded.set(n, m);
  }
  const order = [],
    seen = new Set();
  const visit = (m, stack) => {
    if (seen.has(m.name)) return;
    if (stack.includes(m.name)) throw new Error('Module dependency cycle: ' + [...stack, m.name].join(' -> '));
    for (const r of m.requires || []) {
      const d = loaded.get(r);
      if (!d) throw new Error(`Module ${m.name} requires module ${r}, which is missing from the catalog`);
      visit(d, [...stack, m.name]);
    }
    for (const name of m.optional ?? []) {
      if (loaded.has(name)) visit(loaded.get(name), [...stack, m.name]);
    }
    seen.add(m.name);
    order.push(m);
  };
  for (const m of loaded.values()) visit(m, []);
  const parts = [];
  if (side)
    for (const m of order)
      if ((m.sides || []).includes(side)) {
        const p = await catalog.get(m.name).implementation(side);
        parts.push({
          module: m,
          systems: p.systems || [],
          services: p.services || {}
        });
      }
  const resources = [...new Set(order.flatMap(m => m.resources || []))];
  return { manifests: order, parts, schema: new GameSchema(order), resources };
}

/** every system definition of the loaded side, tagged with its module (for error messages and the debug panel) */
export function systemsOf(parts) {
  const out = [];
  for (const p of parts)
    for (const s of p.systems) {
      if (!s.name) throw new Error('A system in module ' + p.module.name + ' has no name');
      out.push({
        ...s,
        module: p.module.name
      });
    }
  return out;
}
