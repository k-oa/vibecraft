// Extra 3D parts of a character, built from its appearance: hair volume (ponytail, twin tails, long hair...), ears,
// tails, headwear, skirts, kimono sleeves and the chest (breasts, for female characters, after Wildfire's Female
// Gender mod: size, separation, height, lift, physics). Everything hangs on the model's attach points
// (client/render/models/character.js), so it follows every animation.
// Parts that move by themselves register in model.secondary (secondary.js runs them):
//   {kind: 'swing', obj, base: [x, y, z], k, c, drag, wag}   hair / tails / skirts: spring towards base, pushed by motion
//   {kind: 'bust', obj, ...}                                  breasts: vertical bounce spring
import { THREE } from '../../../client/lib/three.js';
import { PX, faceRect } from '../../../client/render/models/character.js';
import { HAIR, OUTFIT_STYLE, hex, shade, mix } from './paint.js';

const lambert = (c, extra = {}) => new THREE.MeshLambertMaterial({ color: c, ...extra });
/** box of w x h x d px; origin at its top centre when hang, else its centre; placed at (x, y, z) px */
function pbox(w, h, d, material, x = 0, y = 0, z = 0, hang = false) {
  const g = new THREE.BoxGeometry(w * PX, h * PX, d * PX); if (hang) g.translate(0, -h * PX / 2, 0);
  const m = new THREE.Mesh(g, material); m.position.set(x * PX, y * PX, z * PX); return m;
}
const group = (x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x * PX, y * PX, z * PX); return g; };
/** a small canvas texture: strands for hair, pleats + trim for cloth */
function stripes(base, { trim = null, trimRows = 1, accentTips = null, w = 8, h = 16, pleat = .88 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  for (let x = 0; x < w; x++) { g.fillStyle = hex(x % 2 ? base : shade(base, pleat)); g.fillRect(x, 0, 1, h); }
  for (let i = 0; i < w * h / 6; i++) { const x = (i * 7) % w, y = (i * 13) % h; g.fillStyle = hex(shade(base, (i % 3) ? .9 : 1.08)); g.fillRect(x, y, 1, 1); }
  if (accentTips !== null) { g.fillStyle = hex(accentTips); g.fillRect(0, h - 3, w, 3); }
  if (trim !== null) { g.fillStyle = hex(trim); g.fillRect(0, h - trimRows, w, trimRows); }
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t;
}
const swing = (m, obj, o = {}) => { m.secondary.push({ kind: 'swing', obj, base: [obj.rotation.x, obj.rotation.y, obj.rotation.z], k: 60, c: 7, drag: .5, wag: 0, r: [0, 0, 0], v: [0, 0, 0], ...o }); return obj; };

export function buildParts(m, app, opts) {
  const A = m.attach, S = m.dims.size, hairId = opts.hair[app.hair].id, style = HAIR[hairId], H = app.hairColor;
  const accent = opts.hairAccents[app.hairAccent].id;
  const hairMat = new THREE.MeshLambertMaterial({ map: stripes(H, { accentTips: accent === 'tips' ? app.accentColor : null }) });
  const solidHair = lambert(H), dark = lambert(shade(H, .7)), skin = lambert(app.skin), pink = lambert(mix(app.skin, 0xff8fa8, .55));
  // ---- hair volume
  if (style) {
    if (style.backPanel) A.head.add(swing(m, pbox(8.8, Math.round(S * style.backPanel) + 2, 1.4, hairMat, 0, 2.5, -4.6, true), { drag: .6 }));
    if (style.locks) for (const s of [-1, 1]) A.head.add(swing(m, pbox(1.3, 5, 1.3, hairMat, s * 4.3, 3, 3.6, true), { drag: .3 }));
    if (style.ponytail) {
      A.head.add(pbox(2, 2, 1.2, dark, 0, 6.2, -4.9));
      const t = pbox(2.6, Math.round(S * .7), 2.6, hairMat, 0, 6.6, -5.6, true); t.rotation.x = .35; A.head.add(swing(m, t, { drag: .9 }));
    }
    if (style.twintails) for (const s of [-1, 1]) {
      A.head.add(pbox(1.4, 1.6, 1.6, dark, s * 4.7, 6.4, -1.2));
      const t = pbox(2.6, Math.round(S * .85), 2.6, hairMat, s * 5.4, 6.6, -1.4, true); t.rotation.z = s * .14; A.head.add(swing(m, t, { drag: .8 }));
    }
    if (style.bun) { A.head.add(pbox(4, 3.5, 3, hairMat, 0, 6.8, -5.3)); A.head.add(pbox(2, 1.5, 1.2, dark, 0, 8.4, -5.2)); }
    if (style.braid) {
      let parent = A.head, y = 2.5;
      for (let i = 0; i < 3; i++) {
        const seg = pbox(2.2 - i * .3, 2.6, 2.2 - i * .3, i % 2 ? dark : hairMat, i ? 0 : -3.4, i ? -2.6 : y, i ? 0 : 3.3, true);
        parent.add(swing(m, seg, { drag: .3 })); parent = seg;
      }
      parent.add(pbox(1.2, .8, 1.2, lambert(app.accentColor), 0, -2.6, 0, true));
    }
    if (style.spikes) for (const [x, z, w, h, r] of [[-2, 1.5, 2, 1.2, .3], [1.6, -.8, 1.4, 1.6, -.25], [-.4, -3, 2.2, 1, .15], [2.6, 2.4, 1.2, 1, -.4]]) { const s = pbox(w, h, w, solidHair, x, 8 + h / 2, z); s.rotation.set(r, 0, r * .8); A.head.add(s); }
  }
  // ---- ears
  const ears = opts.ears[app.ears].id, fur = H;
  if (ears === 'cat' || ears === 'fox') for (const s of [-1, 1]) {
    const big = ears === 'fox', g = group(s * (big ? 2.6 : 2.4), 8, big ? -.2 : .3); g.rotation.z = -s * (big ? .12 : .18);
    const steps = big ? [[4, 1.5], [3, 1.5], [2, 1], [1, 1]] : [[3, 1], [2, 1], [1, 1]];
    let y = 0; steps.forEach(([w, h], i) => { g.add(pbox(w, h, 1.4, i === steps.length - 1 && big ? lambert(mix(fur, 0xffffff, .7)) : lambert(fur), 0, y + h / 2, 0)); y += h; });
    g.add(pbox(big ? 1.6 : 1.1, big ? 2.4 : 1.4, .3, pink, 0, big ? 1.6 : 1, .75));
    A.head.add(g);
  }
  if (ears === 'bunny') for (const s of [-1, 1]) {
    const g = group(s * 1.9, 7.8, -.6); g.rotation.set(-.22, 0, -s * .16);
    g.add(pbox(2.2, 7, 1.2, lambert(fur), 0, 3.5, 0)); g.add(pbox(1, 5, .3, pink, 0, 3.6, .62));
    A.head.add(swing(m, g, { drag: .35, k: 40 }));
  }
  if (ears === 'elf') for (const s of [-1, 1]) {
    const g = group(s * 4.2, 4.4, .4); g.rotation.set(-.35, -s * .55, -s * .55);
    g.add(pbox(1, 2, 2, skin, s * .5, 0, 0)); g.add(pbox(1, 1.4, 1.4, skin, s * 1.4, .7, -.3)); g.add(pbox(.8, 1, 1, skin, s * 2.2, 1.3, -.6));
    A.head.add(g);
  }
  // ---- tail (lower back)
  const tail = opts.tails[app.tail].id;
  if (tail !== 'none') {
    const fox = tail === 'fox', segs = fox ? [[2.4, 3], [3.4, 3], [4, 3.4], [3.2, 2.6]] : [[1.3, 2.6], [1.3, 2.6], [1.3, 2.6], [1.3, 2.6], [1.4, 2.2]];
    let parent = group(0, -S * .12, -2.2); A.hips.add(parent);
    parent.rotation.x = fox ? 1.15 : 1.3;   // starts pointing back and a little down, then curls up
    segs.forEach(([w, len], i) => {
      const last = i === segs.length - 1, col = fox && last ? 0xf4efe8 : fur;
      const seg = pbox(w, len, w, lambert(col), 0, i ? -segs[i - 1][1] : 0, 0, true);
      seg.rotation.x = i ? (fox ? .2 : .36) : 0;
      parent.add(swing(m, seg, { drag: fox ? .5 : .4, k: fox ? 30 : 45, c: 5, wag: fox ? .12 : .2, phase: i * .7 })); parent = seg;
    });
  }
  // ---- headwear
  const hw = opts.headwear[app.headwear].id, HC = lambert(app.outfitColor), AC = lambert(app.outfitAccent), gold = lambert(0xe2b84a);
  if (hw === 'witch') {
    A.head.add(pbox(13, .8, 13, HC, 0, 8, 0)); A.head.add(pbox(7.4, 1, 7.4, AC, 0, 8.9, 0));
    let p = group(0, 9.4, 0); A.head.add(p);
    for (const [w, h, back] of [[7, 3, 0], [5, 3, -.25], [3, 3, -.4], [1.8, 2.2, -.5]]) { const s = pbox(w, h, w, HC, 0, 0, 0); s.geometry.translate(0, h / 2 * PX, 0); p.add(s); const n = group(0, h, 0); n.rotation.x = back; p.add(n); p = n; }
  }
  if (hw === 'flowers') { const cols = [0xff9ec7, 0xffffff, 0xffe066, 0xc9a7ff]; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, leaf = i % 3 === 2; A.head.add(pbox(leaf ? 1 : 1.4, leaf ? .8 : 1.2, leaf ? 1 : 1.4, lambert(leaf ? 0x6cbf5a : cols[i % 4]), Math.sin(a) * 4.5, 8.2, Math.cos(a) * 4.5)); } }
  if (hw === 'maid') { A.head.add(pbox(8.6, .6, 1, lambert(0x222222), 0, 8.2, .6)); for (let x = -3; x <= 3; x += 1.5) A.head.add(pbox(1.4, 1.6, .8, lambert(0xffffff), x, 9, .6)); }
  if (hw === 'ribbon') { const g = group(2.6, 8.2, -1); g.rotation.z = -.3; g.add(pbox(1.4, 1.4, 1, AC)); for (const s of [-1, 1]) { const l = pbox(2.6, 2.2, .9, AC, s * 2, 0, 0); l.rotation.z = s * .35; g.add(l); } A.head.add(g); }
  if (hw === 'beret') { const g = group(.4, 8.6, 0); g.rotation.z = -.14; g.add(pbox(9.6, 1.6, 9.6, HC)); g.add(pbox(1, 1, 1, HC, 0, 1.2, 0)); A.head.add(g); }
  if (hw === 'circlet') { A.head.add(pbox(8.9, .6, .4, gold, 0, 6.6, 4.4)); A.head.add(pbox(8.9, .6, .4, gold, 0, 6.6, -4.4)); for (const s of [-1, 1]) A.head.add(pbox(.4, .6, 8.9, gold, s * 4.4, 6.6, 0)); A.head.add(pbox(1.2, 1.2, .5, lambert(0x4ab0ff), 0, 6.8, 4.6)); }
  if (hw === 'hood') { A.head.add(pbox(9.8, .8, 9.8, HC, 0, 8.6, -.2)); A.head.add(pbox(9.8, 9.4, .8, HC, 0, 4.3, -4.9)); for (const s of [-1, 1]) A.head.add(pbox(.8, 9.4, 9.4, HC, s * 4.9, 4.3, -.2)); A.head.add(pbox(9.8, 1.2, .9, AC, 0, 8.2, 4.6)); A.body.add(pbox(9, 1.4, 5, HC, 0, .6, 0)); }
  // ---- outfit extras: skirts, kimono sleeves
  const os = OUTFIT_STYLE[opts.outfits[app.outfit].id] || {}, OA = app.outfitColor, OB = app.outfitAccent;
  m.legSwing = os.legSwing ?? 1;
  if (os.skirt) {
    const spec = { short: [.32, 1.25, 0], knee: [.55, 1.3, 0], long: [.95, 1.15, 0], gown: [1.05, 1.6, 1] }[os.skirt];
    const tiers = os.skirt === 'gown' || opts.outfits[app.outfit].id === 'idol' ? 2 : 1;
    for (let t = 0; t < tiers; t++) {
      const len = Math.round(S * spec[0] * (t ? .62 : 1)) + 2, flare = spec[1] + t * .08, col = t ? mix(OA, 0xffffff, .2) : OA;
      const side = new THREE.MeshLambertMaterial({ map: stripes(col, { trim: OB, trimRows: t ? 1 : 1 }) });
      const front = os.apron && !t ? new THREE.MeshLambertMaterial({ map: apron(OA, OB) }) : side, none = new THREE.MeshBasicMaterial({ visible: false });
      const g = new THREE.BoxGeometry(8.6 * PX + t * .01, len * PX, 4.8 * PX + t * .01); g.translate(0, -len * PX / 2, 0);
      const pos = g.attributes.position; for (let i = 0; i < pos.count; i++) if (pos.getY(i) < -len * PX / 2) { pos.setX(i, pos.getX(i) * flare); pos.setZ(i, pos.getZ(i) * flare * 1.08); }
      g.computeVertexNormals();
      const sk = new THREE.Mesh(g, [side, side, none, none, front, side]); sk.position.y = 2.2 * PX;
      A.hips.add(swing(m, sk, { drag: .25, k: 70, c: 9, skirt: true }));
    }
  }
  if (os.sleeves) for (const k of ['armL', 'armR']) {
    const arm = m.P[k], sl = pbox(m.dims.armW + 1, Math.round(m.dims.segPx * 1.1), 5.5, new THREE.MeshLambertMaterial({ map: stripes(OA, { trim: OB }) }), 0, -.5, -.6, true);
    arm.lower.add(swing(m, sl, { drag: .4, k: 55 }));
  }
  // ---- chest (female, Wildfire-style): two boxes on the front of the torso, textured with the body's own front
  if (app.gender === 1 && app.bust > 2) buildBust(m, app);
}

function apron(A, B) {
  const c = document.createElement('canvas'); c.width = 8; c.height = 16; const g = c.getContext('2d');
  g.fillStyle = hex(A); g.fillRect(0, 0, 8, 16); g.fillStyle = hex(B); g.fillRect(2, 0, 4, 15); g.fillStyle = hex(shade(B, .85)); for (let x = 2; x < 6; x += 2) g.fillRect(x, 15, 1, 1); g.fillRect(0, 15, 8, 1);
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t;
}

function buildBust(m, app) {
  const s = app.bust / 100, h = 3 + 2 * s, d = .5 + 2.6 * s, w = 3.6;
  const top = 1.6 + (50 - app.bustHeight) / 50 * -1, gap = 1.8 + app.bustSep / 100 * .9;
  const lift = .08 + (app.bustLift / 100) * .45;
  for (const side of [-1, 1]) {   // -1 = the character's right (image left on the front face)
    const g = new THREE.Group(); g.position.set(side * gap * PX, -top * PX, 2 * PX); g.rotation.x = -lift;
    for (const layer of ['base', 'outer']) {
      const grow = layer === 'outer' ? .5 : 0, geo = new THREE.BoxGeometry((w + grow) * PX, (h + grow) * PX, (d + grow) * PX);
      geo.translate(0, -h / 2 * PX, d / 2 * PX);
      mapChestUV(geo, m.dims, layer, side, Math.round(top), Math.round(h));
      g.add(new THREE.Mesh(geo, m.material));
    }
    m.attach.body.add(g);
    m.secondary.push({ kind: 'bust', obj: g, baseX: -lift, baseY: -top * PX, on: app.bustPhysics, bounce: app.bustBounce / 100, floppy: app.bustFloppy / 100, size: s, r: 0, v: 0, side });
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
