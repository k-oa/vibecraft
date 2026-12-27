// Updrafts: hot air rises above fire (Breath of the Wild). A wind source (shared/physics/Wind.js) registered by the fire
// module on the server and on clients, computed from the replicated `fire` layer, so both sides agree.
// Above a burning cell the air rises at rules.fire.updraft.speed, fading to 0 at `height` blocks; a solid block in
// between (a roof) stops it; more burning cells around (a bigger fire) give up to the full speed. The column reaches
// `radius` cells around each burning cell (5x5 for one burning block). A lit
// burner (blocks.json "lit", state bit 4) heats the air the same way without burning anything: a permanent updraft.
// Heat aboard a moving machine (wind.hot, listed by vanilla/physics) makes exactly the same column, so gliders ride a
// balloon's burner like a campfire, and a balloon's cloth fills over a campfire like over its own burner.
export function updraftSource({ layer, physics, rules, registry, hot = null }) {
  const U = rules.fire.updraft, H = U.height, r = U.radius, lit = new Uint8Array(4096);
  for (const d of registry.defs) if (d && d.lit) lit[d.id] = 1;
  const hasLit = lit.some(Boolean), litAt = (x, y, z) => { const v = physics.access.cell(x, y, z); return lit[v & 4095] && (v >>> 12 & 255) & 16; };
  const strength = (d, n) => U.speed * (1 - d / (H + 1)) * Math.min(1, U.base + U.perCell * n);
  return (x, y, z, out) => {
    let best = 0;
    if (hot) for (const h of hot.values()) { const d = y - h.y; if (d >= -.5 && d <= H && Math.abs(x - h.x) <= r + .5 && Math.abs(z - h.z) <= r + .5) best = Math.max(best, strength(Math.max(0, d), h.n)); }
    out.y += Math.max(best, world(x, y, z));
  };
  function world(x, y, z) {
    if (!layer.size && !hasLit) return 0;
    const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
    for (let d = 0; d <= H; d++) {
      const yy = cy - d; let n = 0;
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (layer.get(cx + i, yy, cz + j) || hasLit && litAt(cx + i, yy, cz + j)) n++;
      if (n) return strength(d, n);
      if (d > 0 && physics.solidCell(cx, yy, cz)) return 0;      // the air above a roof or the ground is not heated
    }
    return 0;
  }
}

/** the system both sides install: registers the updraft as a wind source (no per-tick work: wind is computed on demand) */
export const updraftSystem = {
  name: 'updraft', order: 41, deps: ['wind', 'cellStates', 'physics', 'rules', 'registry'],
  create({ wind, cellStates, physics, rules, registry }) {
    wind.addSource(updraftSource({ layer: cellStates.layer('fire'), physics, rules, registry, hot: wind.hot }));
    return {};
  },
};
