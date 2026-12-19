// Local player movement, predicted on the client with the shared movement code (shared/physics/movement.js) and sent to
// the server ~20 times a second (PLAYER_STATE). The server will validate it later (server/anticheat).
// Debug flight (/fly collides with blocks, /noclip passes through): stick = move, jump = up, ⤓ = down; double-tap jump
// switches between flying and walking (input/TouchInput.js).
import { C2S } from '../../shared/protocol/messages.js';

export default {
  name: 'movement', order: 20, deps: ['ecs', 'player', 'movement', 'system:climb', 'net', 'serverConfig', 'debug', 'physics', 'rules', 'hotbar'],
  create({ ecs, player, movement, 'system:climb': climb, net, serverConfig, debug, physics, rules, hotbar }) {
    const c = ecs.c, hooks = { tryClimb: p => climb.tryClimb(p) }, every = 1 / serverConfig.playerStateRate; let acc = 0;
    const P = rules.player, min = [0, 0, 0], max = [0, 0, 0], AX = ['x', 'y', 'z'];
    function fly(p, b, i, yaw, dt) {
      const s = Math.sin(yaw), co = Math.cos(yaw), sp = P.flySpeed;
      b.vx = (i.mx * co + i.mz * s) * sp; b.vz = (-i.mx * s + i.mz * co) * sp; b.vy = ((i.jump ? 1 : 0) - (i.down ? 1 : 0)) * sp; b.ground = false; b.wet = false;
      for (const [a, v] of [[0, b.vx], [1, b.vy], [2, b.vz]]) {
        let d = v * dt; if (!d) continue;
        if (!debug.noclip) { min[0] = p.x - P.halfWidth; min[1] = p.y; min[2] = p.z - P.halfWidth; max[0] = p.x + P.halfWidth; max[1] = p.y + P.height; max[2] = p.z + P.halfWidth; d = physics.sweep(min, max, a, d); }
        p[AX[a]] += d;
      }
    }
    return {
      update(dt) {
        const t = c.transform.get(player), b = c.body.get(player), i = c.intent.get(player), v = c.view.get(player);
        if (debug.isFlying) fly(t.pos, b, i, v.yaw, dt);
        else if (!c.climb.has(player)) movement.step(t.pos, b, i, v.yaw, dt, hooks);   // climb.js drives the position while climbing
        if (t.pos.y < -10 && !debug.isFlying) { const s = c.spawnPoint.get(player); t.pos.set(s[0], s[1] + 2, s[2]); b.vy = 0; }
        if ((acc += dt) >= every) {
          acc = 0; const em = c.emote.get(player);
          net.send(C2S.PLAYER_STATE, { x: t.pos.x, y: t.pos.y, z: t.pos.z, yaw: t.yaw, vx: b.vx, vy: b.vy, vz: b.vz, ground: b.ground, anim: em ? em.id : -1, held: hotbar.current()?.name || '' });
        }
      },
    };
  },
};
