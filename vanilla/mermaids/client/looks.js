// What a mermaid looks like: a player's body (vanilla/avatar) down to the hips, then a fish tail of six pieces and a fin. Shells or sea stars on the chest, long hair with something from the sea in it, fins for
// ears and at the wrists. The seed decides who she is. The tail does what the legs of the pose do (extra(), below), so she has every movement that has legs: she sits, dances, treads water.
import { THREE } from '../../../client/lib/three.js';
import { PX } from '../../../client/render/models/character.js';
import { defaults, sanitize } from '../../avatar/appearance.js';
import { makeModel } from '../../avatar/client/models.js';
import { pbox, tbox, vox, group, swing } from '../../avatar/client/parts.js';
import { mix, dk, lt } from '../../avatar/client/paint.js';
import { bake } from '../../goblins/client/looks.js';
import { dice } from '../../goblins/shared.js';
const SKIN = [0xffe3d0, 0xf6d3bd, 0xe8b88e, 0xc98d64, 0x8a5640, 0xd6ece4], HAIR = [0xff8a5a, 0xf7c86a, 0xff9ac0, 0x7fd8d0, 0x6a4a9a, 0xe04a4a, 0x3e2731, 0x5aa8e0, 0xfff0d8], EYES = [0x239063, 0x30a7b0, 0x4d9be6, 0x905ea9, 0x9e6a2a];
/** tail (scales, fin) and what she wears on the chest */
const TAIL = [[0x2fb0a8, 0xa6f0d8], [0x4a8fe0, 0xb8a6ff], [0xe0668a, 0xffc9a0], [0x8a5ad0, 0xff9ad0], [0xf0943a, 0xffe08a], [0x3aa86a, 0xf7e27a]], TOP = [0xffb0c8, 0xfff0dc, 0xf9a66c, 0xc9a6ff, 0xff7a6a];
/** which part of the bend at the knee each piece takes: the first ones are the thighs, so that she can sit on an edge */
const BEND = [0, .06, .34, .34, .22, .12], LONG = [4, 3.6, 3.6, 3.4, 3.2, 3], WIDE = [8.3, 7.6, 6.5, 5.3, 4, 2.9], DEEP = [4.5, 4.4, 4, 3.4, 2.8, 2.2];
export function appearanceOf(look, opts) {
  const r = dice(look), pick = l => l[Math.floor(r() * l.length)], id = (l, x) => Math.max(0, opts[l].findIndex(e => e.id === x)), sl = (a, b) => Math.round(a + r() * (b - a)), T = pick(TAIL), hair = pick(HAIR);
  return sanitize({ ...defaults(opts, 1), size: 2, skin: pick(SKIN), eyes: id('eyes', pick(['round', 'puppy', 'round', 'soft'])), eyeColor: pick(EYES), eyeY: 0, eyeGap: 0, cheeks: id('cheeks', r() < .7 ? 'blush' : 'freckles'),
    hair: id('hair', pick(['long', 'wavy', 'long', 'hime', 'twintails'])), hairColor: hair, hairAccent: id('hairAccents', pick(['tips', 'inner', 'none', 'tips'])), accentColor: T[1], ears: 0, tail: 0, headwear: 0,
    outfit: id('outfits', 'mermaid'), outfitColor: T[0], outfitAccent: pick(TOP), bust: sl(12, 45), bustSep: sl(20, 50), bustHeight: sl(45, 60), bustLift: sl(40, 70), bustPhysics: true, bustBounce: sl(25, 45), bustFloppy: sl(20, 40) }, opts);
}
const SHELL = ['.lbl.', 'blblb', 'lblbl', '.bdb.', '..d..'], STAR = ['..b..', '.blb.', 'bblbb', '.bbb.', 'b...b'];
export function mermaidModel(look, opts, scene) {
  const app = appearanceOf(look, opts), m = makeModel(app, opts, scene), r = dice(look ^ 0x51ab), A = m.attach, a = app.outfitColor, f = app.outfitAccent, fin = app.accentColor, S = m.dims.size, pick = l => l[Math.floor(r() * l.length)]; m.look = look;
  // ---- on the chest: shells, or sea stars; in the hair: a star, a shell, a flower, pearls
  const star = r() < .4, pal = { b: f, l: lt(f, .4), d: dk(f, .18) }; for (const o of m.secondary) if (o.kind === 'bust') o.obj.add(vox(star ? STAR : SHELL, .9, pal, 0, -.1, .55, { flip: o.side < 0 }));
  const hc = pick([0xff7a6a, 0xffe08a, 0xffffff, 0xffa0d0]), side = r() < .5 ? 1 : -1, what = pick(['star', 'shell', 'flower', 'pearls']); if (what === 'pearls') for (let i = 0; i < 5; i++) A.head.add(pbox(1.05, 1.05, 1.05, i & 1 ? 0xffe9f0 : 0xffffff, (i - 2) * 1.9, 8.6 - Math.abs(i - 2) * .3, 3.6));
  else { const g = group(side * 4.7, 7.6, 1.6); g.rotation.y = side * 1.35; g.add(vox(what === 'star' ? STAR : what === 'shell' ? SHELL : ['.b.b.', 'bblbb', '.lll.', 'bblbb', '.b.b.'], 1, { b: hc, l: what === 'flower' ? 0xf9c22b : lt(hc, .4), d: dk(hc, .2) }, 0, 1.6, .2)); A.head.add(g); }
  // ---- fins: for ears, at the wrists
  for (const s of [-1, 1]) { const g = group(s * 4.2, 4.4, -.4), P = { r: dk(a, .1), w: fin, m: mix(fin, a, .4) }; g.rotation.set(0, s * .75, 0); g.add(vox(['....r', '..rww', '.rwmw', 'rwmww', '.rwmw', '..rrw'], .7, P, s * 2.3, 3.2, 0, { flip: s < 0 })); A.head.add(swing(m, g, { drag: .15, k: 80, c: 9, wag: .08 * s, phase: s })); }
  for (const [k, s] of [['armL', 1], ['armR', -1]]) m.P[k].lower.add(vox(['r..', 'wr.', 'mwr', 'wmr', 'mw.', 'w..'], .6, { r: dk(a, .1), w: fin, m: mix(fin, a, .4) }, s * (m.dims.armW / 2 + 1.4), -.4, 0, { flip: s < 0 }));
  // ---- the tail
  for (const l of [m.P.legL, m.P.legR]) l.visible = false; const links = [], light = mix(a, 0xfff6ea, .42), B = group(0, S + .6, 0); m.hips.add(B); let p = B;
  for (let i = 0; i < 6; i++) {
    const c = mix(a, fin, i * .085), d = dk(c, .13), h = lt(c, .22), t = tbox(WIDE[i], LONG[i] + 1.2, DEEP[i], (face, x, y, w) => { const g = (x + i + (y >> 1)) % 4, belly = face === 'front' && x > 0 && x < w - 1 && Math.abs(x - (w - 1) / 2) < w * .28; if (belly) return y % 2 ? light : lt(light, .12); return (y & 1) === (x & 1) ? g === 2 ? h : c : d; }, 0, i ? -LONG[i - 1] : 0, 0);
    p.add(swing(m, t, { drag: .16 + i * .03, k: 52 - i * 3, c: 7 })); links.push(m.secondary[m.secondary.length - 1]); if (i === 1) for (const s of [-1, 1]) { const g = group(s * 3.9, -1, .4); g.rotation.set(.3, 0, s * .5); g.add(vox(['wr.', 'mwr', 'wmr', '.wr'], .6, { r: dk(a, .1), w: fin, m: mix(fin, a, .4) }, s * 1.4, 0, 0, { flip: s < 0 })); t.add(g); } p = t;
  }
  const flukes = [], R = ['bb........', 'fbbb......', 'ffmbbb....', 'fwfmfbbb..', '.ffwffmfb.', '..ffmffwfb', '...ffwffmf', '.....ffwff', '.......fff'], FP = { b: dk(fin, .12), f: fin, m: mix(fin, a, .3), w: lt(fin, .4) };
  for (const s of [-1, 1]) { const g = group(s * .6, -LONG[5] + .4, 0); g.rotation.z = -s * .5; g.add(vox(R, .8, FP, s * 4.4, .6, 0, { flip: s < 0 })); g.rotation.y = -s * .12; p.add(swing(m, g, { drag: .4, k: 34, c: 5, wag: .12 * s, phase: 1 })); flukes.push(m.secondary[m.secondary.length - 1]); }
  // ---- comb and mirror: what every mermaid has with her
  const gold = 0xf9c22b, comb = group(0, -(m.dims.segPx - 1.4), 1.2, vox(['gggggg', 'gppppg', 'g.g.g.', 'g.g.g.'], .8, { g: gold, p: 0xfff0f6 }, 0, 1, 0)), glass = group(0, -(m.dims.segPx - 1.2), 1.6, vox(['.ggg.', 'gwwbg', 'gwbbg', 'gbbwg', '.ggg.', '..g..', '..g..', '..p..'], .9, { g: gold, w: 0xffffff, b: 0xa8e4f7, p: 0xff9ac0 }, 0, 6, 0)); glass.rotation.x = -1.25; glass.rotation.y = 3.14159;
  bake(m); comb.visible = glass.visible = false; m.P.armR.lower.add(comb); m.P.armL.lower.add(glass); m.comb = on => { comb.visible = glass.visible = on; }; m.gl = 1; m.left = new THREE.Group(); m.left.position.y = -(m.dims.segPx - 1) * PX; m.P.armL.lower.add(m.left);
  m.fishtail = links; m.extra = q => {
    const th = (q.rt + q.lt) / 2, kn = (q.rk + q.lk) / 2, fl = q.lash; links.forEach((o, i) => { o.base[0] = i ? kn * BEND[i] : th; o.base[2] = i ? fl * .16 : fl * .1; }); for (const o of flukes) o.base[0] = Math.max(-.5, Math.min(.7, kn * .35 - th * .15));
  }; return m;
}
