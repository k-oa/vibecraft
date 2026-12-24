// Characters: a parametric Minecraft-style rig. One rig for every body: arm width 3 or 4 px (slim / classic), limbs and
// body 8, 10 or 12 px tall, head 8x8x8 (32 px = 1.8 m at size 12). Animations only set angles; lengths come from
// model.dims, so every animation (and the IK of climb.js) works for every size and gender.
//
// Textures use the standard Minecraft 64x64 skin layout (1.8+, with the outer layer), so a real Minecraft skin would
// map too; slim arms use the 3-px-wide arm regions like Alex. A part smaller than 12 px uses the top rows of its
// regions. Every limb is split in two (upper + lower half) so elbows and knees bend; both halves sample their own
// rows of the limb's texture, so a sleeve painted on rows 0-3 stays on the upper arm.
//
// model: {root, hips, upper, P: {head, body, armL, armR, legL, legR}, hand, dims, attach, tex, ...animation state}
//   P.armL/armR/legL/legR = upper segments (pivot at shoulder/hip); P.xxx.lower = forearm/shin (pivot at elbow/knee)
//   attach.head / attach.body / attach.hips: groups extra parts hang on (hair, ears, hats / breasts / tails, skirts)
// The model faces +z; its right side is local -x. Lambert materials so faces get light/shade.
import { THREE } from '../../lib/three.js';
import { wrapAngle as wrap } from '../../../shared/util/math.js';
export const PX = 1.8 / 32;
/** segment length of the reference 12-px body (older code and the climb keyframes are tuned on it) */
export const SEG = 6 * PX;
export const mat = (c, off = 0) => new THREE.MeshLambertMaterial({ color: c, polygonOffset: !!off, polygonOffsetFactor: off, polygonOffsetUnits: off * 2 });

/** body measurements for a size (8 | 10 | 12 px limbs and body) and arm width (3 | 4 px) */
export function dimsOf(size = 12, armW = 4) {
  return {
    size, armW, segPx: size / 2, seg: size / 2 * PX, hip: size * PX, shoulder: size * PX,
    height: (2 * size + 8) * PX, eye: (2 * size + 4.5) * PX, scale: size / 12,
  };
}

// ---- Minecraft skin layout: [u, v] of base and outer layer regions, box sizes come from the dims
export const SKIN = {
  head: { base: [0, 0], outer: [32, 0] }, body: { base: [16, 16], outer: [16, 32] },
  armR: { base: [40, 16], outer: [40, 32] }, armL: { base: [32, 48], outer: [48, 48] },
  legR: { base: [0, 16], outer: [0, 32] }, legL: { base: [16, 48], outer: [0, 48] },
};
/** box size in px of a part (w, h, d) */
export function partSize(part, dims) {
  if (part === 'head') return [8, 8, 8];
  if (part === 'body') return [8, dims.size, 4];
  if (part === 'armL' || part === 'armR') return [dims.armW, dims.size, 4];
  return [4, dims.size, 4];
}
/**
 * Pixel rectangle [x, y, w, h] of a face of a part's region (Minecraft box unwrapping). face: front back left right
 * top bottom (left/right = the character's). The full limb height is used: segments take their rows from it.
 */
export function faceRect(part, layer, face, dims) {
  const [u, v] = SKIN[part][layer], [w, h, d] = partSize(part, dims);
  switch (face) {
    case 'top': return [u + d, v, w, d];
    case 'bottom': return [u + d + w, v, w, d];
    case 'right': return [u, v + d, d, h];
    case 'front': return [u + d, v + d, w, h];
    case 'left': return [u + d + w, v + d, d, h];
    case 'back': return [u + 2 * d + w, v + d, w, h];
  }
}
// three.js BoxGeometry face order: +x (character's left), -x (right), +y, -y, +z (front), -z (back)
const FACE_ORDER = ['left', 'right', 'top', 'bottom', 'front', 'back'];
/** set a BoxGeometry's UVs from skin rectangles; rows = [first, count] of the side faces to use (limb halves) */
function mapUV(geo, part, layer, dims, rows, endFaces = { top: true, bottom: true }) {
  const uv = geo.attributes.uv, T = 64;
  FACE_ORDER.forEach((face, f) => {
    let [x, y, w, h] = faceRect(part, layer, face, dims);
    if (face !== 'top' && face !== 'bottom' && rows) { y += rows[0]; h = rows[1]; }
    if ((face === 'top' && !endFaces.top) || (face === 'bottom' && !endFaces.bottom)) { h = 0; }   // hidden ends
    const e = .02, u0 = (x + e) / T, u1 = (x + w - e) / T, v0 = 1 - (y + (h ? e : 0)) / T, v1 = 1 - (y + Math.max(h - e, .01)) / T, i = f * 4;   // e: not a hair of the next row
    uv.setXY(i, u0, v0); uv.setXY(i + 1, u1, v0); uv.setXY(i + 2, u0, v1); uv.setXY(i + 3, u1, v1);
  });
  uv.needsUpdate = true;
}
function box(part, layer, dims, w, h, d, grow, material, rows, ends, hang) {
  const g = new THREE.BoxGeometry((w + grow) * PX, (h + grow) * PX, (d + grow) * PX);
  if (hang) g.translate(0, -h * PX / 2, 0);
  mapUV(g, part, layer, dims, rows, ends);
  if (hang) {   // half a limb: its open end is cut where it meets the other half (updateJoint). No lid there; the corners remember how much of the texture goes with their height
    const low = !ends.bottom, end = low ? -h * PX : 0, p = g.attributes.position, uv = g.attributes.uv, ix = g.index.array, at = [], lid = low ? 3 : 2, cut = low ? -(h + grow / 2) * PX : grow / 2 * PX;
    g.setIndex([...ix].filter((_, i) => Math.floor(i / 6) !== lid)); for (let i = 0; i < p.count; i++) if (Math.floor(i / 4) !== lid && Math.abs(p.getY(i) - (low ? cut - h * 0 : cut)) < 1e-5) at.push({ i, z: p.getZ(i), v: uv.getY(i) });
    g.userData.cut = { end, low, at, dv: rows[1] / 64 / (h * PX) };
  }
  return new THREE.Mesh(g, material);
}

// two-segment limb hanging from (x, y) px: upper and lower halves joined at the elbow/knee pivot. When the joint bends, both halves are cut along
// the plane between them, like the corner of a picture frame: inside nothing overlaps (it flickered), outside they grow to a corner, and the texture
// goes with them. Beyond a certain bend the corner stays blunt and a wedge closes it. updateJoint() does it every frame.
function limb(part, dims, material, jointMat, x, y) {
  const [w, , d] = partSize(part, dims), s = dims.segPx, [outer, outer2] = { armL: [.64, .57], armR: [.68, .605], legL: [.43, .36], legR: [.395, .325] }[part];   // no two sleeves, trouser legs or the shirt (.5) share a plane
  const u = box(part, 'base', dims, w, s, d, 0, material, [0, s], { top: true, bottom: false }, true);
  u.add(box(part, 'outer', dims, w, s, d, outer, material, [0, s], { top: true, bottom: false }, true));
  const l = box(part, 'base', dims, w, s, d, 0, material, [s, s], { top: false, bottom: true }, true);
  l.add(box(part, 'outer', dims, w, s, d, outer2, material, [s, s], { top: false, bottom: true }, true));
  l.position.y = -s * PX;
  const jg = new THREE.BufferGeometry(); jg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12 * 3), 3));
  const j = new THREE.Mesh(jg, jointMat); j.frustumCulled = false; u.add(j);
  u.add(l); u.lower = l; u.joint = j; u.position.set(x * PX, y * PX, 0);
  u.userData = { y: y * PX, seg: dims.seg, halfW: w / 2 * PX, halfD: d / 2 * PX };
  return u;
}
const BLUNT = 1.15 * PX;   // how far the outer corner may grow
export function updateJoint(limb) {
  const th = limb.lower.rotation.x, ud = limb.userData; if (Math.abs(th - (ud.was ?? 9)) < .002) return; ud.was = th;
  const cuts = limb.cuts || (limb.cuts = [...new Set([limb, limb.lower].flatMap(o => [o, ...o.children]).map(o => o.geometry).filter(g => g && g.userData.cut))]), k = Math.tan(Math.max(-2.75, Math.min(2.75, th)) / 2), most = ud.seg * .94;
  for (const g of cuts) for (const c of [].concat(g.userData.cut)) {
    const p = g.attributes.position, uv = g.attributes.uv; for (const q of c.at) { let y = Math.max(-BLUNT, Math.min(most, -q.z * k)); if (!c.low) y = -y; p.setY(q.i, c.end + y); uv.setY(q.i, q.v + y * c.dv); } p.needsUpdate = uv.needsUpdate = true;
  }
  const s = Math.sign(th) || 1, D = ud.halfD, a = Math.abs(k) * D, j = limb.joint; j.visible = a > BLUNT + .001; if (!j.visible) return;
  const w = ud.halfW, y0 = -ud.seg, C = Math.cos(th), S = Math.sin(th), low = (y, z) => [y0 + y * C - z * S, y * S + z * C], I = [y0 + Math.min(most, a), -D * s], A = [y0 - BLUNT, D * s], Bp = low(BLUNT, D * s);   // inner corner, the two outer ones
  const v = (x, p) => [x, p[0], p[1]], tri = (a, b, c) => [...a, ...b, ...c];
  const pos = [...tri(v(-w, I), v(-w, A), v(-w, Bp)), ...tri(v(w, I), v(w, Bp), v(w, A)),               // side triangles
    ...tri(v(-w, A), v(w, A), v(w, Bp)), ...tri(v(-w, A), v(w, Bp), v(-w, Bp))];                     // outer face
  const at = j.geometry.attributes.position; at.array.set(pos); at.needsUpdate = true; j.geometry.computeVertexNormals();
}

/** colour of a skin pixel (joint wedges take the colour just above the joint) */
function pixel(canvas, x, y) { const d = canvas.getContext('2d').getImageData(x, y, 1, 1).data; return (d[0] << 16) | (d[1] << 8) | d[2]; }

/**
 * Build a character. opts: {size: 8|10|12, armW: 3|4, skin: 64x64 canvas (Minecraft layout; default: Steve)}.
 * The texture can be repainted later (model.tex.needsUpdate = true) for expressions.
 */
export function buildCharacter(scene, { size = 12, armW = 4, skin = null } = {}) {
  const dims = dimsOf(size, armW), canvas = skin || steveSkin(dims);
  const tex = new THREE.CanvasTexture(canvas); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
  const material = new THREE.MeshLambertMaterial({ map: tex, alphaTest: .5 });
  const S = size, A = armW;
  const jointMat = part => { const [x, y] = faceRect(part, 'base', 'front', dims); return new THREE.MeshLambertMaterial({ color: pixel(canvas, x + 1, y + dims.segPx - 1), side: THREE.DoubleSide }); };
  const head = box('head', 'base', dims, 8, 8, 8, 0, material);
  head.add(box('head', 'outer', dims, 8, 8, 8, 1, material));
  head.geometry.translate(0, 4 * PX, 0); head.children[0].geometry.translate(0, 4 * PX, 0);
  const body = box('body', 'base', dims, 8, S, 4, 0, material);
  body.add(box('body', 'outer', dims, 8, S, 4, .5, material));
  const P = {
    head, body,
    armL: limb('armL', dims, material, jointMat('armL'), 4 + A / 2, 2 * S), armR: limb('armR', dims, material, jointMat('armR'), -4 - A / 2, 2 * S),
    legL: limb('legL', dims, material, jointMat('legL'), 2, S), legR: limb('legR', dims, material, jointMat('legR'), -2, S),
  };
  P.head.position.y = 2 * S * PX; P.head.rotation.order = 'YXZ';          // head pivots at the neck
  P.body.position.y = 1.5 * S * PX;
  const upper = new THREE.Group(); upper.position.y = S * PX;              // torso pivot (hips): lean/twist/tilt
  for (const k of ['head', 'body', 'armL', 'armR']) { P[k].position.y -= S * PX; upper.add(P[k]); }
  const hips = new THREE.Group(), root = new THREE.Group(); hips.add(upper, P.legL, P.legR); root.add(hips); if (scene) scene.add(root);   // hips: vertical bob, bank
  for (const k in P) { P[k].name = k; if (P[k].lower) P[k].lower.name = k + '.lower'; }
  const hand = new THREE.Group(); hand.position.y = -(dims.segPx - 1) * PX; P.armR.lower.add(hand);
  // attachment points for extra parts: on the head (crown at y = 8 px), the chest front, the hips
  const attach = { head: new THREE.Group(), body: new THREE.Group(), hips: new THREE.Group() };
  P.head.add(attach.head); P.body.add(attach.body); attach.body.position.y = S / 2 * PX;   // body attach origin = top of the torso
  hips.add(attach.hips); attach.hips.position.y = S * PX;
  return {
    root, hips, P, upper, hand, attach, dims, tex, canvas, material, secondary: [],
    item: null, pose: 0, armPose: 0, phase: 0, sp: 0, air: 0, land: 0, squash: 0, bank: 0, lastYaw: 0, wasGround: true, time: 0, swing: 0,
  };
}
/** remove a model from its scene and free its GPU resources */
export function disposeCharacter(m) {
  if (m.root.parent) m.root.parent.remove(m.root);
  m.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(x => { if (x.userData && x.userData.shared) return; x.dispose(); }); });
  m.tex.dispose();
}
/** the classic default look, painted into the skin layout */
export function buildSteve(scene) { return buildCharacter(scene, {}); }
function steveSkin(dims) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const fill = (part, face, x, y, w, h, col) => { const r = faceRect(part, 'base', face, dims); g.fillStyle = col; g.fillRect(r[0] + x, r[1] + y, w, h); };
  const all = (part, col, y = 0, h = 99) => { for (const f of ['front', 'back', 'left', 'right']) { const r = faceRect(part, 'base', f, dims); fill(part, f, 0, y, r[2], Math.min(h, r[3] - y), col); } for (const f of ['top', 'bottom']) { const r = faceRect(part, 'base', f, dims); if (y === 0) fill(part, f, 0, 0, r[2], r[3], col); } };
  all('head', '#c68e6b'); fill('head', 'top', 0, 0, 8, 8, '#3b2a1a'); fill('head', 'back', 0, 0, 8, 8, '#3b2a1a');
  for (const f of ['front', 'left', 'right']) fill('head', f, 0, 0, 8, 2, '#3b2a1a');
  fill('head', 'front', 0, 2, 1, 1, '#3b2a1a'); fill('head', 'front', 7, 2, 1, 1, '#3b2a1a');
  fill('head', 'front', 1, 4, 2, 1, '#fff'); fill('head', 'front', 5, 4, 2, 1, '#fff'); fill('head', 'front', 2, 4, 1, 1, '#3a3acf'); fill('head', 'front', 5, 4, 1, 1, '#3a3acf');
  fill('head', 'front', 3, 6, 2, 1, '#7a4a35');
  all('body', '#00a8a8');
  for (const a of ['armL', 'armR']) { all(a, '#c68e6b'); all(a, '#00a8a8', 0, 4); }
  for (const l of ['legL', 'legR']) { all(l, '#3a3a9a'); all(l, '#4a4a4a', dims.size - 2, 2); fill(l, 'bottom', 0, 0, 4, 4, '#4a4a4a'); }
  return c;
}

// 2-bone IK in the model's side plane (y up, z forward, model-root space). Sets limb.rotation.x and limb.lower.rotation.x so the
// limb end reaches target. parentAngle = forward tilt of the limb's parent (torso pitch for arms, 0 for legs).
// flex = which way the joint may bend: -1 elbow (forearm folds forward/up), +1 knee (shin folds back). The joint never flips to
// the other side, so arms and legs can't twist or snake. Angle convention: rotation.x=a points the limb along (y,z)=(-cos a,-sin a).
// Segment length comes from the limb (smaller characters have shorter limbs; out-of-reach targets are reached as far as possible).
export function solveLimb(limb, parentAngle, ry, rz, ty, tz, flex) {
  const SEGL = limb.userData.seg || SEG;
  let dy = ty - ry, dz = tz - rz; const d = Math.max(1e-4, Math.hypot(dy, dz)), ny = dy / d, nz = dz / d, dd = Math.min(d, 2 * SEGL - 1e-4);
  const h = Math.sqrt(Math.max(0, SEGL * SEGL - dd * dd / 4)), my = ry + ny * dd / 2, mz = rz + nz * dd / 2, ey0 = ry + ny * dd, ez0 = rz + nz * dd;
  const sol = sg => { const ey = my - nz * h * sg, ez = mz + ny * h * sg, a1 = Math.atan2(-(ez - rz), -(ey - ry)), a2 = Math.atan2(-(ez0 - ez), -(ey0 - ey)); return [a1, wrap(a2 - a1)]; };
  let [a1, rel] = sol(1); if (rel * flex < 0) [a1, rel] = sol(-1);
  limb.rotation.x = a1 - parentAngle; limb.lower.rotation.x = rel;
}
