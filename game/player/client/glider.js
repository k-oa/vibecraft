// Paraglider look (physics: shared/physics/movement.js). For every character whose body glides (the local player, or a
// remote player whose replicated avatar says so): a hanging pose blended into the character animation (both arms up
// on the bar, legs dangling and swinging a little, body leaning into the flight), and the glider itself: a curved
// fabric wing on cords above the hands that unfolds when it opens and folds away when it closes. The wing tilts with
// turns and rocks gently, more in an updraft. Original design: cream and rust panels with a wooden bar.
import { THREE } from '../../../client/lib/three.js';
import { lerp, smooth, wrapAngle as wrap } from '../../../shared/util/math.js';
import { rig, mix } from '../../../client/render/models/gestures.js';

const D = Math.PI / 180;
const PANELS = 9, SPAN = 2.7, ARC = 1.05, CHORD = 1.05, LIFT = 1.05;   // wing: panels, width (blocks), arc angle, depth, height above the hands
const CREAM = 0xf1e4c4, RUST = 0xb5523b, CORD = 0x5b4a3a, WOOD = 0x8a5a33;

function buildGlider() {
  const g = new THREE.Group(), wing = new THREE.Group(); g.add(wing);
  const R = SPAN / 2 / Math.sin(ARC / 2), w = 2 * R * Math.sin(ARC / PANELS / 2) + .01;
  const mats = [new THREE.MeshLambertMaterial({ color: CREAM }), new THREE.MeshLambertMaterial({ color: RUST })];
  const ends = [], panels = [], tassels = [];
  for (let i = 0; i < PANELS; i++) {
    const a = (i + .5) / PANELS * ARC - ARC / 2;
    // each panel is slightly thicker at the front edge (a wing profile in two slabs)
    const panel = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, .05, CHORD), mats[i % 2 ? 1 : 0]);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w, .1, .22), mats[i % 2 ? 1 : 0]); lip.position.set(0, -.04, -CHORD / 2 + .11);
    panel.add(top, lip);
    panel.position.set(R * Math.sin(a), R * (Math.cos(a) - 1), 0); panel.rotation.z = -a;
    wing.add(panel); panels.push({ g: panel, a, y: panel.position.y, u: (i + .5) / PANELS * 2 - 1 });
    // a tassel under the back edge
    if (i % 2 === 0) { const f = new THREE.Mesh(new THREE.BoxGeometry(.07, .3, .02), mats[1]); f.geometry.translate(0, -.15, 0); f.position.set(0, -.02, CHORD / 2); panel.add(f); tassels.push({ f, i }); }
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
  g.userData.wing = wing; g.userData.panels = panels; g.userData.tassels = tassels;
  return g;
}

/**
 * Hanging under the wing, blended by k over the animation the character system already computed. The body is a pendulum: `s.pit` and `s.rol` are springs
 * pushed by speeding up, slowing down and turning (update below), so legs trail behind when it goes fast, swing through when it opens or brakes, and
 * sway into turns. Slow and calm: the legs dangle, one after the other.
 */
function hangPose(m, k, s, b) {
  const q = rig(m), P = m.P, t = m.time, fast = smooth(2.5, 7, s.sp), calm = 1 - fast, lift = Math.min(1, Math.max(0, (b.lift || 0) / 5)), sink = smooth(-2, -5, b.vy), tuck = s.open;
  const pull = -.1 - .32 * tuck - .25 * lift, turn = s.rol;
  q.R(-2.98 + s.pit * .55, -.17, pull * 1.6 - Math.max(0, turn) * .55, k); q.L(-2.98 + s.pit * .55, .17, pull * 1.6 + Math.min(0, turn) * .55, k); P.armR.lower.rotation.z = P.armL.lower.rotation.z = 0;
  const d = Math.sin(t * 1.9), e = Math.sin(t * 1.9 - 1.3); q.legs(mix(.12 + d * .16, .34 + d * .04, fast) - 1.05 * tuck + s.pit * .5, mix(.32 + Math.max(0, e) * .4, .22, fast) + 1.35 * tuck, mix(-.16 - d * .16, .2 - d * .04, fast) - .85 * tuck + s.pit * .5, mix(.5 - Math.min(0, e) * .4, .5, fast) + 1.2 * tuck, k);
  P.legL.rotation.z = lerp(P.legL.rotation.z, .06 + turn * .3, k); P.legR.rotation.z = lerp(P.legR.rotation.z, -.06 + turn * .3, k); for (const g of [P.legL, P.legR]) g.position.y = lerp(g.position.y, g.userData.y, k);
  m.upper.rotation.x = lerp(m.upper.rotation.x, .1 + .12 * fast, k); m.upper.rotation.y = lerp(m.upper.rotation.y, turn * .35 + d * .04 * calm, k); m.upper.rotation.z = lerp(m.upper.rotation.z, 0, k);
  P.head.rotation.x = lerp(P.head.rotation.x, -.2 - .4 * fast + .3 * sink, k); P.head.rotation.y = lerp(P.head.rotation.y, turn * -.5 + Math.sin(t * .7) * .16 * calm, k); m.hips.position.y *= 1 - k;
  const a = (s.pit + .16 + .52 * fast) * k, r = turn * .62 * k, c = 1.85 * q.F; m.hips.rotation.x += a; m.hips.position.y += c - c * Math.cos(a); m.hips.position.z -= c * Math.sin(a); m.hips.rotation.z += r; m.hips.position.x += c * Math.sin(r);   // it swings from the hands
}

export default {
  name: 'glider', order: 72.5, deps: ['ecs', 'renderer', 'particles', 'sound', 'player', 'system:character', 'system:life'],
  create({ ecs, renderer, particles: P, sound, player, 'system:character': character }) {
    const c = ecs.c, gliders = new Map(), hand = new THREE.Vector3();
    character.addPose((e, m, t, b, dt) => {
      m.glideK = m.glideK || 0; const s = m.gl_ || (m.gl_ = { pit: 0, vp: 0, rol: 0, vr: 0, sp: 0, open: 0, yaw: t.yaw, fwd: 0, on: false }), h = Math.min(dt, .04);
      m.glideK += ((b.glide ? 1 : 0) - m.glideK) * Math.min(1, dt * (b.glide ? 9 : 6));
      if (b.glide && !s.on) { s.open = 1; s.vp += 3.2; sound.play('swing', { x: t.pos.x, y: t.pos.y + 2, z: t.pos.z, pitch: .5, vol: 1.1, gap: 0 }); P.burst(10, { x: t.pos.x, y: t.pos.y + 2.4, z: t.pos.z, color: 0xffffff, size: .1, size2: .5, life: .4, kind: 2, a: .35 }, { p: .7, v: 1.6 }); } s.on = !!b.glide;
      if (m.glideK < .01) { m.glideK = 0; s.pit = s.vp = s.rol = s.vr = 0; return; }
      // springs: the body lags behind when the wing speeds up, swings forward when it brakes, out when it turns
      const fwd = b.vx * Math.sin(t.yaw) + b.vz * Math.cos(t.yaw), acc = (fwd - s.fwd) / Math.max(h, .004), yr = wrap(t.yaw - s.yaw) / Math.max(h, .004); s.fwd = fwd; s.yaw = t.yaw; s.sp += (Math.hypot(b.vx, b.vz) - s.sp) * Math.min(1, dt * 4); s.open = Math.max(0, s.open - dt * 1.9);
      s.vp += (Math.max(-14, Math.min(14, acc)) * .55 - s.pit * 26 - s.vp * 3.4) * h; s.pit = Math.max(-.9, Math.min(.9, s.pit + s.vp * h)); s.vr += (Math.max(-4, Math.min(4, -yr)) * 5.5 - s.rol * 24 - s.vr * 4) * h; s.rol = Math.max(-.8, Math.min(.8, s.rol + s.vr * h));
      hangPose(m, m.glideK, s, b);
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
          const s = m.gl_, T = m.time, fast = Math.min(1, s.sp / 7), gust = .35 + .65 * fast + lift * .1; g.userData.wing.scale.set(Math.max(.05, open * (1 + .06 * Math.sin(Math.min(1, s.open) * 9))), Math.max(.3, open), 1);
          // the cloth breathes: a ripple runs along the panels, the tips lift in an updraft, tassels stream back
          for (const p of g.userData.panels) { p.g.position.y = p.y + Math.sin(T * 9 - Math.abs(p.u) * 4) * .018 * gust + Math.abs(p.u) ** 2 * Math.min(.16, lift * .035); p.g.rotation.x = Math.sin(T * 11 - Math.abs(p.u) * 3) * .035 * gust; } for (const { f, i } of g.userData.tassels) f.rotation.x = -.25 - 1.05 * fast + Math.sin(T * 12 + i * 1.3) * .22 * gust;
          g.rotation.z = s.rol * .85 + Math.sin(T * 1.7) * (.025 + .02 * Math.min(1, lift / 6)); g.rotation.x = -.06 + .16 * fast + s.pit * .22 + Math.sin(T * 1.3) * .025; g.rotation.y = s.rol * -.1;
          const tp = c.transform.get(e)?.pos; if (tp && s.sp > 4 && Math.random() < dt * s.sp * 2.4) { const sd = Math.random() < .5 ? 1 : -1, yw = c.transform.get(e).yaw; P.add({ x: tp.x + Math.cos(yw) * 1.3 * sd, y: tp.y + 2.9, z: tp.z - Math.sin(yw) * 1.3 * sd, vx: b.vx * .15, vy: b.vy * .2, vz: b.vz * .15, color: 0xffffff, size: .08, size2: .02, life: .55, a: .6 }); }
        }
        if (gliders.size) renderer.bump();
      },
    };
  },
};
