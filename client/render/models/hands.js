// The hands before one's own eyes, and what they hold. Moved by first-person clips (client/anim/fp.js); shown by game/player/client/viewmodel.js and by the zoo.
// Camera space: x right, y up, -z ahead. An arm is the arm of the character itself (same skin, half as thick because it is so close), from a shoulder outside the view to the hand.
// For the bow everything is mirrored (scale.x = -1): the bow ends up in the right half of the screen, held by the right hand, while the left one draws.
import { THREE } from '../../lib/three.js';
import { buildArm, PX } from './character.js';
import { buildBow, buildArrow, buildApple, BOW } from './items.js';
import { SHAPE } from '../../../shared/registry/BlockRegistry.js';
import { Eye } from '../../anim/fp.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), SHORT = .46, THICK = .5, BOW_S = .85, FRONT = V(-.026, .062, -.08), DOWN = V(0, -1, 0);
const noise = t => Math.sin(13.1 * t) + .6 * Math.sin(17.7 * t + 1) + .4 * Math.sin(23.3 * t + 2), d = V(), h = V(), n = V(), l = V(), Z = V(), sh = V();

export class Hands {
  constructor({ atlas, registry, itemViews }) {
    Object.assign(this, { atlas, registry, itemViews }); this.root = new THREE.Group(); this.eye = new Eye(); this.t = 0; this.kind = 'hand'; this.what = null;
    this.r = new THREE.Group(); this.l = new THREE.Group(); this.item = new THREE.Group(); this.item.rotation.order = 'XYZ'; this.bowHolder = new THREE.Group(); this.bow = buildBow(); this.bow.rotation.y = Math.PI; this.arrow = buildArrow(); this.bow.add(this.arrow); this.bowHolder.add(this.bow); this.bowHolder.scale.setScalar(BOW_S);
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a33 }), cord = new THREE.MeshLambertMaterial({ color: 0x5b4a3a }); this.bar = new THREE.Mesh(new THREE.BoxGeometry(1, .035, .035), wood); for (const x of [-.42, .42]) { const c = new THREE.Mesh(new THREE.BoxGeometry(.012, .7, .012), cord); c.position.set(x, .35, 0); this.bar.add(c); }
    this.root.add(this.r, this.l, this.item, this.bowHolder, this.bar);
  }
  /** whose hands: a model of client/render/models/character.js */
  body(m) { if (this.m === m && this.tex === m.tex) return; this.m = m; this.tex = m.tex; for (const s of ['r', 'l']) { const g = this[s]; g.clear(); const a = buildArm(s === 'r' ? 'armR' : 'armL', m.dims, new THREE.MeshLambertMaterial({ map: m.tex, alphaTest: .5 })); g.add(a); g.arm = a; g.len = m.dims.size * PX; } }
  /** what the hand holds: an item of items.json */
  hold(t) {
    const g = this.item, V = this.itemViews, sh = this.registry.shape; g.clear(); this.bucket = this.apple = null; this.what = t; this.kind = t && t.viewmodel === 'bow' ? 'bow' : 'hand'; this.root.scale.x = this.kind === 'bow' ? -1 : 1; if (!t || this.kind === 'bow') return;
    const put = (m, s, x, y, z) => { m.position.copy(FRONT); if (s) m.scale.setScalar(s); m.rotation.set(x, y, z); g.add(m); return m; };
    if (t.kind === 'liquid' || t.kind === 'bucket') { const m = put(V.held(t), .75, .35, .75, .12); if (t.kind === 'bucket') this.bucket = m; }
    else if (t.kind === 'block') { const stalk = V.stalk(t), s = sh[t.block]; if (stalk) put(this.atlas.blockModel(t.block, .27), 0, .12, .5, .1).position.set(-.012, s === SHAPE.TORCH ? .1 : .125, -.03); else { const m = put(this.atlas.blockModel(t.block, .17, this.registry.shownState(t.block)), 0, .35, .75, .12); if (s === SHAPE.SLAB || s === SHAPE.LAYER) m.position.y += .045; } }
    else if (t.kind === 'food' || t.viewmodel === 'throw') { this.apple = put(buildApple(t.name === 'baked_apple'), .42, 0, .6, 0); }
    else if (t.kind === 'sword' || t.model) { const m = V.held(t); if (m) put(m, 0, 2.5, .15, .3).position.set(0, 0, -.03); }
    else { const m = V.pixels(t); if (m) put(m, 0, -.15, .45, .12).position.set(-.012, .05, -.03); }
  }
  /** a hand that is up comes in from the side, not across the picture */
  reach(g, side, x, y, z) { const u = Math.max(0, Math.min(1, (y + .15) / .45)); sh.set(side * (.4 + .34 * u), -.5 + .2 * u, -.1); h.set(x, y, z); d.copy(h).sub(sh); const L = Math.max(SHORT, d.length()); d.normalize(); g.position.copy(h).addScaledVector(d, -L); g.quaternion.setFromUnitVectors(DOWN, d); g.scale.set(THICK, L / g.len, THICK); }
  /** list: what an Animator plays. lag: { x, y, z, tx, ty, tz }: how late the hand is (viewmodel.js). hide: nothing in the hand */
  update(dt, list, { lag = NONE, hide = false } = {}) {
    if (!this.m) return; this.t += dt; const bow = this.kind === 'bow', empty = hide || this.gone, f = this.eye.update(dt, list, bow && !empty ? 'bow' : 'hand', !empty && !bow && !!this.what && this.item.children.length > 0); this.gone = f.hideItem; const mx = this.root.scale.x, tr = f.shake * noise(this.t), x = lag.x * mx, show = !hide && !f.hideItem;
    l.set(f.Lx + x, f.Ly + lag.y, f.Lz + lag.z); h.set(f.Rx + x + tr, f.Ry + lag.y + tr * .7, f.Rz + lag.z);
    this.bowHolder.visible = bow && show; if (this.bowHolder.visible) {
      const H = this.bowHolder; l.x += tr; l.y += tr * .7; H.rotation.set(f.Bx + tr * 2, f.By + tr * 1.5, f.Bz); H.position.copy(l).sub(n.set(0, 0, -BOW.grip * BOW_S).applyEuler(H.rotation)); this.bow.userData.setNock(f.nock); this.arrow.visible = !!f.arrow; this.arrow.position.z = f.nock;
      if (f.string > 0) { this.root.updateMatrixWorld(true); this.root.worldToLocal(this.bow.localToWorld(n.set(0, 0, f.nock))); const k = f.string * f.string * (3 - 2 * f.string); h.lerp(n, k); this.eye.at(h.x - x, h.y - lag.y, h.z - lag.z); }
    }
    Z.copy(h); this.reach(this.l, -1, l.x, l.y, l.z); this.l.visible = l.y > -.62; this.reach(this.r, 1, Z.x, Z.y, Z.z); this.r.visible = Z.y > -.62;
    this.item.visible = show && !bow; this.item.position.copy(Z); this.item.position.y += f.fly; this.item.scale.setScalar(Math.max(.001, f.size)); this.item.rotation.set(f.Ix + lag.tx + f.fly * 30, f.Iy + lag.ty, f.Iz + lag.tz + f.fly * 14);
    this.bar.visible = !!f.bar; if (f.bar) { this.bar.position.set((l.x + Z.x) / 2, (l.y + Z.y) / 2 + .02, (l.z + Z.z) / 2); this.bar.scale.set(Math.hypot(Z.x - l.x, Z.y - l.y) * 1.25, 1, 1); this.bar.rotation.z = Math.atan2(Z.y - l.y, Z.x - l.x); }
  }
}
const NONE = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };
