// Apple visuals (Project 2 model), drawn with instancing: one InstancedMesh per part of the apple model (8 parts), so all
// apples cost 8 draw calls instead of 8 per apple. Each frame only apples within VIEW_DIST of the culling camera and
// inside its frustum are written (the culling camera is the frozen one during /freeze). Raw/baked colours are
// per-instance colours (times the light at the apple: render/lighting/Lighting.js); the highlight and the leaf are only
// drawn on raw apples.
// The server simulates apples (prefab 'apple'); positions come smoothed from vanilla/entities (rpos), cooked apples have
// the replicated `cooked` component. Tapping one is vanilla/entities' picker (any prefab with a pickup).
import { THREE } from '../../client/lib/three.js';
import { buildApple } from '../../client/render/models/items.js';

const MAX = 2048, VIEW_DIST = 96, RADIUS = .3;

const appleView = {
  name: 'appleView', order: 60, deps: ['ecs', 'renderer', 'terrainRenderer', 'lighting'],
  create({ ecs, renderer, terrainRenderer, lighting }) {
    const scene = renderer.scene, c = ecs.c, P = new THREE.Vector3();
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
    const spin = id => (Math.imul(id, 2654435761) >>> 0) / 4294967296 * 6.283;   // a fixed random turn per apple
    const fr = new THREE.Frustum(), M = new THREE.Matrix4(), A = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), RADIUS), q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0), LC = new THREE.Color(), PC = new THREE.Color();
    return {
      update() {
        const eye = terrainRenderer.frozen || renderer.cam;
        fr.setFromProjectionMatrix(M.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
        for (const p of parts) p.im.count = 0;
        let n = 0;
        for (const [e, pf, r, net] of ecs.query('prefab', 'rpos', 'net')) {
          if (pf.name !== 'apple') continue; n++;
          P.set(r.x, r.y, r.z); if (P.distanceTo(eye.position) > VIEW_DIST) continue;
          sph.center.copy(P); if (!fr.intersectsSphere(sph)) continue;
          const baked = c.cooked.has(e);
          A.compose(P, q.setFromAxisAngle(Y, spin(net.id)), ONE); lighting.lightColor(P.x, P.y, P.z, LC);
          for (const p of parts) {
            if (p.rawOnly && baked) continue;
            const i = p.im.count++; if (i >= MAX) { p.im.count = MAX; continue; }
            M.multiplyMatrices(A, p.local); p.im.setMatrixAt(i, M);
            p.im.setColorAt(i, PC.copy(p.coloured && baked ? p.bakedColor : p.rawColor).multiply(LC));
          }
        }
        for (const p of parts) { p.im.instanceMatrix.needsUpdate = true; p.im.instanceColor.needsUpdate = true; }
        if (n) renderer.bump();
      },
    };
  },
};

export default { systems: [appleView] };
