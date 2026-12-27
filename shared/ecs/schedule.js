// Construction dependencies and tick order are independent. Resolve the latter
// once, before any factory can register callbacks with the world.
export function tickOrder(definitions) {
  const systems = new Map();
  const phases = new Map();
  for (const def of definitions) {
    if (systems.has(def.name)) throw new Error('Two systems named ' + def.name);
    const phase = def.order ?? 50;
    if (!Number.isFinite(phase)) throw new Error('Invalid order for ' + def.name);
    systems.set(def.name, { phase, prerequisites: new Set() });
    if (!phases.has(phase)) phases.set(phase, []);
    phases.get(phase).push(def.name);
  }

  function precedes(first, second) {
    const a = systems.get(first);
    const b = systems.get(second);
    if (!a || !b) throw new Error('Unknown system in tick order: ' + first + ' -> ' + second);
    if (a.phase > b.phase) throw new Error('Contradictory tick phases: ' + first + ' -> ' + second);
    if (a.phase === b.phase) b.prerequisites.add(first);
  }

  for (const def of definitions) {
    for (const name of def.after ?? []) precedes(name, def.name);
    for (const name of def.before ?? []) precedes(def.name, name);
    for (const name of def.afterIfPresent ?? []) if (systems.has(name)) precedes(name, def.name);
  }

  const result = [];
  const done = new Set();
  function visit(name, path) {
    if (done.has(name)) return;
    if (path.includes(name)) throw new Error('Tick order cycle: ' + [...path, name].join(' -> '));
    for (const target of [...systems.get(name).prerequisites].sort()) visit(target, [...path, name]);
    done.add(name);
    result.push(name);
  }
  // Independent systems retain the game's canonical catalog and factory order.
  for (const phase of [...phases.keys()].sort((a, b) => a - b)) {
    for (const name of phases.get(phase)) visit(name, []);
  }
  return result;
}
