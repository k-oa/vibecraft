// How items look: hotbar/inventory icon and the model held in the third-person hand (Project 2's held items).
// Block items use the block's real shape (slabs, stairs, layers) with the atlas texture.
import { THREE } from '../../lib/three.js';
import { buildBow, buildApple, BOW } from './items.js';
import { SHAPE } from '../../../shared/registry/BlockRegistry.js';

export class ItemViews {
  constructor({ atlas, registry }) { this.atlas = atlas; this.reg = registry; this.iconCache = new Map(); this.icons = {}; this.refresh(); }
  refresh() {
    this.iconCache.clear();
    this.icons = { ...ITEM_ICONS(), ...(globalThis.PLACEHOLDER ? globalThis.PLACEHOLDER.icons : {}) };
  }
  /** HTML for an icon: an <img> when there is a picture, else the emoji */
  iconHTML(it) {
    let src = this.iconCache.get(it.id);
    if (src === undefined) {
      src = it.kind === 'block' ? this.atlas.blockIcon(it.block) : it.tileIcon ? this.atlas.tileURL(this.reg.tiles.indexOf(it.tileIcon)) : it.image ? this.icons[it.image] : null;
      this.iconCache.set(it.id, src);
    }
    return src ? `<img src="${src}">` : (it.icon || '?');
  }
  /** Object3D for the right hand, or null */
  held(it) {
    if (it.kind === 'block') {
      const st = this.reg.shape[it.block] === SHAPE.LAYER ? 4 : 0;   // layers: show a few levels so they are visible
      const m = this.atlas.blockModel(it.block, .3, st); m.position.set(0, 0, .17); m.rotation.y = .6; return m;
    }
    if (it.kind === 'liquid') { const m = this.atlas.tileCube(this.reg.tiles.indexOf(it.tileIcon), .3, .8); m.position.set(0, 0, .17); m.rotation.y = .6; return m; }
    if (it.kind === 'bucket') { const m = buildBucket(this.atlas, this.reg); m.position.set(0, -.05, .14); return m; }
    if (it.model === 'bow') { const w = new THREE.Group(), b = buildBow(); b.rotation.x = Math.PI / 2; b.position.y = BOW.grip; w.add(b); return w; }   // grip in the hand, bow upright when the arm points forward
    if (it.model === 'apple') { const m = buildApple(); m.scale.setScalar(.55); m.position.set(0, -.06, .04); return m; }
    return null;
  }
}

/** voxel bucket: grey walls, dark rim, a handle; userData.setLevel(0..8) shows the water inside */
export function buildBucket(atlas, reg) {
  const g = new THREE.Group(), metal = new THREE.MeshLambertMaterial({ color: 0xa9adb3 }), dark = new THREE.MeshLambertMaterial({ color: 0x5d6168 });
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

// 16x16 pixel icons drawn from string maps (one char = one pixel, '.' = transparent) (Project 2)
function pixelIcon(rows, pal) {
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); } })); return c.toDataURL();
}
let cached = null;
function ITEM_ICONS() {
  if (cached) return cached;
  cached = {
    bucket: pixelIcon([
      '................', '....dddddddd....', '...d........d...', '..d..........d..', '..kkkkkkkkkkkk..', '..kmmmmmmmmmmk..',
      '..kmllmmmmmmmk..', '..kmlmmmmmmmmk..', '...kmmmmmmmmk...', '...kmmmmmmmmk...', '...kmmmmmmmmk...', '...kmmmmmmmmk...',
      '....kmmmmmmk....', '....kkkkkkkk....', '................', '................'],
    { d: '#3d4046', k: '#4a4e55', m: '#a9adb3', l: '#d7dade' }),
    apple: pixelIcon([
      '................', '.........b......', '........bc......', '.....gg.bc......', '....gGGgb.......', '...ogGgooo......',
      '..orrrrorroo....', '.orhhrrrrrrro...', '.orhwrrrrrrro...', '.orhrrrrrrrdo...', '.orrrrrrrrddo...', '.orrrrrrrdddo...',
      '..orrrrrdddo....', '..oodrrddoo.....', '....oooooo......', '................'],
    { o: '#4a0f16', r: '#d6343b', h: '#f0645c', w: '#ffc2b0', d: '#a11d2a', b: '#5a3a1e', c: '#8a5a2e', g: '#2f7a2a', G: '#6fbf45' }),
    bow: (() => {  // recurve bow drawn along a curve: dark outline, lit wood, leather grip, taut string
      const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'), P = (x, y, col) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); };
      const pt = t => [(1 - t) * (1 - t) * 13.5 + 2 * (1 - t) * t * 1.5 + t * t * 1.5, (1 - t) * (1 - t) * 1.5 + 2 * (1 - t) * t * 1.5 + t * t * 13.5];
      for (let i = 0; i <= 1; i += .01) { const [x, y] = pt(i); P(x - 1 | 0, y | 0, '#3a2414'); P(x + 1 | 0, y | 0, '#3a2414'); P(x | 0, y - 1 | 0, '#3a2414'); P(x | 0, y + 1 | 0, '#3a2414'); }
      for (let i = 0; i <= 1; i += .01) { const [x, y] = pt(i); P(x | 0, y | 0, i > .42 && i < .58 ? '#5e3b22' : i < .08 || i > .92 ? '#6e4527' : '#b37a40'); }
      for (let i = .2; i < .8; i += .04) { const [x, y] = pt(i); P((x | 0) + 1, (y | 0) + 1, i > .42 && i < .58 ? '#3f2716' : '#8a5a2e'); }
      for (let i = 0; i <= 1; i += .02) P(Math.round(13.5 - 12 * i), Math.round(1.5 + 12 * i), '#ece4d2');
      return c.toDataURL();
    })(),
  };
  return cached;
}
