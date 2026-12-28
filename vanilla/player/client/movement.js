// Local player movement, predicted on the client with the shared movement code (shared/physics/movement.js) and sent to
// the server ~20 times a second ('player_state'). The server validates it (server/anticheat) and can move the player
// itself ('correct': teleport, knockback...).
// Flight (/fly collides with blocks, /noclip passes through, granted by the server: flight.js): stick = move,
// jump = up, ⤓ = down; double-tap jump switches between flying and walking (input.js).
// Steps: walking up or down a slab or stair moves the body at once (shared/physics/movement.js); the camera and the
// model follow through t.stepOffset, which starts at minus that distance and eases back to 0 (about a tenth of a
// second), so stairs feel like a ramp instead of a jolt.
// Paraglider (physics in shared/physics/movement.js): while it is open the camera goes to third person (like an emote or
// the bow) and comes back to first person when it closes; the stamina wheel shows while gliding or refilling.

// b.led: somebody else's will moves the legs, an intent like the player's own (vanilla/succubi)
const STILL = { mx: 0, mz: 0, jump: false, down: false };   // stunned (electric shock: b.stun seconds, set by vanilla/weather)
const STEP_EASE = 18;   // 1/s: how fast the camera catches up after a step (Minecraft eases its camera similarly)

export default {
  name: 'movement', order: 20, deps: ['events', 'registry', 'world', 'ecs', 'player', 'movement', 'system:climb', 'net', 'serverConfig', 'flight', 'physics', 'rules', 'hotbar', 'ui', 'options'],
  create({ events, registry, world, ecs, player, movement, 'system:climb': climb, net, serverConfig, flight, physics, rules, hotbar, ui, options }) {
    let jumpDoes = '', wasGlide = false, firstBefore = false, lastStamina = -1;
    const c = ecs.c, hooks = { tryClimb: p => options.values.ledgeClimb && climb.tryClimb(p) }, every = 1 / serverConfig.playerStateRate; let acc = 0;
    const P = rules.player, min = [0, 0, 0], max = [0, 0, 0], AX = ['x', 'y', 'z'];
    function fly(p, b, i, yaw, dt) {
      const s = Math.sin(yaw), co = Math.cos(yaw), sp = options.values.flySpeed || P.flySpeed;   // ⚙ Debug > Player > Flying speed
      // speed builds up and dies away: flying has weight
      const go = Math.hypot(i.mx, i.mz) > .1 || i.jump || i.down, k = 1 - Math.exp(-dt * (go ? 5 : 6.5)), k2 = 1 - Math.exp(-dt * 8);
      b.vx += ((i.mx * co + i.mz * s) * sp - b.vx) * k; b.vz += ((-i.mx * s + i.mz * co) * sp - b.vz) * k; b.vy += (((i.jump ? 1 : 0) - (i.down ? 1 : 0)) * sp - b.vy) * k2; b.ground = false; b.wet = false;
      for (const [a, v] of [[0, b.vx], [1, b.vy], [2, b.vz]]) {
        let d = v * dt; if (!d) continue;
        if (!flight.noclip) { min[0] = p.x - P.halfWidth; min[1] = p.y; min[2] = p.z - P.halfWidth; max[0] = p.x + P.halfWidth; max[1] = p.y + P.height; max[2] = p.z + P.halfWidth; d = physics.sweep(min, max, a, d); }
        if (d !== v * dt) { if (a === 0) b.vx = 0; else if (a === 1) b.vy = 0; else b.vz = 0; } p[AX[a]] += d;
      }
    }
    net.on('correct', m => {
      const t = c.transform.get(player), b = c.body.get(player);
      if (m.set) { t.pos.set(m.x, m.y, m.z); b.vx = m.vx; b.vy = m.vy; b.vz = m.vz; c.climb.delete(player); events.emit('teleported'); }
      else { b.vx += m.vx; b.vy += m.vy; b.vz += m.vz; }
    });
    // cactus and brambles push you off, hot ground makes you hop
    let ouch = 0;
    function sting(p, b, dt) {
      if ((ouch -= dt) > 0) return; const y = Math.floor(p.y + .5), r = P.halfWidth + .08;
      for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (registry.thorns[world.id(Math.floor(p.x + dx), y, Math.floor(p.z + dz))]) { b.vx = -dx / r * 5; b.vz = -dz / r * 5; b.vy = 4; b.ground = false; ouch = .4; events.emit('sting', 'thorns'); return; }
      if (b.ground && b.on && registry.hot[b.on]) { b.vy = 5.2; b.ground = false; b.jumps = 1; ouch = .5; events.emit('sting', 'hot'); }
      else if (registry.thorns[world.id(Math.floor(p.x), Math.floor(p.y - .1), Math.floor(p.z))]) { b.vy = 5; b.ground = false; ouch = .5; events.emit('sting', 'thorns'); }
    }
    return {
      update(dt) {
        if (dt < 5e-4) return;   // a frame without time: nothing would press the feet on the ground
        const t = c.transform.get(player), b = c.body.get(player), i = b.stun > 0 ? (b.stun -= dt, STILL) : b.led || c.intent.get(player), v = c.view.get(player);
        b.pitch = v.pitch;   // swimming goes where you look
        if (flight.isFlying) { fly(t.pos, b, i, v.yaw, dt); b.stamina = 1; b.tired = b.sprinting = false; }
        else if (!c.climb.has(player) && !b.ride) { movement.step(t.pos, b, i, v.yaw, dt, hooks); sting(t.pos, b, dt); }   // climb.js drives the position while climbing, vanilla/trolls/client/ride.js on a troll
        if (c.abilities.get(player)?.god) { b.stamina = 1; b.tired = false; } if (flight.isFlying || c.climb.has(player)) b.glide = b.sprinting = false; if (b.sprinting && b.crouch) b.crouch = false;
        if (!!b.glide !== wasGlide) {   // third person while gliding, back to first person afterwards if that is where we were
          wasGlide = !!b.glide;
          if (wasGlide) { firstBefore = v.first; v.first = false; } else if (firstBefore) { v.first = true; firstBefore = false; }
        }
        const st = b.glide || b.stamina < 1 ? Math.round(b.stamina * 100) / 100 : -1;
        if (st !== lastStamina) { lastStamina = st; ui.set('stamina', st < 0 ? null : { value: st, glide: !!b.glide || !!b.sprinting, tired: !!b.tired }); }
        // the jump button shows what a press would do right now (ui 'jumpDoes': a sign of client/ui/glyphs.js)
        const does = flight.isFlying ? 'jump' : b.glide ? 'fold' : b.wet ? 'up' : !b.ground && !(b.late > 0) && !c.climb.has(player) && b.vy < 1 && movement.canOpen(t.pos, b) ? 'glide' : 'jump'; if (does !== jumpDoes) ui.set('jumpDoes', jumpDoes = does);
        if (b.crouch !== undefined) ui.set('sneaking', !!b.crouch); if (b.glide) events.emit('did', 'glide');
        if (b.stepped) { t.stepOffset = Math.max(-1, Math.min(1, (t.stepOffset || 0) - b.stepped)); b.stepped = 0; }
        if (t.stepOffset) { t.stepOffset *= Math.exp(-dt * STEP_EASE); if (Math.abs(t.stepOffset) < 1e-3 || flight.isFlying || c.climb.has(player)) t.stepOffset = 0; }
        if (t.pos.y < -10 && !flight.isFlying) { const s = c.spawnPoint.get(player); t.pos.set(s[0], s[1] + 2, s[2]); b.vy = 0; }
        if ((acc += dt) >= every) {
          acc = 0; const em = c.emote.get(player);
          net.send('player_state', { x: t.pos.x, y: t.pos.y, z: t.pos.z, yaw: t.yaw, vx: b.vx, vy: b.vy, vz: b.vz, ground: b.ground, anim: em ? em.id : -1, slot: hotbar.index, held: hotbar.current()?.name || '', face: c.expression.get(player)?.id || 0, glide: !!b.glide, crouch: !!b.crouch, fly: flight.isFlying, sprint: !!b.sprinting, tired: !!b.tired, cling: !!b.cling });
        }
      },
    };
  },
};
