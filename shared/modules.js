// Game modules. A module is one folder in game/ that owns a feature end to end:
//   game/<name>/module.js   shared declarations (safe to load on both sides): messages, replicated components,
//                           cell-state layers, extra resources, required modules
//   game/<name>/server.js   { systems: [...], services: {...} }  server systems (simulation, request handlers, commands)
//   game/<name>/client.js   { systems: [...], services: {name: container => value} }  client systems (views, input,
//                           prediction) and services other modules may use (the player module provides 'player')
// The client and the server load the same list (game/modules.js), so they always agree on the protocol. The server
// never imports client.js files (they may use three.js and the DOM), the client never imports server.js files.
import { MODULES } from '../game/modules.js';
import { GameSchema } from './net/Schema.js';

const BASE = new URL('../game/', import.meta.url);

/**
 * side: 'server' | 'client' | null (declarations only). Returns
 *   manifests  every module.js, dependencies first
 *   parts      [{ module, systems }] for that side
 *   schema     the GameSchema (protocol, components, cell layers)
 *   resources  extra resource names the modules need
 */
export async function loadModules(side, names = MODULES) {
  const loaded = new Map();
  for (const n of names) {
    if (loaded.has(n)) throw new Error("Duplicate module " + n);
    const m = (await import(new URL(`${n}/module.js`, BASE).href)).default;
    if (m.name !== n) throw new Error(`game/${n}/module.js must have name "${n}"`);
    loaded.set(n, m);
  }
  const order = [],
    seen = new Set();
  const visit = (m, stack) => {
    if (seen.has(m.name)) return;
    if (stack.includes(m.name)) throw new Error('Module dependency cycle: ' + [...stack, m.name].join(' -> '));
    for (const r of m.requires || []) {
      const d = loaded.get(r);
      if (!d) throw new Error(`Module ${m.name} requires module ${r}, which is not in game/modules.js`);
      visit(d, [...stack, m.name]);
    }
    seen.add(m.name);
    order.push(m);
  };
  for (const m of loaded.values()) visit(m, []);
  const parts = [];
  if (side)
    for (const m of order)
      if ((m.sides || []).includes(side)) {
        const p = (await import(new URL(`${m.name}/${side}.js`, BASE).href)).default;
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
