// How items look: hotbar/inventory icon and the model held in the third-person hand (Project 2's held items).
// Block items use the block's real shape (slabs, stairs, layers) with the atlas texture.
import { THREE } from '../../lib/three.js';
import { buildBow, buildApple, buildSword, BOW } from './items.js';
import { iconURL } from '../../ui/icons.js';
import { SHAPE } from '../../../shared/registry/BlockRegistry.js';

export class ItemViews {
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
      const st = this.reg.shape[it.block] === SHAPE.LAYER ? 4 : this.reg.shape[it.block] === SHAPE.CHUNKS ? 1 : 0;   // layers: show a few levels so they are visible
      const m = this.atlas.blockModel(it.block, .3, st); m.position.set(0, 0, .17); m.rotation.y = .6; return m;
    }
    if (it.kind === 'liquid') { const m = this.atlas.tileCube(this.reg.tiles.indexOf(it.tileIcon), .3, .8); m.position.set(0, 0, .17); m.rotation.y = .6; return m; }
    if (it.kind === 'bucket') { const m = buildBucket(this.atlas, this.reg); m.position.set(0, -.05, .14); return m; }
    if (it.model === 'bow') { const w = new THREE.Group(), b = buildBow(); b.rotation.x = Math.PI / 2; b.position.y = BOW.grip; w.add(b); return w; }   // grip in the hand, bow upright when the arm points forward
    if (it.model === 'sword') return buildSword();
    if (it.model === 'apple') { const m = buildApple(); m.scale.setScalar(.55); m.position.set(0, -.06, .04); return m; }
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
