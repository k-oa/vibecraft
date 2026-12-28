// Bow (server): 'shoot' item action. Arrows fly with gravity and stick into the first block shape they enter
// (vanilla/entities bodies), and disappear after their lifetime.
const bow = {
  name: 'bow', order: 65, deps: ['entities', 'sessions', 'actions', 'rules'],
  create({ entities, sessions, actions, rules }) {
    const A = rules.arrows;
    /** from: [x,y,z], target: [x,y,z], power 0..1 */
    function shoot(from, target, power) {
      let dx = target[0] - from[0], dy = target[1] - from[1], dz = target[2] - from[2]; const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      const sp = A.speedMin + (A.speedMax - A.speedMin) * Math.max(0, Math.min(1, power));
      return entities.spawn('arrow', { x: from[0] + dx * .4, y: from[1] + dy * .4, z: from[2] + dz * .4 }, { vel: { x: dx * sp, y: dy * sp, z: dz * sp } });
    }
    actions.register('shoot', (s, m) => { if (!m.target || m.target.length !== 3) return; const p = sessions.pos(s); shoot([p.x, p.y + 1.4, p.z], m.target, m.power); });
    return { shoot, update() {} };
  },
};

// Fire arrows need nothing here: an arrow is wood (entities.json), so it catches fire in flames, lights what it hits and goes out in water like
// everything else that is wood (vanilla/fire/things.js).
export default { systems: [bow] };
