// Providers claim a rescue synchronously. A claim lasts for one breath check.
// The same provider gets first refusal on the next check for that player.
export function createRescueRegistry() {
  const handlers = new Map();
  const active = new WeakMap();

  function register(name, attempt) {
    if (handlers.has(name)) throw new Error('Duplicate rescue provider ' + name);
    handlers.set(name, attempt);
  }

  function assist(session) {
    const previous = active.get(session);
    if (previous && previous(session)) return true;
    active.delete(session);
    for (const attempt of handlers.values()) {
      if (attempt === previous || !attempt(session)) continue;
      active.set(session, attempt);
      return true;
    }
    return false;
  }

  return { register, assist, reset: session => active.delete(session) };
}
