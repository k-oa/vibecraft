// Block textures. One 2D canvas strip (Project 2's atlas: tiles side by side, used for held blocks and icons) and the
// same pixels as a texture array (Project 1's terrain shader: one 16x16 layer per tile, mipmapped).
// Tile order = blocks.json "tiles". All tiles are painted by painters.js (original art, no texture pack).
import { gearboxModel, crankModel, windmillModel, switchModel, rotorGeometry, rotorMaterial, ROTOR_R } from '../models/rotors.js';
import { THREE } from '../../lib/three.js';
import { paintTiles, oreOverlay } from './painters.js';
import { SHAPE, RENDER } from '../../../shared/registry/BlockRegistry.js';
import { buildTorch, torchIcon } from '../models/torch.js';

export class Atlas {
  constructor({ registry, shapes, events }) {
    this.reg = registry; this.shapes = shapes; this.events = events;
    this.names = registry.tiles; this.NT = this.names.length;
    const c = this.canvas = document.createElement('canvas'); c.width = this.NT * 16; c.height = 16;
    this.g = c.getContext('2d', { willReadFrequently: true });
    const px = paintTiles(this.names);
    this.names.forEach((n, t) => px[n].forEach((col, i) => { if (!col) return; this.g.fillStyle = col; this.g.fillRect(t * 16 + i % 16, i / 16 | 0, 1, 1); }));
    this._derived();
    this.canvasTex = new THREE.CanvasTexture(c); this.canvasTex.magFilter = this.canvasTex.minFilter = THREE.NearestFilter;
    this.data = new Uint8Array(16 * 16 * 4 * this.NT);
    this.arrayTex = new THREE.DataArrayTexture(this.data, 16, 16, this.NT);
    const t = this.arrayTex; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    this._upload();
  }
  setAnisotropy(a) { this.arrayTex.anisotropy = a; this.arrayTex.needsUpdate = true; }
  // tiles made from other tiles
  _derived() {
    const ore = this.names.indexOf('iron_ore'), stone = this.names.indexOf('stone');
    if (ore >= 0 && stone >= 0) { this.g.drawImage(this.canvas, stone * 16, 0, 16, 16, ore * 16, 0, 16, 16); oreOverlay(this.g, ore * 16); }
  }
  // canvas -> texture array. Rows are flipped: canvas row 0 (top of the picture) must be at the top of a block face.
  // Alpha is kept (cutout tiles: leaves, plants); transparent texels get the tile's average colour, so mipmaps do not
  // darken the edges and 'fast' leaves can draw the holes as a darker leaf colour (TerrainPass).
  _upload() {
    const img = this.g.getImageData(0, 0, this.NT * 16, 16).data, d = this.data;
    for (let t = 0; t < this.NT; t++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const s = (y * this.NT * 16 + t * 16 + x) * 4; if (img[s + 3] > 127) { r += img[s]; g += img[s + 1]; b += img[s + 2]; n++; } }
      if (n) { r /= n; g /= n; b /= n; }
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const s = (y * this.NT * 16 + t * 16 + x) * 4, o = (t * 256 + (15 - y) * 16 + x) * 4, a = img[s + 3];
        if (a > 127) { d[o] = img[s]; d[o + 1] = img[s + 1]; d[o + 2] = img[s + 2]; d[o + 3] = 255; } else { d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 0; }
      }
    }
    this.arrayTex.needsUpdate = true; this.version = (this.version || 0) + 1;   // TintView measures the tiles again
  }
  /** a few colours of a block's tile (chips, dust): [0xrrggbb, ...] */
  palette(id) {
    const m = this._pal || (this._pal = new Map()), t = this.reg.tile(id, 0); if (m.has(t)) return m.get(t);
    const d = this.data, out = []; for (let i = 0; i < 16; i++) { const o = (t * 256 + (i * 53 + 17) % 256) * 4; if (d[o + 3] > 127) out.push(d[o] << 16 | d[o + 1] << 8 | d[o + 2]); }
    if (!out.length) { const o = t * 1024; out.push(d[o] << 16 | d[o + 1] << 8 | d[o + 2]); } m.set(t, out); return out;
  }
  tileURL(i) { const c = document.createElement('canvas'); c.width = c.height = 16; c.getContext('2d').drawImage(this.canvas, i * 16, 0, 16, 16, 0, 0, 16, 16); return c.toDataURL(); }
  /** hotbar/inventory icon for a block: top texture for cubes, silhouettes for slabs, stairs and layers */
  blockIcon(id) {
    const shape = this.reg.shape[id], top = this.reg.tile(id, 2), side = this.reg.tile(id, 0);
    if (shape === SHAPE.TORCH) return torchIcon(this.reg.def(id));
    if (shape === SHAPE.CROSS || shape === SHAPE.SWITCH || shape !== SHAPE.CUBE && this.reg.def(id).rotor && this.reg.def(id).rotor !== 'shaft') return this.tileURL(side);
    if (shape === SHAPE.CUBE || shape === SHAPE.FLUID) return this.tileURL(top);
    const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d');
    const part = (t, sx, sy, w, h) => g.drawImage(this.canvas, t * 16 + sx, sy, w, h, sx, sy, w, h);
    if (shape === SHAPE.SLAB) part(side, 0, 8, 16, 8);
    else if (shape === SHAPE.STAIRS) { part(side, 0, 8, 16, 8); part(side, 8, 0, 8, 8); }
    else if (shape === SHAPE.POST) { g.drawImage(this.canvas, side * 16 + 4, 0, 8, 16, 4, 0, 8, 16); g.fillStyle = '#9e5a42'; g.fillRect(4, 0, 1, 16); g.fillRect(11, 0, 1, 16); }
    else if (shape === SHAPE.PISTON) { const P = this.reg.def(id).partTiles; part(P[0], 0, 4, 16, 12); part(P[1], 0, 0, 16, 4); if (this.reg.def(id).sticky_head) { g.fillStyle = '#7ad667'; g.fillRect(0, 0, 16, 2); } }
    else if (shape === SHAPE.LAYER) part(top, 0, 12, 16, 4);
    else if (shape === SHAPE.CHUNKS) g.drawImage(this.canvas, side * 16, 0, 16, 16, 4, 4, 8, 8);
    return c.toDataURL();
  }
  /** u in the strip of a place 0..1 in a tile; a hair inside, or the edge shows the tile beside it */
  stripU(tile, x) { return (tile + Math.min(.998, Math.max(.002, x))) / this.NT; }
  /** cube textured with one tile on every face (liquids in the hand, bucket contents) */
  tileCube(tile, size, opacity = 1) {
    const geo = new THREE.BoxGeometry(size, size, size), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, this.stripU(tile, uv.getX(i)));
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.canvasTex, transparent: opacity < 1, opacity }));
  }
  /** textured model of a block (held items, first-person): its real shape, centred, `size` metres wide */
  blockModel(id, size, state = 0) {
    const reg = this.reg, g = new THREE.Group(), NT = this.NT;
    if (reg.shape[id] === SHAPE.TORCH) { const t = buildTorch(reg.def(id), size * 1.2); t.position.y = -size * .4; g.add(t); return g; }
    const rotor = reg.def(id).render === 'model' && reg.def(id).rotor;
    if (rotor === 'crank') { const m = crankModel(this, state); m.scale.setScalar(size); g.add(m); return g; }
    if (reg.shape[id] === SHAPE.SWITCH) { const m = switchModel(this, reg.def(id).model); m.scale.setScalar(size * 1.5); g.add(m); return g; }
    if (rotor === 'windmill') { const m = windmillModel(this); m.scale.setScalar(size); g.add(m); return g; }
    if (rotor === 'belt') { g.add(this.tileCube(this.reg.tile(id, 0), size * .8)); return g; }
    if (rotor === 'gearbox') { const m = gearboxModel(this, state); m.scale.setScalar(size); g.add(m); return g; }
    if (rotor) { const m = new THREE.Mesh(rotorGeometry(rotor, this), rotorMaterial(this)), flat = rotor !== 'shaft'; m.scale.setScalar(flat ? size * .6 / ROTOR_R[rotor] : size); m.rotation.x = flat ? Math.PI / 2 : 0; g.add(m); return g; }
    const cut = reg.render[id] === RENDER.CUTOUT;
    if (reg.shape[id] === SHAPE.CROSS) {   // plants: two crossed planes
      const t = reg.tile(id, 0), m = new THREE.MeshBasicMaterial({ map: this.canvasTex, alphaTest: .5, side: THREE.DoubleSide });
      for (const r of [Math.PI / 4, -Math.PI / 4]) {
        const geo = new THREE.PlaneGeometry(size, size), uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, this.stripU(t, uv.getX(i)));
        const p = new THREE.Mesh(geo, m); p.rotation.y = r; g.add(p);
      }
      return g;
    }
    const boxes = reg.shape[id] === SHAPE.FLUID ? [[0, 0, 0, 1, 1, 1]] : this.shapes.info(id, state).boxes;
    const mat = new THREE.MeshBasicMaterial({ map: this.canvasTex, transparent: reg.render[id] === RENDER.TRANSPARENT, opacity: reg.render[id] === RENDER.TRANSPARENT ? .8 : 1, alphaTest: cut ? .5 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide });
    for (const b of boxes) {
      const geo = new THREE.BoxGeometry((b[3] - b[0]) * size, (b[4] - b[1]) * size, (b[5] - b[2]) * size), uv = geo.attributes.uv;
      for (let f = 0; f < 6; f++) {
        const k = reg.boxTile(id, b, f), ax = f >> 1;
        // u/v ranges of this box face inside the tile: sides show the box's height range, top/bottom its x/z range
        const ur = ax === 0 ? [b[2], b[5]] : [b[0], b[3]], vr = ax === 1 ? [b[2], b[5]] : [b[1], b[4]];
        for (let j = 0; j < 4; j++) {
          const i = f * 4 + j;
          uv.setXY(i, this.stripU(k, ur[0] + uv.getX(i) * (ur[1] - ur[0])), vr[0] + uv.getY(i) * (vr[1] - vr[0]));
        }
      }
      const m = new THREE.Mesh(geo, mat);
      m.position.set(((b[0] + b[3]) / 2 - .5) * size, ((b[1] + b[4]) / 2 - .5) * size, ((b[2] + b[5]) / 2 - .5) * size);
      g.add(m);
    }
    return g;
  }
}
