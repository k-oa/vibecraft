// Third-person orbit camera (Project 2, BotW style) with collision against the real block shapes; view.first = first person.
import { THREE } from '../../../client/lib/three.js';

export default {
  name: 'camera', order: 80, deps: ['ecs', 'player', 'renderer', 'physics'],
  create({ ecs, player, renderer, physics }) {
    const c = ecs.c, cam = renderer.cam, fwd = new THREE.Vector3(), eye = new THREE.Vector3(), q = new THREE.Vector3();
    return {
      update(dt) {
        const p = c.transform.get(player).pos, v = c.view.get(player), cp = Math.cos(v.pitch);
        fwd.set(-Math.sin(v.yaw) * cp, Math.sin(v.pitch), -Math.cos(v.yaw) * cp);
        const d = c.model.get(player)?.dims, eh = d ? d.eye : 1.62;   // eye height follows the character's size
        eye.set(p.x, p.y + (c.transform.get(player).stepOffset || 0) + (v.first || v.aim ? eh : eh - .07), p.z);   // eased over stair steps (movement.js)
        let dist = v.dist;
        for (let d = 0; d < dist; d += .1) { q.copy(eye).addScaledVector(fwd, -d - .1); if (physics.pointSolid(q.x, q.y, q.z)) { dist = Math.max(0, d - .15); break; } }
        const want = v.first || v.aim ? 0 : v.dist; v.cur += (want - v.cur) * Math.min(1, dt * (want < v.cur ? 8 : 3)); v.cur = Math.min(v.cur, dist);
        cam.position.copy(eye).addScaledVector(fwd, -v.cur); cam.rotation.set(v.pitch, v.yaw, 0);
        cam.updateMatrixWorld();
      },
    };
  },
};
