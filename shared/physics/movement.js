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

export function createMovement({ physics, shapes, rules, wind = null }) {
  const P = rules.player, G = rules.glider, air = { x: 0, y: 0, z: 0 }, HW = P.halfWidth, HT = P.height;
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

  /**
   * One movement step. p: position {x,y,z} (feet), b: body {vx,vy,vz,ground,wet,jumps,baseY,jumpPrev,stepped},
   * i: intent {mx,mz,jump}, yaw: camera yaw, hooks.tryClimb(p) -> bool starts a ledge climb.
   * Glider state: b.glide (bool), b.stamina (0..1, starts full).
   */
  function step(p, b, i, yaw, dt, hooks = {}) {
    const wet = isWet(p), s = Math.sin(yaw), c = Math.cos(yaw);
    if (b.stamina === undefined) b.stamina = 1;
    let edge = i.jump && !b.jumpPrev; b.jumpPrev = i.jump;
    if (b.glide && (edge || b.ground || wet || b.stamina <= 0 || !G)) { b.glide = false; edge = false; }
    if (b.glide) { glide(p, b, i, s, c, dt); return; }
    if (G && b.ground) b.stamina = Math.min(1, b.stamina + dt / G.regenSeconds);
    const tilt = Math.min(1, Math.hypot(i.mx, i.mz));
    const top = wet ? P.swimSpeed : tilt < .75 ? P.walkSpeed * tilt / .75 : P.walkSpeed + (P.runSpeed - P.walkSpeed) * (tilt - .75) / .25;
    const k = tilt > 0 ? top / tilt : 0;
    const tvx = (i.mx * c + i.mz * s) * k, tvz = (-i.mx * s + i.mz * c) * k, dvx = tvx - b.vx, dvz = tvz - b.vz, dl = Math.hypot(dvx, dvz);
    const acc = (b.ground || wet ? (tilt > 0 ? 24 : 30) : 7) * dt, sc = dl > acc && dl > 1e-6 ? acc / dl : 1;
    b.wet = wet; b.vx += dvx * sc; b.vz += dvz * sc;
    let autoJump = false;
    for (const [axis, vel] of [[0, b.vx], [2, b.vz]]) {
      const d = vel * dt; if (!d) continue;
      const moved = move(p, axis, d);
      if (Math.abs(moved - d) < 1e-6) continue;
      // blocked: walk up low steps (slab, stair step, layers) while on the ground
      if (b.ground && P.stepHeight > 0) {
        const save = { x: p.x, y: p.y, z: p.z }, up = move(p, 1, P.stepHeight);
        const m2 = move(p, axis, d - moved);
        if (Math.abs(m2) > 1e-4) { const back = move(p, 1, -up); b.stepped = (b.stepped || 0) + up + back; continue; }
        p.x = save.x; p.y = save.y; p.z = save.z;
      }
      // Project 2 auto-jump: a 1-block step with free headroom
      if (Math.abs(d) > 1e-4) { const q = { x: p.x, y: p.y + 1.05, z: p.z }; q[AX[axis]] += Math.sign(d) * .35; if (!hits(q)) autoJump = true; }
    }
    // walking down stairs and slabs: stay on the ground when it is at most a step below (no fall, no bounce)
    if (b.ground && !wet && !i.jump && !autoJump && b.vy <= 0 && P.stepHeight > 0 && (b.vx || b.vz)) {
      const dn = move(p, 1, -P.stepHeight - 1e-3);
      if (-dn > P.stepHeight) p.y -= dn;                       // nothing within a step: walk off the edge and fall
      else if (dn < -1e-4) b.stepped = (b.stepped || 0) + dn;
    }
    if (b.ground) { b.jumps = 0; b.baseY = p.y; }
    b.vy -= (wet ? P.waterGravity : P.gravity) * dt;
    if (wet) { b.vy = Math.max(b.vy, -2); if (i.jump) b.vy = P.swimUpSpeed; }
    else if (b.ground && (i.jump || autoJump)) { b.vy = P.jumpSpeed; b.jumps = 1; }
    else if (edge && b.jumps === 1 && hooks.tryClimb && hooks.tryClimb(p)) { b.jumps = 2; return; }
    else if (edge && canOpen(p, b)) { b.glide = true; b.jumps = 2; }
    const dy = b.vy * dt, my = move(p, 1, dy);
    b.ground = false;
    if (Math.abs(my - dy) > 1e-6) { b.ground = dy < 0; b.vy = 0; }
  }
  /** the glider opens in the air, with stamina, when not rising fast and with room below (no opening on a ledge) */
  function canOpen(p, b) {
    if (!G || b.ground || b.stamina <= .02 || b.vy > 3) return false;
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
    b.vx += (tvx + air.x - b.vx) * kh; b.vz += (tvz + air.z - b.vz) * kh;
    b.vy += (Math.min(G.maxRise, -G.sink + air.y) - b.vy) * kv;
    b.stamina = Math.max(0, b.stamina - dt / G.staminaSeconds);
    b.wet = false; b.lift = air.y;
    for (const [axis, vel] of [[0, b.vx], [2, b.vz]]) { const d = vel * dt; if (d && Math.abs(move(p, axis, d) - d) > 1e-6) { if (axis === 0) b.vx = 0; else b.vz = 0; } }
    const dy = b.vy * dt, my = move(p, 1, dy);
    b.ground = false;
    if (Math.abs(my - dy) > 1e-6) { b.ground = dy < 0; b.vy = 0; if (b.ground) { b.glide = false; b.jumps = 0; b.baseY = p.y; } }
  }
  return { hits, isWet, waterHeight, step, canOpen };
}
