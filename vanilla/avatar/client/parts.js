// Extra 3D parts of a character, built from its appearance: hair volume (ponytail, twin tails, long hair...), ears,
// tails, headwear, and outfit pieces (skirts, sleeves, capes, collars, shoulder pads, wings, scarves, an animal hood...),
// and the chest (female characters, after Wildfire's Female Gender mod: size, separation, height, lift, physics).
// Everything hangs on the model's attach points (client/render/models/character.js), so it follows every animation.
// No two faces may lie in the same plane (they would flicker): every box is a hair bigger than the one before it (`fit`), and
// `node tools/dev/vc.mjs flicker` looks for planes that still meet. Shapes with an outline (crowns, ears, bows, wings) are `vox`: real pixels.
// Textured parts are pixel boxes: one texture pixel is exactly one model pixel on every face, so parts never mix pixel
// sizes with the skin. Parts that move by themselves register in model.secondary (models.js runs them):
//   {kind: 'swing', obj, base: [x, y, z], k, c, drag, wag}   hair / tails / skirts / capes: spring towards base, pushed by motion
//   {kind: 'bust', obj, ...}                                  breasts: vertical bounce spring
import { THREE } from '../../../client/lib/three.js';
import { PX, faceRect } from '../../../client/render/models/character.js';
import { HAIR, OUTFIT_STYLE, hex, mix, dk, lt, hairTone, lockTone } from './paint.js';

const GOLD = 0xf9c22b, CREAM = 0xfff3e0, WHITE = 0xffffff;
const lambert = (c, extra = {}) => new THREE.MeshLambertMaterial({ color: c, ...extra });
let turn = 0; const fit = () => (turn = turn % 5 + 1) * .07;   // px added to a part's size: .035 more on each side than its neighbour
/** plain box of w x h x d px; origin at its top centre when hang, else its centre; placed at (x, y, z) px */
function pbox(w, h, d, material, x = 0, y = 0, z = 0, hang = false) {
  const e = fit(), g = new THREE.BoxGeometry((w + e) * PX, (h + e) * PX, (d + e) * PX); if (hang) g.translate(0, -h * PX / 2, 0);
  const m = new THREE.Mesh(g, typeof material === 'number' ? lambert(material) : material); m.position.set(x * PX, y * PX, z * PX); return m;
}
/** pixel box: tone(face, x, y, w, h) -> colour (null = hole); face = side | front | top, x/y in pixels from the top left */
function tbox(w, h, d, tone, x = 0, y = 0, z = 0, hang = true) {
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h)), D = Math.max(1, Math.round(d));
  const c = document.createElement('canvas'), F = [['side', D, H], ['side', D, H], ['top', W, D], ['top', W, D], ['front', W, H], ['back', W, H]];
  c.width = F.reduce((n, f) => n + f[1], 0); c.height = Math.max(H, D); const g = c.getContext('2d'), e = fit(), geo = new THREE.BoxGeometry((w + e) * PX, (h + e) * PX, (d + e) * PX), uv = geo.attributes.uv; let ox = 0;
  F.forEach(([face, fw, fh], f) => {
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) { const col = tone(face, i, j, fw, fh); if (col !== null && col !== undefined) { g.fillStyle = hex(col); g.fillRect(ox + i, j, 1, 1); } }
    const u0 = (ox + .02) / c.width, u1 = (ox + fw - .02) / c.width, v0 = 1 - .02 / c.height, v1 = 1 - (fh - .02) / c.height, i = f * 4; uv.setXY(i, u0, v0); uv.setXY(i + 1, u1, v0); uv.setXY(i + 2, u0, v1); uv.setXY(i + 3, u1, v1); ox += fw;
  });
  if (hang) geo.translate(0, -h * PX / 2, 0);
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: t, alphaTest: .5, side: THREE.DoubleSide })); m.position.set(x * PX, y * PX, z * PX); return m;
}
/** a shape made of pixels with real thickness: rows of characters (seen from the front, '.' = nothing), pal: character -> colour or [front, rest].
 *  Centred on x, its top at y (or its bottom, with up) */
function vox(rows, d, pal, x = 0, y = 0, z = 0, { up = false, flip = false } = {}) {
  const W = rows[0].length, H = rows.length, pos = [], nor = [], col = [], e = fit() / 2, at = (i, j) => { const ch = rows[j]?.[flip ? W - 1 - i : i]; return ch && ch !== '.' ? ch : null; }, C = new THREE.Color();
  const quad = (a, b, c, q, n, k) => { for (const v of [a, b, c, a, c, q]) { pos.push(...v.map(t => t * PX)); nor.push(...n); C.set(k); col.push(C.r, C.g, C.b); } };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const ch = at(i, j); if (!ch) continue; const k = pal[ch], f = Array.isArray(k) ? k[0] : k, r = Array.isArray(k) ? k[1] : k, L = !at(i - 1, j), R = !at(i + 1, j), T = !at(i, j - 1), B = !at(i, j + 1);
    const x0 = i - W / 2 - (L ? e : 0), x1 = i + 1 - W / 2 + (R ? e : 0), y1 = (up ? H : 0) - j + (T ? e : 0), y0 = (up ? H : 0) - j - 1 - (B ? e : 0), z0 = -d / 2 - e, z1 = d / 2 + e, s = dk(r, .1);
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], f); quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], r);
    if (L) quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], s); if (R) quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], s);
    if (T) quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], r); if (B) quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], s);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); m.position.set(x * PX, y * PX, z * PX); return m;
}
const group = (x = 0, y = 0, z = 0, ...kids) => { const g = new THREE.Group(); g.position.set(x * PX, y * PX, z * PX); if (kids.length) g.add(...kids); return g; };
const swing = (m, obj, o = {}) => { m.secondary.push({ kind: 'swing', obj, base: [obj.rotation.x, obj.rotation.y, obj.rotation.z], k: 60, c: 7, drag: .5, wag: 0, r: [0, 0, 0], v: [0, 0, 0], ...o }); return obj; };
/** a hanging chain of pixel boxes that bends (capes, scarves, long tails of cloth) */
function chain(m, parent, n, make, o) { let p = parent; for (let i = 0; i < n; i++) { const s = make(i); p.add(swing(m, s, typeof o === 'function' ? o(i) : o)); p = s; } return p; }

export { pbox, tbox, vox, group, swing, chain, lambert };
export function buildParts(m, app, opts) {
  turn = 0; const A = m.attach, S = m.dims.size, style = HAIR[opts.hair[app.hair].id], H = app.hairColor, outfit = opts.outfits[app.outfit].id, os = OUTFIT_STYLE[outfit] || {}, male = opts.genders[app.gender].id === 'male';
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
  if (id === 'cat' || id === 'fox') for (const s of [-1, 1]) {   // a pointed ear with a pink inside, two pixels thick at the foot
    const fox = id === 'fox', g = group(s * 2.9, 8.1, .2), pal = { h: fur, i: [pink, fur], t: fox ? 0x3e3546 : fur, w: [0xfff3e0, fur] };
    g.add(vox(fox ? ['..t..', '.ttt.', '.hih.', 'hhihh', 'hwiwh'] : ['..h.', '.hh.', 'hihh', 'hiih'], 1, pal, 0, 0, 0, { up: true, flip: s < 0 }), pbox(fox ? 4 : 3, 1.6, 1, dk(fur, .12), 0, .9, -.8)); g.rotation.set(-.1, -s * .22, -s * .16); A.head.add(g);
  }
  if (id === 'bunny') for (const s of [-1, 1]) { const g = group(s * 2, 8, -.6); g.rotation.set(-.18, 0, -s * .14); g.add(tbox(2, 8, 1, (f, x, y) => f === 'front' && y > 1 && y < 7 && (s > 0 ? x === 0 : x === 1) ? pink : fur, 0, 8, 0)); A.head.add(swing(m, g, { drag: .35, k: 40 })); }
  if (id === 'elf') for (const s of [-1, 1]) { const g = group(s * 4.3, 4.6, .4); g.rotation.set(-.25, -s * .5, -s * .35); g.add(pbox(2, 2, 1, skin, s, 0, 0), pbox(1, 1, 1, skin, s * 2.5, .5, 0), pbox(1, 1, .9, pink, s * 1.1, 0, .1)); A.head.add(g); }
}

function tails(m, A, S, id, fur, app) {
  if (id === 'none') return; const DT = mix(app.outfitAccent, 0x3a1430, .35);   // the demon's
  const T = { fox: { seg: [[2, 3], [3, 3], [4, 3], [3, 3]], start: 1.05, curl: .22, k: 30, wag: .12, col: i => i === 3 ? 0xfff3e0 : fur }, cat: { seg: [[1, 3], [1, 3], [1, 3], [1, 3], [1, 2]], start: 1.3, curl: .36, k: 45, wag: .2, col: () => fur }, demon: { seg: [[1.6, 3], [1.3, 3], [1.1, 3], [1, 3], [.9, 3], [.8, 2]], start: .75, curl: .4, k: 44, wag: .13, col: () => DT } }[id];
  const root = group(0, -S * .12 + 1, -2.2); root.rotation.x = T.start; A.hips.add(root);
  const from = m.secondary.length, end = chain(m, root, T.seg.length, i => { const [w, l] = T.seg[i], c = T.col(i), b = tbox(w, l, w, (f, x, y) => f === 'side' ? dk(c, .12) : c, 0, i ? -T.seg[i - 1][1] : 0, 0); b.rotation.x = i ? T.curl : 0; return b; }, i => ({ drag: .4, k: T.k, c: 5, wag: T.wag, phase: i * .7 })); m.tail = m.secondary.slice(from);
  if (id === 'demon') end.add(vox(['..c..', '.ccc.', 'cclcc', 'cclcc', 'ccccc', '.ccc.', '..c..'], 1, { c: lt(DT, .12), l: lt(DT, .32) }, 0, -1.4, 0));   // a spade at its end
}

function headwear(m, A, hw, app) {
  const C = app.outfitColor, B = app.outfitAccent, h = A.head, HC = lambert(C), AC = lambert(B);
  if (hw === 'witch') {
    h.add(pbox(13, 1, 13, HC, 0, 8.4, 0), pbox(8, 1, 8, AC, 0, 9.4, 0)); let p = group(0, 9.8, 0); h.add(p);
    for (const [w, k, back] of [[7, 3, 0], [5, 3, -.25], [3, 3, -.4], [2, 2, -.5]]) { const s = pbox(w, k, w, HC); s.geometry.translate(0, k / 2 * PX, 0); p.add(s); const n = group(0, k, 0); n.rotation.x = back; p.add(n); p = n; } p.add(pbox(1.4, 1.4, 1.4, GOLD, 0, .4, 0));
  }
  if (hw === 'flowers') { const cols = [0xff8fb8, 0xffffff, 0xf9c22b, 0xa884f3]; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, leaf = i % 3 === 2, f = group(Math.sin(a) * 4.8, 7.6, Math.cos(a) * 4.8); f.rotation.y = a; f.add(leaf ? pbox(2, 1, 1, 0x1ebc73) : pbox(2, 2, 1, cols[(i * 3 >> 1) % 4])); if (!leaf) f.add(pbox(1, 1, .4, GOLD, 0, 0, .6)); h.add(f); } }
  if (hw === 'maid') {   // a dark band over the head, a pleated white frill standing on it, ribbons at the sides
    h.add(pbox(9.6, .8, 1.6, 0x3e3546, 0, 8.9, .8)); for (const s of [-1, 1]) h.add(pbox(.7, 4, 1.6, 0x3e3546, s * 4.75, 7.2, .8), vox(['aa', 'aa', '.a'], .8, { a: WHITE }, s * 5.3, 6.6, .8, { flip: s < 0 }));
    h.add(vox(['.w.w.w.w.', 'wwwwwwwww', 'wlwlwlwlw'], 1, { w: WHITE, l: 0xcfd8ee }, 0, 9.2, 1, { up: true }), vox(['wlwlwlwlw'], .8, { w: 0xe9eef9, l: 0xbcc7e2 }, 0, 9.2, 0, { up: true }));
  }
  if (hw === 'ribbon') { const g = group(2.7, 8.6, .6); g.rotation.set(-.1, .25, -.32); g.add(vox(['bb...bb', 'bbbkbbb', 'bdbkbdb', 'bbbkbbb', 'bb...bb'], 1.4, { b: B, d: dk(B, .22), k: dk(B, .35) }, 0, 0, 0, { up: true }), pbox(1.6, 3, 2, lt(B, .18), 0, 2.5, 0)); h.add(g); }
  if (hw === 'beret') { h.add(pbox(9.7, 1.3, 9.7, AC, 0, 8.2, 0)); const g = group(.9, 8.8, -.3); g.rotation.set(-.05, 0, -.13); g.add(pbox(11, 1.8, 11, HC, 0, 1.2, 0), pbox(9.4, 1, 9.4, lambert(lt(C, .08)), 0, 2.4, 0), pbox(1, 1.4, 1, dk(C, .2), 0, 3.4, 0)); h.add(g); }   // a band, a soft plate leaning over one ear, its little stalk
  if (hw === 'circlet') { for (const z of [4.7, -4.7]) h.add(pbox(9.8, 1, .5, GOLD, 0, 6.5, z)); for (const s of [-1, 1]) h.add(pbox(.5, 1, 9.8, GOLD, s * 4.7, 6.5, 0)); h.add(pbox(2, 2, 1, 0x4d9be6, 0, 6.5, 4.8)); }
  if (hw === 'hood') { hood(h, C, B); A.body.add(pbox(10, 1.6, 6, HC, 0, .5, 0), pbox(11, 1.2, 6.8, dk(C, .12), 0, -.95, 0), pbox(2, 1.6, .8, GOLD, 0, -1.2, 3.5)); }
  if (hw === 'crown') {   // four walls with points and gems around a velvet cushion
    const G = { g: GOLD, l: 0xfff09a, o: 0xd98a1c, r: [0xe83b3b, GOLD], b: [0x4d9be6, GOLD] }; h.add(pbox(8.6, 2.6, 8.6, 0xa8243f, 0, 9, 0));
    for (const s of [-1, 1]) h.add(vox(['g...gg...g', 'gg.gllg.gg', 'glggrrgglg', 'oooooooooo'], .9, G, 0, 7.5, s * 4.75, { up: true }));
    for (const s of [-1, 1]) { const w = vox(['...gg...', 'g.gllg.g', 'ggbggbgg', 'oooooooo'], .9, G, s * 4.75, 7.5, 0, { up: true }); w.rotation.y = s * Math.PI / 2; h.add(w); }
  }
  if (hw === 'horns') for (const s of [-1, 1]) { const g = group(s * 3.6, 7.6, 1); g.rotation.z = -s * .75; g.add(pbox(2, 2, 2, 0x45293f, 0, 1, 0)); const n = group(0, 2, 0); n.rotation.z = s * .55; n.add(pbox(1.6, 2, 1.6, 0x6b3e52, 0, 1, 0)); const t = group(0, 2, 0); t.rotation.z = s * .6; t.add(pbox(1, 2, 1, 0xe0b8a0, 0, 1, 0)); n.add(t); g.add(n); h.add(g); }
  if (hw === 'temptress') for (const s of [-1, 1]) {   // horns that sweep back over the head and turn up at the tips, ringed at the root
    const g = group(s * 3.1, 7.7, 2.2); g.rotation.set(-.5, 0, -s * .42); let p = g; [[2.2, 2, 0, 0x2e222f], [1.9, 2, -.42, 0x45293f], [1.6, 2, -.5, 0x7a3045], [1.2, 2, .12, 0xa8455a], [.8, 1.8, .62, 0xf0b8a8]].forEach(([w, l, r, k], i) => { const n = group(0, i ? 2 : 0, 0); n.rotation.set(r, 0, i === 3 ? -s * .22 : i ? s * .07 : 0); n.add(pbox(w, l + .5, w, k, 0, l / 2, 0)); if (i && i < 3) n.add(pbox(w + .35, .5, w + .35, dk(k, .25), 0, .25, 0)); p.add(n); p = n; }); h.add(g);
  }
  if (hw === 'tricorn') {   // the brim is turned up all round: two sides meet in a point at the front
    h.add(pbox(9.2, 3.4, 9.2, HC, 0, 9.8, 0), pbox(8, .8, 8, lt(C, .1), 0, 11.8, 0), pbox(12.4, .9, 11.6, dk(C, .12), 0, 8.5, 0));
    for (const [r, x, z, w, k] of [[.5, 3.3, 6, 7.6, 3.4], [-.5, -3.3, 6, 7.6, 3.4], [Math.PI / 2 - .06, 6.5, -.8, 10.4, 2.7], [-Math.PI / 2 + .06, -6.5, -.8, 10.4, 2.7], [Math.PI, 0, -6.1, 13, 4.3]]) { const b = group(x, 8.4, z, pbox(w, k, .9, HC, 0, k / 2, 0), pbox(w + .6, .8, 1.3, AC, 0, k, 0)); b.rotation.set(0, r, 0); h.add(b); }
    h.add(vox(['www', 'kwk', '.w.'], .6, { w: WHITE, k: 0x2e222f }, 0, 11.6, 8.6));
  }
  if (hw === 'tophat') { h.add(pbox(12, 1, 12, HC, 0, 8.6, 0), pbox(8.4, 7, 8.4, HC, 0, 12.4, 0), pbox(9, 2, 9, AC, 0, 10, 0), pbox(8.8, 1, 8.8, lt(C, .18), 0, 15.8, 0)); for (const s of [-1, 1]) { h.add(pbox(3, 3, 1, 0xe6904e, s * 1.9, 10.4, 4.9), pbox(2, 2, .6, 0x8ff8e2, s * 1.9, 10.4, 5.45)); } h.add(pbox(1, 1, .8, 0xe6904e, 0, 10.4, 4.9)); }   // cylinder with brass goggles
  if (hw === 'kabuto') { h.add(pbox(9.8, 4, 9.8, HC, 0, 8, 0), pbox(8, 1.4, 8, HC, 0, 10.4, 0), pbox(9.4, 1, 2, AC, 0, 6.4, 5.4)); for (const s of [-1, 1]) { const c = group(s * 1.2, 8.4, 5.2); c.rotation.z = -s * .55; c.add(pbox(1, 5, .8, GOLD, 0, 2.5, 0)); h.add(c); h.add(tbox(1, 6, 8, (f, x, y) => y % 2 ? dk(C, .25) : C, s * 5.4, 7, -1)); } h.add(tbox(11, 6, 1, (f, x, y) => y % 2 ? dk(C, .25) : C, 0, 7, -5.4), pbox(2, 2, 1.2, 0xe83b3b, 0, 8.2, 5.3)); }
  if (hw === 'mask') { h.add(tbox(9.3, 3, 9.3, (f, x, y, w) => f === 'top' ? dk(C, .3) : y === 0 ? lt(C, .16) : (x + y) % 4 === 0 ? dk(C, .1) : C, 0, 2.8, 0)); h.add(pbox(9.5, 1.5, 9.5, HC, 0, 6.7, 0), pbox(4.4, 1.7, .6, 0x9babb2, 0, 6.7, 4.9), pbox(1.6, .7, .7, 0x4a5462, 0, 6.7, 5), pbox(2, 2, 1.2, dk(B, .1), 0, 6.6, -5)); for (const s of [-1, 1]) { const t = tbox(1.4, 7, .8, (f, x, y) => y > 5 ? lt(B, .25) : B, s * .9, 6.8, -5.4); t.rotation.set(.5, 0, s * .24); h.add(swing(m, t, { drag: .8, wag: .12, cloth: .5 })); } }   // the eyes stay free between cloth and forehead plate
  if (hw === 'veil') {   // a white cloth in folds, held by a band with a jewel; it falls over the back
    const V = 0xf7f3ff, F = (f, x, y, w, hh) => f !== 'top' && y === hh - 1 ? B : f !== 'top' && x % 3 === 2 ? 0xdcd6ee : V; h.add(pbox(9.9, 1.2, 9.9, V, 0, 8.6, 0), pbox(8, .8, 8, V, 0, 9.5, -.3));
    for (const s of [-1, 1]) { const p = tbox(.8, 9, 7, F, s * 5, 8.8, -1.6); p.rotation.set(.06, 0, s * .07); h.add(p); } h.add(swing(m, tbox(10.6, 14, .8, F, 0, 8.9, -5.3), { drag: .3, cloth: .25 })); h.add(pbox(10.3, 1.1, 10.3, B, 0, 7.6, 0), pbox(2, 2, .9, GOLD, 0, 7.6, 5.2), pbox(1, 1, .8, 0x4d9be6, 0, 7.6, 5.6));
  }
  if (hw === 'bunnyband') { h.add(pbox(9.6, 1, 1.4, HC, 0, 8.5, 0)); for (const s of [-1, 1]) { const g = group(s * 2, 8.6, 0); g.rotation.z = -s * .12; g.add(tbox(2, 5, 1, (f, x) => f === 'front' && (s > 0 ? x === 0 : x === 1) ? 0xff9ec0 : C, 0, 5, 0)); const t = group(0, 5, 0); t.rotation.x = s > 0 ? .7 : 0; t.add(tbox(2, 3, 1, () => C, 0, 3, 0)); g.add(t); h.add(swing(m, g, { drag: .3, k: 45 })); } }
  if (hw === 'bowler') { const g = group(0, 7.7, -.2); g.rotation.set(-.08, 0, .07); g.add(pbox(11, .9, 12, HC, 0, .2, 0), pbox(9.8, 1.2, 9.8, AC, 0, 1.2, 0), pbox(9.5, 1.5, 9.5, HC, 0, 2.5, 0), pbox(8, 1, 8, HC, 0, 3.7, 0), pbox(5.4, .7, 5.4, lambert(lt(C, .08)), 0, 4.5, 0)); for (const s of [-1, 1]) g.add(pbox(.9, 1, 9, HC, s * 5.7, .8, 0)); h.add(g); }   // a round hat, its brim rolled up at the sides
  // tribal hats (goblins love them)
  if (hw === 'feathers') { for (const z of [4.7, -4.7]) h.add(tbox(10, 2, 1, (f, x) => x % 3 === 1 ? B : C, 0, 8, z)); for (const s of [-1, 1]) h.add(tbox(1, 2, 9, (f, x) => x % 3 === 1 ? B : C, s * 4.7, 8, 0)); [[-3, 5, .5, 0xe83b3b], [-1.2, 7, .2, 0xf9c22b], [1.2, 7, -.2, 0x30e1b9], [3, 5, -.5, 0xe83b3b]].forEach(([x, l, r, k]) => { const g = group(x, 7.4, -4.6); g.rotation.set(-.2, 0, r); g.add(tbox(2, l, 1, (f, i, y) => y === 0 ? null : y < 3 ? 0x2e222f : i ? k : dk(k, .15), 0, l, 0)); h.add(swing(m, g, { drag: .35, k: 60 })); }); }
  if (hw === 'skull') { h.add(tbox(9.6, 4, 9.6, (f, x, y, w) => f === 'front' && y > 1 && (x === 1 || x === 2 || x === w - 2 || x === w - 3) ? 0x2e222f : y === 3 && f === 'front' && x % 2 ? null : f === 'top' ? 0xfdf6e6 : 0xf3e6cc, 0, 10.4, .1)); for (const s of [-1, 1]) { const g = group(s * 4.6, 8.8, .5); g.rotation.z = -s * 1.1; g.add(pbox(2, 2.4, 2, 0xe0c8a0, 0, 1.2, 0)); const n = group(0, 2.4, 0); n.rotation.z = s * .8; n.add(pbox(1.4, 3, 1.4, 0xfdf6e6, 0, 1.4, 0)); g.add(n); h.add(g); } }
  if (hw === 'fur') { h.add(tbox(10, 4, 10, (f, x, y) => f === 'top' ? C : y === 3 && x % 2 ? null : (x + y) % 3 === 0 ? dk(C, .16) : C, 0, 10.4, 0)); h.add(pbox(8, 1.4, 8, lt(C, .12), 0, 11, 0)); for (const s of [-1, 1]) h.add(tbox(1, 5, 4, (f, x, y) => y === 4 && x % 2 ? null : B, s * 5, 7.4, .4)); const t = tbox(2, 6, 2, (f, x, y) => y % 3 === 2 ? 0x2e222f : B, 2, 10.6, -5.4); t.rotation.x = .3; h.add(swing(m, t, { drag: .7 })); }
  if (hw === 'leaf') { const G = 0x3fae5a; const g = group(0, 8.6, 0); g.rotation.set(-.1, .5, .08); g.add(tbox(10, 1, 13, (f, x, y, w) => f === 'top' ? (x === 4 || x === 5 ? 0x91db69 : (y + Math.abs(x - 4)) % 4 === 0 ? 0x239063 : x === 0 || x === w - 1 ? (y % 3 ? G : null) : G) : G, 0, .6, 1)); g.add(pbox(1, 3, 1, 0x91db69, 0, 1.4, -4.6)); h.add(g); }
  if (hw === 'bone') { for (const s of [-1, 1]) { h.add(pbox(1.6, 1.6, 1.6, 0xfdf6e6, s * 5.6, 9.4, -.4), pbox(1.4, 1.4, 1.4, 0xf3e6cc, s * 5.4, 10.3, .2)); } h.add(pbox(10.4, 1.2, 1.2, 0xfdf6e6, 0, 9.6, 0)); h.add(pbox(3, 3.4, 3, app.hair === undefined ? C : app.hairColor, 0, 9.6, 0)); }
  if (hw === 'goggles') { h.add(pbox(9.6, 1, 9.6, 0x7a3045, 0, 6.5, 0)); for (const s of [-1, 1]) h.add(pbox(3, 3, 1, 0xe6904e, s * 2, 6.6, 4.9), pbox(2, 2, .6, 0x8ff8e2, s * 2, 6.6, 5.45)); }
}
/** a hood: a soft shell that narrows to a tip hanging at the back, with a hem around the face */
function hood(h, C, B, t = 1) {
  const F = (f, x, y, w, hh) => f !== 'top' && y === hh - 1 ? dk(C, .22) : f !== 'top' && x % 4 === 3 ? dk(C, .09) : C;
  h.add(pbox(9.4, 1, 9.4, lt(C, .06), 0, 10.2, -.6), tbox(11, 1.2, 9.8, F, 0, 9.9, -.5), tbox(10.6, 9.6, 1, F, 0, 8.9, -5.3), pbox(7, 5, 1.2, dk(C, .06), 0, 6.4, -6.2)); for (const s of [-1, 1]) h.add(tbox(t, 9.4, 10, F, s * 5.05, 8.8, -.4));
  const tip = group(0, 8.6, -6.2); tip.rotation.x = .55; tip.add(pbox(5, 3, 2.4, dk(C, .06), 0, -.8, -.4), pbox(3, 3, 1.8, dk(C, .12), 0, -3, -.3)); h.add(tip);
  h.add(pbox(11.6, 1.2, 1.2, B, 0, 9, 4.9)); for (const s of [-1, 1]) h.add(pbox(1.2, 8.4, 1.2, B, s * 5.2, 4.2, 4.9));
}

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
  if (os.sleeves) for (const k of ['armL', 'armR']) m.P[k].lower.add(swing(m, tbox(armW + 1, Math.round(m.dims.segPx) + 1, 6, (f, x, y, w, h) => f === 'top' ? dk(a, .3) : y === h - 1 ? b : x === 0 && f === 'side' ? dk(a, .1) : a, 0, .4, -.6), { drag: .35, k: 55 }));
  if (os.cape) {
    const c = pick(os.cape), n = 3, total = Math.round(S * (os.capeLen || 1.5)), seg = Math.max(3, Math.round(total / n));
    const root = group(0, .2, -2.8); root.rotation.x = .07; A.body.add(root);
    chain(m, root, n, i => { const w = 9 + i; return tbox(w, seg, 1, (f, x, y, fw, h) => f === 'top' ? c : i === n - 1 && y === h - 1 ? GOLD : f === 'front' ? dk(c, .3) : x % 4 === 3 ? dk(c, .16) : c, 0, i ? -seg + .02 : 0, 0); }, i => ({ drag: .55, k: 34, c: 6.5, wag: 0, cloth: .5 + i * .25, phase: i * .9 }));
    A.body.add(pbox(9.2, 1.1, 5.4, c, 0, .52, 0)); for (const s of [-1, 1]) A.body.add(pbox(1.4, 1.4, .9, GOLD, s * 3, -.4, 2.75));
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
  if (os.tails) for (const s of [-1, 1]) { const c = a, L = Math.round(S * (id === 'bunny' ? .5 : .75)), t = tbox(4, L, 1, (f, x, y, w, h) => f !== 'top' && y === h - 1 ? (id === 'bunny' ? dk(c, .2) : b) : x === (s > 0 ? 0 : w - 1) && f !== 'side' ? lt(c, .12) : c, s * 2.2, 1, -2.7); t.rotation.set(.1, 0, s * .04); A.hips.add(swing(m, t, { drag: .4, k: 50, cloth: .3 })); }
  if (os.puff) { A.hips.add(pbox(3, 3, 2, os.puff, 0, 1.4, -3.8), pbox(2, 2, 1, os.puff, 0, 1.4, -5)); }
  if (os.scarf) { A.body.add(pbox(9, 2, 5.6, b, 0, .5, 0), pbox(9.2, 1, 5.8, dk(b, .15), 0, -.3, 0)); for (const s of [-1, 1]) { const r = group(s * 1.6, .4, -3); r.rotation.set(.5, 0, s * .1); A.body.add(r); chain(m, r, 4, i => tbox(2, 4, 1, (f, x, y) => i === 3 && y === 3 ? lt(b, .5) : f === 'side' ? dk(b, .2) : b, 0, i ? -4 : 0, 0), i => ({ drag: .8, k: 26, c: 5, cloth: .9, phase: i * .8 + s })); } }
  if (os.stole) for (const s of [-1, 1]) A.body.add(tbox(2, Math.round(S * 1.35), 1, (f, x, y, w, h) => y === h - 1 ? b : (y === h - 4 || y === h - 5 && x === 0) && f !== 'top' ? b : 0x8fd3ff, s * 2.6, .4, 2.8));
  if (os.obi) { const g = group(0, -S * .62 + 1, -3.2); g.add(pbox(3, 4, 2, b), pbox(2, 3, 2.2, GOLD)); for (const s of [-1, 1]) { const w = pbox(4, 4, 1.4, lt(b, .12), s * 3, .6, 0); w.rotation.z = s * .22; g.add(w); g.add(tbox(2, 6, 1, () => b, s * 1.6, -1.6, -.2)); } A.body.add(g); }
  if (os.bowBack) { const g = group(0, -S * .62, -2.9); for (const s of [-1, 1]) { const w = pbox(4, 3, 1.2, b, s * 2.4, 0, 0); w.rotation.z = s * .25; g.add(w); } g.add(pbox(2, 2, 1.6, GOLD)); A.body.add(g); }
  if (os.satchel) A.hips.add(group(4.6, .4, -.4, pbox(2, 4, 4, b), pbox(2.4, 1.6, 4.4, lt(b, .25), 0, 1.3, 0), pbox(.6, 1, 1, GOLD, 1.2, .4, 0)));
  if (os.gear) { const g = group(-3, -2.6, 2.7); for (let i = 0; i < 4; i++) { const t = pbox(4, 1, .6, b); t.rotation.z = i * Math.PI / 4; g.add(t); } g.add(pbox(1.4, 1.4, .9, 0x9e4539)); A.body.add(g); }
  if (os.wings === 'fold') foldWings(m, A, S, a, b); else if (os.wings) batWings(m, A, S, a, b);
  if (os.belts) {   // on the hips, never straight; a buckle of cloth's colour
    const buckle = lt(b, .3), belt = (tilt, c, x, k = 1) => { const g = group(0, .3, 0, pbox(10 * k, .9, 5.7 * k, c), pbox(1.5, 1.5, .7, buckle, x, 0, 3 * k)); g.rotation.z = tilt; A.hips.add(g); }, flap = (L, w) => A.hips.add(swing(m, tbox(1, L, w, (f, x, y) => f === 'top' ? dk(a, .3) : y === L - 1 ? b : a, 4.9, .2, -.2), { drag: .3, k: 46, c: 6, cloth: .4 }));
    if (os.belts === 2) { belt(.06, b, -3); belt(-.07, dk(a, .1), 2.6, 1.02); A.hips.add(pbox(1.4, 2.6, 2.6, a, 5.2, -1.3, .2), pbox(1.6, .6, 2.8, b, 5.2, -.3, .2)); } else { belt(.08, b, 0); flap(7, 4); }
  }
  if (os.kigu) {   // animal onesie: a hood with round ears and sleepy eyes, spines down the back, a stubby tail
    if (hw === 'none') { hood(A.head, a, b); for (const s of [-1, 1]) A.head.add(pbox(3, 3, 1.6, a, s * 3.6, 11, .6), pbox(1.6, 1.6, .4, b, s * 3.6, 10.8, 1.5), pbox(1.4, 1.4, .5, 0x2e222f, s * 2.4, 9.4, 5.3), pbox(.6, .6, .6, WHITE, s * 2.4 + .3, 9.8, 5.4)); for (const [y, z] of [[10.8, -3], [7, -6.3]]) A.head.add(pbox(1.2, 2, 2, b, 0, y, z)); }
    A.body.add(pbox(1.2, 2, 1.6, b, 0, -2, -2.9), pbox(1.2, 2, 1.6, b, 0, -5.4, -2.9)); const t = tbox(3, 5, 3, (f, x, y) => y === 4 ? b : a, 0, .6, -2.4); t.rotation.x = 1; A.hips.add(swing(m, t, { drag: .4, wag: .16, k: 40 }));
  }
}

/** Bat wings with an elbow: m.wings = [{ s, arm, hand }], both hinges turn about y (arm: + = back, hand: + = folded in). They swing by themselves (base = how they are held; whoever acts with them
 *  moves the base: vanilla/succubi/client.js) */
export function batWings(m, A, S, a, b, k = 1) {
  const bone = dk(a, .05), skin = mix(b, a, .28), web = mix(b, a, .5), pal = { b: bone, m: skin, f: bone, w: web, c: 0xf3e6cc }, last = () => m.secondary[m.secondary.length - 1]; m.wings = [];
  for (const s of [-1, 1]) {
    const arm = group(s * 1.3, -S * .17, -2.5), hand = group(s * 6.6, 3.1, 0), flip = { flip: s < 0 };
    arm.add(vox(['.....bb', '...bbbb', '.bbbmmm', 'bbmmmmm', 'bmmmwmm', 'bmmwmmm', '.mmwmmm', '.mwmmmm', '..wmmmm', '...m.mm'], .7, pal, s * 3.4, 4.4, 0, flip));
    hand.add(vox(['c.........', 'bb........', 'bmbb......', 'fmmmbb....', 'fmmfmmbb..', 'fmmfmmmmb.', 'fmmmfmmmfb', 'fmmmfmmmmf', '.mmmfwmmmf', '.wmmmfwm.f', '.w.mmf.w.f', '...w.f...f', '.....f....'], .6, pal, s * 4.6, 2, 0, flip)); arm.add(hand);
    arm.rotation.set(0, s * .5, -s * .06); hand.rotation.set(0, s * .62, -s * .12); arm.scale.setScalar(k); A.body.add(swing(m, arm, { drag: .22, k: 44, c: 7, wag: .1 * s })); const w = { s, arm: last() }; swing(m, hand, { drag: .3, k: 38, c: 6, wag: .16 * s, phase: .8 }); w.hand = last(); m.wings.push(w);
  }
  m.extra = p => limbs(m, p); return m.wings;
}
/** Bat wings that open like a fan and hang down when they are closed. The skin and its four fingers are drawn anew on the grid of pixels for each of FOLDS + 1 steps (w.frames, one is seen),
 *  so the edge is made of steps in every position and nothing is ever turned out of the grid. fold: 0 open, the tips up .. 1 closed */
const FOLDS = 8;
function wingRows(fold) {   // x 0..17 away from the back, y down; the elbow is at (6, 6)
  const W = 18, H = 26, G = [...Array(H)].map(() => Array(W).fill('.')), E = [6, 6], END = [0, 13], set = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) G[y][x] = c; }, line = (a, b, c) => { const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * 2) || 1; for (let i = 0; i <= n; i++) set(fmix(a[0], b[0], i / n), fmix(a[1], b[1], i / n), c); };
  const tips = [[1.98, .95, 8.2, 9.8], [1.42, .62, 8, 11], [.92, .3, 7.4, 10.5], [.34, .02, 7, 9.5]].map(([o, c, l0, l1]) => { const a = fmix(o, c, fold), l = fmix(l0, l1, fold); return [E[0] + Math.sin(a) * l, E[1] + Math.cos(a) * l]; }), dip = fmix(.2, .12, fold), P = [[0, 8], E];
  tips.forEach((t, i) => { P.push(t); const q = tips[i + 1] || END; for (let k = 1; k < 8; k++) { const u = k / 8, d = dip * Math.sin(Math.PI * u); P.push([fmix(fmix(t[0], q[0], u), E[0], d), fmix(fmix(t[1], q[1], u), E[1], d)]); } }); P.push(END);   // between two fingers the skin hangs in a bow
  const inside = (x, y) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside(x + .01, y + .01)) G[y][x] = 'm'; for (const t of tips) line(E, t, 'b'); line([0, 8], E, 'b'); line([0, 9], E, 'b'); set(6, 5, 'c'); set(6, 4, 'c');
  const cut = rows => { while (rows.length > 1 && !/[^.]/.test(rows[rows.length - 1])) rows.pop(); return rows; }; return [cut(G.map(r => r.slice(0, 7).join(''))), cut(G.map(r => r.slice(7).join('')))];
}
function foldWings(m, A, S, a, b) {
  const pal = { b: dk(a, .05), m: mix(b, a, .28), c: 0xf3e6cc }, last = () => m.secondary[m.secondary.length - 1], art = [...Array(FOLDS + 1)].map((_, i) => wingRows(i / FOLDS)); m.wings = [];
  for (const s of [-1, 1]) {
    const arm = group(s * 1.3, -S * .17, -2.5), hand = group(s * 6.6, 3.1, 0), flip = { flip: s < 0 }, frames = art.map(([p, q]) => { const u = vox(p, .7, pal, s * 3.4, 9, 0, flip), v = vox(q, .6, pal, s * 5.8, 5.9, 0, flip); arm.add(u); hand.add(v); u.visible = v.visible = false; return [u, v]; }); arm.add(hand);
    arm.rotation.set(0, s * .5, 0); hand.rotation.set(0, s * .6, 0); A.body.add(swing(m, arm, { drag: .22, k: 44, c: 7, wag: .1 * s })); const w = { s, arm: last(), frames, fold: 1 }; swing(m, hand, { drag: .3, k: 38, c: 6, wag: .16 * s, phase: .8 }); w.hand = last(); for (const o of frames[FOLDS]) o.visible = true; m.wings.push(w);
  }
  m.extra = p => limbs(m, p); return m.wings;
}
/** wings and tail as the pose has them (Pen.wings, coil, lash). Who jumps or falls opens them, whatever clip that is */
function limbs(m, p) {
  const go = clamp(p.wing + (m.dead ? 0 : (m.air || 0) * .8) * (1 - p.wrap), -1, 1), tk = m.tk ?? 9, beat = p.wingUp + (tk < .5 && m.air > .1 ? .6 * Math.cos(tk * 11) * (1 - tk * 2) : 0), to = (rest, open, shut, round) => fmix(go > 0 ? fmix(rest, open, go) : fmix(rest, shut, -go), round, p.wrap);
  for (const w of m.wings) if (w.frames) {   // the fan: how far it is open is a drawing, the hinges only turn it round her
    const s = w.s, B = w.arm.base, H = w.hand.base, f = Math.round(clamp(to(.94 - Math.max(0, beat) * .25, .06 - beat * .3, 1, .5), 0, 1) * FOLDS); B[1] = s * to(.5, -.02, 1.1, -1.02); B[2] = s * (to(0, .06, -.12, 0) + beat * .4); H[1] = s * to(.6, .02, .4, -1.35); H[2] = s * beat * .2;
    const at = Math.round(w.fold * FOLDS); if (f !== at) { for (const o of w.frames[at]) o.visible = false; for (const o of w.frames[f]) o.visible = true; w.fold = f / FOLDS; }
  } else { const s = w.s, B = w.arm.base, H = w.hand.base; B[1] = s * to(.5, -.06, 1.2, -1.02); B[2] = s * (to(-.06, .2, -.34, -.04) + beat * .8); H[1] = s * to(.62, -.1, .3, -1.35); H[2] = s * (to(-.12, .06, -.4, -.12) + beat * .55); }
  if (m.tail) m.tail.forEach((o, i) => { const b = o.b0 || (o.b0 = [...o.base]), L = Math.min(1, Math.abs(p.lash)), k = p.coil; o.base[0] = fmix(fmix(b[0], i ? 0 : -1.35, L), i ? .12 : -1.1, k); o.base[1] = p.lash * (i ? .2 : .7) + k * (i ? .95 : 1.1); });
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), fmix = (a, b, k) => a + (b - a) * k;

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
  const e = .02, rect = (x, y, w, hh) => [(x + e) / T, (x + w - e) / T, 1 - (y + e) / T, 1 - (y + hh - e) / T];   // e: not a hair of the pixels beside it
  const front = rect(cx, y0 + top, 4, h), edgeL = rect(cx, y0 + top, 1, h), edgeR = rect(cx + 3, y0 + top, 1, h), topR = rect(cx, y0 + top, 4, 1), botR = rect(cx, y0 + top + h - 1, 4, 1);
  const faces = [edgeR, edgeL, topR, botR, front, front];   // +x, -x, +y, -y, +z, -z
  faces.forEach(([u0, u1, v0, v1], f) => { const i = f * 4; uv.setXY(i, u0, v0); uv.setXY(i + 1, u1, v0); uv.setXY(i + 2, u0, v1); uv.setXY(i + 3, u1, v1); });
  uv.needsUpdate = true;
}
