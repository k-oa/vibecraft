// Apple visuals (Project 2 model), drawn with instancing: one InstancedMesh per part of the apple model (8 parts), so all
// apples cost 8 draw calls instead of 8 per apple. Each frame only apples within VIEW_DIST of the culling camera and
// inside its frustum are written (the culling camera is the frozen one during /freeze). Raw/baked colours are
// per-instance colours (times the light at the apple: render/lighting/Lighting.js); the highlight and the leaf are only
// drawn on raw apples.
// The server simulates apples; this system smooths movement between server updates and lets taps pick an apple.
import { THREE } from '../lib/three.js';
import { buildApple } from '../render/models/items.js';

const MAX = 2048, VIEW_DIST = 96, RADIUS = .3;

export default {
  name: 'appleView', order: 60, deps: ['entities', 'renderer', 'terrainRenderer', 'lighting'],
  create({ entities, renderer, terrainRenderer, lighting }) {
    const scene = renderer.scene, apples = new Map();
    // template: the raw and baked models give each part's geometry, local matrix and colour
    const raw = buildApple(false), baked = buildApple(true);
    raw.updateMatrixWorld(true); baked.updateMatrixWorld(true);
    const parts = raw.children.map((m, i) => {
      const b = baked.children[i], coloured = m.material.color && b.material !== m.material && b.visible;   // body parts change colour when baked
      const mat = m.material.clone(); mat.color.set(0xffffff);
      const im = new THREE.InstancedMesh(m.geometry, mat, MAX);
      im.frustumCulled = false; im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
      scene.add(im);
      return { im, local: m.matrix.clone(), coloured, rawColor: m.material.color.clone(), bakedColor: b.material.color.clone(), rawOnly: !b.visible };
    });
    entities.on('apple', {
      spawn(e) { apples.set(e.id, { pos: new THREE.Vector3(e.x, e.y, e.z), rot: e.data.rot || 0, baked: !!e.data.baked }); },
      data(e) { const a = apples.get(e.id); if (a) a.baked = !!e.data.baked; },
      remove(e) { apples.delete(e.id); },
    });
    const fr = new THREE.Frustum(), M = new THREE.Matrix4(), A = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), RADIUS), q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0), LC = new THREE.Color(), PC = new THREE.Color();
    return {
      /** apple entity id hit by a THREE.Raycaster within 10 m, or undefined */
      pickApple(ray) {
        let best, bd = 10;
        for (const [id, a] of apples) {
          const d = ray.ray.origin.distanceTo(a.pos); if (d > bd + RADIUS) continue;
          if (ray.ray.distanceSqToPoint(a.pos) < .2 * .2) { best = id; bd = d; }
        }
        return best;
      },
      update(dt) {
        const k = Math.min(1, dt * 15);
        for (const e of entities.ofKind('apple')) {
          const a = apples.get(e.id); if (!a) continue;
          a.pos.x += (e.x - a.pos.x) * k; a.pos.y += (e.y - a.pos.y) * k; a.pos.z += (e.z - a.pos.z) * k;
        }
        const eye = terrainRenderer.frozen || renderer.cam;
        fr.setFromProjectionMatrix(M.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
        for (const p of parts) p.im.count = 0;
        for (const a of apples.values()) {
          if (a.pos.distanceTo(eye.position) > VIEW_DIST) continue;
          sph.center.copy(a.pos); if (!fr.intersectsSphere(sph)) continue;
          A.compose(a.pos, q.setFromAxisAngle(Y, a.rot), ONE); lighting.lightColor(a.pos.x, a.pos.y, a.pos.z, LC);
          for (const p of parts) {
            if (p.rawOnly && a.baked) continue;
            const i = p.im.count++; if (i >= MAX) { p.im.count = MAX; continue; }
            M.multiplyMatrices(A, p.local); p.im.setMatrixAt(i, M);
            p.im.setColorAt(i, PC.copy(p.coloured && a.baked ? p.bakedColor : p.rawColor).multiply(LC));
          }
        }
        for (const p of parts) { p.im.instanceMatrix.needsUpdate = true; p.im.instanceColor.needsUpdate = true; }
        if (apples.size) renderer.bump();
      },
    };
  },
};
