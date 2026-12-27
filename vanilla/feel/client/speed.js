// Speed one can feel: the view widens a little when sprinting, gliding, flying and falling (viewmodel.js adds view.fov to the camera's angle and eases it), and air
// streams past at the edges of the picture, never across its middle. Option: speedFx. Nothing here turns or shakes the camera.
import { THREE } from '../../../client/lib/three.js';
export default {
  name: 'speed', order: 17.5, deps: ['ecs', 'player', 'options', 'particles', 'renderer', 'flight'],
  create({ ecs, player, options, particles: P, renderer, flight }) {
    const c = ecs.c, cam = renderer.cam, V = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(); let due = 0;
    return {
      update(dt) {
        const v = c.view.get(player), b = c.body.get(player); if (!v || !b) return; v.fov = 0; if (!options.values.speedFx || b.ride || b.wet) return;
        const s = Math.hypot(b.vx, b.vy, b.vz), fall = Math.max(0, -b.vy - 9), k = Math.max(b.sprinting ? .55 : 0, b.glide ? Math.min(1, Math.max(0, s - 5) / 14) : 0, flight.isFlying ? Math.min(1, Math.max(0, s - 6) / 12) : 0, Math.min(1, fall / 14)); v.fov = 11 * k; if (k < .25 || s < 5) return;
        due += dt * (12 + 34 * k); D.set(b.vx, b.vy, b.vz).divideScalar(s); cam.getWorldDirection(V); if (Math.abs(V.dot(D)) < .35) { due = 0; return; }
        for (; due > 1; due--) { A.setFromMatrixColumn(cam.matrixWorld, 0); B.setFromMatrixColumn(cam.matrixWorld, 1); const a = Math.random() * 6.283, r = 2.3 + Math.random() * 1.8, z = 4 + Math.random() * 5, x = Math.cos(a) * r * 1.5, y = Math.sin(a) * r; const w = Math.sign(V.dot(D)) || 1; const N = 14; for (let i = 0; i < N; i++) { const f = z * w - i * .075; P.add({ x: cam.position.x + D.x * f + A.x * x + B.x * y, y: cam.position.y + D.y * f + A.y * x + B.y * y, z: cam.position.z + D.z * f + A.z * x + B.z * y, vx: -D.x * (s * .5 + 5), vy: -D.y * (s * .5 + 5), vz: -D.z * (s * .5 + 5), color: i < 4 ? 0xffffff : 0xd6f5ff, size: .05, size2: .03, life: .28, a: (.5 * k + .25) * (1 - i / N) }); } }
      },
    };
  },
};
