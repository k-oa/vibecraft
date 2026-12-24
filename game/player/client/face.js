// The player's face goes along with what happens (local player: the choice travels with the movement, player_state.face, so everybody sees it). The first line that
// is true wins; a face stays for a moment, so that nothing flickers. Six feelings: appearance.json (expressions), moved and drawn by client/render/models/face.js.
// A name can carry more: 'happy+shut' (eyes closed), 'neutral+wink' (one eye shut: aiming), 'neutral+shut' = OUCH.
// A smile has no eyes (only the bent brow line), so it is for moments, never for something that lasts.
// Other systems can ask for one: events.emit('face', 'happy', 1.2).
import { faceCode } from '../../../client/render/models/face.js';
import { CLIPS, feelAt } from '../../../client/anim/index.js';
import { EMOTES, SIT } from './emote.js';
import { wrapAngle as wrap } from '../../../shared/util/math.js';
/** the face of a clip is the clip's own (`feel`); where the player's differs from it: one name, or [from second, name] pairs when it changes on the way */
const GEST = { laugh: 'happy', cry: 'sad', sneeze: [[0, 'surprised+shut'], [.92, 'neutral+shut'], [1.25, 'neutral']], yawn: [[0, 'tired'], [.45, 'tired+shut'], [1.9, 'tired']], stretch: [[0, 'neutral'], [.4, 'happy+shut'], [2.1, 'happy']], flex: 'neutral', hum: 'happy+shut', joy: 'happy', bored: 'tired', juggle: 'neutral', pushup: 'neutral',
  headstand: 'neutral', cartwheel: 'happy', spinaround: 'happy', wave: 'happy', clap: 'happy', rub: 'sad', wipe: 'tired', fan: 'tired', trip: [[0, 'surprised'], [.45, 'neutral+shut'], [1.3, 'sad']], nod: 'happy', twirl: 'neutral', toss: 'happy', edge: 'neutral', pluck: 'happy', shakeoff: 'neutral+shut', shade: 'neutral', shrug: 'surprised' };
const DEATH = ['', 'surprised', 'tired', 'surprised', 'surprised', 'tired', 'surprised', 'sad', 'surprised'], OUCH = 'neutral+shut';
const at = (g, t) => feelAt(g, t) || 'neutral';

export default {
  name: 'playerFace', order: 70.6, deps: ['ecs', 'player', 'events', 'resources', 'system:life', 'system:combat', 'flight'],
  create({ ecs, player, events, resources, 'system:life': life, 'system:combat': combat, flight }) {
    const c = ecs.c, code = faceCode(Object.fromEntries(resources.appearance.expressions.map((x, i) => [x.id, i]))); const eyes = { yaw: 0, pitch: 0 }; let asked = null, askT = 0, now = '', held = 0, hp = 10, won = 0;
    events.on('tool', () => { const m = c.model.get(player); if (m) m.glance = { x: -.7, y: -.8, t: .45 }; });
    events.on('face', (f, t = 1) => { asked = f; askT = t; });
    function choose(m, b, s) {
      const q = c.vitals.get(player) || {}, pl = c.plight.get(player), C = combat.S, act = combat.acts.get(player), em = c.emote.get(player), r = b.ride;
      if (pl?.d) return DEATH[pl.d & 15] || 'sad'; if (r?.held) return 'surprised'; if (s.flinch < .5) return OUCH; if (askT > 0) return asked;
      if (s.hard > .25) return OUCH; if (act?.mv) return act.t < act.mv.hits[act.mv.hits.length - 1] + .12 ? 'angry' : 'neutral'; if (act?.dodge) return 'neutral'; if (C.slam) return 'angry'; if (C.charge > .15) return 'angry'; if (r?.stab) return 'angry'; if (r) return (b.stamina ?? 1) < .25 ? 'tired' : 'neutral';
      if (pl?.k === 6) return 'tired'; if (s.fall > .4 && !b.glide) return 'surprised'; if (b.wet && q.air < 30) return 'surprised'; if (b.tired || s.tire > .4) return 'tired'; if (em) return em.id === SIT ? 'neutral' : at(CLIPS.get(EMOTES[em.id].clip).feel, em.t); if (won > 0) return 'happy';
      if (c.climb.has(player)) return 'neutral'; if (C.lock !== null && C.held) return 'neutral'; if (c.drawing.has(player)) return m.pose < -1.2 ? 'neutral+wink' : 'neutral'; if (c.mining.has(player)) return 'neutral'; if (b.glide) return Math.abs(b.vy) > 5 ? 'surprised' : 'neutral'; if (flight.isFlying) return 'neutral'; if (s.edge > .4) return 'surprised'; if (s.wall > .5) return 'neutral';
      if ((q.hp ?? 10) <= 3) return 'tired'; if (pl?.k === 4) return 'surprised'; if (q.exp < -45) return 'sad'; if (q.exp > 45) return 'tired'; if (s.run > .6) return s.airK > .5 ? 'happy' : 'neutral';
      if (s.sit > .9) return s.sitT > 45 ? 'tired' : 'neutral'; if (s.g) return at(GEST[s.g] || CLIPS.get(s.g)?.feel, s.gT); return 'neutral';
    }
    return {
      update(dt) {
        const m = c.model.get(player), b = c.body.get(player); if (!m || !b || c.studio?.has?.(player)) return; askT -= dt; won -= dt; held -= dt; const q = c.vitals.get(player); if (q) { if (q.hp < hp) asked = null; hp = q.hp; }
        // the eyes go where the camera looks, to somebody near by, and for a moment to a thing that is new in the hand
        const s = life.of(m), v = c.view.get(player), t = c.transform.get(player), rel = wrap(v.yaw + Math.PI - t.yaw), L = m.lookAt || (m.lookAt = eyes); if (s.poi && Math.abs(s.hy) > .05) { L.yaw = s.hy * 1.15; L.pitch = -Math.atan2((s.poi.y ?? t.pos.y) + .5 - t.pos.y - 1.5, Math.max(1, Math.hypot(s.poi.x - t.pos.x, s.poi.z - t.pos.z))); } else if (s.still > 1.2 || s.sit > .5 || Math.abs(rel) > 1.3) m.lookAt = null; else { L.yaw = rel; L.pitch = -v.pitch; }
        const f = choose(m, b, s); if (f === now) { held = Math.max(held, .12); return; } if (held > 0 && f !== OUCH) return; now = f; held = f.includes('+') ? .1 : .3; if (f === 'neutral') c.expression.delete(player); else c.expression.set(player, { id: code(f), t: 0 });
      },
      win(t = 1.6) { won = t; }, get now() { return now; },
    };
  },
};
