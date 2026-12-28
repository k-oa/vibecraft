// Server side of the player module (see module.js).
import { resolvePlacement } from '../../shared/world/placement.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';
import { maskOf } from '../../shared/world/pieces.js';
import * as Inv from './inventory.js';
import { inWorld } from '../../shared/world/coords.js';

const players = {
  name: 'players',
  order: 5,
  deps: ['ecs', 'events', 'sessions', 'validator', 'world', 'registry', 'items', 'shapes', 'rules', 'actions',
    'system:push'
  ],
  create({
    ecs,
    events,
    sessions,
    validator,
    world,
    registry,
    items,
    shapes,
    rules,
    actions,
    'system:push': push
  }) {
    const c = ecs.c,
      P = rules.player;
    // a player moves himself, so a push is sent to him: he adds it to his own speed
    push.kind('player', {
      mid: .8,
      has: e => c.player.has(e),
      * all() {
        for (const s of sessions) yield s.e;
      },
      take(e, v) {
        const s = sessions.get(c.owner.get(e).session);
        s.send('correct', { set: false, x: 0, y: 0, z: 0, vx: v.x, vy: v.y, vz: v.z });
        return true;
      }
    });
    events.on('join', s => {
      c.player.set(s.e, { name: s.name });
      c.avatar.set(s.e, { yaw: 0, ground: true, anim: -1, held: '', face: 0, glide: false, cling: false });
      s.stamina = 1;
      s.cheatT = 0;
      c.inventory.set(s.e, { items: [], bucket: 0 });
      c.abilities.set(s.e, { fly: false, noclip: false, god: false, creative: false });
      s.slot = 0;
      c.owner.get(s.e).predicts.push('pos', 'vel', 'avatar');
      sessions.broadcast('say', { text: s.name + ' joined the game' }, s);
    });
    events.on('leave', s => sessions.broadcast('say', { text: s.name + ' left the game' }, s));
    /** may he hold that? In creative anything, otherwise only what he carries */
    function holds(s, name) {
      const it = items.byName.get(name);
      return !!it && it.kind !== 'none' && (api.creative(s) || Inv.count(c.inventory.get(s.e), it.consumes || it.name) > 0);
    }
    validator.owns = (s, it) => holds(s, it.name);
    sessions.on('player_state', (s, m) => {
      if (!validator.acceptMove(s, m)) return;
      const p = c.pos.get(s.e),
        v = c.vel.get(s.e),
        a = c.avatar.get(s.e);
      p.x = m.x;
      p.y = m.y;
      p.z = m.z;
      v.x = m.vx;
      v.y = m.vy;
      v.z = m.vz;
      a.yaw = m.yaw;
      a.ground = m.ground;
      a.anim = m.anim;
      s.slot = m.slot;
      a.held = holds(s, m.held) ? m.held : '';
      a.face = m.face;
      a.crouch = m.crouch;
      a.fly = m.fly && !!(c.abilities.get(s.e)?.fly || c.abilities.get(s.e)?.noclip);
      a.sprint = m.sprint;
      a.tired = m.tired;
      a.cling = m.cling;
      // the glider: the server keeps its own stamina count (update below); gliding without stamina is not shown and the
      // player is pulled down
      a.glide = m.glide && validator.acceptGlide(s, s.stamina);
      if (m.glide && !a.glide && s.cheatT <= 0) {
        s.cheatT = 1;
        push.push(s.e, { x: 0, y: -10, z: 0 });
      }
    });
    // would a block with this shape at (x,y,z) overlap any player?
    function blocksPlayer(x, y, z, id, state) {
      if (!registry.hasCollision(id)) return false;
      const boxes = shapes.info(id, state).boxes;
      for (const s of sessions) {
        const p = sessions.pos(s);
        for (const b of boxes)
          if (p.x + P.halfWidth > x + b[0] && p.x - P.halfWidth < x + b[3] && p.y + P.height > y + b[1] && p.y <
            y + b[4] && p.z + P.halfWidth > z + b[2] && p.z - P.halfWidth < z + b[5]) return true;
      }
      return false;
    }
    sessions.on('break', (s, { x, y, z, sub }) => {
      if (y <= rules.bedrockY || !validator.canReach(s, x, y, z) || !validator.canBreak(s, x, y, z)) return;
      const id = world.id(x, y, z),
        state = world.state(x, y, z),
        left = registry.shape[id] === SHAPE.CHUNKS ? maskOf(world.state(x, y, z)) & ~(1 << (sub & 7)) :
        0; // small blocks go one by one
      world.set(x, y, z, left ? id : 0, left);
      if (id) events.emit('broke', s, x, y, z, id, state);
    });
    sessions.on('place', (s, m) => {
      const it = items.get(m.item);
      if (!it || it.kind !== 'block' || s.robbed === it.name) return;
      if (!validator.canReach(s, m.hit.x, m.hit.y, m.hit.z) || !validator.canUse(s, it)) return;
      const ch = resolvePlacement(registry, world, m.hit, it.block, m.look, shapes);
      if (!ch || ch.y < 0 || ch.y >= world.H || blocksPlayer(ch.x, ch.y, ch.z, ch.add ? it.block : ch.id, ch.add || ch.state))
    return; // of small blocks only the new piece counts: one may stand on or against the others
      const q = { hit: m.hit, why: null };
      events.emit('beforePlace', q);
      if (q.why) return s.say(q.why);
      world.set(ch.x, ch.y, ch.z, ch.id, ch.state);
      api.spend(s, it.name);
      events.emit('placed', s, ch.x, ch.y, ch.z);
    });
    sessions.on('action', (s, m) => {
      const it = items.get(m.item);
      if (!it || !it.action || !validator.canUse(s, it)) return;
      if (m.hit && !validator.canReach(s, m.hit.x, m.hit.y, m.hit.z)) return;
      if (m.liquidHit && !validator.canReach(s, m.liquidHit.x, m.liquidHit.y, m.liquidHit.z)) return;
      if (s.robbed === it.name) return s.say('Somebody has taken it out of your hand');
      const fn = actions.get(it.action);
      if (!fn) return s.say(`Nothing handles "${it.action}" (module missing?)`);
      if (it.consumes && !Inv.count(c.inventory.get(s.e), it.consumes)) return s.say(
        `You have no ${items.byName.get(it.consumes)?.label || it.consumes}`);
      fn(s, m, it);
    });
    // tapping an entity: the first handler that takes it wins (events 'interact' -> modules)
    const interactors = [];
    sessions.on('interact', (s, m) => {
      if (!ecs.alive.has(m.id)) return;
      for (const f of interactors)
        if (f(s, m.id)) return;
    });
    sessions.on('emote', (s, m) => sessions.broadcast('emote_play', { entity: s.e, id: m.id }, s));
    const G = rules.glider;
    const api = {
      update(dt) { // glider stamina, counted like the client does (a little slack for latency)
        if (!G) return;
        for (const s of sessions) {
          const a = c.avatar.get(s.e);
          if (!a) continue;
          if (a.glide) s.stamina -= dt / (G.staminaSeconds * 1.1);
          else if (a.ground) s.stamina = Math.min(1, s.stamina + dt / P.regenSeconds);
          s.cheatT -= dt;
        }
      },
      /** register (session, entity) => handled for taps on entities */
      onInteract(fn) {
        interactors.push(fn);
      },
      inventory: s => c.inventory.get(s.e),
      /** /debug: every block without end, nothing is used up (vanilla/debug). Everybody else lives on what is in the bag */
      creative: s => !!c.abilities.get(s.e)?.creative,
      /** gives n of it; what has no room is announced as 'noRoom' (vanilla/bag lays it down) */
      give(s, name, n = 1) {
        const rest = Inv.add(c.inventory.get(s.e), items, name, n);
        if (rest) events.emit('noRoom', s, name, rest);
      },
      hasRoom: (s, name) => Inv.hasRoom(c.inventory.get(s.e), items, name),
      take(s, name, n = 1) {
        return Inv.take(c.inventory.get(s.e), name, n, s.slot);
      },
      /** uses n of it up, from the hand first; nothing in creative. false: not that many */
      spend(s, name, n = 1) {
        return api.creative(s) || api.take(s, name, n);
      },
      /** move a player from the server (a push: system:push) */
      teleport(s, x, y, z) {
        if (!inWorld(x, y, z)) return false;
        const p = c.pos.get(s.e);
        p.x = x;
        p.y = y;
        p.z = z;
        s.send('correct', { set: true, x, y, z, vx: 0, vy: 0, vz: 0 });
      },
    };
    return api;
  },
};

export default { systems: [players] };
