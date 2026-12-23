// How items look: hotbar/inventory icon and the model held in the third-person hand (Project 2's held items).
// Block items use the block's real shape (slabs, stairs, layers) with the atlas texture.
import { THREE } from '../../lib/three.js';
import { buildBow, buildApple, buildSword, buildPixels, BOW } from './items.js';
import { iconURL, itemPixels } from '../../ui/icons.js';
// things without a model of their own: their icon, with thickness. grip = the pixel in the hand, turn = around the line of sight
const PIXELS = { wrench: { u: .022, cx: 5, cy: 12, turn: .72 }, fire: { cx: 8, cy: 14.5, glow: true }, shock: { u: .022, cx: 7, cy: 13, glow: true }, slimeball: { u: .015, cx: 8, cy: 13.5, deep: 6 }, belt: { u: .02, cx: 8, cy: 11, deep: 4 } };
import { SHAPE } from '../../../shared/registry/BlockRegistry.js';

export class ItemViews {
  /** the icon of an item as a thing that stands up (y) with its grip at the origin, or null */
  pixels(it) { const P = PIXELS[it.name]; if (!P) return null; const g = new THREE.Group(), m = buildPixels(itemPixels(it.image), P); m.rotation.z = P.turn || 0; g.add(m); return g; }
  /** plants and torches are held by their stalk */
  stalk(it) { return it.kind === 'block' && (this.reg.shape[it.block] === SHAPE.CROSS || this.reg.shape[it.block] === SHAPE.TORCH); }
  constructor({ atlas, registry }) { this.atlas = atlas; this.reg = registry; this.iconCache = new Map(); }
  refresh() { this.iconCache.clear(); }
  /** HTML for an icon: the block's own shape, a tile, or a picture from client/ui/icons.js (items.json "image") */
  iconHTML(it) {
    let src = this.iconCache.get(it.id);
    if (src === undefined) {
      src = it.kind === 'block' ? this.atlas.blockIcon(it.block) : it.tileIcon ? this.atlas.tileURL(this.reg.tiles.indexOf(it.tileIcon)) : iconURL(it.image);
      this.iconCache.set(it.id, src);
    }
    return `<img src="${src}" alt="" draggable="false">`;
  }
  /** Object3D for the right hand, or null */
  held(it) {
    if (it.kind === 'block') {
      if (this.stalk(it)) { const g = new THREE.Group(), torch = this.reg.shape[it.block] === SHAPE.TORCH, m = this.atlas.blockModel(it.block, torch ? .4 : .36); m.position.set(0, torch ? .17 : .2, 0); g.add(m); g.rotation.x = Math.PI / 2 - .25; g.position.set(0, -.03, .05); return g; }   // upright when the arm points forward
      const st = this.reg.shownState(it.block);   // layers: show a few levels so they are visible
      const m = this.atlas.blockModel(it.block, .3, st); m.position.set(0, 0, .17); m.rotation.y = .6; return m;
    }
    if (it.kind === 'liquid') { const m = this.atlas.tileCube(this.reg.tiles.indexOf(it.tileIcon), .3, .8); m.position.set(0, 0, .17); m.rotation.y = .6; return m; }
    if (it.kind === 'bucket') { const m = buildBucket(this.atlas, this.reg); m.position.set(0, -.05, .14); return m; }
    if (it.model === 'bow') { const w = new THREE.Group(), b = buildBow(); b.rotation.x = Math.PI / 2; b.position.y = BOW.grip; w.add(b); return w; }   // grip in the hand, bow upright when the arm points forward
    if (it.model === 'sword') return buildSword();
    if (it.model === 'apple') { const m = buildApple(); m.scale.setScalar(.55); m.position.set(0, -.06, .04); return m; }
    if (it.kind === 'food') { const m = buildApple(it.name === 'baked_apple'); m.scale.setScalar(.55); m.position.set(0, -.06, .04); return m; }
    const p = this.pixels(it); if (p) { const g = new THREE.Group(); p.rotation.y = Math.PI / 2; g.add(p); g.rotation.x = Math.PI / 2 - .3; g.position.set(0, -.04, .05); return g; }
    return null;
  }
}

/** voxel bucket: grey walls, dark rim, a handle; userData.setLevel(0..8) shows the water inside */
export function buildBucket(atlas, reg) {
  const g = new THREE.Group(), metal = new THREE.MeshLambertMaterial({ color: 0xc7dcd0 }), dark = new THREE.MeshLambertMaterial({ color: 0x7f708a });
  const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
  const S = .2, T = .025;
  box(S, T, S, 0, -S / 2, 0, dark);
  for (const [x, z, w, d] of [[S / 2 - T / 2, 0, T, S], [-S / 2 + T / 2, 0, T, S], [0, S / 2 - T / 2, S, T], [0, -S / 2 + T / 2, S, T]]) box(w, S, d, x, 0, z, metal);
  box(S + .01, T, T, 0, S / 2, S / 2 - T / 2, dark); box(S + .01, T, T, 0, S / 2, -S / 2 + T / 2, dark);
  box(T * .6, T * .6, S * .9, S / 2, S / 2 + .05, 0, dark); box(T * .6, T * .6, S * .9, -S / 2, S / 2 + .05, 0, dark); box(S, T * .6, T * .6, 0, S / 2 + .09, 0, dark);
  const water = atlas.tileCube(reg.tiles.indexOf('water'), 1, 1); water.scale.set(S - 2 * T, 1, S - 2 * T); water.visible = false; g.add(water);
  g.userData.setLevel = l => { water.visible = l > 0; const h = (S - T) * l / 8; water.scale.y = Math.max(.001, h); water.position.y = -S / 2 + T / 2 + h / 2; };
  return g;
}
