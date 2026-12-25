// Third-person orbit camera (Project 2, BotW style) with collision against the real block shapes; view.first = first person.
import { THREE } from '../../../client/lib/three.js';

const R = .2;
export default {
  name: 'camera', order: 80, deps: ['ecs', 'player', 'renderer', 'physics', 'events', 'options', 'ui'],
  create({ ecs, player, renderer, physics, events, options, ui }) {
    // The camera swings round behind whoever walks sideways and comes back to a level view, so one can cross the land with the left thumb alone. It never works
    // against a hand: nothing happens while a finger looks round nor for a while after (v.looking, v.idle: input.js), nor while something else leads it.
    const LEVEL = -.24; let ease = 0;
    function follow(v, dt) {
      const i = ecs.c.intent.get(player), b = ecs.c.body.get(player); v.idle = v.looking ? 0 : (v.idle ?? 9) + dt;
      const free = options.values.camFollow && !v.first && !v.aim && !v.ret && !v.soft && !(v.calm > 0) && !(v.outside > 0) && !b.wet && !b.ride && !b.led && !ui.get('combat')?.lock, go = Math.hypot(i.mx, i.mz) > .3;
      ease += ((free && go && v.idle > .7 ? 1 : 0) - ease) * Math.min(1, dt * (free && !v.looking ? 3 : 20)); if (ease < .01) return;
      v.yaw -= i.mx * Math.abs(i.mx) * (i.mz > .3 ? .5 : 1) * .8 * ease * dt;
      if (v.idle > 2 && i.mz < -.3 && !b.glide) { const off = LEVEL - v.pitch; if (Math.abs(off) > .16) v.pitch += off * Math.min(1, dt * .55) * ease; }
    }
    // events 'shake' (amount ~0..1): explosions, thunder, hard landings; 'kick' (pitch): a tiny nod when a block breaks or lands
    let shake = 0, kick = 0, kv = 0, T = 0; events.on('shake', k => { shake = Math.min(1.2, Math.max(shake, k)); }); events.on('kick', k => { kv += k; });
    const c = ecs.c, cam = renderer.cam, fwd = new THREE.Vector3(), eye = new THREE.Vector3(), q = new THREE.Vector3(), lag = new THREE.Vector3(), was = new THREE.Vector3();
    return {
      update(dt) {
        const p = c.transform.get(player).pos, v = c.view.get(player); follow(v, dt); const cp = Math.cos(v.pitch);
        fwd.set(-Math.sin(v.yaw) * cp, Math.sin(v.pitch), -Math.cos(v.yaw) * cp);
        const d = c.model.get(player)?.dims, eh = d ? d.eye : 1.62;   // eye height follows the character's size
        eye.set(p.x, p.y + (c.transform.get(player).stepOffset || 0) + (v.first || v.aim ? eh : eh - .07) - .24 * (c.model.get(player)?.crouch || 0) - .2 * (v.first ? 0 : v.calm || 0) - (v.first || v.aim ? v.low || 0 : 0), p.z);   // eased over stair steps (movement.js). low: one sits (life.js)
        // v.soft: on the back of something that moves (game/trolls) the camera follows softly, so one sees how one is flung about
        if (v.soft) lag.add(was).sub(eye).clampLength(0, 1.4); lag.multiplyScalar(Math.exp(-dt * (v.soft ? 9 : 13))); was.copy(eye); eye.add(lag);
        const far = Math.max(1.6, v.dist - (v.near || 0)) + (v.pull || 0) + 1.1 * (v.calm || 0) ** 2; let dist = far;   // pull: a move may ask for more room (game/combat)
        // v.outside (dying, waking up): never from one's own eyes. Large things do not count then, and in a tight spot it looks for a side with room
        const out = v.outside > 0; if (out) { v.outside -= dt; const room = (yaw, pitch) => { const c = Math.cos(pitch); for (let d = .1; d < 2.4; d += .15) if (physics.pointSolid(eye.x + Math.sin(yaw) * c * d, eye.y - Math.sin(pitch) * d, eye.z + Math.cos(yaw) * c * d)) return d; return 2.4; };
          if (room(v.yaw, v.pitch) < 1.6) { let best = 0, by = v.yaw, bp = v.pitch; for (const pt of [-.35, -.8, -1.25]) for (const a of [0, .8, -.8, 1.6, -1.6, 3.1]) { const k = room(v.yaw + a, pt) - Math.abs(a) * .1; if (k > best) { best = k; by = v.yaw + a; bp = pt; } } v.yaw += (by - v.yaw) * Math.min(1, dt * 6); v.pitch += (bp - v.pitch) * Math.min(1, dt * 6); } }
        // the camera is as wide as R, not a point, and what floats or turns (rafts, wheels) is in its way like any block, except what the head itself is in
        const ext = physics.extraBoxes ? physics.extraBoxes([0, 1, 2].map(i => Math.min(eye.getComponent(i), eye.getComponent(i) - fwd.getComponent(i) * (far + .2)) - R), [0, 1, 2].map(i => Math.max(eye.getComponent(i), eye.getComponent(i) - fwd.getComponent(i) * (far + .2)) + R)) : [];
        const inBox = (b, x, y, z, r) => x + r > b[0] && x - r < b[3] && y + r > b[1] && y - r < b[4] && z + r > b[2] && z - r < b[5], ways = ext.filter(b => b.glass === undefined && !inBox(b, eye.x, eye.y, eye.z, .02));
        const full = (x, y, z, r) => physics.overlaps(x - r, y - r, z - r, x + r, y + r, z + r) || ways.some(b => inBox(b, x, y, z, r)), wide = full(eye.x, eye.y, eye.z, R) ? .04 : R;
        for (let d = 0; d < dist; d += .1) { q.copy(eye).addScaledVector(fwd, -d - .1); if (full(q.x, q.y, q.z, wide) || !out && d > 1.4 && v.solid && v.solid(q)) {   // v.solid: something large that is no block (a troll) stands in the way
            dist = Math.max(0, d - (wide < R ? .15 : .02)); break; } }
        const want = v.first || v.aim ? 0 : far; v.cur += (want - v.cur) * Math.min(1, dt * (want < v.cur ? 8 : 3)); v.cur = Math.min(v.cur, dist);
        cam.position.copy(eye).addScaledVector(fwd, -v.cur); kv += (-kick * 260 - kv * 22) * Math.min(dt, .03); kick += kv * dt; shake = Math.max(0, shake - dt * 1.5); T += dt; const mine = v.cur < .8, s = options.values.shake ? shake * shake * (mine ? .015 : .05) : 0;   // through one's own eyes: hardly any of it (headaches)
        cam.rotation.set(v.pitch + (options.values.shake && !mine ? kick : 0) + s * Math.sin(T * 47), v.yaw + s * Math.sin(T * 41 + 2), s * .8 * Math.sin(T * 36 + 1));
        // close to a wall the corners of the picture would reach behind it: there the near plane comes closer (elsewhere it stays far for the depth buffer's sake)
        const P = cam.position, near = full(P.x, P.y, P.z, .42) ? .05 : .15; if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
        cam.updateMatrixWorld();
      },
    };
  },
};
