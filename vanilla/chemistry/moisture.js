import { cellFromKey } from '../../shared/world/coords.js';

// The replicated reading is shared by local and remote hands.
export function extinguished(item, wetness) {
  const threshold = item?.props?.extinguishAt;
  return threshold != null && wetness >= threshold;
}

// Only explicitly soaked cells take space. Dry in coarse steps, independent of tick rate.
export function blockMoisture(layer, world, events, rules) {
  let elapsed = 0;
  const xyz = [0, 0, 0];
  events.on('blockChanged', (x, y, z, id, old) => {
    if (id !== old && layer.has(x, y, z)) layer.set(x, y, z, 0);
  });

  function soak(x, y, z) {
    if (y < 0 || y >= world.H || !world.isLoaded(x, z) || !world.id(x, y, z)) return false;
    return layer.set(x, y, z, 100);
  }

  function update(dt) {
    const interval = rules.dry / 100;
    elapsed += dt;
    if (elapsed < interval || !(interval > 0)) return;
    const loss = Math.floor(elapsed / interval);
    elapsed -= loss * interval;
    for (const [key, value] of layer) {
      cellFromKey(key, xyz);
      layer.set(...xyz, Math.max(0, value - loss));
    }
  }

  return { soak, update, get: (x, y, z) => layer.get(x, y, z) };
}
