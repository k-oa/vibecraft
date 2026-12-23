// First person with a body: the same model with the same animations as in third person, only without its head. The camera never follows the pose (no bobbing, no
// rolling: that is what makes people sick); instead the body is hung under the eye, neck in place, whatever it is doing. Two kinds of hands:
//   free hands    whatever they are doing in the world is seen as it is: swimming, climbing, sword moves, bracing against a wall, falling, sitting
//   carrying      otherwise the steady hand of viewmodel.js shows what one holds
// view.hands tells viewmodel.js which it is. Ways to go down, emotes, gliding and riding a troll switch to third person themselves.
import { THREE } from '../../../client/lib/three.js';
export default {
  name: 'firstBody', order: 70.8, deps: ['ecs', 'player', 'system:life', 'system:combat'],
  create({ ecs, player, 'system:life': life, 'system:combat': combat }) {
    const c = ecs.c, N = new THREE.Vector3(); let on = false;
    return {
      update() {
        const m = c.model.get(player), v = c.view.get(player), t = c.transform.get(player), b = c.body.get(player); if (!m || !v) return; const P = m.P, first = v.cur <= .8;
        if (!first || m.dead) { if (on) { on = false; P.head.visible = P.armL.visible = P.armR.visible = true; m.root.visible = !m.dead ? v.cur > .8 : true; } v.hands = false; return; } on = true;
        const s = life.of(m), act = combat.acts.get(player), k = Math.max(s.swim || 0, s.fly || 0, act ? 1 : 0, c.climb.has(player) || b.ride ? 1 : 0, s.wall || 0, s.tire || 0, s.sit || 0, s.edge || 0, (s.hard || 0) * 1.5, s.fall || 0, s.run > .5 && !m.item ? 1 : 0, s.g ? 1 : 0, s.pv > .3 ? 1 : 0, combat.S.charge > .1 ? 1 : 0);
        v.hands = v.hands ? k > .2 : k > .4; const flip = Math.abs(m.hips.rotation.x) > 1.25 && !(s.swim > .3) && !(s.fly > .3); m.root.visible = !flip; if (flip) return; P.head.visible = false; P.armL.visible = P.armR.visible = v.hands;
        m.root.updateMatrixWorld(true); P.head.getWorldPosition(N); const eh = m.dims.eye, ey = t.pos.y + (t.stepOffset || 0) + eh - .24 * (m.crouch || 0), back = .15 + .12 * Math.max(0, -v.pitch), lie = Math.max(s.swim || 0, s.fly || 0), dy = ey - .3 - N.y;
        m.root.position.x += t.pos.x + Math.sin(v.yaw) * back - N.x; m.root.position.z += t.pos.z + Math.cos(v.yaw) * back - N.z; m.root.position.y += lie > .3 ? dy * lie : Math.min(0, dy);
      },
    };
  },
};
