// Paraglider look (physics: shared/physics/movement.js). For every character whose body glides (the local player, or a
// remote player whose replicated avatar says so): a hanging pose blended into the character animation (both arms up
// on the bar, legs dangling and swinging a little, body leaning into the flight), and the glider itself: a curved
// fabric wing on cords above the hands that unfolds when it opens and folds away when it closes. The wing tilts with
// turns and rocks gently, more in an updraft. Original design: cream and rust panels with a wooden bar.
import { THREE } from '../../../client/lib/three.js';
import { lerp } from '../../../shared/util/math.js';

const D = Math.PI / 180;
const PANELS = 9, SPAN = 2.7, ARC = 1.05, CHORD = 1.05, LIFT = 1.05;   // wing: panels, width (blocks), arc angle, depth, height above the hands
const CREAM = 0xf1e4c4, RUST = 0xb5523b, CORD = 0x5b4a3a, WOOD = 0x8a5a33;

function buildGlider() {
  const g = new THREE.Group(), wing = new THREE.Group(); g.add(wing);
  const R = SPAN / 2 / Math.sin(ARC / 2), w = 2 * R * Math.sin(ARC / PANELS / 2) + .01;
  const mats = [new THREE.MeshLambertMaterial({ color: CREAM }), new THREE.MeshLambertMaterial({ color: RUST })];
  const ends = [];
  for (let i = 0; i < PANELS; i++) {
    const a = (i + .5) / PANELS * ARC - ARC / 2;
    // each panel is slightly thicker at the front edge (a wing profile in two slabs)
    const panel = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, .05, CHORD), mats[i % 2 ? 1 : 0]);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w, .1, .22), mats[i % 2 ? 1 : 0]); lip.position.set(0, -.04, -CHORD / 2 + .11);
    panel.add(top, lip);
    panel.position.set(R * Math.sin(a), R * (Math.cos(a) - 1), 0); panel.rotation.z = -a;
    wing.add(panel);
  }
  for (const side of [-1, 1]) { const a = side * ARC / 2; ends.push(new THREE.Vector3(R * Math.sin(a) * .97, R * (Math.cos(a) - 1) - .03, 0)); }
  wing.position.y = LIFT;
  // bar between the hands and four cords from the bar to the wing tips (front and back)
  const bar = new THREE.Mesh(new THREE.BoxGeometry(.62, .06, .06), new THREE.MeshLambertMaterial({ color: WOOD })); g.add(bar);
  const cordMat = new THREE.MeshLambertMaterial({ color: CORD }), up = new THREE.Vector3(0, 1, 0);
  for (const [i, side] of [[0, -1], [1, 1]]) for (const dz of [-.32, .32]) {
    const from = new THREE.Vector3(side * .28, 0, 0), to = ends[i].clone().add(new THREE.Vector3(0, LIFT, dz));
    const len = from.distanceTo(to), cord = new THREE.Mesh(new THREE.BoxGeometry(.025, len, .025), cordMat);
    cord.position.copy(from).add(to).multiplyScalar(.5); cord.quaternion.setFromUnitVectors(up, to.clone().sub(from).normalize());
    g.add(cord);
  }
  g.userData.wing = wing;
  return g;
}

/** hanging pose, blended by k (0..1) over the animation the character system already computed */
function hangPose(m, k, time, sway) {
  const P = m.P, L = (o, key, v) => { o[key] = lerp(o[key], v, k); };
  L(P.armL.rotation, 'x', -172 * D); L(P.armR.rotation, 'x', -172 * D);
  L(P.armL.rotation, 'z', 9 * D); L(P.armR.rotation, 'z', -9 * D);
  L(P.armL.lower.rotation, 'x', -.12); L(P.armR.lower.rotation, 'x', -.12);
  const s = Math.sin(time * 2.1) * (6 + 5 * sway) * D;
  L(P.legL.rotation, 'x', 10 * D + s); L(P.legR.rotation, 'x', -4 * D - s);
  L(P.legL.lower.rotation, 'x', .28); L(P.legR.lower.rotation, 'x', .18);
  for (const g of [P.legL, P.legR]) g.position.y = lerp(g.position.y, g.userData.y, k);
  m.upper.rotation.x = lerp(m.upper.rotation.x, 8 * D, k); m.upper.rotation.y *= 1 - k; m.upper.rotation.z *= 1 - k;
  P.head.rotation.x = lerp(P.head.rotation.x, -14 * D, k);
  m.hips.position.y *= 1 - k;
}

export default {
  name: 'glider', order: 72, deps: ['ecs', 'renderer', 'system:character'],
  create({ ecs, renderer, 'system:character': character }) {
    const c = ecs.c, gliders = new Map(), hand = new THREE.Vector3();
    character.addPose((e, m, t, b, dt) => {
      m.glideK = m.glideK || 0;
      m.glideK += ((b.glide ? 1 : 0) - m.glideK) * Math.min(1, dt * (b.glide ? 9 : 6));
      if (m.glideK < .01) { m.glideK = 0; return; }
      hangPose(m, m.glideK, m.time, Math.min(1, Math.max(0, (b.lift || 0) / 6)));
      if (b.glide) m.hand.visible = false;   // the held item is put away while both hands hold the bar
    });
    ecs.onRemove('model', e => { const g = gliders.get(e); if (g) { g.removeFromParent(); gliders.delete(e); } });
    return {
      update(dt) {
        for (const [e, m] of c.model) {
          const k = m.glideK || 0; let g = gliders.get(e);
          if (k < .02) { if (g) g.visible = false; continue; }
          if (!g || g.parent !== m.root) { g?.removeFromParent(); g = buildGlider(); m.root.add(g); gliders.set(e, g); }
          g.visible = true;
          // bar at the right hand's height, centred over the body; the wing unfolds sideways as it opens
          m.root.updateMatrixWorld(true); m.hand.getWorldPosition(hand); m.root.worldToLocal(hand);
          g.position.set(0, hand.y + .08, lerp(0, hand.z, .5));
          const open = k * k * (3 - 2 * k), b = c.body.get(e), lift = b ? Math.max(0, b.lift || 0) : 0;
          g.userData.wing.scale.set(Math.max(.05, open), Math.max(.3, open), 1);
          g.rotation.z = (m.bank || 0) * 2.5 + Math.sin(m.time * 1.7) * (.02 + .02 * Math.min(1, lift / 6));
          g.rotation.x = -.06 + Math.sin(m.time * 1.3) * .02;
        }
        if (gliders.size) renderer.bump();
      },
    };
  },
};
