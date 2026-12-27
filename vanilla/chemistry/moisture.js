import { cellFromKey, cellKey } from '../../shared/world/coords.js';

// The replicated reading is shared by local and remote hands.
export function extinguished(item, wetness) {
  const threshold = item?.props?.extinguishAt;
  return threshold != null && wetness >= threshold;
}

// Keep exact readings on demand. Publish changes only when a rule changes
// its answer, or when the block dries completely.
export function blockMoisture(layer, world, events, rules) {
  const interval = rules.dry / 100;
  if (!(interval > 0)) throw new Error('Block drying time must be positive');
  const levels = [rules.out, rules.noFire, rules.conducts]
    .map(n => Math.ceil(n) - 1).filter(n => n > 0 && n < 100).sort((a, b) => b - a);
  const active = new Map();
  const due = new Map();
  let now = 0;
  let elapsed = 0;

  function track(key, value) {
    const previous = active.get(key);
    if (previous) {
      const bucket = due.get(previous.next);
      bucket.delete(key);
      if (!bucket.size) due.delete(previous.next);
      active.delete(key);
    }
    if (!value) return;
    const level = levels.find(n => n < value) ?? 0;
    const end = now + value;
    const next = end - level;
    active.set(key, { end, next });
    if (!due.has(next)) due.set(next, new Set());
    due.get(next).add(key);
  }

  const reading = key => Math.max(0, (active.get(key)?.end ?? now) - now);
  layer.snapshotValue = reading;
  layer.onChange((x, y, z, value) => track(cellKey(x, y, z), value));
  events.on('blockChanged', (x, y, z, id, old) => {
    if (id !== old && layer.has(x, y, z)) layer.set(x, y, z, 0);
  });

  function soak(x, y, z) {
    if (y < 0 || y >= world.H || !world.isLoaded(x, z) || !world.id(x, y, z)) return false;
    if (layer.set(x, y, z, 100)) return true;
    // A second pour resets the deadline even when the published level is still 100.
    track(cellKey(x, y, z), 100);
    return true;
  }

  function update(dt) {
    elapsed += dt;
    if (elapsed < interval) return;
    const steps = Math.floor(elapsed / interval);
    elapsed -= steps * interval;
    now += steps;
    // At most 100 deadlines exist regardless of the number of wet blocks.
    for (const [deadline, keys] of due) {
      if (deadline > now) continue;
      for (const key of keys) layer.set(...cellFromKey(key), reading(key));
    }
  }

  return { soak, update, get: (x, y, z) => reading(cellKey(x, y, z)) };
}
