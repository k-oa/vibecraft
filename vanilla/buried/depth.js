// How deep a point or a drawn body lies in the blocks (vanilla/buried). Shared so that a test can measure without a screen.
//   depthIn(physics, x, y, z)   null in the open; else {d: how far up to the top of the solid it is in (the real shape: slab, stair, snow layer), top}
//   deepest(physics, root, feet, skip, names)   the deepest point of a three.js body: {d, need, x, y, z, kind: 'ground'|'block', part}, or null if nothing is too deep
//     ground: that top is at most STEP above the feet (what one stands on, or lower); block: higher (a wall, a ceiling). Too deep: DEEP / BLOCK.
import { THREE } from '../../client/lib/three.js';

export const DEEP = .2, BLOCK = .35, STEP = .55, POINTS = 48;
const V = new THREE.Vector3();

export function depthIn(physics, x, y, z) {
  if (!physics.pointSolid(x, y, z)) return null;
  let yy = y;
  for (let n = 0; n < 8; n++) {
    const X = Math.floor(x), Y = Math.floor(yy), Z = Math.floor(z), fx = x - X, fy = yy - Y, fz = z - Z; let top = Y + 1;
    for (const b of physics.collisionBoxes(X, Y, Z)) if (fx >= b[0] && fx <= b[3] && fz >= b[2] && fz <= b[5] && fy >= b[1] - 1e-4 && fy <= b[4] + 1e-4) top = Y + b[4];
    yy = top + 1e-3; if (!physics.pointSolid(x, yy, z)) return { d: yy - y, top };
  }
  return { d: yy - y, top: yy };
}

/** the name of the part a mesh belongs to: a joint of the rig (names: object -> name), or the nearest named parent */
function partOf(o, names) { for (let p = o; p; p = p.parent) { const n = names && names.get(p); if (n) return n; if (p.name) return p.name; } return 'body'; }

export function deepest(physics, root, feet, skip = new Set(), names = null) {
  root.updateMatrixWorld(true); let best = null;
  root.traverseVisible(o => {
    if (!o.isMesh || !o.geometry || skip.has(o)) return; const pos = o.geometry.attributes.position; if (!pos) return;
    const n = pos.count, step = Math.max(1, Math.floor(n / POINTS));
    for (let i = 0; i < n; i += step) {
      V.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); const r = depthIn(physics, V.x, V.y, V.z); if (!r) continue;
      const kind = r.top <= feet + STEP ? 'ground' : 'block', need = kind === 'ground' ? DEEP : BLOCK;
      if (r.d > need && (!best || r.d - need > best.d - best.need)) best = { d: r.d, need, x: V.x, y: V.y, z: V.z, kind, part: partOf(o, names) };
    }
  });
  return best;
}
