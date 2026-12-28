// Player movement (Project 2's feel: walk/run by stick tilt, eased velocity, swim, auto-jump onto 1-block steps, double
// press to climb) on top of shape-aware collision. Shared so the server can re-run it later for anticheat checks.
// Bodies stand on the real top of slabs, stairs, snow layers and partial sand; steps up to rules.player.stepHeight
// (slabs, stair steps) are walked up, and walking down them keeps the feet on the ground (step-down snap) instead of
// a tiny fall per step; taller ones trigger Project 2's auto-jump. Both snaps move the body at once (collision stays
// exact) and add the distance to b.stepped, so the client can ease the camera and model over it (no visible jerk).
// Paraglider (BotW): in the air, a jump press (after the ledge-climb try) opens it, another closes it; it closes by
// itself on landing, in water and when stamina runs out. Gliding: slow sink, the stick steers (no stick = slow drift
// forward), and the wind (shared/physics/Wind.js: updrafts over fire) carries the body. Stamina drains while gliding
// and refills on the ground (b.stamina 0..1). Numbers in rules.glider.
import { cellId, cellState, cellLiquid, liqAmount } from '../world/coords.js';

export function createMovement({ physics, shapes, rules, wind = null, current = null, carry = null, registry = null }) {
  const P = rules.player, G = rules.glider, W = G ? G.windShare ?? 1 : 1, air = { x: 0, y: 0, z: 0 }, HW = P.halfWidth, HT = P.height;
  const min = [0, 0, 0], max = [0, 0, 0];
  const setBox = p => { min[0] = p.x - HW; min[1] = p.y; min[2] = p.z - HW; max[0] = p.x + HW; max[1] = p.y + HT; max[2] = p.z + HW; };
  const hits = p => physics.overlaps(p.x - HW, p.y, p.z - HW, p.x + HW, p.y + HT, p.z + HW);
  /** liquid surface height (0..1) in a cell: full when the cell is full and liquid continues above */
  function waterHeight(x, y, z) {
    const v = physics.access.cell(x, y, z), l = cellLiquid(v); if (!l) return 0;
    const fit = shapes.liquidFit(cellId(v), cellState(v)), L = liqAmount(l);
    return L >= fit.cap && cellLiquid(physics.access.cell(x, y + 1, z)) ? 1 : fit.height(L);
  }
  const isWet = p => { const wy = p.y + .4, fy = Math.floor(wy); return wy - fy < waterHeight(Math.floor(p.x), fy, Math.floor(p.z)); };
  const AX = ['x', 'y', 'z'];
  function move(p, axis, d) { setBox(p); const m = physics.sweep(min, max, axis, d); p[AX[axis]] += m; return m; }

  // ---- what the ground does to you (blocks.json): slip (ice: you keep your speed), bounce (slime, cotton, mushrooms: you
  // spring back up), slow (mud, ash). b.wetness 0..1 (vanilla/weather): soaked clothes are heavy.
  const under = p => { if (!registry) return 0; const y = Math.floor(p.y - .06), x = Math.floor(p.x), z = Math.floor(p.z); let id = cellId(physics.access.cell(x, y, z)); if (!id || !registry.collision[id]) { const sx = p.x - x, sz = p.z - z; id = cellId(physics.access.cell(x + (sx < HW ? -1 : sx > 1 - HW ? 1 : 0), y, z + (sz < HW ? -1 : sz > 1 - HW ? 1 : 0))); } return registry.collision[id] ? id : 0; };
  /** a storm shoves whoever stands in it: extra ground velocity from wind above `gale` (nothing under a roof) */
  function gale(p, out) {
    out.x = out.z = 0; if (!wind || !P.gale) return; wind.at(p.x, p.y + 1, p.z, air); const w = Math.hypot(air.x, air.z); if (w < P.gale) return;
    for (let y = 2; y < 10; y++) if (physics.solidCell(Math.floor(p.x), Math.floor(p.y) + y, Math.floor(p.z))) return;
    const k = (w - P.gale) * P.galePush / w; out.x = air.x * k; out.z = air.z * k;
  }
  // inside a block that holds you: 1 = cobweb, 2 = quicksand (feet or chest in it)
  const heldBy = p => { if (!registry) return 0; const x = Math.floor(p.x), z = Math.floor(p.z), a = cellId(physics.access.cell(x, Math.floor(p.y + .15), z)), b = cellId(physics.access.cell(x, Math.floor(p.y + .95), z)); return registry.mire[a] || registry.mire[b] ? 2 : registry.sticky[a] || registry.sticky[b] ? 1 : 0; };
  const push = { x: 0, z: 0 }, belt = { x: 0, y: 0, z: 0, top: 0 };
  // ---- stamina: b.stamina 0..1. Spending it (sprint, glide, a dash in vanilla/combat) sets b.rest: the bar waits that long before it fills.
  // At nothing left the body is b.tired: it can only walk until the bar is full again.
  const spend = (b, n, rest = .15) => { b.stamina = Math.max(0, b.stamina - n); b.rest = rest; if (b.stamina <= 0) { b.tired = true; b.rest = 0; } };
  function recover(b, dt) { if (b.stamina >= 1) { b.tired = false; return; } if (b.stamina <= 0) b.tired = true; if ((b.rest = (b.rest || 0) - dt) > 0) return; b.stamina = Math.min(1, b.stamina + dt / (b.tired ? P.emptySeconds : P.regenSeconds)); if (b.stamina >= 1) b.tired = false; }

  /**
   * One movement step. p: position {x,y,z} (feet), b: body {vx,vy,vz,ground,wet,jumps,baseY,jumpPrev,stepped, heavy: does not bounce},
   * i: intent {mx,mz,jump}, yaw: camera yaw, hooks.tryClimb(p) -> bool starts a ledge climb.
   * Glider state: b.glide (bool), b.stamina (0..1, starts full).
   */
  function step(p, b, i, yaw, dt, hooks = {}) {
    const support = b.ground && b.supportVelocity;
    b.supportVelocity = null;
    const wet = isWet(p), hold = wet ? 0 : heldBy(p), s = Math.sin(yaw), c = Math.cos(yaw);
    if (b.stamina === undefined) b.stamina = 1;
    let edge = i.jump && !b.jumpPrev; b.jumpPrev = i.jump;
    if (b.glide && (edge || hold || b.ground || wet || b.stamina <= 0 || !G)) { b.glide = false; edge = false; }
    if (b.glide) { glide(p, b, i, s, c, dt); return; }
    const tilt = Math.min(1, Math.hypot(i.mx, i.mz)); if (b.stamina <= 0) b.tired = true;
    b.sprinting = !!(P.sprint && i.sprint && tilt > .6 && !wet && !hold && !b.tired && !b.crouch && !b.drive && !(b.weakSword < 1));
    if (b.sprinting && Math.hypot(b.vx, b.vz) > P.walkSpeed) spend(b, dt / P.sprintSeconds); else if (b.ground || wet) recover(b, dt);
    const gid = b.ground && !wet ? under(p) : 0, slip = gid ? registry.slip[gid] : 0, heavy = 1 - .08 * (b.wetness || 0); b.on = gid;
    let top = wet ? P.swimSpeed : tilt < .75 ? P.walkSpeed * tilt / .75 : P.walkSpeed + (P.runSpeed - P.walkSpeed) * (tilt - .75) / .25;
    if (b.sprinting) top = P.runSpeed * P.sprint; else if (b.tired && !wet) top = Math.min(top, P.walkSpeed * .85);
    top *= (hold ? hold === 2 ? .28 : .3 : 1) * (b.slowed ?? 1) * (1 - (b.weak || 0)) * (b.weakSword || 1) * heavy * (gid ? registry.slow[gid] : 1) * (slip ? 1.12 : 1); gale(p, push);
    if (wet && current) { current.at(p.x, p.y + .4, p.z, air); const s = b.ground ? .5 : 1; push.x += air.x * s; push.z += air.z * s; if (air.y < 0) b.vy = Math.max(b.vy + air.y * 4 * dt, Math.min(b.vy, air.y)); }   // a river carries whoever is in it; feet on the ground hold half of it
    b.carried = null; if (carry && b.ground && !wet && carry.under(p.x, p.y, p.z, belt)) { push.x += belt.x; push.z += belt.z; b.carried = { x: belt.x, z: belt.z }; }   // a belt takes along whoever stands on it (its slope is walked up like steps)
    const k = tilt > 0 ? top / tilt : 0;
    const tvx = (i.mx * c + i.mz * s) * k + push.x, tvz = (-i.mx * s + i.mz * c) * k + push.z, dvx = tvx - b.vx, dvz = tvz - b.vz, dl = Math.hypot(dvx, dvz);
    const acc = (b.ground || wet ? (tilt > 0 ? 24 : 30) * (slip ? Math.max(.03, (1 - slip) * (tilt > 0 ? 1.7 : .9)) : 1) : 7) * dt, sc = dl > acc && dl > 1e-6 ? acc / dl : 1;
    b.wet = wet; b.vx += dvx * sc; b.vz += dvz * sc; if (b.drive && !hold) { b.vx = b.drive.x; b.vz = b.drive.z; }   // a sword move carries the body (vanilla/combat)
    let autoJump = false;
    for (const [axis, vel] of [[0, b.vx], [2, b.vz]]) {
      const d = vel * dt; if (!d) continue;
      const moved = move(p, axis, d);
      if (Math.abs(moved - d) < 1e-6) continue;
      const tall = physics.lastExtra && physics.lastExtra[4] > p.y + 1.3;   // stopped by something that is no block (glass of a mime, a machine) and too high to jump on
      // blocked: walk up low steps (slab, stair step, layers) while on the ground
      if (b.ground && P.stepHeight > 0) {
        const save = { x: p.x, y: p.y, z: p.z }, up = move(p, 1, P.stepHeight);
        const m2 = move(p, axis, d - moved);
        if (Math.abs(m2) > 1e-4) { const back = move(p, 1, -up); b.stepped = (b.stepped || 0) + up + back; continue; }
        p.x = save.x; p.y = save.y; p.z = save.z;
      }
      // Project 2 auto-jump: a 1-block step with free headroom (not while a blow carries the body: b.noHop)
      if (Math.abs(d) > 1e-4 && !b.noHop && !tall) { const q = { x: p.x, y: p.y + 1.05, z: p.z }; q[AX[axis]] += Math.sign(d) * .35; if (!hits(q)) autoJump = true; }
    }
    // walking down stairs and slabs: stay on the ground when it is at most a step below (no fall, no bounce)
    if (b.ground && !wet && !i.jump && !autoJump && b.vy <= 0 && P.stepHeight > 0 && (b.vx || b.vz)) {
      const dn = move(p, 1, -P.stepHeight - 1e-3);
      if (-dn > P.stepHeight) p.y -= dn;                       // nothing within a step: walk off the edge and fall
      else if (dn < -1e-4) b.stepped = (b.stepped || 0) + dn;
    }
    if (b.ground) { b.jumps = 0; b.baseY = p.y; b.late = P.lateJump ?? .12; } else b.late = Math.max(0, (b.late || 0) - dt);   // a jump pressed just after running off an edge still counts
    b.vy -= (wet ? P.waterGravity : P.gravity * (hold ? .5 : b.grav || 1)) * dt; b.held = hold;
    if (hold) { b.vy = Math.max(b.vy, hold === 2 ? -.55 : -1.6); if (edge) b.vy = hold === 2 ? 2.7 : 4; b.jumps = 2; } else   // every press of jump pulls you up a little
    if (wet && b.pitch !== undefined) swim(p, b, i, tilt, dt); else
    if (wet) { b.vy = Math.max(b.vy, -2); if (i.jump) b.vy = P.swimUpSpeed; }
    else if (b.ground && (i.jump || autoJump) || edge && b.late > 0 && b.jumps === 0 && b.vy <= 0) { b.vy = P.jumpSpeed; b.jumps = 1; b.late = 0; }
    else if (edge && b.jumps === 1 && hooks.tryClimb && hooks.tryClimb(p)) { b.jumps = 2; return; }
    else if (edge && canOpen(p, b)) { b.glide = true; b.jumps = 2; }
    const dy = b.vy * dt, my = move(p, 1, dy);
    b.ground = false;
    if (Math.abs(my - dy) > 1e-6) {
      const hit = b.vy; b.ground = dy < 0; b.vy = 0;
      if (b.ground && registry && hit < -4) { const id = under(p), spring = id && !b.heavy ? registry.bounce[id] : 0; if (spring) { b.vy = Math.min(16, -hit * spring + (i.jump ? 2.5 : 0)); if (b.vy > 2.5) { b.ground = false; b.jumps = 1; b.bounced = b.vy; } else b.vy = 0; } }
    }
    // While supported, the frame already moved the feet. Transfer momentum once on release.
    if (support && !b.ground && !wet && !hold) {
      b.vx += support.x;
      b.vy += support.y;
      b.vz += support.z;
    }
  }
  /**
   * Swimming (b.pitch = where the camera looks): the body floats by itself with the head out of the water. Swimming on while looking down
   * dives, looking up rises; under water one goes exactly where one looks. The jump button always brings you up.
   */
  function swim(p, b, i, tilt, dt) {
    let y = Math.floor(p.y + .4), h = waterHeight(Math.floor(p.x), y, Math.floor(p.z)); while (h >= 1 && y < p.y + 30) { const n = waterHeight(Math.floor(p.x), y + 1, Math.floor(p.z)); if (!n) break; h = n; y++; }
    const depth = y + h - p.y, k = Math.min(1, dt * 5), under = depth > 1.9; let want;
    if (i.jump) want = depth < 1.3 ? P.jumpSpeed * .82 : P.swimUpSpeed; else if (tilt > .2 && (under || b.pitch < -.62)) want = Math.sin(Math.abs(b.pitch) < .1 ? 0 : b.pitch) * P.swimSpeed * 1.35 * tilt; else if (depth > 1.26) want = Math.min(under ? 1.5 : 1.1, (depth - 1.25) * 2.6); else { if (depth < 1.22) b.vy = Math.max(b.vy, -2); else b.vy *= Math.exp(-dt * 6); return; }
    b.vy += P.waterGravity * dt; b.vy += (want - b.vy) * (i.jump ? Math.min(1, dt * 14) : k);
  }
  /** the glider opens in the air, with stamina, when not rising fast and with room below (no opening on a ledge) */
  function canOpen(p, b) {
    if (!G || b.ground || b.tired || b.stamina <= .02 || b.vy > 3) return false;
    const q = { x: p.x, y: p.y, z: p.z }; setBox(q);
    return -physics.sweep(min, max, 1, -G.minOpenHeight) >= G.minOpenHeight - 1e-6;
  }
  function glide(p, b, i, s, c, dt) {
    const tilt = Math.min(1, Math.hypot(i.mx, i.mz));
    let tvx, tvz;
    if (tilt > .2) { const k = G.speed / tilt * Math.min(1, tilt / .75); tvx = (i.mx * c + i.mz * s) * k; tvz = (-i.mx * s + i.mz * c) * k; }
    else {   // no stick: keep drifting the way the body goes (or the camera looks)
      const h = Math.hypot(b.vx, b.vz), dx = h > .3 ? b.vx / h : -s, dz = h > .3 ? b.vz / h : -c;
      tvx = dx * G.idleSpeed; tvz = dz * G.idleSpeed;
    }
    if (wind) wind.at(p.x, p.y + .9, p.z, air); else air.x = air.y = air.z = 0;
    const kh = Math.min(1, G.accel * dt), kv = Math.min(1, G.vAccel * dt);
    b.vx += (tvx + air.x * W - b.vx) * kh; b.vz += (tvz + air.z * W - b.vz) * kh;
    b.vy += (Math.min(G.maxRise, -G.sink * (1 + .5 * (b.wetness || 0)) + air.y) - b.vy) * kv;
    spend(b, dt * (1 + .5 * (b.wetness || 0)) / G.staminaSeconds); b.sprinting = false;
    b.wet = false; b.lift = air.y;
    for (const [axis, vel] of [[0, b.vx], [2, b.vz]]) { const d = vel * dt; if (d && Math.abs(move(p, axis, d) - d) > 1e-6) { if (axis === 0) b.vx = 0; else b.vz = 0; } }
    const dy = b.vy * dt, my = move(p, 1, dy);
    b.ground = false;
    if (Math.abs(my - dy) > 1e-6) { b.ground = dy < 0; b.vy = 0; if (b.ground) { b.glide = false; b.jumps = 0; b.baseY = p.y; } }
  }
  return { hits, isWet, waterHeight, step, canOpen, spend, recover };
}
