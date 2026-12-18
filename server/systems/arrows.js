// Arrows (Project 2): fly with gravity, stick into the first block shape they enter, disappear after a while.
// Components: arrow {life, stuck}, pos, vel.
export default {
  name: 'arrows', order: 65, deps: ['ecs', 'rules', 'physics', 'tracker'],
  create({ ecs, rules, physics, tracker }) {
    const A = rules.arrows, c = ecs.c;
    /** from: [x,y,z], target: [x,y,z], power 0..1 */
    function shoot(from, target, power) {
      let dx = target[0] - from[0], dy = target[1] - from[1], dz = target[2] - from[2]; const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      const sp = A.speedMin + (A.speedMax - A.speedMin) * power, e = ecs.spawn();
      c.arrow.set(e, { life: 0, stuck: false });
      return tracker.add(e, 'arrow', { x: from[0] + dx * .4, y: from[1] + dy * .4, z: from[2] + dz * .4 }, { x: dx * sp, y: dy * sp, z: dz * sp }, { stuck: false });
    }
    return {
      shoot,
      update(dt) {
        for (const [e, a] of c.arrow) {
          const p = c.pos.get(e), v = c.vel.get(e); a.life += dt;
          if (!a.stuck) {
            v.y -= A.gravity * dt;
            for (let k = 0; k < 4 && !a.stuck; k++) {
              p.x += v.x * dt / 4; p.y += v.y * dt / 4; p.z += v.z * dt / 4;
              if (physics.pointSolid(p.x, p.y, p.z)) { a.stuck = true; tracker.setData(e, { stuck: true }); }
            }
            tracker.markMoved(e);
          }
          if (a.life > (a.stuck ? A.stuckSeconds : A.flySeconds) || p.y < -10) tracker.remove(e);
        }
      },
    };
  },
};
