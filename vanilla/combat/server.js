// The sword (server): believes the client's timing, but checks what it held, how often it strikes and whether the target is within
// reach of where the server knows both to be. Also mows grass and flowers, like it should.
import { MOVES, M, DODGE, BODY, HEAD, ENERGY, blowOf, touches, onHead } from './shared.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';

const combat = {
  name: 'combat',
  order: 59,
  deps: ['ecs', 'events', 'sessions', 'items', 'world', 'registry', 'system:critters', 'system:harm',
    'system:status'
  ],
  create({
    ecs,
    events,
    sessions,
    items,
    world,
    registry,
    'system:critters': critters,
    'system:harm': harm,
    'system:status': status
  }) {
    const c = ecs.c;
    function armed(session) {
      const held = c.avatar.get(session.e)?.held;
      if (!held || session.robbed === held || session.v?.out > 0) return false;
      return items.byName.get(held)?.kind === 'sword';
    }
    let now = 0;
    /** the blade fills in fractions, what is sent are whole percents */
    const fill = (s, n) => {
      const f = c.fighter.get(s.e);
      if (!f) return;
      if (Math.floor(s.blade || 0) !== f.energy) s.blade = f.energy;
      s.blade = Math.min(100, s.blade + n * ENERGY);
      f.energy = Math.floor(s.blade);
    };
    events.on('join', s => {
      c.fighter.set(s.e, { energy: 0 });
      s.blade = 0;
      s.whirl = 0;
      s.dodgeT = 0;
      s.dodgeWait = 0;
      s.rage = 0;
      s.blows = 0;
      s.blowT = 0;
      s.move = null;
    });
    sessions.on('swing', (s, m) => {
      if (!armed(s) || !MOVES[m.move] || !Number.isFinite(m.yaw)) return;
      const f = c.fighter.get(s.e);
      if (m.move === M.whirlwind) {
        if (f.energy < 100) return;
        f.energy = 0;
        s.blade = 0;
        s.whirl = MOVES[M.whirlwind].dur;
      }
      s.move = { i: m.move, t: now, n: 0 };
      sessions.broadcast('swing_play', { entity: s.e, move: m.move, yaw: m.yaw }, s);
    });
    sessions.on('blow', (s, m) => {
      const mv = MOVES[m.move];
      if (!mv || !armed(s) || !Number.isFinite(m.yaw) || !s.move || s.move.i !== m.move || s.move.n >= mv.hits.length || now - s.move.t > mv.dur + 1.5) return;
      const nth = Math.max(s.move.n, Math.min(m.n, mv.hits.length - 1)),
        B = blowOf(mv, now - s.move.t > mv.hits[nth] * .6 ? nth : s.move.n);
      s.move.n = nth + 1;
      if (s.blowT > 0 && s.blows > 14) return;
      if (s.blowT <= 0) {
        s.blowT = 1;
        s.blows = 0;
      }
      s.blows++; // at most 14 a second (the flurry)
      if (m.move === M.flurry && s.rage <= 0) return;
      const p = sessions.pos(s);
      let n = 0;
      for (const id of m.ids.slice(0, 12)) {
        const k = critters.kindOf(id),
          q = k && c.pos.get(id);
        if (!q || !touches(mv, p, m.yaw, q, k.w, k.h, 1.6) || critters.cover?.({ x: p.x, y: p.y + 1.1, z: p.z }, {
            x: q.x,
            y: q.y + Math.min(1.1, k.h * .6),
            z: q.z
          })) continue; // (cover: a mime's glass is in between; it takes the blow)
        const head = onHead(mv, p, m.yaw, k, q, c.critter.get(id).yaw, 1);
        if (harm.hurt(id, B.dmg * (head ? HEAD : BODY) * (.92 + Math.random() * .16), {
            from: p,
            kb: B.kb,
            up: B.up,
            by: s,
            kind: 'sword',
            head,
            push: B.push,
            heavy: B.dmg >= 9,
            stun: s.rage > 0 ? .7 : mv.push ? .55 : undefined
          })) n++;
      }
      events.emit('blow', s, p, m.yaw, mv, B.dmg);
      if (n && m.move !== M.whirlwind) fill(s, 7 + n * 2);
      if (m.move !== M.flurry) mow(p, m.yaw, mv);
    });
    /** grass and flowers inside the arc */
    function mow(p, yaw, mv) {
      const R = Math.min(3, Math.ceil(mv.reach)),
        X = Math.floor(p.x),
        Y = Math.floor(p.y + .2),
        Z = Math.floor(p.z);
      let n = 0;
      for (let i = -R; i <= R; i++)
        for (let j = -R; j <= R; j++)
          for (let k = 0; k <= 1 && n < 14; k++) {
            const x = X + i,
              y = Y + k,
              z = Z + j,
              id = world.id(x, y, z);
            if (!id || registry.shape[id] !== SHAPE.CROSS || registry.collision[id] || registry.def(id).eat || !
              touches({
                ...mv,
                reach: mv.reach - .5
              }, p, yaw, { x: x + .5, y, z: z + .5 }, .2, .8)) continue;
            world.set(x, y, z, 0);
            n++;
          }
    }
    sessions.on('dodge', s => {
      if (s.dodgeWait > 0 || !armed(s)) return;
      s.dodgeT = DODGE.iframes + .06;
      s.dodgeWait = DODGE.dur;
    });
    events.on('perfectDodge', (s, e) => {
      s.rage = 2.2;
      fill(s, 20);
      status.apply(e, 'stunned', { secs: 2.2 });
      s.send('perfect', { id: e });
    });
    return {
      update(dt) {
        now += dt;
        for (const s of sessions) {
          s.dodgeT = Math.max(0, (s.dodgeT || 0) - dt);
          s.dodgeWait = Math.max(0, (s.dodgeWait || 0) - dt);
          s.rage = Math.max(0, (s.rage || 0) - dt);
          s.blowT -= dt;
          s.whirl = Math.max(0, (s.whirl || 0) - dt);
        }
      }
    };
  },
};
export default { systems: [combat] };
