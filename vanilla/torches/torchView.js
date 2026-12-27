// Placed torches (blocks with render "model"): not part of the terrain mesh, drawn with instancing - one draw for all
// sticks, one for all flame heads (per-instance colour), one point cloud for the glow. Torches only exist as edits (the
// generator never makes them), so the list follows ClientWorld's edits. Their light is the light engine's job
// (shared/lighting/LightEngine.js); the models are fullbright. Torches on machines have a set of their own, which moves with them every frame
// (their light: vanilla/physics/client.js).
import { THREE } from '../../client/lib/three.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';
import { cellKey, cellId, cellState } from '../../shared/world/coords.js';
import { kx, ky, kz } from '../physics/cells.js';
import { torchPose, stickGeometry, headGeometry, glowMaterial } from '../../client/render/models/torch.js';

const MAX = 4096, ABOARD = 512;   // torches in the world, on machines

export default {
  name: 'torches', order: 62, deps: ['world', 'registry', 'renderer', 'lighting', 'system:grids'],
  create({ world, registry, renderer, lighting, 'system:grids': grids }) {
    const scene = renderer.scene, list = new Map(); let dirty = true;
    const stickG = stickGeometry(), headG = headGeometry(), glowG = new THREE.PlaneGeometry(1, 1), stickM = new THREE.MeshBasicMaterial({ vertexColors: true }), headM = new THREE.MeshBasicMaterial({ color: 0xffffff }), glowM = glowMaterial(1.1);
    const set = n => { const S = { sticks: new THREE.InstancedMesh(stickG, stickM, n), heads: new THREE.InstancedMesh(headG, headM, n), glow: new THREE.InstancedMesh(glowG, glowM, n) }; for (const m of Object.values(S)) { if (m !== S.sticks) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.count = 0; m.frustumCulled = false; scene.add(m); } S.glow.renderOrder = 5; return S; };
    const { sticks, heads, glow } = set(MAX), T1 = new THREE.Matrix4(); let aboard = null;
    const shine = (S, n, id, ph) => { const c = flame.get(id), f = (.55 + .07 * Math.sin(time * 9.1 + ph) + .05 * Math.sin(time * 23.7 + ph * 3)) * (1 - .65 * lighting.sun * lighting.dayLight), a = S.glow.instanceColor.array; a[n * 3] = c.r * f; a[n * 3 + 1] = c.g * f; a[n * 3 + 2] = c.b * f; };
    const isTorch = id => registry.shape[id] === SHAPE.TORCH;
    const flame = new Map(); for (const d of registry.defs) if (d && isTorch(d.id)) flame.set(d.id, new THREE.Color(d.torch?.flame || '#ffb03a'));
    function onCell(x, y, z, v) {
      const k = cellKey(x, y, z), id = cellId(v);
      if (isTorch(id)) { list.set(k, { x, y, z, id, st: cellState(v), ph: Math.random() * 6.3 }); dirty = true; } else if (list.delete(k)) dirty = true;
    }
    world.onEdit(onCell);
    for (const [k, v] of world.edits) { const c = world.unkey(k); onCell(c[0], c[1], c[2], v); }
    const M = new THREE.Matrix4(), R = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), tip = new THREE.Vector3();
    function rebuild() {
      let n = 0;
      for (const t of list.values()) {
        if (n >= MAX) break;
        const P = torchPose(t.st); p.set(t.x + P.foot[0], t.y + P.foot[1], t.z + P.foot[2]); q.setFromEuler(P.turn); M.compose(p, q, one); sticks.setMatrixAt(n, M); heads.setMatrixAt(n, M); heads.setColorAt(n, flame.get(t.id));
        tip.set(t.x + P.tip[0], t.y + P.tip[1], t.z + P.tip[2]);
        glow.setMatrixAt(n, T1.makeTranslation(tip.x, tip.y, tip.z)); n++;
      }
      sticks.count = heads.count = glow.count = n; sticks.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = glow.instanceMatrix.needsUpdate = true; heads.instanceColor.needsUpdate = true;
      dirty = false; renderer.bump();
    }
    /** torches on machines, where the machine is in this frame */
    const listed = new WeakMap();
    function onMachines() {
      let n = 0;
      for (const g of grids.all.values()) {
        if (!g.center) continue; let L = listed.get(g); if (!L || L.rev !== g.rev) listed.set(g, L = { rev: g.rev, list: [...g.cells].filter(([, b]) => isTorch(b.id)) });
        for (const [k, b] of L.list) {
          if (n >= ABOARD) break; const P = torchPose(b.state), A = aboard ||= set(ABOARD);
          grids.place(g, k, P.foot, p); q.setFromEuler(P.turn).premultiply(g.q); M.compose(p, q, one); A.sticks.setMatrixAt(n, M); A.heads.setMatrixAt(n, M); A.heads.setColorAt(n, flame.get(b.id));
          grids.place(g, k, P.tip, tip); A.glow.setMatrixAt(n, T1.makeTranslation(tip.x, tip.y, tip.z)); shine(A, n++, b.id, k * .7);
        }
      }
      if (!aboard || !n && !aboard.sticks.count) return;
      for (const m of Object.values(aboard)) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } renderer.bump();
    }
    let time = 0;
    return {
      count: () => list.size,
      update(dt) {
        time += dt; if (dirty) rebuild();
        onMachines(); if (!list.size) return;
        // the glow flickers a little (the light itself is steady, like Minecraft's)
        let n = 0;
        for (const t of list.values()) {
          if (n >= MAX) break; shine({ glow }, n++, t.id, t.ph);
        }
        glow.instanceColor.needsUpdate = true; renderer.bump();
      },
    };
  },
};
