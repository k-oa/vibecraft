// Modifiers are pure functions. Only the receiver commits damage.
export function damageRules() {
  const phases = ['source', 'target', 'mitigation'];
  const rules = [];

  function register(id, phase, modify, priority = 0) {
    if (!phases.includes(phase) || !Number.isFinite(priority)) throw new Error('Invalid damage phase or priority');
    if (rules.some(rule => rule.id === id)) throw new Error('Duplicate damage rule ' + id);
    rules.push({ id, phase, modify, priority });
    rules.sort((a, b) => phases.indexOf(a.phase) - phases.indexOf(b.phase)
      || a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  function resolve(amount, context) {
    for (const rule of rules) {
      amount = rule.modify(amount, context);
      if (!Number.isFinite(amount)) throw new Error('Invalid damage from ' + rule.id);
    }
    return Math.max(0, amount);
  }

  return { register, resolve };
}
