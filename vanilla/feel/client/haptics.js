// A light buzz of the phone (navigator.vibrate; in the app it needs the permission in AndroidManifest.xml). Option: vibration, off unless the player wants it.
export default {
  name: 'haptics', order: 91, deps: ['events', 'options', 'ecs', 'player', 'net'],
  create({ events, options, ecs, player, net }) {
    let until = 0, strong = 0; const c = ecs.c; let vy = 0, ground = true, hp = 10;
    const buzz = (ms, k = 1) => { if (!options.values.vibration || !navigator.vibrate) return; const now = performance.now(); if (now < until && k <= strong) return; const n = Array.isArray(ms) ? ms.reduce((a, b) => a + b, 0) : ms; until = now + n + 30; strong = k; try { navigator.vibrate(ms); } catch (e) { /* not allowed here */ } };
    events.on('landed', (e, big) => buzz(big ? 32 : 14, big ? 2 : 1)); events.on('kill', () => buzz([30, 40, 60], 4)); events.on('shake', k => buzz(Math.round(12 + 60 * Math.min(1, k)), 2 + k)); events.on('jolt', () => buzz([20, 20, 20, 20, 60], 4)); events.on('placing', (it, at) => at && buzz(8, 1)); net.on('perfect', () => buzz([12, 30, 24], 3)); net.on('faint', () => buzz([80, 60, 160], 5));
    return { buzz, update() { const b = c.body.get(player), q = c.vitals.get(player); if (!b) return; if (b.ground && !ground && vy < -8) buzz(Math.min(50, -vy * 2.4), 2); ground = !!b.ground; vy = b.vy; if (q) { if (q.hp < hp) buzz(40, 3); hp = q.hp; } } };
  },
};
