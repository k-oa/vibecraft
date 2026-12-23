// The slimeball (client): a blob on the side that was tapped, strands of slime while two things are pulled together, and which blocks are glued while one is in the hand.
import { THREE } from '../../client/lib/three.js';
import { N6 } from '../physics/cells.js';
import { cellFromKey } from '../../shared/world/coords.js';
const MAX = 400, SLIME = [0x6abe30, 0x99e550, 0x4b9a2c], UP = new THREE.Vector3(0, 1, 0);

const glueView = {
  name: 'glueView', order: 62.5, deps: ['net', 'replica', 'renderer', 'atlas', 'cellStates', 'particles', 'sound', 'hotbar', 'ecs', 'player', 'system:grids'],
  create({ net, replica, renderer, atlas, cellStates, particles: P, sound, hotbar, ecs, player, 'system:grids': grids }) {
    const c = ecs.c, layer = cellStates.layer('glue'), box = new THREE.BoxGeometry(1, 1, 1), jelly = (color, opacity) => new THREE.MeshBasicMaterial({ map: atlas.canvasTex, color, transparent: true, opacity, depthWrite: false }), tile = atlas.names.indexOf('slime'), U = box.attributes.uv; for (let i = 0; i < U.count; i++) U.setX(i, (tile + .01 + U.getX(i) * .98) / atlas.NT);
    const inst = (m, n, order) => { const o = new THREE.InstancedMesh(box, m, n); o.count = 0; o.frustumCulled = false; o.renderOrder = order; renderer.scene.add(o); return o; };
    const blobs = inst(jelly(0xffffff, .92), 256, 3), shells = inst(jelly(0xffffff, .4), MAX, 2);
    let mine = null, t = 0, n = 0, listed = 1; const pulls = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), F = new THREE.Vector3(), cell = [0, 0, 0];
    /** middle of a side -> out, its direction -> F; false = that machine is not here */
    function side([e, x, y, z, face], out) {
      const f = N6[face]; F.set(...f); out.set(x + .5 + f[0] / 2, y + .5 + f[1] / 2, z + .5 + f[2] / 2); if (!e) return true;
      const g = grids.all.get(replica.local(e)); if (!g) return false; out.applyMatrix4(g.m); F.applyQuaternion(g.q); return true;
    }
    const blob = (at, sx, sy, sz, dir) => { if (n >= 256) return; Q.setFromUnitVectors(UP, dir); M.compose(at, Q, S.set(sx, sy, sz)); blobs.setMatrixAt(n++, M); };
    /** a flat blob of three steps on a side */
    const splat = at => { const w = 1 + Math.sin(t * 5) * .06; for (const [s, h, u] of [[.7, .06, .03], [.5, .12, .06], [.26, .2, .1]]) blob(D.copy(at).addScaledVector(F, u), s * w, h, s * w, F); };
    const dir = new THREE.Vector3(), at = new THREE.Vector3();
    /** beads of slime from a to b: thick at the ends, thin in between */
    function strand(a, b, thin = 1) { dir.subVectors(b, a); const l = dir.length(), k = Math.min(24, Math.ceil(l * 4)); if (l < .05) return; dir.divideScalar(l); for (let i = 0; i < k; i++) { const u = (i + .5) / k, w = (.08 + .2 * Math.abs(u - .5) ** 1.5 * 2.8) * thin; at.lerpVectors(a, b, u); at.y -= Math.sin(u * Math.PI) * Math.min(.5, l * .06); if (at.distanceTo(renderer.cam.position) > 1.3) blob(at, w, l / k * 1.05, w, dir); } }
    net.on('glue_pick', m => { mine = m.on ? [m.e, m.x, m.y, m.z, m.face] : null; if (mine && side(mine, A)) { P.burst(8, { x: A.x, y: A.y, z: A.z, color: SLIME, size: .1, size2: .04, life: .4, g: 9 }, { p: .3, v: 1.6, vy: 1 }); sound.play('squeak', { x: A.x, y: A.y, z: A.z, f: 420, vol: .7 }); } });
    net.on('glue_pull', m => { pulls.push({ a: m.a, b: m.b, t: m.t + 2 }); if (side(m.b, A)) sound.play('bounce', { x: A.x, y: A.y, z: A.z, pitch: .6 }); });
    net.on('glue_done', m => { let i = pulls.findIndex(q => side(q.b, A) && Math.hypot(A.x - m.x, A.y - m.y, A.z - m.z) < 1.5); if (i < 0) i = 0; pulls.splice(i, 1); if (!m.ok) return; P.burst(26, { x: m.x, y: m.y, z: m.z, color: SLIME, size: .15, size2: .05, life: .6, g: 12 }, { p: .5, v: 3.4, vy: 2 }); sound.play('place', { x: m.x, y: m.y, z: m.z, pitch: .7 }); sound.play('bounce', { x: m.x, y: m.y, z: m.z }); });
    let dirty = true; layer.onChange(() => { dirty = true; }); let look = 0;
    return {
      get picked() { return mine; }, pulls, shells,
      update(dt) {
        t += dt; n = 0; const held = hotbar.current()?.action === 'glue', p = c.transform.get(player)?.pos;
        if (mine && side(mine, A)) { splat(A); if (held && p) strand(A, B.set(p.x, p.y + .9, p.z), .5); }
        for (let i = pulls.length - 1; i >= 0; i--) { const q = pulls[i]; if ((q.t -= dt) < 0) { pulls.splice(i, 1); continue; } if (!side(q.a, A)) continue; splat(A); if (!side(q.b, B)) continue; splat(B); strand(A, B); }
        if (n || listed) { blobs.count = n; blobs.instanceMatrix.needsUpdate = true; } listed = n;
        // what is glued already
        shells.visible = held; if (!held || !p) { dirty = true; return; } if (!dirty && (look -= dt) > 0) return; dirty = false; look = .5; let k = 0; Q.identity();
        for (const key of layer.cells.keys()) { if (k >= MAX) break; cellFromKey(key, cell); if (Math.abs(cell[0] - p.x) + Math.abs(cell[1] - p.y) + Math.abs(cell[2] - p.z) > 40) continue; M.compose(at.set(cell[0] + .5, cell[1] + .5, cell[2] + .5), Q, S.setScalar(1.03)); shells.setMatrixAt(k++, M); }
        shells.count = k; shells.instanceMatrix.needsUpdate = true;
      },
    };
  },
};
export default { systems: [glueView] };
