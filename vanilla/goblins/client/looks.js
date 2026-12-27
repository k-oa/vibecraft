// What a goblin looks like: a small, sturdy grown-up, a head shorter than the player, with huge ears, big eyes and a button nose, built on the players' own
// character model (vanilla/avatar: body, hair, clothes, chest, their physics) from an appearance that its seed decides. Women have dark
// hair, men are bald; about half of them wear a hat. bake() then melts the many small boxes of one body part into one mesh.
import { THREE } from '../../../client/lib/three.js';
import { PX } from '../../../client/render/models/character.js';
import { defaults, sanitize } from '../../avatar/appearance.js';
import { makeModel } from '../../avatar/client/models.js';
import { pbox, tbox, group, swing } from '../../avatar/client/parts.js';
import { mix, dk, lt } from '../../avatar/client/paint.js';
import { dice, isFemale } from '../shared.js';
export const SCALE = .87;
const SKIN = [0x91db69, 0xa6e07a, 0x7fd49a, 0xbce06a, 0x6fcf8a, 0x9fd84f], HAIR = [0x2e222f, 0x3e2731, 0x241f38, 0x3a2a2a, 0x2b2140, 0x1f2a30], EYES = [0xf9a21b, 0xfb6b1d, 0xc7409a, 0x4d9be6, 0x905ea9, 0x0eaf9b], CLOTH = [[0xb07848, 0xe83b3b], [0x9e6a48, 0xf9c22b], [0xc9a06a, 0x30a7b0], [0x8a5a4a, 0xf79617], [0xd0b080, 0xa03a58], [0x7a6a58, 0x91db69]];
const HAIRS = ['bob', 'long', 'ponytail', 'twintails', 'bun', 'braid', 'wavy', 'messy', 'short'], HATS = ['feathers', 'skull', 'fur', 'leaf', 'bone', 'feathers', 'hood', 'horns'], EYE = ['puppy', 'round', 'dot', 'soft'];

export function appearanceOf(look, opts) {
  const r = dice(look), f = isFemale(look), pick = l => l[Math.floor(r() * l.length)], id = (l, x) => Math.max(0, opts[l].findIndex(e => e.id === x)), [a, b] = pick(CLOTH), sl = (lo, hi) => Math.round(lo + r() * (hi - lo));
  let hat = r() < .5 ? pick(HATS) : 'none'; if (!f && hat === 'bone') hat = 'feathers';
  return sanitize({ ...defaults(opts, f ? 1 : 0), size: 1, skin: pick(SKIN), eyes: id('eyes', pick(EYE)), eyeColor: pick(EYES), eyeY: 0, eyeGap: 0, cheeks: r() < .85 ? id('cheeks', 'blush') : 0,
    hair: id('hair', f ? pick(HAIRS) : 'bald'), hairColor: pick(HAIR), hairAccent: 0, accentColor: b, ears: 0, tail: 0, headwear: id('headwear', hat), outfit: id('outfits', 'tribal'), outfitColor: a, outfitAccent: b,
    // the same chest as the players have, every slider somewhere else
    bust: f ? sl(12, 92) : 0, bustSep: sl(0, 100), bustHeight: sl(25, 75), bustLift: sl(20, 90), bustPhysics: true, bustBounce: sl(35, 90), bustFloppy: sl(20, 75) }, opts);
}
export function goblinModel(look, opts, scene) {
  const app = appearanceOf(look, opts), m = makeModel(app, opts, scene), r = dice(look ^ 0x3f7a), skin = app.skin, pink = mix(skin, 0xff7f9c, .55), h = m.attach.head, len = r() < .5 ? 0 : 1, droop = .1 + r() * .45;
  // ears as long as the head is wide; they flap when it runs and twitch
  m.ears = []; for (const s of [-1, 1]) { const g = group(s * 3.9, 4.4, -.4); g.rotation.set(0, s * .42, -s * droop); for (const [x, w, h, y] of [[1.5, 3, 4, 0], [4.2 + len / 2, 2.4 + len, 3, .3], [6.2 + len, 1.8, 1.8, .7], [7.5 + len, 1, .9, .9]]) g.add(pbox(w, h, 1.2, skin, s * x, y, 0)); g.add(pbox(2.6, 2, .5, pink, s * 2, -.1, .6), pbox(2 + len, 1, .5, pink, s * (4.1 + len / 2), .2, .6)); if (r() < .4) g.add(pbox(1, 1.6, 1.3, 0xfdf6e6, s * 3, -1.4, 0)); h.add(swing(m, g, { drag: .5, k: 70, c: 6 })); m.ears.push(g); }
  h.add(pbox(1.8, 1.2, 1.2, mix(skin, 0xff7f9c, .22), 0, 2.4, 4.4)); if (r() < .25) h.add(pbox(.8, .8, .5, 0xfdf6e6, 0, 1.7, 4.9));
  if (!isFemale(look)) { if (r() < .25) h.add(tbox(2, 3, 1, (f, x, y) => y === 2 && x ? null : app.hairColor, 0, -.2, 4)); if (r() < .5) for (const s of [-1, 1]) h.add(pbox(.8, 1.2, .5, 0xfff8ea, s * 2, 1.2, 4.2)); }   // a chin beard, tusks
  m.look = look; void lt; bake(m); m.gl = 1; m.left = new THREE.Group(); m.left.position.y = -(m.dims.segPx - 1) * PX; m.P.armL.lower.add(m.left); return m;
}

/** one mesh for everything of a body part that has the skin texture, one for all its coloured pieces (their textures packed together) */
export function bake(m) {
  m.root.updateMatrixWorld(true); const nodes = new Set([m.hips, m.upper, m.hand, m.P.head, m.P.body, m.attach.hips, ...['armL', 'armR', 'legL', 'legR'].flatMap(k => [m.P[k], m.P[k].lower, m.P[k].joint]), ...m.secondary.map(s => s.obj)]);
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d'); let x = 0, y = 0, row = 0; const flat = new Map();
  const place = (w, h) => { if (x + w + 1 > 256) { x = 0; y += row + 1; row = 0; } const at = [x, y]; x += w + 1; row = Math.max(row, h); return at; };
  const tex = new THREE.CanvasTexture(cv); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; const pieces = new THREE.MeshLambertMaterial({ map: tex, alphaTest: .5, side: THREE.DoubleSide }), trash = [];
  const inv = new THREE.Matrix4(), M = new THREE.Matrix4();
  for (const n of nodes) {
    if (n.isMesh && n === m.P.armL.joint) continue; const skin = [], rest = [];
    const walk = o => { if (o !== n && nodes.has(o) || o.userData.face || o.isMesh && !o.geometry.attributes.uv) return;   // (voxel pieces have colours, no texture: they stay as they are)
      if (o.isMesh && !Object.values(m.P).some(p => p.joint === o)) (o.material === m.material ? skin : rest).push(o); for (const k of o.children) walk(k); }; walk(n); if (skin.length + rest.length < 2 && !rest.length) continue; inv.copy(n.matrixWorld).invert();
    const melt = (list, uvOf) => {
      const pos = [], nor = [], uv = [], idx = [], cuts = []; for (const o of list) { const ge = o.geometry.clone().applyMatrix4(M.multiplyMatrices(inv, o.matrixWorld)), b = pos.length / 3, cut = o.geometry.userData.cut; if (cut) cuts.push({ ...cut, at: cut.at.map(q => ({ ...q, i: q.i + b })) }); const f = uvOf ? uvOf(o) : null, u = ge.attributes.uv; pos.push(...ge.attributes.position.array); nor.push(...ge.attributes.normal.array); for (let i = 0; i < u.count; i++) { if (f) { const [a, c] = f(u.getX(i), u.getY(i)); uv.push(a, c); } else uv.push(u.getX(i), u.getY(i)); } for (const i of ge.index.array) idx.push(i + b); ge.dispose(); }
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(idx); if (cuts.length) G.userData.cut = cuts; return G;
    };
    const packed = o => {
      const img = o.material.map && o.material.map.image; if (img) { const [px, py] = place(img.width, img.height); g.drawImage(img, px, py); return (u, v) => [(px + u * img.width) / 256, 1 - (py + (1 - v) * img.height) / 256]; }
      const c = o.material.color.getHex(); let at = flat.get(c); if (!at) { flat.set(c, at = place(2, 2)); g.fillStyle = '#' + c.toString(16).padStart(6, '0'); g.fillRect(at[0], at[1], 2, 2); } return () => [(at[0] + 1) / 256, 1 - (at[1] + 1) / 256];
    };
    const A = skin.length ? melt(skin) : null, B = rest.length ? melt(rest, packed) : null, gone = o => { if (o !== n) o.removeFromParent(); trash.push(o); }; for (const o of [...skin, ...rest]) { for (const k of [...o.children]) if (nodes.has(k) || !k.isMesh) o.parent && o !== n && o.parent.add(k); gone(o); }
    if (n.isMesh) { if (A) { n.geometry = A; if (B) n.add(new THREE.Mesh(B, pieces)); } else { n.geometry = B; n.material = pieces; } } else { if (A) n.add(new THREE.Mesh(A, m.material)); if (B) n.add(new THREE.Mesh(B, pieces)); }
  }
  for (const k of ['armL', 'armR', 'legL', 'legR']) { m.P[k].cuts = null; m.P[k].userData.was = undefined; }   // (joints: updateJoint in character.js)
  tex.needsUpdate = true; m.baked = { tex, h: y + row };
}
