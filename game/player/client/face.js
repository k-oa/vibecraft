// The player's face goes along with what happens (local player: the choice travels with the movement, player_state.face, so everybody sees it). The first line that
// is true wins; a face stays for a moment, so that nothing flickers. Expressions: appearance.json, painted by game/avatar/client/paint.js.
// Other systems can ask for one: events.emit('face', 'happy', 1.2).
const GEST = { laugh: 'laugh', cry: 'sad', sneeze: 'hurt', yawn: 'yawn', stretch: 'calm', flex: 'focus', hum: 'calm', joy: 'laugh', bored: 'sleepy', shrug: 'shy', dust: 'neutral', juggle: 'focus', pushup: 'effort', headstand: 'effort', cartwheel: 'happy', spinaround: 'laugh', wave: 'happy', clap: 'happy', rub: 'sad', wipe: 'tired', fan: 'tired', trip: 'surprised', nod: 'happy', look: 'neutral', twirl: 'focus', toss: 'happy', edge: 'focus', pluck: 'happy', shakeoff: 'effort', shade: 'focus' };
const EMO = ['happy', 'laugh', 'calm', 'laugh', 'calm'], DEATH = ['', 'scared', 'dizzy', 'scared', 'scared', 'dizzy', 'surprised', 'hurt', 'scared'];

export default {
  name: 'playerFace', order: 70.6, deps: ['ecs', 'player', 'events', 'resources', 'system:life', 'system:combat', 'flight'],
  create({ ecs, player, events, resources, 'system:life': life, 'system:combat': combat, flight }) {
    const c = ecs.c, id = Object.fromEntries(resources.appearance.expressions.map((x, i) => [x.id, i])); let asked = null, askT = 0, now = '', held = 0, hp = 10, won = 0;
    events.on('face', (f, t = 1) => { asked = f; askT = t; });
    function choose(m, b, s) {
      const q = c.vitals.get(player) || {}, pl = c.plight.get(player), C = combat.S, act = combat.acts.get(player), em = c.emote.get(player), r = b.ride;
      if (pl?.d) return DEATH[pl.d & 15] || 'hurt'; if (r?.held) return 'scared'; if (s.flinch < .55) return 'hurt'; if (askT > 0) return asked;
      if (s.hard > .25) return 'hurt'; if (act?.mv) return act.t < act.mv.hits[act.mv.hits.length - 1] + .12 ? 'angry' : 'focus'; if (act?.dodge) return 'focus'; if (C.slam) return 'angry'; if (C.charge > .15) return 'effort'; if (r?.stab) return 'effort'; if (r) return b.hold ? 'effort' : (b.stamina ?? 1) < .25 ? 'tired' : r.leap ? 'effort' : r.stand ? 'happy' : 'focus';
      if (pl?.k === 6) return 'hurt'; if (s.fall > .4 && !b.glide) return 'scared'; if (b.wet && q.air < 30) return 'scared'; if (b.tired || s.tire > .4) return 'tired'; if (em) return EMO[em.id] || 'happy'; if (won > 0) return 'happy';
      if (c.climb.has(player)) return 'effort'; if (C.lock !== null && C.held) return 'focus'; if (c.drawing.has(player)) return 'wink'; if (c.mining.has(player)) return 'focus'; if (b.glide) return Math.abs(b.vy) > 5 ? 'surprised' : 'happy'; if (flight.isFlying) return s.hs > 6 ? 'happy' : 'neutral'; if (s.wall > .5 || s.edge > .4) return s.edge > .4 ? 'surprised' : 'effort';
      if ((q.hp ?? 10) <= 3) return 'tired'; if (pl?.k === 4) return 'surprised'; if (q.exp < -45) return 'sad'; if (q.exp > 45) return 'tired'; if (s.run > .6) return 'effort'; if (s.airK > .5 && s.js) return 'happy';
      if (s.sit > .9) return s.sitT > 45 ? 'sleepy' : 'calm'; if (s.g) return GEST[s.g] || 'neutral'; if (s.poi && s.still > 1) return 'happy'; return 'neutral';
    }
    return {
      update(dt) {
        const m = c.model.get(player), b = c.body.get(player); if (!m || !b || c.studio?.has?.(player)) return; askT -= dt; won -= dt; held -= dt; const q = c.vitals.get(player); if (q) { if (q.hp < hp) asked = null; hp = q.hp; }
        const f = choose(m, b, life.of(m)); if (f === now) { held = Math.max(held, .12); return; } if (held > 0 && f !== 'hurt') return; now = f; held = .22; if (f === 'neutral') c.expression.delete(player); else c.expression.set(player, { id: id[f] ?? 0, t: 0 });
      },
      win(t = 1.6) { won = t; }, get now() { return now; },
    };
  },
};
