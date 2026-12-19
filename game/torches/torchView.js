// Placed torches (blocks with render "model"): not part of the terrain mesh, drawn with instancing - one draw for all
// sticks, one for all flame heads (per-instance colour), one point cloud for the glow. Torches only exist as edits (the
// generator never makes them), so the list follows ClientWorld's edits. Their light is the light engine's job
// (shared/lighting/LightEngine.js); the models are fullbright.
import { THREE } from '../../client/lib/three.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';
import { cellKey, cellId, cellState } from '../../shared/world/coords.js';
import { TORCH_WALL } from '../../shared/world/shapes.js';
import { TORCH, stickGeometry, headGeometry, glowMaterial } from '../../client/render/models/torch.js';

const MAX = 4096, PX = 1 / 16;

export default {
  name: 'torches', order: 62, deps: ['world', 'registry', 'renderer', 'lighting'],
  create({ world, registry, renderer, lighting }) {
    const scene = renderer.scene, list = new Map(); let dirty = true;
    const sticks = new THREE.InstancedMesh(stickGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }), MAX);
    const heads = new THREE.InstancedMesh(headGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX);
    heads.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    for (const m of [sticks, heads]) { m.count = 0; m.frustumCulled = false; scene.add(m); }
    const glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glowMaterial(1.1), MAX);
    glow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); glow.count = 0; glow.frustumCulled = false; glow.renderOrder = 5; scene.add(glow);
    const gc = glow.instanceColor.array, T1 = new THREE.Matrix4();
    const isTorch = id => registry.shape[id] === SHAPE.TORCH;
    const flame = new Map(); for (const d of registry.defs) if (d && isTorch(d.id)) flame.set(d.id, new THREE.Color(d.torch?.flame || '#ffb03a'));
    function onCell(x, y, z, v) {
      const k = cellKey(x, y, z), id = cellId(v);
      if (isTorch(id)) { list.set(k, { x, y, z, id, st: cellState(v), ph: Math.random() * 6.3 }); dirty = true; } else if (list.delete(k)) dirty = true;
    }
    world.onEdit(onCell);
    for (const [k, v] of world.edits) { const c = world.unkey(k); onCell(c[0], c[1], c[2], v); }
    const M = new THREE.Matrix4(), R = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), tip = new THREE.Vector3();
    function rebuild() {
      let n = 0;
      for (const t of list.values()) {
        if (n >= MAX) break;
        if (!t.st) { p.set(t.x + .5, t.y, t.z + .5); e.set(0, 0, 0); }
        else {
          const [dx, , dz] = TORCH_WALL[(t.st - 1) & 3];
          p.set(t.x + .5 + dx * (.5 - PX), t.y + 3.5 * PX, t.z + .5 + dz * (.5 - PX));
          e.set(-dz * TORCH.lean, 0, dx * TORCH.lean);   // the top leans away from the wall
        }
        q.setFromEuler(e); M.compose(p, q, one); sticks.setMatrixAt(n, M); heads.setMatrixAt(n, M); heads.setColorAt(n, flame.get(t.id));
        tip.set(0, 10 * PX, 0).applyQuaternion(q).add(p); t.tip = [tip.x, tip.y, tip.z];
        glow.setMatrixAt(n, T1.makeTranslation(tip.x, tip.y, tip.z)); n++;
      }
      sticks.count = heads.count = glow.count = n; sticks.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = glow.instanceMatrix.needsUpdate = true; heads.instanceColor.needsUpdate = true;
      dirty = false; renderer.bump();
    }
    let time = 0;
    return {
      count: () => list.size,
      update(dt) {
        if (dirty) rebuild();
        if (!list.size) return;
        // the glow flickers a little (the light itself is steady, like Minecraft's)
        time += dt; let n = 0;
        for (const t of list.values()) {
          if (n >= MAX) break; const c = flame.get(t.id), f = (.55 + .07 * Math.sin(time * 9.1 + t.ph) + .05 * Math.sin(time * 23.7 + t.ph * 3)) * (1 - .65 * lighting.sun * lighting.dayLight);
          gc[n * 3] = c.r * f; gc[n * 3 + 1] = c.g * f; gc[n * 3 + 2] = c.b * f; n++;
        }
        glow.instanceColor.needsUpdate = true; renderer.bump();
      },
    };
  },
};
