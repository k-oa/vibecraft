// The sword (server): believes the client's timing, but checks what it held, how often it strikes and whether the target is within
// reach of where the server knows both to be. Also mows grass and flowers, like it should.
import { MOVES, M, DODGE, touches } from './shared.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';

const combat = {
  name: 'combat', order: 59, deps: ['ecs', 'events', 'sessions', 'world', 'registry', 'system:critters', 'system:survival'],
  create({ ecs, events, sessions, world, registry, 'system:critters': critters, 'system:survival': survival }) {
    const c = ecs.c, armed = s => c.avatar.get(s.e)?.held === 'sword' && !(s.v && s.v.out > 0); let now = 0;
    events.on('join', s => { c.fighter.set(s.e, { energy: 0 }); s.dodgeT = 0; s.dodgeWait = 0; s.rage = 0; s.blows = 0; s.blowT = 0; s.move = null; });
    sessions.on('swing', (s, m) => { if (!armed(s) || !MOVES[m.move] || !Number.isFinite(m.yaw)) return; const f = c.fighter.get(s.e); if (m.move === M.whirlwind) { if (f.energy < 100) return; f.energy = 0; } s.move = { i: m.move, t: now, n: 0 }; sessions.broadcast('swing_play', { entity: s.e, move: m.move, yaw: m.yaw }, s); });
    sessions.on('blow', (s, m) => {
      const mv = MOVES[m.move]; if (!mv || !armed(s) || !Number.isFinite(m.yaw) || !s.move || s.move.i !== m.move || s.move.n >= mv.hits.length || now - s.move.t > mv.dur + 1.5) return; s.move.n++;
      if (s.blowT > 0 && s.blows > 14) return; if (s.blowT <= 0) { s.blowT = 1; s.blows = 0; } s.blows++;   // at most 14 a second (the flurry)
      if (m.move === M.flurry && s.rage <= 0) return; const p = sessions.pos(s), f = c.fighter.get(s.e); let n = 0;
      for (const id of m.ids.slice(0, 12)) {
        const k = critters.kindOf(id), q = k && c.pos.get(id); if (!q || !touches(mv, p, m.yaw, q, k.w, k.h, 1.6)) continue;
        if (critters.hurt(id, mv.dmg * (.92 + Math.random() * .16), p, { kb: mv.kb, up: mv.up, by: s, kind: 'sword', heavy: mv.dmg >= 9, stun: s.rage > 0 ? .7 : undefined })) n++;
      }
      if (n && m.move !== M.whirlwind) f.energy = Math.min(100, f.energy + 7 + n * 2);
      if (m.move !== M.flurry) mow(p, m.yaw, mv);
    });
    /** grass and flowers inside the arc */
    function mow(p, yaw, mv) {
      const R = Math.min(3, Math.ceil(mv.reach)), X = Math.floor(p.x), Y = Math.floor(p.y + .2), Z = Math.floor(p.z); let n = 0;
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = 0; k <= 1 && n < 14; k++) { const x = X + i, y = Y + k, z = Z + j, id = world.id(x, y, z); if (!id || registry.shape[id] !== SHAPE.CROSS || registry.collision[id] || registry.def(id).eat || !touches({ ...mv, reach: mv.reach - .5 }, p, yaw, { x: x + .5, y, z: z + .5 }, .2, .8)) continue; world.set(x, y, z, 0); n++; }
    }
    sessions.on('dodge', s => { if (s.dodgeWait > 0 || !armed(s)) return; s.dodgeT = DODGE.iframes + .06; s.dodgeWait = DODGE.dur; });
    events.on('perfectDodge', (s, e) => { s.rage = 2.2; const f = c.fighter.get(s.e); if (f) f.energy = Math.min(100, f.energy + 20); critters.stun(e, 2.2); s.send('perfect', { id: e }); });
    void survival;
    return { update(dt) { now += dt; for (const s of sessions) { s.dodgeT = Math.max(0, (s.dodgeT || 0) - dt); s.dodgeWait = Math.max(0, (s.dodgeWait || 0) - dt); s.rage = Math.max(0, (s.rage || 0) - dt); s.blowT -= dt; } } };
  },
};
export default { systems: [combat] };
