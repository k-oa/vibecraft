// The bones of a body, drawn over it: a line from joint to joint, a dot at every joint, a cross where a hand or a foot is told to be. Colours say who moves it: see OWNER.
import { THREE } from '../../../client/lib/three.js';
const A = new THREE.Vector3(), B = new THREE.Vector3(), COL = { body: 0xffffff, armR: 0xff7a59, armL: 0x59c8ff, legs: 0x9be564, head: 0xffd84d };
export class Bones {
  constructor(body) {
    this.b = body; this.o = new THREE.Group(); this.o.renderOrder = 90; const b = body, tip = (o, l) => ({ o, y: -l });
    this.links = [[{ o: b.hips, j: true }, { o: b.upper }, 'body'], [{ o: b.upper }, { o: b.upper, y: b.trunk }, 'body'], [{ o: b.upper, y: b.trunk }, { o: b.head, y: b.skull * 2 }, 'head'], ...[['armR', b.armR, b.arm], ['armL', b.armL, b.arm]].flatMap(([n, a, l]) => [[{ o: b.upper, y: b.trunk }, { o: a }, n], [{ o: a }, { o: a.lower }, n], [{ o: a.lower }, tip(a.lower, l[1]), n]]), ...[b.legR, b.legL].flatMap(l => [[{ o: b.upper }, { o: l }, 'legs'], [{ o: l }, { o: l.lower }, 'legs'], [{ o: l.lower }, tip(l.lower, b.leg[1]), 'legs']])].slice(1);
    const n = this.links.length, mat = o => new THREE.LineBasicMaterial({ depthTest: false, transparent: true, ...o }); this.g = new THREE.BufferGeometry(); this.g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 3)); const col = new Float32Array(n * 6), c = new THREE.Color(); this.links.forEach(([, , k], i) => { c.setHex(COL[k]); for (const j of [0, 3]) col.set([c.r, c.g, c.b], i * 6 + j); }); this.g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.lines = new THREE.LineSegments(this.g, mat({ vertexColors: true })); this.dots = new THREE.Points(this.g, new THREE.PointsMaterial({ size: 7, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true })); for (const x of [this.lines, this.dots]) { x.frustumCulled = false; x.renderOrder = 90; x.userData.noTint = true; this.o.add(x); }
  }
  update() { const p = this.g.attributes.position; this.b.root.updateMatrixWorld(true); this.links.forEach(([a, b], i) => { for (const [q, V, j] of [[a, A, 0], [b, B, 1]]) { V.set(0, q.y || 0, 0); q.o.localToWorld(V); p.setXYZ(i * 2 + j, V.x, V.y, V.z); } }); p.needsUpdate = true; }
  dispose() { this.o.removeFromParent(); this.g.dispose(); this.lines.material.dispose(); this.dots.material.dispose(); }
}
