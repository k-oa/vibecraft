// The river on the client: the same current (the own player is moved by prediction), and streaks of foam that drift on it, so that one sees which way it runs.
import { THREE } from '../../client/lib/three.js';
import { cellLiquid } from '../../shared/world/coords.js';
import { riverSource } from './river.js';
import { FlowMap } from '../../client/render/terrain/FlowMap.js';
const MAX = 80, FAR = 30, PX = 1 / 16;

const currents = {
  name: 'currents', order: 17, deps: ['world', 'terrain', 'registry', 'liquids', 'rules', 'current', 'movement', 'renderer', 'lighting', 'decals', 'options', 'terrainRenderer'],
  create(d) {
    const { world, terrain, current, movement, renderer, lighting, decals, options, rules } = d, river = riverSource(d), cam = renderer.cam, SEA = terrain.SEA; current.addSource(river.at);
    // the same current for the pattern on the water
    const sp = rules.current.speed, map = new FlowMap((x, z) => { const r = terrain.river && terrain.river(x, z); return r && { x: r.x * r.k * sp, z: r.z * r.k * sp }; }); d.terrainRenderer.pass.flow = map;
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .42, depthWrite: false }), MAX);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); mesh.count = 0; mesh.frustumCulled = false; mesh.userData.noTint = true; decals.afterWater(mesh);
    const list = [], M = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), LC = new THREE.Color(), v = { x: 0, y: 0, z: 0 };
    const surface = (x, z) => { const X = Math.floor(x), Z = Math.floor(z); if (cellLiquid(world.cell(X, SEA + 1, Z))) return 0; const h = movement.waterHeight(X, SEA, Z); return h ? SEA + h : 0; };
    return {
      river, streaks: list,
      update(dt) {
        river.tick(dt); const p = cam.position; map.update(p.x, p.z); const want = Math.abs(p.y - SEA) < 45 ? Math.round(MAX * (.35 + .65 * options.values.particles)) : 0;
        for (let n = Math.min(12, want - list.length); n > 0; n--) {
          const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * FAR, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (!river.river(Math.floor(x), Math.floor(z))) continue;
          const y = surface(x, z); if (!y) continue; current.at(x, SEA + .4, z, v); if (Math.hypot(v.x, v.z) < .25) continue; list.push({ x, y, z, t: 0, life: 1.6 + Math.random() * 1.8, len: .3 + Math.random() * .8, w: (1 + (Math.random() * 2 | 0)) * PX });
        }
        for (let i = list.length; i--;) {
          const s = list[i]; s.t += dt; current.at(s.x, SEA + .4, s.z, v); s.vx = v.x; s.vz = v.z; s.x += v.x * dt; s.z += v.z * dt;
          if (s.t > s.life || Math.hypot(s.x - p.x, s.z - p.z) > FAR + 6 || !v.x && !v.z || !(s.y = surface(s.x, s.z))) { list[i] = list[list.length - 1]; list.pop(); }
        }
        for (let i = 0; i < list.length; i++) {
          const s = list[i], k = Math.sin(Math.PI * Math.min(1, s.t / s.life)), sp = Math.hypot(s.vx, s.vz); q.setFromAxisAngle(UP, Math.atan2(s.vx, s.vz));
          mesh.setMatrixAt(i, M.compose(P.set(s.x, s.y + .014, s.z), q, S.set(s.w, 1, Math.round(s.len * k * (.5 + sp * .5) / PX) * PX + .001))); mesh.setColorAt(i, lighting.lightColor(s.x, s.y + .5, s.z, LC));
        }
        mesh.count = list.length; mesh.visible = list.length > 0; if (list.length) { mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; renderer.bump(); }
      },
    };
  },
};
export default { systems: [currents] };
