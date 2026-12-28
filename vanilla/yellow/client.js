import { THREE } from '../../client/lib/three.js';
import { cellId, cellFromKey } from '../../shared/world/coords.js';

// Five rows per digit, three bits per row. The transparent border keeps the
// cable visible all the way to the edge of the block.
const digits = [
  [7, 5, 5, 5, 7], [2, 6, 2, 2, 7], [7, 1, 7, 4, 7], [7, 1, 7, 1, 7], [5, 5, 7, 1, 1],
  [7, 4, 7, 1, 7], [7, 4, 7, 5, 7], [7, 1, 2, 2, 2], [7, 5, 7, 5, 7], [7, 5, 7, 1, 7],
];

function display(value) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#24263b';
  ctx.fillRect(3, 4, 10, 8);
  ctx.fillStyle = '#ffed57';
  let left = value < 10 ? 6 : 4;
  for (const digit of String(value)) {
    digits[digit].forEach((row, y) => {
      for (let x = 0; x < 3; x++) if (row & (4 >> x)) ctx.fillRect(left + x, y + 5, 1, 1);
    });
    left += 4;
  }
  const map = new THREE.CanvasTexture(canvas);
  map.magFilter = THREE.NearestFilter;
  return new THREE.MeshBasicMaterial({ map, alphaTest: .5 });
}

const meters = {
  name: 'yellowMeters', order: 50.1, deps: ['renderer', 'registry', 'world', 'cellStates'],
  create({ renderer, registry, world, cellStates }) {
    const cable = registry.id('yellow:cable'), layer = cellStates.layer('yellow');
    const groups = new Map(), matrix = new THREE.Matrix4();
    const geometry = new THREE.BoxGeometry(1.002, 1.002, 1.002);
    let dirty = true;
    layer.onChange(() => { dirty = true; });
    world.onEdit((x, y, z, cell) => {
      if (cellId(cell) === cable) dirty = true;
    });

    function draw(value, positions) {
      let mesh = groups.get(value);
      if (!mesh || mesh.instanceMatrix.count < positions.length) {
        const material = mesh?.material ?? display(value);
        if (mesh) {
          renderer.scene.remove(mesh);
          mesh.dispose();
        }
        mesh = new THREE.InstancedMesh(geometry, material, positions.length * 2);
        renderer.scene.add(mesh);
        groups.set(value, mesh);
      }
      mesh.count = positions.length;
      positions.forEach(([x, y, z], i) => mesh.setMatrixAt(i, matrix.makeTranslation(x + .5, y + .5, z + .5)));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }

    return {
      update() {
        if (!dirty) return;
        dirty = false;
        const byValue = new Map();
        for (const [key, encoded] of layer.cells) {
          if (cellId(world.edits.get(key)) !== cable) continue;
          const value = encoded - 1;
          if (!byValue.has(value)) byValue.set(value, []);
          byValue.get(value).push(cellFromKey(key));
        }
        for (const mesh of groups.values()) mesh.count = 0;
        for (const [value, positions] of byValue) draw(value, positions);
        renderer.bump();
      },
    };
  },
};

export default { systems: [meters] };
