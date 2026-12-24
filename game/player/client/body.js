// First person: what one sees when one looks down. The own body, with the movements everybody else sees, but without head and arms (the hands before the eyes are made for the eyes: viewmodel.js).
// The camera never follows the pose: no bobbing, no rolling, that is what makes people sick. Instead the body is hung under the eye, neck in place, whatever it is doing. While it lies on its
// back or turns head over heels it is not shown at all.
import { THREE } from '../../../client/lib/three.js';
export default {
  name: 'firstBody', order: 70.8, deps: ['ecs', 'player', 'system:life'],
  create({ ecs, player, 'system:life': life }) {
    const c = ecs.c, N = new THREE.Vector3(), UP = new THREE.Vector3(); let on = false;
    return {
      update() {
        const m = c.model.get(player), v = c.view.get(player), t = c.transform.get(player); if (!m || !v) return; const P = m.P, first = v.cur <= .8;
        if (!first || m.dead) { if (on) { on = false; P.head.visible = P.armL.visible = P.armR.visible = true; m.root.visible = !m.dead ? v.cur > .8 : true; } return; }
        on = true; const s = life.of(m), lie = Math.max(s.swim || 0, s.fly || 0); P.head.visible = P.armL.visible = P.armR.visible = false; m.root.visible = true; m.root.updateMatrixWorld(true);
        UP.set(0, 1, 0).transformDirection(m.upper.matrixWorld); if (lie < .3 && UP.y < .35) { m.root.visible = false; return; }
        P.head.getWorldPosition(N); const ey = t.pos.y + (t.stepOffset || 0) + m.dims.eye - .24 * (m.crouch || 0) - (v.low || 0), back = .15 + .12 * Math.max(0, -v.pitch), dy = ey - .3 - N.y;
        m.root.position.x += t.pos.x + Math.sin(v.yaw) * back - N.x; m.root.position.z += t.pos.z + Math.cos(v.yaw) * back - N.z; m.root.position.y += lie > .3 ? dy * lie : Math.min(0, dy);
      },
    };
  },
};
