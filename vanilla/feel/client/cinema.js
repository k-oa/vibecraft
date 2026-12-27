// The last blow: when the player strikes down the last enemy around (or a troll), time runs slowly for a moment and the camera comes closer. Only what is drawn
// here slows down (main.js multiplies the frame's time with vibecraft.pace); the server goes on. Option: cinema.
export default {
  name: 'cinema', order: 18, deps: ['ecs', 'player', 'events', 'options', 'resources', 'sound', 'system:playerFace'],
  create({ ecs, player, events, options, resources, sound, 'system:playerFace': face }) {
    const c = ecs.c, K = resources.critters.kinds, mine = new Map(), dead = new Set(); let T = -1, len = 0, real = 0; events.on('landed', e => mine.set(e, performance.now()));
    ecs.onRemove('critter', e => { mine.delete(e); dead.delete(e); });
    return {
      get on() { return T >= 0; },
      update() {
        const now = performance.now(), dt = Math.min(.1, (now - real) / 1000), v = c.view.get(player); real = now; if (!v) return;
        for (const [e, t] of mine) { const cr = c.critter.get(e); if (!cr || now - t > 2500) { mine.delete(e); continue; } if (cr.state !== 8 || dead.has(e)) continue; dead.add(e); mine.delete(e); const k = K[cr.kind], p = c.transform.get(player).pos; if (!k.bite) continue;
          let left = 0; for (const [o, q] of c.critter) { const r = c.rpos.get(o); if (o !== e && r && K[q.kind].bite && q.state !== 8 && (q.state === 6 || q.state === 7) && Math.hypot(r.x - p.x, r.z - p.z) < 18) left++; } events.emit('kill', e, k, left); if (left && k.mass < 8) continue;
          face.win(2.4); if (!options.values.cinema) continue; T = 0; len = k.mass > 8 ? 1.5 : .85; sound.play('perfect', { pitch: .5, vol: .6, gap: 0 }); }
        if (T < 0) return; T += dt; const u = T / len, k = u < .12 ? u / .12 : u < .55 ? 1 : Math.max(0, 1 - (u - .55) / .45), s = k * k * (3 - 2 * k); globalThis.vibecraft.pace = 1 - .72 * s; v.near = 1.15 * s; v.fov = (v.fov || 0) - 9 * s; if (u >= 1) { T = -1; globalThis.vibecraft.pace = 1; v.near = 0; }
      },
    };
  },
};
