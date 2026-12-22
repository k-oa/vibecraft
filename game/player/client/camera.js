// Third-person orbit camera (Project 2, BotW style) with collision against the real block shapes; view.first = first person.
import { THREE } from '../../../client/lib/three.js';

export default {
  name: 'camera', order: 80, deps: ['ecs', 'player', 'renderer', 'physics', 'events', 'options'],
  create({ ecs, player, renderer, physics, events, options }) {
    // events 'shake' (amount ~0..1): explosions, thunder, hard landings; 'kick' (pitch): a tiny nod when a block breaks or lands
    let shake = 0, kick = 0, kv = 0, T = 0; events.on('shake', k => { shake = Math.min(1.2, Math.max(shake, k)); }); events.on('kick', k => { kv += k; });
    const c = ecs.c, cam = renderer.cam, fwd = new THREE.Vector3(), eye = new THREE.Vector3(), q = new THREE.Vector3(), lag = new THREE.Vector3(), was = new THREE.Vector3();
    return {
      update(dt) {
        const p = c.transform.get(player).pos, v = c.view.get(player), cp = Math.cos(v.pitch);
        fwd.set(-Math.sin(v.yaw) * cp, Math.sin(v.pitch), -Math.cos(v.yaw) * cp);
        const d = c.model.get(player)?.dims, eh = d ? d.eye : 1.62;   // eye height follows the character's size
        eye.set(p.x, p.y + (c.transform.get(player).stepOffset || 0) + (v.first || v.aim ? eh : eh - .07) - .24 * (c.model.get(player)?.crouch || 0) - .2 * (v.calm || 0), p.z);   // eased over stair steps (movement.js)
        // v.soft: on the back of something that moves (game/trolls) the camera follows softly, so one sees how one is flung about
        if (v.soft) lag.add(was).sub(eye).clampLength(0, 1.4); lag.multiplyScalar(Math.exp(-dt * (v.soft ? 9 : 13))); was.copy(eye); eye.add(lag);
        const far = v.dist + (v.pull || 0) + 1.1 * (v.calm || 0) ** 2; let dist = far;   // pull: a move may ask for more room (game/combat)
        for (let d = 0; d < dist; d += .1) { q.copy(eye).addScaledVector(fwd, -d - .1); if (physics.pointSolid(q.x, q.y, q.z) || v.solid && v.solid(q)) {   // v.solid: something large that is no block (a troll) stands in the way
            dist = Math.max(0, d - .15); break; } }
        const want = v.first || v.aim ? 0 : far; v.cur += (want - v.cur) * Math.min(1, dt * (want < v.cur ? 8 : 3)); v.cur = Math.min(v.cur, dist);
        cam.position.copy(eye).addScaledVector(fwd, -v.cur); kv += (-kick * 260 - kv * 22) * Math.min(dt, .03); kick += kv * dt; shake = Math.max(0, shake - dt * 1.5); T += dt; const s = options.values.shake ? shake * shake * .05 : 0;
        cam.rotation.set(v.pitch + (options.values.shake ? kick : 0) + s * Math.sin(T * 47), v.yaw + s * Math.sin(T * 41 + 2), s * .8 * Math.sin(T * 36 + 1));
        cam.updateMatrixWorld();
      },
    };
  },
};
