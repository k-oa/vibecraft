// Extra 3D parts of a character, built from its appearance: hair volume (ponytail, twin tails, long hair...), ears,
// tails, headwear, and outfit pieces (skirts, sleeves, capes, collars, shoulder pads, wings, scarves, an animal hood...),
// and the chest (female characters, after Wildfire's Female Gender mod: size, separation, height, lift, physics).
// Everything hangs on the model's attach points (client/render/models/character.js), so it follows every animation.
// Textured parts are pixel boxes: one texture pixel is exactly one model pixel on every face, so parts never mix pixel
// sizes with the skin. Parts that move by themselves register in model.secondary (models.js runs them):
//   {kind: 'swing', obj, base: [x, y, z], k, c, drag, wag}   hair / tails / skirts / capes: spring towards base, pushed by motion
//   {kind: 'bust', obj, ...}                                  breasts: vertical bounce spring
import { THREE } from '../../../client/lib/three.js';
import { PX, faceRect } from '../../../client/render/models/character.js';
import { HAIR, OUTFIT_STYLE, hex, mix, dk, lt, hairTone, lockTone } from './paint.js';

const GOLD = 0xf9c22b, CREAM = 0xfff3e0, WHITE = 0xffffff;
const lambert = (c, extra = {}) => new THREE.MeshLambertMaterial({ color: c, ...extra });
/** plain box of w x h x d px; origin at its top centre when hang, else its centre; placed at (x, y, z) px */
function pbox(w, h, d, material, x = 0, y = 0, z = 0, hang = false) {
  const g = new THREE.BoxGeometry(w * PX, h * PX, d * PX); if (hang) g.translate(0, -h * PX / 2, 0);
  const m = new THREE.Mesh(g, typeof material === 'number' ? lambert(material) : material); m.position.set(x * PX, y * PX, z * PX); return m;
}
/** pixel box: tone(face, x, y, w, h) -> colour (null = hole); face = side | front | top, x/y in pixels from the top left */
function tbox(w, h, d, tone, x = 0, y = 0, z = 0, hang = true) {
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h)), D = Math.max(1, Math.round(d));
  const c = document.createElement('canvas'), F = [['side', D, H], ['side', D, H], ['top', W, D], ['top', W, D], ['front', W, H], ['back', W, H]];
  c.width = F.reduce((n, f) => n + f[1], 0); c.height = Math.max(H, D); const g = c.getContext('2d'), geo = new THREE.BoxGeometry(w * PX, h * PX, d * PX), uv = geo.attributes.uv; let ox = 0;
  F.forEach(([face, fw, fh], f) => {
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) { const col = tone(face, i, j, fw, fh); if (col !== null && col !== undefined) { g.fillStyle = hex(col); g.fillRect(ox + i, j, 1, 1); } }
    const u0 = ox / c.width, u1 = (ox + fw) / c.width, v0 = 1, v1 = 1 - fh / c.height, i = f * 4; uv.setXY(i, u0, v0); uv.setXY(i + 1, u1, v0); uv.setXY(i + 2, u0, v1); uv.setXY(i + 3, u1, v1); ox += fw;
  });
  if (hang) geo.translate(0, -h * PX / 2, 0);
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: t, alphaTest: .5, side: THREE.DoubleSide })); m.position.set(x * PX, y * PX, z * PX); return m;
}
const group = (x = 0, y = 0, z = 0, ...kids) => { const g = new THREE.Group(); g.position.set(x * PX, y * PX, z * PX); if (kids.length) g.add(...kids); return g; };
const swing = (m, obj, o = {}) => { m.secondary.push({ kind: 'swing', obj, base: [obj.rotation.x, obj.rotation.y, obj.rotation.z], k: 60, c: 7, drag: .5, wag: 0, r: [0, 0, 0], v: [0, 0, 0], ...o }); return obj; };
/** a hanging chain of pixel boxes that bends (capes, scarves, long tails of cloth) */
function chain(m, parent, n, make, o) { let p = parent; for (let i = 0; i < n; i++) { const s = make(i); p.add(swing(m, s, typeof o === 'function' ? o(i) : o)); p = s; } return p; }

export { pbox, tbox, group, swing, lambert };
export function buildParts(m, app, opts) {
  const A = m.attach, S = m.dims.size, style = HAIR[opts.hair[app.hair].id], H = app.hairColor, outfit = opts.outfits[app.outfit].id, os = OUTFIT_STYLE[outfit] || {}, male = opts.genders[app.gender].id === 'male';
  const hw = opts.headwear[app.headwear].id, covered = hw === 'hood' || hw === 'veil' || (os.kigu && hw === 'none');   // a hood hides the hair behind the head
  hair(m, A, S, style, H, app, opts.hairAccents[app.hairAccent].id, covered);
  ears(m, A, opts.ears[app.ears].id, H, app); tails(m, A, S, opts.tails[app.tail].id, H, app);
  headwear(m, A, hw, app); m.legSwing = os.legSwing ?? 1; outfitParts(m, A, S, outfit, os, app, male, hw);
  if (app.gender === 1 && app.bust > 2) buildBust(m, app);
}

// ---- hair volume: sheets and locks drawn with the head's own lock pattern
function hair(m, A, S, style, H, app, accent, covered) {
  if (!style) return;
  const tips = accent === 'tips' ? app.accentColor : null;
  const lock = ring => (face, x, y, w, h) => { const ch = face === 'top' ? 'H' : lockTone(x, y, h, ring), base = tips !== null && y >= h - 3 && face !== 'top' ? tips : H; return hairTone(base, ch); };
  const dark = dk(H, .3), tie = app.accentColor;
  if (style.backPanel && !covered) A.head.add(swing(m, tbox(9, Math.round(S * style.backPanel) + 2, 1, lock(2), 0, 2.5, -4.9), { drag: .5 }));
  if (style.locks) for (const s of [-1, 1]) A.head.add(swing(m, tbox(1, 6, 1, lock(9), s * 4.4, 3, 3.9), { drag: .25 }));
  if (style.ponytail && !covered) { A.head.add(pbox(2, 2, 1, tie, 0, 6.2, -5)); const t = tbox(3, Math.round(S * .75), 2, lock(1), 0, 6.8, -5.6); t.rotation.x = .3; A.head.add(swing(m, t, { drag: .8 })); }
  if (style.twintails) for (const s of [-1, 1]) { A.head.add(pbox(1.2, 1.6, 1.6, tie, s * 4.9, 6.4, -1.2)); const t = tbox(3, Math.round(S * .9), 2, lock(1), s * 6, 7, -1.4); t.rotation.z = s * .14; A.head.add(swing(m, t, { drag: .7 })); }
  if (style.bun && !covered) { A.head.add(tbox(4, 4, 3, lock(1), 0, 9, -5.3)); A.head.add(pbox(4.4, 1, 3.4, tie, 0, 6.4, -5.1)); }
  if (style.braid) {
    let end = chain(m, A.head, 3, i => tbox(2, 3, 2, (f, x, y) => hairTone(H, f === 'top' ? 'H' : (x + y) % 3 === 0 ? 'L' : (x + y) % 3 === 2 ? 'S' : 'H'), i ? 0 : -3.6, i ? -3 : 2.6, i ? 0 : 3.9), { drag: .25 });
    end.add(pbox(2.4, 1, 2.4, tie, 0, -2.6, 0));
  }
  if (style.spikes) for (const [x, z, w, r] of [[-2.5, 1.5, 2, .3], [1.5, -.5, 2, -.25], [-.5, -3, 3, .15], [2.5, 2.5, 1, -.4]]) { const s = tbox(w, 2, w, (f, i, y) => hairTone(H, f === 'top' ? 'L' : y ? 'H' : 'L'), x, 9.6, z); s.rotation.set(r, 0, r * .8); A.head.add(s); }
}

function ears(m, A, id, fur, app) {
  const pink = mix(app.skin, 0xff7f9c, .6), skin = app.skin;
  if (id === 'cat' || id === 'fox') for (const s of [-1, 1]) {
    const fox = id === 'fox', shape = fox ? ['..tt.', '.tttt', '.hiih', 'hhiih', 'hhiih'] : ['.h..', 'hhh.', 'hiih', 'hiih'], w = shape[0].length, h = shape.length;
    const e = tbox(w, h, 1, (f, x, y, fw, fh) => { if (f === 'top') return fur; if (f === 'side') return y < (fox ? 2 : 1) && fox ? WHITE : fur; const ch = shape[y][(s > 0) === (f === 'front') ? w - 1 - x : x]; return ch === '.' ? null : ch === 't' ? WHITE : ch === 'i' && f === 'front' ? pink : fur; }, s * 2.9, 8.2 + h, .4); e.rotation.z = -s * .12; A.head.add(e);
  }
  if (id === 'bunny') for (const s of [-1, 1]) { const g = group(s * 2, 8, -.6); g.rotation.set(-.18, 0, -s * .14); g.add(tbox(2, 8, 1, (f, x, y) => f === 'front' && y > 1 && y < 7 && (s > 0 ? x === 0 : x === 1) ? pink : fur, 0, 8, 0)); A.head.add(swing(m, g, { drag: .35, k: 40 })); }
  if (id === 'elf') for (const s of [-1, 1]) { const g = group(s * 4.3, 4.6, .4); g.rotation.set(-.25, -s * .5, -s * .35); g.add(pbox(2, 2, 1, skin, s, 0, 0), pbox(1, 1, 1, skin, s * 2.5, .5, 0), pbox(1, 1, .9, pink, s * 1.1, 0, .1)); A.head.add(g); }
}

function tails(m, A, S, id, fur, app) {
  if (id === 'none') return;
  const T = { fox: { seg: [[2, 3], [3, 3], [4, 3], [3, 3]], start: 1.15, curl: .2, k: 30, wag: .12, col: i => i === 3 ? 0xfff3e0 : fur }, cat: { seg: [[1, 3], [1, 3], [1, 3], [1, 3], [1, 2]], start: 1.3, curl: .36, k: 45, wag: .2, col: () => fur }, demon: { seg: [[1, 3], [1, 3], [1, 3], [1, 3]], start: 1.25, curl: .42, k: 40, wag: .24, col: () => app.outfitAccent } }[id];
  const root = group(0, -S * .12 + 1, -2.2); root.rotation.x = T.start; A.hips.add(root);
  const end = chain(m, root, T.seg.length, i => { const [w, l] = T.seg[i], c = T.col(i), b = tbox(w, l, w, (f, x, y) => f === 'side' ? dk(c, .12) : c, 0, i ? -T.seg[i - 1][1] : 0, 0); b.rotation.x = i ? T.curl : 0; return b; }, i => ({ drag: .4, k: T.k, c: 5, wag: T.wag, phase: i * .7 }));
  if (id === 'demon') { const c = app.outfitAccent; end.add(tbox(5, 4, 1, (f, x, y) => f !== 'front' && f !== 'back' ? c : ['.c.c.', 'ccccc', '.ccc.', '..c..'][y][x] === 'c' ? c : null, 0, -2.6, 0)); }   // a heart-shaped tip
}

function headwear(m, A, hw, app) {
  const C = app.outfitColor, B = app.outfitAccent, h = A.head, HC = lambert(C), AC = lambert(B);
  if (hw === 'witch') {
    h.add(pbox(13, 1, 13, HC, 0, 8.4, 0), pbox(8, 1, 8, AC, 0, 9.4, 0)); let p = group(0, 9.8, 0); h.add(p);
    for (const [w, k, back] of [[7, 3, 0], [5, 3, -.25], [3, 3, -.4], [2, 2, -.5]]) { const s = pbox(w, k, w, HC); s.geometry.translate(0, k / 2 * PX, 0); p.add(s); const n = group(0, k, 0); n.rotation.x = back; p.add(n); p = n; } p.add(pbox(1.4, 1.4, 1.4, GOLD, 0, .4, 0));
  }
  if (hw === 'flowers') { const cols = [0xff8fb8, 0xffffff, 0xf9c22b, 0xa884f3]; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, leaf = i % 3 === 2, f = group(Math.sin(a) * 4.8, 7.6, Math.cos(a) * 4.8); f.rotation.y = a; f.add(leaf ? pbox(2, 1, 1, 0x1ebc73) : pbox(2, 2, 1, cols[(i * 3 >> 1) % 4])); if (!leaf) f.add(pbox(1, 1, .4, GOLD, 0, 0, .6)); h.add(f); } }
  if (hw === 'maid') { h.add(pbox(9.4, 1, 1, 0x2e222f, 0, 8.6, .6)); h.add(tbox(9, 3, 1, (f, x, y) => y === 0 && f !== 'top' && x % 2 ? null : y === 2 ? 0xdfe6f5 : WHITE, 0, 11.4, .6)); }
  if (hw === 'ribbon') { const g = group(2.6, 8.8, -1); g.rotation.z = -.3; g.add(pbox(1.4, 1.4, 1.2, dk(B, .2))); for (const s of [-1, 1]) { const l = pbox(3, 3, 1, AC, s * 2.1, 0, 0); l.rotation.z = s * .3; g.add(l); } h.add(g); }
  if (hw === 'beret') { const g = group(.6, 9.2, 0); g.rotation.z = -.14; g.add(pbox(10, 2, 10, HC), pbox(9, 1, 9, AC, 0, -1.2, 0), pbox(1, 1, 1, HC, 0, 1.5, 0)); h.add(g); }
  if (hw === 'circlet') { for (const z of [4.7, -4.7]) h.add(pbox(9.8, 1, .5, GOLD, 0, 6.5, z)); for (const s of [-1, 1]) h.add(pbox(.5, 1, 9.8, GOLD, s * 4.7, 6.5, 0)); h.add(pbox(2, 2, .6, 0x4d9be6, 0, 6.5, 4.9)); }
  if (hw === 'hood') { hood(h, C, B); A.body.add(pbox(9, 1.4, 5, HC, 0, .5, 0)); }
  if (hw === 'crown') { for (const z of [4.7, -4.7]) h.add(tbox(10, 4, 1, (f, x, y) => y < 2 && f !== 'top' && x % 3 === (y ? 2 : 2) - 0 && y === 0 ? GOLD : y < 1 ? null : y === 1 && x % 3 === 0 ? null : y === 3 ? 0xe89a1c : GOLD, 0, 11.4, z)); for (const s of [-1, 1]) h.add(pbox(1, 2, 8.4, GOLD, s * 4.6, 8.4, 0)); h.add(pbox(2, 1, .4, 0xe83b3b, 0, 8.6, 5.3)); }
  if (hw === 'horns') for (const s of [-1, 1]) { const g = group(s * 3.6, 7.6, 1); g.rotation.z = -s * .75; g.add(pbox(2, 2, 2, 0x45293f, 0, 1, 0)); const n = group(0, 2, 0); n.rotation.z = s * .55; n.add(pbox(1.6, 2, 1.6, 0x6b3e52, 0, 1, 0)); const t = group(0, 2, 0); t.rotation.z = s * .6; t.add(pbox(1, 2, 1, 0xe0b8a0, 0, 1, 0)); n.add(t); g.add(n); h.add(g); }
  if (hw === 'tricorn') { h.add(pbox(8.6, 3, 8.6, HC, 0, 10, 0)); h.add(pbox(12, 1, 11, HC, 0, 8.8, -.4)); for (const [r, x, z] of [[.62, 3.6, 4.6], [-.62, -3.6, 4.6], [Math.PI, 0, -5.8]]) { const b = group(x, 10.6, z, pbox(8.6, 3.4, 1, HC), pbox(8.6, .8, 1.2, AC, 0, 1.7, 0)); b.rotation.y = r; h.add(b); } h.add(tbox(3, 3, 1, (f, x, y) => f === 'front' ? ['www', 'kwk', '.w.'][y][x] === 'w' ? WHITE : ['www', 'kwk', '.w.'][y][x] === 'k' ? 0x2e222f : null : null, 0, 12.8, 5.1)); }
  if (hw === 'tophat') { h.add(pbox(12, 1, 12, HC, 0, 8.6, 0), pbox(8.4, 7, 8.4, HC, 0, 12.4, 0), pbox(9, 2, 9, AC, 0, 10, 0), pbox(8.8, 1, 8.8, lt(C, .18), 0, 15.8, 0)); for (const s of [-1, 1]) { h.add(pbox(3, 3, 1, 0xe6904e, s * 1.9, 10.4, 4.9), pbox(2, 2, .6, 0x8ff8e2, s * 1.9, 10.4, 5.3)); } h.add(pbox(1, 1, .8, 0xe6904e, 0, 10.4, 4.9)); }   // cylinder with brass goggles
  if (hw === 'kabuto') { h.add(pbox(9.8, 4, 9.8, HC, 0, 8, 0), pbox(8, 1.4, 8, HC, 0, 10.4, 0), pbox(9.4, 1, 2, AC, 0, 6.4, 5.4)); for (const s of [-1, 1]) { const c = group(s * 1.2, 8.4, 5.2); c.rotation.z = -s * .55; c.add(pbox(1, 5, .8, GOLD, 0, 2.5, 0)); h.add(c); h.add(tbox(1, 6, 8, (f, x, y) => y % 2 ? dk(C, .25) : C, s * 5.4, 7, -1)); } h.add(tbox(11, 6, 1, (f, x, y) => y % 2 ? dk(C, .25) : C, 0, 7, -5.4), pbox(2, 2, .8, 0xe83b3b, 0, 8.2, 5.2)); }
  if (hw === 'mask') { h.add(tbox(9, 4, 9, (f, x, y, w) => f === 'top' ? null : y === 0 && f === 'front' && (x === 0 || x === w - 1) ? dk(C, .2) : y === 0 ? lt(C, .15) : C, 0, 3.7, 0)); h.add(pbox(9.6, 1.6, 9.6, HC, 0, 6.4, 0), pbox(4, 1.6, .5, 0x9babb2, 0, 6.4, 4.9)); for (const s of [-1, 1]) { const t = tbox(1, 6, 1, () => B, s * .8, 6.6, -5); t.rotation.set(.5, 0, s * .2); h.add(swing(m, t, { drag: .8, wag: .12 })); } }
  if (hw === 'veil') { const V = 0xf7f3ff; h.add(pbox(9.8, 1, 9.8, V, 0, 8.7, 0)); for (const s of [-1, 1]) h.add(tbox(1, 10, 9, (f, x, y, w, hh) => y === hh - 1 ? B : V, s * 5, 8.8, -.4)); h.add(swing(m, tbox(11, 13, 1, (f, x, y, w, hh) => y === hh - 1 ? B : V, 0, 8.8, -5.2), { drag: .3 })); h.add(pbox(9.9, 1, .5, B, 0, 7.8, 4.8), pbox(2, 2, .6, GOLD, 0, 7.8, 5)); }
  if (hw === 'bunnyband') { h.add(pbox(9.6, 1, 1.4, HC, 0, 8.5, 0)); for (const s of [-1, 1]) { const g = group(s * 2, 8.6, 0); g.rotation.z = -s * .12; g.add(tbox(2, 5, 1, (f, x) => f === 'front' && (s > 0 ? x === 0 : x === 1) ? 0xff9ec0 : C, 0, 5, 0)); const t = group(0, 5, 0); t.rotation.x = s > 0 ? .7 : 0; t.add(tbox(2, 3, 1, () => C, 0, 3, 0)); g.add(t); h.add(swing(m, g, { drag: .3, k: 45 })); } }
  // tribal hats (goblins love them)
  if (hw === 'feathers') { for (const z of [4.7, -4.7]) h.add(tbox(10, 2, 1, (f, x) => x % 3 === 1 ? B : C, 0, 8, z)); for (const s of [-1, 1]) h.add(tbox(1, 2, 9, (f, x) => x % 3 === 1 ? B : C, s * 4.7, 8, 0)); [[-3, 5, .5, 0xe83b3b], [-1.2, 7, .2, 0xf9c22b], [1.2, 7, -.2, 0x30e1b9], [3, 5, -.5, 0xe83b3b]].forEach(([x, l, r, k]) => { const g = group(x, 7.4, -4.6); g.rotation.set(-.2, 0, r); g.add(tbox(2, l, 1, (f, i, y) => y === 0 ? null : y < 3 ? 0x2e222f : i ? k : dk(k, .15), 0, l, 0)); h.add(swing(m, g, { drag: .35, k: 60 })); }); }
  if (hw === 'skull') { h.add(tbox(9, 4, 9, (f, x, y, w) => f === 'front' && y > 1 && (x === 1 || x === 2 || x === w - 2 || x === w - 3) ? 0x2e222f : y === 3 && f === 'front' && x % 2 ? null : f === 'top' ? 0xfdf6e6 : 0xf3e6cc, 0, 10.4, .3)); for (const s of [-1, 1]) { const g = group(s * 4.6, 8.8, .5); g.rotation.z = -s * 1.1; g.add(pbox(2, 2.4, 2, 0xe0c8a0, 0, 1.2, 0)); const n = group(0, 2.4, 0); n.rotation.z = s * .8; n.add(pbox(1.4, 3, 1.4, 0xfdf6e6, 0, 1.4, 0)); g.add(n); h.add(g); } }
  if (hw === 'fur') { h.add(tbox(10, 4, 10, (f, x, y) => f === 'top' ? C : y === 3 && x % 2 ? null : (x + y) % 3 === 0 ? dk(C, .16) : C, 0, 10.4, 0)); h.add(pbox(8, 1.4, 8, lt(C, .12), 0, 11, 0)); for (const s of [-1, 1]) h.add(tbox(1, 5, 4, (f, x, y) => y === 4 && x % 2 ? null : B, s * 5, 7.4, .4)); const t = tbox(2, 6, 2, (f, x, y) => y % 3 === 2 ? 0x2e222f : B, 2, 10.6, -5.4); t.rotation.x = .3; h.add(swing(m, t, { drag: .7 })); }
  if (hw === 'leaf') { const G = 0x3fae5a; const g = group(0, 8.6, 0); g.rotation.set(-.1, .5, .08); g.add(tbox(10, 1, 13, (f, x, y, w) => f === 'top' ? (x === 4 || x === 5 ? 0x91db69 : (y + Math.abs(x - 4)) % 4 === 0 ? 0x239063 : x === 0 || x === w - 1 ? (y % 3 ? G : null) : G) : G, 0, .6, 1)); g.add(pbox(1, 3, 1, 0x91db69, 0, 1.4, -4.6)); h.add(g); }
  if (hw === 'bone') { for (const s of [-1, 1]) { h.add(pbox(1.6, 1.6, 1.6, 0xfdf6e6, s * 5.6, 9.4, -.4), pbox(1.4, 1.4, 1.4, 0xf3e6cc, s * 5.4, 10.3, .2)); } h.add(pbox(10.4, 1.2, 1.2, 0xfdf6e6, 0, 9.6, 0)); h.add(pbox(3, 3.4, 3, app.hair === undefined ? C : app.hairColor, 0, 9.6, 0)); }
  if (hw === 'goggles') { h.add(pbox(9.6, 1, 9.6, 0x7a3045, 0, 6.5, 0)); for (const s of [-1, 1]) h.add(pbox(3, 3, 1, 0xe6904e, s * 2, 6.6, 4.9), pbox(2, 2, .6, 0x8ff8e2, s * 2, 6.6, 5.3)); }
}
function hood(h, C, B, t = 1) { h.add(tbox(11, 1, 11, () => C, 0, 9.8, -.3)); h.add(tbox(11, 10, 1, (f, x) => x === 5 ? dk(C, .12) : C, 0, 9, -5.3)); for (const s of [-1, 1]) h.add(tbox(t, 10, 10, () => C, s * 5, 9, -.3)); h.add(pbox(11, 1, 1, B, 0, 8.9, 4.9)); for (const s of [-1, 1]) h.add(pbox(1, 9, 1, B, s * 5, 4, 4.9)); }

function outfitParts(m, A, S, id, os, app, male, hw) {
  const a = app.outfitColor, b = app.outfitAccent, pick = k => k === 'A' ? a : b, armW = m.dims.armW, skirtKind = os.skirt || (!male && os.skirtFemale);
  if (skirtKind) {
    const [len0, flare0] = { short: [.34, 1.22], knee: [.56, 1.28], long: [.95, 1.14], gown: [1.02, 1.55] }[skirtKind], tiers = os.tiers || 1;
    for (let t = 0; t < tiers; t++) {
      const len = Math.max(3, Math.round(S * len0 * (t ? .6 : 1)) + 2), flare = os.slim ? 1.05 : flare0 + t * .1, col = !t ? a : id === 'maid' ? 0xe4eaf8 : id === 'gothic' ? b : lt(a, .4), trim = id === 'maid' ? 0xffffff : id === 'gothic' ? CREAM : b;
      const tone = (f, x, y, w, h) => {
        if (f === 'top') return null;
        if (os.apron && !t && f === 'front' && x > 1 && x < w - 2) return y === h - 1 ? dk(b, .1) : b;
        if (os.plates) return y === h - 1 ? GOLD : x % 3 === 0 && f !== 'side' ? null : y % 2 ? dk(a, .28) : a;
        if (os.plaid) return y % 4 === 1 ? lt(b, .3) : x % 4 === 1 ? dk(b, .2) : b;
        if (y === h - 1) return trim; if (id === 'kimono' && y > h - 6 && y < h - 2) { const fx = x % 4, fy = y - (h - 5); if (fx === 1 && fy === 1) return GOLD; if ((fx === 1) !== (fy === 1) && fx < 3) return lt(a, .55); }   // a row of blossoms above the hem
        return x % 3 === 2 && !os.slim ? dk(col, .13) : col;
      };
      const sk = tbox(9, len, 5, tone), pos = sk.geometry.attributes.position; sk.scale.setScalar(1 + t * .03);
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) < -len * PX / 2) { pos.setX(i, pos.getX(i) * flare); pos.setZ(i, pos.getZ(i) * flare * 1.1); } sk.geometry.computeVertexNormals();
      sk.position.y = 2.2 * PX; A.hips.add(swing(m, sk, { drag: .25, k: 70, c: 9, skirt: true }));
    }
  }
  if (os.sleeves) for (const k of ['armL', 'armR']) m.P[k].lower.add(swing(m, tbox(armW + 1, Math.round(m.dims.segPx) + 1, 6, (f, x, y, w, h) => y === h - 1 ? b : f === 'top' ? dk(a, .3) : x === 0 && f === 'side' ? dk(a, .1) : a, 0, .4, -.6), { drag: .35, k: 55 }));
  if (os.cape) {
    const c = pick(os.cape), n = 3, total = Math.round(S * (os.capeLen || 1.5)), seg = Math.max(3, Math.round(total / n));
    const root = group(0, .2, -2.8); root.rotation.x = .07; A.body.add(root);
    chain(m, root, n, i => { const w = 9 + i; return tbox(w, seg, 1, (f, x, y, fw, h) => f === 'top' ? c : i === n - 1 && y === h - 1 ? GOLD : f === 'front' ? dk(c, .3) : x % 4 === 3 ? dk(c, .16) : c, 0, i ? -seg + .02 : 0, 0); }, i => ({ drag: .55, k: 34, c: 6.5, wag: 0, cloth: .5 + i * .25, phase: i * .9 }));
    A.body.add(pbox(9.2, 1, 5.4, c, 0, .4, 0)); for (const s of [-1, 1]) A.body.add(pbox(1.4, 1.4, .6, GOLD, s * 3, -.4, 2.5));
  }
  if (os.collar === 'high') { for (const s of [-1, 1]) { const k = tbox(1, 5, 5, (f, x, y) => y === 0 ? GOLD : f === 'side' ? dk(b, .1) : b, s * 4.8, 4.2, -.8); k.rotation.z = -s * .22; A.body.add(k); } const k = tbox(10, 5, 1, (f, x, y) => y === 0 ? GOLD : b, 0, 4.2, -3.2); k.rotation.x = -.2; A.body.add(k); }
  if (os.collar === 'coat') { for (const s of [-1, 1]) { const k = pbox(3, 1.6, 3, lt(a, .15), s * 2.9, .4, .9); k.rotation.z = -s * .2; A.body.add(k); } A.body.add(pbox(8, 1.8, 1.2, lt(a, .15), 0, .7, -2.1)); }
  if (os.collar === 'roll') A.body.add(pbox(7, 1.6, 5, lt(a, .3), 0, .7, 0));
  if (os.collar === 'lace') A.body.add(tbox(9, 2, 5, (f, x, y) => f === 'top' ? CREAM : y === 1 && x % 2 ? null : CREAM, 0, .6, 0));
  if (os.pads) for (const [k, s] of [['armL', 1], ['armR', -1]]) {
    if (os.padOne && s < 0) continue; const arm = m.P[k], c = os.pads === 'plate' ? 0xc7dcd0 : a;
    if (os.pads === 'plate') arm.add(pbox(armW + 2, 2, 6, id === 'knight' ? lt(a, .3) : c, s * .3, .8, 0), pbox(armW + 1.6, 2, 5.4, id === 'knight' ? a : 0x9babb2, s * .4, -1, 0), pbox(armW + 2.1, .6, 6.1, GOLD, s * .3, -.4, 0));
    if (os.pads === 'spike') { arm.add(pbox(armW + 2, 2, 6, a, s * .3, .8, 0), pbox(armW + 2.1, .6, 6.1, b, s * .3, -.5, 0)); for (const z of [-1.6, 1.6]) { const p = group(s * 1.4, 1.8, z); p.rotation.z = -s * .5; p.add(pbox(1.6, 1.4, 1.6, lt(a, .2), 0, .7, 0), pbox(1, 1.4, 1, 0xe8d8e0, 0, 2, 0)); arm.add(p); } }
    if (os.pads === 'sode') { const p = tbox(1, 6, 6, (f, x, y) => y === 5 || y === 0 ? GOLD : y % 2 ? dk(a, .28) : a, s * (armW / 2 + .9), 1.4, 0); p.rotation.z = s * .12; arm.add(p, pbox(armW + 1.6, 1, 5.6, a, s * .3, .7, 0)); }
  }
  if (os.tails) for (const s of [-1, 1]) { const c = a, L = Math.round(S * (id === 'bunny' ? .5 : .75)), t = tbox(4, L, 1, (f, x, y, w, h) => y === h - 1 ? (id === 'bunny' ? dk(c, .2) : b) : x === (s > 0 ? 0 : w - 1) && f !== 'side' ? lt(c, .12) : c, s * 2.2, 1, -2.7); t.rotation.set(.1, 0, s * .04); A.hips.add(swing(m, t, { drag: .4, k: 50, cloth: .3 })); }
  if (os.puff) { A.hips.add(pbox(3, 3, 2, os.puff, 0, 1.4, -3.8), pbox(2, 2, 1, os.puff, 0, 1.4, -5)); }
  if (os.scarf) { A.body.add(pbox(9, 2, 5.6, b, 0, .5, 0), pbox(9.2, 1, 5.8, dk(b, .15), 0, -.3, 0)); for (const s of [-1, 1]) { const r = group(s * 1.6, .4, -3); r.rotation.set(.5, 0, s * .1); A.body.add(r); chain(m, r, 4, i => tbox(2, 4, 1, (f, x, y) => i === 3 && y === 3 ? lt(b, .5) : f === 'side' ? dk(b, .2) : b, 0, i ? -4 : 0, 0), i => ({ drag: .8, k: 26, c: 5, cloth: .9, phase: i * .8 + s })); } }
  if (os.stole) for (const s of [-1, 1]) A.body.add(tbox(2, Math.round(S * 1.35), 1, (f, x, y, w, h) => y === h - 1 ? b : (y === h - 4 || y === h - 5 && x === 0) && f !== 'top' ? b : 0x8fd3ff, s * 2.6, .4, 2.8));
  if (os.obi) { const g = group(0, -S * .62 + 1, -3.2); g.add(pbox(3, 4, 2, b), pbox(2, 3, 2.2, GOLD)); for (const s of [-1, 1]) { const w = pbox(4, 4, 1.4, lt(b, .12), s * 3, .6, 0); w.rotation.z = s * .22; g.add(w); g.add(tbox(2, 6, 1, () => b, s * 1.6, -1.6, -.2)); } A.body.add(g); }
  if (os.bowBack) { const g = group(0, -S * .62, -2.9); for (const s of [-1, 1]) { const w = pbox(4, 3, 1.2, b, s * 2.4, 0, 0); w.rotation.z = s * .25; g.add(w); } g.add(pbox(2, 2, 1.6, GOLD)); A.body.add(g); }
  if (os.satchel) A.hips.add(group(4.6, .4, -.4, pbox(2, 4, 4, b), pbox(2.4, 1.6, 4.4, lt(b, .25), 0, 1.3, 0), pbox(.6, 1, 1, GOLD, 1.2, .4, 0)));
  if (os.gear) { const g = group(-3, -2.6, 2.7); for (let i = 0; i < 4; i++) { const t = pbox(4, 1, .6, b); t.rotation.z = i * Math.PI / 4; g.add(t); } g.add(pbox(1.4, 1.4, .9, 0x9e4539)); A.body.add(g); }
  if (os.wings) for (const s of [-1, 1]) {
    const shape = ['bb......', 'abbb....', 'aaabbb..', 'aaaaabbb', '.aaaaaab', '..aa.aab', '..a...ab', '.......b'], w = 8, wing = group(s * 1.4, -S * .2, -2.6);
    const p = tbox(w, 8, .8, (f, x, y) => { if (f === 'top' || f === 'side') return null; const ch = shape[y][(s > 0) === (f === 'front') ? x : w - 1 - x]; return ch === '.' ? null : ch === 'b' ? dk(a, .1) : b; }, s * 4, 5, 0); wing.rotation.set(0, s * .38, 0); wing.scale.setScalar(1.5); wing.add(p); A.body.add(swing(m, wing, { drag: .2, k: 40, wag: .22 * s }));
  }
  if (os.kigu) {   // animal onesie: a hood with round ears and sleepy eyes, spines down the back, a stubby tail
    if (hw === 'none') { hood(A.head, a, b); for (const s of [-1, 1]) A.head.add(pbox(3, 3, 1.6, a, s * 3.6, 11, .6), pbox(1.6, 1.6, .4, b, s * 3.6, 10.8, 1.5), pbox(1.4, 1.4, .5, 0x2e222f, s * 2.4, 9.4, 5.3), pbox(.6, .6, .6, WHITE, s * 2.4 + .3, 9.8, 5.4)); for (const [y, z] of [[10.8, -3], [7, -6.3]]) A.head.add(pbox(1.2, 2, 2, b, 0, y, z)); }
    A.body.add(pbox(1.2, 2, 1.6, b, 0, -2, -2.9), pbox(1.2, 2, 1.6, b, 0, -5.4, -2.9)); const t = tbox(3, 5, 3, (f, x, y) => y === 4 ? b : a, 0, .6, -2.4); t.rotation.x = 1; A.hips.add(swing(m, t, { drag: .4, wag: .16, k: 40 }));
  }
}

// Chest, built the way Wildfire's Female Gender mod does it: each side is a solid 4-px-wide box whose TOP FRONT EDGE is
// hinged on the torso's front, and whose depth goes back INTO the torso. Size only turns it around that hinge, so the
// lower edge comes forward while the upper edge stays flush: it is always part of the body, whatever the size or
// movement, and there is never a gap. The boxes show the torso's own front pixels (and its outer layer).
function buildBust(m, app) {
  const s = app.bust / 100, S = m.dims.size, h = S >= 12 ? 5 : 4, w = 4;
  const top = (S >= 12 ? 1.4 : 1) - (app.bustHeight - 50) / 50 * .8, row = Math.max(1, Math.min(S - h - 1, Math.round(top))), angle = (6 + 32 * s) * (1.1 - app.bustLift / 100 * .3) * Math.PI / 180;
  const sink = (1 - s) * .35, yaw = app.bustSep / 100 * 9 * Math.PI / 180, depth = Math.max(1.6, Math.min(3.4, (top + .2) / Math.sin(angle)));   // the back corner never rises above the shoulders
  for (const side of [-1, 1]) {   // -1 = the character's right (image left on the front face)
    const hinge = new THREE.Group(), g = new THREE.Group(); hinge.position.set(side * 2 * PX, -top * PX, (2 - sink) * PX); hinge.rotation.y = side * yaw; g.rotation.x = -angle; hinge.add(g);
    for (const layer of ['base', 'outer']) {
      const o = layer === 'outer' ? .25 : 0, geo = new THREE.BoxGeometry((w - .02 + o * .4) * PX, (h + o) * PX, (depth + o) * PX);
      geo.translate(0, (-h / 2) * PX, (-depth / 2 + o / 2) * PX);   // from the hinge down, and back into the torso
      mapChestUV(geo, m.dims, layer, side, row, h);
      g.add(new THREE.Mesh(geo, m.material));
    }
    m.attach.body.add(hinge);
    m.secondary.push({ kind: 'bust', obj: g, baseX: -angle, on: app.bustPhysics, bounce: app.bustBounce / 100, floppy: app.bustFloppy / 100, size: s, r: 0, v: 0, side });
  }
}
// the breast boxes show the torso's front pixels (rows `top`..`top+h`, 4 columns of one half), so clothes continue on them
function mapChestUV(geo, dims, layer, side, top, h) {
  const [x0, y0] = faceRect('body', layer, 'front', dims), cx = x0 + (side < 0 ? 0 : 4), T = 64, uv = geo.attributes.uv;
  const rect = (x, y, w, hh) => [x / T, (x + w) / T, 1 - y / T, 1 - (y + hh) / T];
  const front = rect(cx, y0 + top, 4, h), edgeL = rect(cx, y0 + top, 1, h), edgeR = rect(cx + 3, y0 + top, 1, h), topR = rect(cx, y0 + top, 4, 1), botR = rect(cx, y0 + top + h - 1, 4, 1);
  const faces = [edgeR, edgeL, topR, botR, front, front];   // +x, -x, +y, -y, +z, -z
  faces.forEach(([u0, u1, v0, v1], f) => { const i = f * 4; uv.setXY(i, u0, v0); uv.setXY(i + 1, u1, v0); uv.setXY(i + 2, u0, v1); uv.setXY(i + 3, u1, v1); });
  uv.needsUpdate = true;
}
