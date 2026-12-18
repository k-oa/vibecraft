// Scheduled ticks (Minecraft's "scheduled block ticks"): run something at a cell after a delay, on the physics tick.
// For things that must react within seconds (fire, melting, future chemistry reactions). Slow, irregular changes use
// random ticks instead (randomTick.js).
//   scheduler.on(kind, (x, y, z, data) => ...)          register a handler once
//   scheduler.schedule(kind, x, y, z, seconds, data)    run it later (at least one tick later)
// Callers avoid duplicates themselves (e.g. fire keeps one pending tick per burning cell).
export default {
  name: 'scheduler', order: 22, deps: ['serverConfig'],
  create({ serverConfig }) {
    const rate = serverConfig.tickRate, queue = new Map(), handlers = new Map();
    let tick = 0, pending = 0;
    return {
      on(kind, fn) { handlers.set(kind, fn); },
      schedule(kind, x, y, z, seconds, data) {
        const at = tick + Math.max(1, Math.round(seconds * rate));
        let list = queue.get(at); if (!list) queue.set(at, list = []);
        list.push({ kind, x, y, z, data }); pending++;
      },
      get pending() { return pending; },
      update() {
        const list = queue.get(++tick); if (!list) return;
        queue.delete(tick); pending -= list.length;
        for (const e of list) { const fn = handlers.get(e.kind); if (fn) fn(e.x, e.y, e.z, e.data); }
      },
    };
  },
};
