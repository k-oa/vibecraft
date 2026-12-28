// Skin painter: turns an appearance record into a 64x64 skin (Minecraft layout, client/render/models/character.js).
// Layers, in order: skin -> outfit (base + outer layer) -> hair (head base + outer layer). The face itself is client/render/models/face.js.
// All designs are original pixel art. Each list entry of appearance.json is painted by the function with its id here.
// Style rule: no random pixels. Shapes are flat colours with one shadow and one light tone, placed on purpose; 3D parts
// (parts.js) use the same pixel size as the skin.
import { faceRect, dimsOf } from '../../../client/render/models/character.js';

// ---- colours
export const hex = n => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
const rgb = n => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const pack = (r, g, b) => (Math.max(0, Math.min(255, Math.round(r))) << 16) | (Math.max(0, Math.min(255, Math.round(g))) << 8) | Math.max(0, Math.min(255, Math.round(b)));
export const shade = (n, k) => { const [r, g, b] = rgb(n); return pack(r * k, g * k, b * k); };
export const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return pack(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t); };
const WHITE = 0xffffff, LASH = 0x2a1f2d, EYE_W = 0xf6f4f2;
/** clean cloth shading: shadows lean to violet, lights to warm cream, so flat colours keep their life */
export const dk = (n, t = .2) => mix(shade(n, 1 - t), 0x3a2a78, t * .4);
export const lt = (n, t = .25) => mix(n, 0xfff6dc, t);

const SIDES = ['front', 'right', 'back', 'left'];
/** drawing on a skin canvas in part/face coordinates (x right as seen from outside the face, y down) */
function painter(canvas, dims) {
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const R = (part, layer, face) => faceRect(part, layer, face, dims);
  const P = {
    g, dims,
    size: (part, face) => { const r = R(part, 'base', face); return [r[2], r[3]]; },
    rect(part, layer, face, x, y, w, h, col) {
      const r = R(part, layer, face), x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(r[2], x + w), y1 = Math.min(r[3], y + h);
      if (x1 <= x0 || y1 <= y0) return;
      if (col === null) g.clearRect(r[0] + x0, r[1] + y0, x1 - x0, y1 - y0); else { g.fillStyle = hex(col); g.fillRect(r[0] + x0, r[1] + y0, x1 - x0, y1 - y0); }
    },
    px(part, layer, face, x, y, col) { P.rect(part, layer, face, x, y, 1, 1, col); },
    /** rows y..y+h on the four sides */
    band(part, layer, y, h, col) { for (const f of SIDES) { const [w] = P.size(part, f); P.rect(part, layer, f, 0, y, w, h, col); } },
    /** every face */
    all(part, layer, col) { for (const f of [...SIDES, 'top', 'bottom']) { const [w, h] = P.size(part, f); P.rect(part, layer, f, 0, 0, w, h, col); } },
    /** a clean cloth fill on rows y..y+h of the four sides: flat, with a soft shadow on the outer columns of front and back */
    sides(part, layer, y, h, col, soft = true) { for (const f of SIDES) { const [w] = P.size(part, f); P.rect(part, layer, f, 0, y, w, h, col); if (soft && (f === 'front' || f === 'back') && w > 4) { const s = dk(col, .1); P.rect(part, layer, f, 0, y, 1, h, s); P.rect(part, layer, f, w - 1, y, 1, h, s); } } },
    /** pixels from rows of characters: pal maps a character to a colour, anything else is left alone */
    art(part, layer, face, x, y, rows, pal) { rows.forEach((r, j) => [...r].forEach((ch, i) => { if (pal[ch] !== undefined) P.px(part, layer, face, x + i, y + j, pal[ch]); })); },
  };
  return P;
}
const ARMS = ['armL', 'armR'], LEGS = ['legL', 'legR'], GOLD = 0xf9c22b, CREAM = 0xfff3e0, INK = 0x2e222f;
const waist = S => Math.round(S * .62);
const skinV = (P, pts) => { for (const [x, y] of pts) P.px('body', 'base', 'front', x, y, P.skin); };

// ---- building blocks shared by the outfits
const torso = (P, d, c) => { P.all('body', 'base', c); P.sides('body', 'base', 0, d.size, c); P.band('body', 'base', d.size - 1, 1, dk(c, .16)); };
const belt = (P, y, c, buckle) => { P.band('body', 'base', y, 1, c); if (buckle !== undefined) P.rect('body', 'base', 'front', 3, y, 2, 1, buckle); };
/** sleeve on rows 0..len of both arms, with an optional cuff on its last row */
const sleeves = (P, d, len, c, cuff) => { for (const a of ARMS) { P.sides(a, 'base', 0, len, c); P.rect(a, 'base', 'top', 0, 0, 4, 4, c); P.band(a, 'base', len - 1, 1, cuff ?? dk(c, .16)); } };
const gloves = (P, d, rows, c, cuff) => { for (const a of ARMS) { P.sides(a, 'base', d.size - rows, rows, c); P.rect(a, 'base', 'bottom', 0, 0, 4, 4, c); if (cuff !== undefined) P.band(a, 'base', d.size - rows, 1, cuff); } };
const pants = (P, d, c) => { for (const l of LEGS) { P.all(l, 'base', c); P.sides(l, 'base', 0, d.size, c); for (const f of ['front', 'back']) P.rect(l, 'base', f, l === 'legL' ? 0 : 3, 0, 1, d.size, dk(c, .14)); } };
const boots = (P, d, rows, c, cuff) => { for (const l of LEGS) { P.sides(l, 'base', d.size - rows, rows, c); P.band(l, 'base', d.size - 1, 1, dk(c, .3)); P.rect(l, 'base', 'bottom', 0, 0, 4, 4, dk(c, .3)); if (cuff !== undefined) P.band(l, 'outer', d.size - rows, 1, cuff); } };
const shoulders = (P, rows, c, trim) => { for (const a of ARMS) { P.sides(a, 'outer', 0, rows, c); P.rect(a, 'outer', 'top', 0, 0, 4, 4, lt(c)); P.band(a, 'outer', rows - 1, 1, trim ?? dk(c, .25)); } };

/** the mark of a succubus: a heart with small wings, low on the belly */
const crest = (P, y, B, skin) => { const h = mix(B, 0xff4fa6, .55), g = mix(h, skin, .5); P.art('body', 'base', 'front', 0, y, ['..h..h..', '.ghllhg.', '...hh...'], { h, l: 0xffb0d8, g }); };
/** a laced corset with a sweetheart neckline, bare shoulders */
const corset = (P, d, A, B) => {
  const l = lt(A, .22), s = dk(A, .25), lace = lt(B, .28), pal = { a: A, s, l, b: B, w: lace }, F = (y, rows, p) => P.art('body', 'base', 'front', 0, y, rows, p), K = (y, rows, p) => P.art('body', 'base', 'back', 0, y, rows, p);
  F(1, ['ww....ww', 'aaw..waa', 'aalbblaa', 'aalaalaa', 'saabbaas'], pal); K(2, ['wwwwwwww', 'aabaabaa', 'aaabbaaa', 'saabbaas'], pal); for (const f of ['left', 'right']) { P.rect('body', 'base', f, 0, 2, 4, 4, A); P.rect('body', 'base', f, 0, 2, 4, 1, lace); P.rect('body', 'base', f, 0, 5, 4, 1, s); }
};
/** a thigh high, bare only right under the hem: solid, stripe or net */
const thighHigh = (P, d, g, A, B, skin, kind, from = 2) => {
  const S = d.size, s = dk(A, .25), lace = lt(B, .28); P.sides(g, 'base', from + 1, S - from - 1, kind === 'net' ? mix(skin, A, .12) : A, false); P.band(g, 'base', from, 1, lace); P.band(g, 'outer', from, 1, lace);
  if (kind === 'net') for (const f of SIDES) for (let y = from + 2; y < S - 2; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2) P.px(g, 'base', f, x, y, mix(A, skin, .18));
  if (kind === 'stripe') for (let y = from + 2; y < S - 2; y += 2) P.band(g, 'base', y, 1, B); if (kind === 'solid') { P.rect(g, 'base', 'back', 1, from + 2, 1, S - from - 4, B); P.rect(g, 'base', 'front', 1, from + 3, 1, 3, lt(A, .3)); }
  P.band(g, 'base', S - 2, 2, s); P.px(g, 'base', 'front', 1, S - 2, B); P.rect(g, 'base', 'bottom', 0, 0, 4, 4, s);
};
/** bare thighs with garters, a band of lace, sheer stockings and boots over the knee; from = the row where the band lies */
const stockings = (P, d, A, B, skin, sheer, from) => { const S = d.size; for (const g of LEGS) { P.all(g, 'base', skin); P.rect(g, 'base', 'top', 0, 0, 4, 4, dk(A, .1)); P.rect(g, 'base', 'front', 1, 0, 1, from - 1, A); P.rect(g, 'base', 'back', 2, 0, 1, from - 1, A); P.sides(g, 'base', from, S - from, sheer); P.band(g, 'base', from - 1, 1, lt(B, .28)); P.band(g, 'base', from, 1, A); } boots(P, d, S - from - 1, dk(A, .06), B); for (const g of LEGS) { P.rect(g, 'base', 'front', 1, from + 2, 1, S - from - 4, lt(A, .3)); for (let y = from + 3; y < S - 2; y += 2) P.px(g, 'base', 'front', 2, y, B); P.rect(g, 'base', 'back', 0, S - 1, 4, 1, B); } };
const longGloves = (P, d, c, cuff, rows) => { for (const a of ARMS) { P.sides(a, 'base', d.size - rows, rows, c); P.band(a, 'base', d.size - rows, 1, cuff); P.rect(a, 'base', 'front', 1, d.size - rows + 1, 1, rows - 3, lt(c, .24)); P.rect(a, 'base', 'bottom', 0, 0, 4, 4, c); } };

// ---- outfits: (P, dims, A primary, B accent, skin, male) -> paint
// OUTFIT_STYLE says which 3D parts parts.js adds: skirt short | knee | long | gown (tiers, apron, split: open in front);
// legSwing < 1 = smaller steps (long skirts clip less); sleeves: wide sleeves; cape: colour 'A' | 'B'; collar: raised
// collar; pads: plate | spike | sode shoulder pieces; wings, puff (round tail), scarf, stole, gear, kigu (animal hood), tails (coat tails)
export const OUTFIT_STYLE = {
  tribal: { skirt: 'short' }, adventurer: { satchel: true }, maid: { skirt: 'knee', apron: true, tiers: 2 }, mage: { skirt: 'long', legSwing: .6, sleeves: true, trim: true }, ranger: { skirt: 'short', cape: 'A', capeLen: .8 },
  kimono: { skirt: 'long', sleeves: true, legSwing: .5, obi: true }, sweater: { collar: 'roll' }, knight: { pads: 'plate', cape: 'B' }, princess: { skirt: 'gown', legSwing: .5, tiers: 2 },
  idol: { skirt: 'short', tiers: 2, bowBack: true }, witch: { skirt: 'knee', cape: 'A', capeLen: .7 },
  hero: { cape: 'B', pads: 'plate', padOne: true, skirt: 'short' }, demonlord: { cape: 'B', capeLen: 1.7, collar: 'high', pads: 'spike' }, priestess: { skirt: 'long', legSwing: .6, sleeves: true, stole: true }, receptionist: { skirt: 'knee', slim: true },
  samurai: { pads: 'sode', skirt: 'short', plates: true }, ninja: { scarf: true }, darkknight: { pads: 'spike', cape: 'B' }, pirate: { tails: 'A', collar: 'coat' },
  bunny: { puff: 0xffffff, tails: 'A' }, gothic: { skirt: 'knee', tiers: 2, collar: 'lace' }, swim: {}, steampunk: { tails: 'A', gear: true, collar: 'coat' }, succubus: { wings: true }, succubus_shorts: { wings: 'fold', belts: 2 }, succubus_trousers: { wings: 'fold', belts: 1 }, mermaid: {}, kigurumi: { kigu: true }, blazer: { skirtFemale: 'short', collar: 'coat', plaid: true },
};
const OUTFITS = {
  mime(P, d, A, B) {   // a sailor's stripes, high trousers on braces, white gloves, dancing shoes
    const S = d.size, w = waist(S), W = 0xf7f3ee, line = (part, y) => P.band(part, 'base', y, 1, A), buckle = 0xf9c22b;
    torso(P, d, W); for (let y = 1; y < w; y += 2) line('body', y); P.rect('body', 'base', 'front', 2, 0, 4, 1, P.skin);
    P.sides('body', 'base', w, S - w, A); P.band('body', 'base', w, 1, lt(A, .14)); for (const x of [1, 6]) { P.rect('body', 'outer', 'front', x, 0, 1, w + 1, B); P.rect('body', 'outer', 'back', x === 1 ? 2 : 5, 0, 1, w + 1, B); P.rect('body', 'outer', 'top', x, 0, 1, 4, B); P.px('body', 'outer', 'front', x, w, buckle); }
    sleeves(P, d, S - 3, W, W); for (const a of ARMS) for (let y = 1; y < S - 3; y += 2) line(a, y); gloves(P, d, 3, 0xffffff, 0xdfe3ec); pants(P, d, A); for (const l of LEGS) P.band(l, 'base', S - 3, 1, W); boots(P, d, 2, dk(A, .35));
  },
  tribal(P, d, A, B, skin, male) {   // hides sewn together: jagged hems, a painted zigzag, a necklace of teeth, wrapped shins
    const S = d.size, w = waist(S), s = dk(A, .18), l = lt(A, .28), bone = 0xfdf6e6;
    torso(P, d, A); for (const f of ['front', 'back']) { P.rect('body', 'base', f, 0, w - 2, 8, 1, s); for (let x = 0; x < 8; x++) P.px('body', 'base', f, x, w - 2 + (x % 2), B); for (const [x, y] of [[1, 2], [5, 1], [6, 3], [2, w - 4]]) P.px('body', 'base', f, x, y, l); }
    if (male) { for (const f of ['front', 'back']) for (let i = 0; i < 4; i++) P.rect('body', 'base', f, f === 'front' ? 5 + i - 1 : 0, i, 4 - i, 1, skin); P.rect('body', 'base', 'left', 0, 0, 4, 3, skin); P.rect('body', 'base', 'top', 4, 0, 4, 4, skin); }   // over one shoulder
    P.art('body', 'outer', 'front', 1, 0, ['k....k', 'bkbbkb', '..b.b.'], { k: 0x7a3045, b: bone });
    belt(P, w, 0x7a3045, bone); P.band('body', 'base', w + 1, 1, s); const sl = a => { P.sides(a, 'base', 0, 3, A); P.rect(a, 'base', 'top', 0, 0, 4, 4, l); for (const f of SIDES) for (let x = 0; x < 4; x += 2) P.px(a, 'base', f, x, 3, A); };
    sl('armR'); if (!male) sl('armL'); for (const a of ARMS) { P.band(a, 'base', S - 4, 1, B); P.band(a, 'base', S - 3, 1, bone); }
    for (const g of LEGS) { P.sides(g, 'base', 0, Math.round(S * .42), s); P.sides(g, 'base', S - 5, 5, 0x9e6a48); P.band(g, 'base', S - 4, 1, bone); P.band(g, 'base', S - 2, 1, 0x7a4a36); P.band(g, 'outer', S - 5, 1, l); P.rect(g, 'base', 'bottom', 0, 0, 4, 4, 0x7a4a36); }
  },
  adventurer(P, d, A, B) {
    const S = d.size, w = waist(S);
    torso(P, d, A); skinV(P, [[3, 0], [4, 0]]); P.art('body', 'base', 'front', 2, 0, ['l..l', '.ll.'], { l: lt(A, .45) });
    for (let i = 0; i < w; i++) { const x = Math.min(7, Math.round(i * 7 / (w - 1))); P.px('body', 'outer', 'front', x, i, B); P.px('body', 'outer', 'back', 7 - x, i, B); }   // satchel strap
    belt(P, w, dk(B, .15), GOLD); sleeves(P, d, d.segPx, A, lt(A, .4)); gloves(P, d, 3, B, lt(B, .3));
    pants(P, d, 0xead9b8); boots(P, d, Math.round(S * .42), B, lt(B, .3));
  },
  maid(P, d, A, B) {
    const S = d.size, w = waist(S), s = dk(B, .1);
    torso(P, d, A); P.rect('body', 'base', 'front', 2, 0, 4, 1, B); P.rect('body', 'base', 'back', 1, 0, 6, 1, B);
    P.rect('body', 'base', 'front', 2, 2, 4, w - 2, B); P.rect('body', 'base', 'front', 1, w, 6, S - w, B); P.rect('body', 'base', 'front', 2, w - 1, 4, 1, s);
    for (const x of [1, 6]) { P.rect('body', 'outer', 'front', x, 0, 1, w, B); P.rect('body', 'outer', 'back', x, 0, 1, w, B); P.rect('body', 'outer', 'top', x, 0, 1, 4, B); }   // frilled straps
    P.band('body', 'base', w, 1, B); P.art('body', 'outer', 'back', 1, w - 1, ['BB..BB', '.sBBs.', 'BB..BB'], { B, s });
    P.art('body', 'outer', 'front', 3, 1, ['rr'], { r: 0xe83b3b });
    sleeves(P, d, S - 1, A, B); shoulders(P, 3, A, B); pants(P, d, B); for (const l of LEGS) P.band(l, 'base', Math.round(S * .3), 1, A); boots(P, d, 2, A);
  },
  mage(P, d, A, B) {
    const S = d.size, w = waist(S), n = dk(A, .3);
    torso(P, d, A); P.art('body', 'base', 'front', 1, 0, ['BnnnnB', '.BnnB.', '..BB..'], { B, n }); belt(P, w, B); P.rect('body', 'base', 'front', 3, w + 1, 2, S - w - 1, B);
    P.art('body', 'base', 'back', 2, 2, ['.BB.', 'B..B', 'B...', '.BB.'], { B }); P.art('body', 'outer', 'front', 3, w - 1, ['cc', 'cc'], { c: 0x30e1b9 });   // moon on the back, a glowing brooch
    sleeves(P, d, S - 1, A, B); pants(P, d, n); boots(P, d, 2, 0x7a3045);
  },
  ranger(P, d, A, B) {
    const S = d.size, w = waist(S), l = lt(A, .3);
    torso(P, d, A); P.art('body', 'base', 'front', 2, 0, ['lssl', '.ll.'], { l, s: P.skin }); P.art('body', 'base', 'front', 1, 3, ['l....l', '.l..l.', '..ll..'], { l });   // leaf embroidery
    belt(P, w, B, GOLD); sleeves(P, d, d.segPx, A, l); gloves(P, d, d.segPx - 1, B, lt(B, .35)); for (const a of ARMS) P.rect(a, 'base', 'front', 1, S - 3, 1, 1, GOLD);
    pants(P, d, dk(A, .38)); boots(P, d, Math.round(S * .5), B, lt(B, .35));
  },
  kimono(P, d, A, B) {
    const S = d.size, w = waist(S), l = lt(A, .5), k = CREAM;
    const flower = (part, face, x, y) => P.art(part, 'base', face, x, y, ['.l.', 'lgl', '.l.'], { l, g: GOLD });
    torso(P, d, A); P.art('body', 'base', 'front', 1, 0, ['kssssk', '.kssk.', '..kk..', '...k..'], { k, s: P.skin }); P.rect('body', 'base', 'back', 2, 0, 4, 1, k);
    flower('body', 'back', 1, 1); P.band('body', 'base', w - 2, 4, B); P.band('body', 'base', w - 2, 1, lt(B, .3)); P.band('body', 'base', w, 1, GOLD); P.rect('body', 'base', 'front', 3, w, 2, 1, 0xff6b6b);
    if (S > w + 3) flower('body', 'front', 5, w + 2);
    sleeves(P, d, S - 1, A, k); for (const a of ARMS) flower(a, 'left', 0, 2); pants(P, d, A); for (const g of LEGS) { P.band(g, 'base', S - 3, 2, k); P.band(g, 'base', S - 1, 1, 0x9e4539); P.rect(g, 'base', 'bottom', 0, 0, 4, 4, 0x9e4539); }
  },
  sweater(P, d, A, B) {
    const S = d.size, s = dk(A, .12), l = lt(A, .4), y = Math.round(S * .3);
    torso(P, d, A);
    for (const f of SIDES) { const [n] = P.size('body', f); P.rect('body', 'outer', f, 0, 0, n, S, A); P.rect('body', 'outer', f, 0, S - 2, n, 2, s); for (let x = 0; x < n; x++) { P.px('body', 'outer', f, x, y + (x % 2), l); P.px('body', 'outer', f, x, y + 3 - (x % 2), l); } }   // one knitted zigzag band
    P.rect('body', 'outer', 'top', 0, 0, 8, 4, A); for (const a of ARMS) { P.all(a, 'base', A); P.sides(a, 'outer', 0, S - 1, A); P.rect(a, 'outer', 'top', 0, 0, 4, 4, A); P.band(a, 'outer', S - 3, 2, s); }
    pants(P, d, B); boots(P, d, 3, 0xcd683d, CREAM);
  },
  knight(P, d, A, B) {
    const S = d.size, w = waist(S), l = lt(A, .5), s = dk(A, .28), m = dk(A, .45);
    torso(P, d, m); for (const f of SIDES) { const [n] = P.size('body', f); P.rect('body', 'outer', f, 0, 0, n, w, A); P.rect('body', 'outer', f, 0, w - 1, n, 1, s); }
    P.rect('body', 'outer', 'top', 0, 0, 8, 4, A); P.art('body', 'outer', 'front', 1, 1, ['l.GG.s', 'lGGGGs', 'l.GG.s', 'l.GG.s'], { l, s, G: GOLD });   // cuirass with a golden cross
    P.rect('body', 'outer', 'front', 2, w, 4, S - w, B); P.rect('body', 'outer', 'back', 2, w, 4, S - w, B); P.rect('body', 'outer', 'front', 2, S - 1, 4, 1, GOLD); P.band('body', 'base', w, 1, 0x7a3045);
    sleeves(P, d, S, m); shoulders(P, 3, A, s); for (const a of ARMS) { P.sides(a, 'outer', S - 4, 4, A); P.band(a, 'outer', S - 4, 1, GOLD); }
    pants(P, d, m); for (const g of LEGS) { P.sides(g, 'outer', d.segPx - 1, S - d.segPx + 1, A); P.rect(g, 'outer', 'front', 1, d.segPx - 1, 2, 2, l); P.band(g, 'outer', S - 1, 1, s); P.rect(g, 'base', 'bottom', 0, 0, 4, 4, s); }
  },
  princess(P, d, A, B, skin) {
    const S = d.size, w = waist(S), l = lt(A, .5);
    torso(P, d, A); P.band('body', 'base', 0, 1, skin); P.rect('body', 'base', 'front', 0, 1, 8, 1, l); P.rect('body', 'base', 'back', 0, 1, 8, 1, l); P.rect('body', 'base', 'front', 3, 1, 2, 1, 0x4d9be6);
    for (let y = 3; y < w; y++) P.rect('body', 'base', 'front', 3, y, 2, 1, y % 2 ? l : B); P.band('body', 'base', w, 1, B);
    for (const a of ARMS) { P.all(a, 'base', skin); P.sides(a, 'outer', 0, 3, l); P.band(a, 'outer', 2, 1, B); P.sides(a, 'base', d.segPx - 1, S, 0xfff7fb); P.band(a, 'base', d.segPx - 1, 1, B); }
    pants(P, d, l); boots(P, d, 2, B);
  },
  idol(P, d, A, B, skin) {
    const S = d.size, w = waist(S), s = dk(A, .22);
    torso(P, d, A); P.rect('body', 'base', 'front', 1, 0, 6, 1, B); P.rect('body', 'base', 'back', 1, 0, 6, 1, B); P.art('body', 'outer', 'front', 2, 1, ['c..c', 'cggc', 'c..c'], { c: 0x4d9be6, g: GOLD });
    P.rect('body', 'base', 'front', 3, 4, 2, w - 4, B); for (let y = 4; y < w; y += 2) P.px('body', 'base', 'front', 4, y, GOLD); belt(P, w, B, GOLD);
    for (const a of ARMS) { P.all(a, 'base', skin); P.sides(a, 'outer', 0, 2, B); P.rect(a, 'outer', 'top', 0, 0, 4, 4, A); P.band(a, 'base', S - 3, 2, A); P.band(a, 'base', S - 3, 1, B); }
    for (const g of LEGS) { P.all(g, 'base', skin); P.sides(g, 'base', d.segPx - 2, S, B); P.band(g, 'base', d.segPx - 2, 1, A); } boots(P, d, 3, A, B);
  },
  witch(P, d, A, B) {
    const S = d.size, w = waist(S);
    torso(P, d, A); P.art('body', 'base', 'front', 2, 0, ['BssB', '.BB.'], { B, s: P.skin }); for (let y = 2; y < w; y++) { P.px('body', 'base', 'front', 2 + (y % 2), y, B); P.px('body', 'base', 'front', 5 - (y % 2), y, B); }
    belt(P, w, dk(A, .4), GOLD); sleeves(P, d, S - 1, A, B); shoulders(P, 2, A, B);
    for (const l of LEGS) { P.all(l, 'base', A); for (let y = 0; y < S; y += 4) P.band(l, 'base', y, 2, B); } boots(P, d, 3, INK, B);
  },
  // ---- isekai
  hero(P, d, A, B) {
    const S = d.size, w = waist(S), l = lt(A, .4), W = 0xf4f0ff;
    torso(P, d, A); P.art('body', 'base', 'front', 2, 0, ['GssG', '.GG.'], { G: GOLD, s: P.skin }); P.rect('body', 'outer', 'front', 1, 2, 6, w - 3, 0xc7dcd0); P.art('body', 'outer', 'front', 1, 2, ['w.GG.s', 'w.GG.s', '.w..s.'], { w: WHITE, G: GOLD, s: 0x9babb2 });   // breastplate
    belt(P, w, 0x9e4539, GOLD); sleeves(P, d, S - 2, A, l); gloves(P, d, d.segPx - 1, 0x9e4539, GOLD); pants(P, d, W); boots(P, d, Math.round(S * .5), 0x9e4539, GOLD);
  },
  demonlord(P, d, A, B) {
    const S = d.size, w = waist(S), l = lt(A, .22);
    torso(P, d, A); for (const x of [1, 6]) P.rect('body', 'base', 'front', x, 0, 1, w, GOLD); P.rect('body', 'base', 'front', 2, 0, 4, w, dk(B, .35)); P.art('body', 'outer', 'front', 2, 2, ['B..B', 'BrrB', '.rr.'], { B, r: 0xff5d6c });   // a red core
    belt(P, w, GOLD, 0xff5d6c); P.rect('body', 'base', 'front', 3, w + 1, 2, S, B); sleeves(P, d, S, A, GOLD); for (const a of ARMS) { P.sides(a, 'outer', S - 4, 4, l); P.band(a, 'outer', S - 4, 1, GOLD); }
    pants(P, d, A); boots(P, d, Math.round(S * .5), l, GOLD);
  },
  priestess(P, d, A, B) {
    const S = d.size, w = waist(S), s = dk(A, .12), b = 0x8fd3ff;
    torso(P, d, A); P.rect('body', 'base', 'front', 2, 0, 4, 1, B); P.rect('body', 'base', 'back', 2, 0, 4, 1, B); P.art('body', 'base', 'front', 3, 2, ['BB', 'BB'], { B }); P.rect('body', 'base', 'front', 2, 2, 4, 1, B); P.rect('body', 'base', 'front', 3, 1, 2, 4, B);
    belt(P, w, b, B); sleeves(P, d, S - 1, A, B); pants(P, d, s); boots(P, d, 2, b);
  },
  receptionist(P, d, A, B) {
    const S = d.size, w = waist(S), l = lt(A, .3), s = dk(B, .1);
    torso(P, d, B); for (const f of SIDES) { const [n] = P.size('body', f); P.rect('body', 'base', f, 0, 2, n, S, A); } P.art('body', 'base', 'front', 2, 0, ['BBBB', 'BBBB', '.BB.'], { B }); P.rect('body', 'base', 'front', 2, 1, 1, 2, l); P.rect('body', 'base', 'front', 5, 1, 1, 2, l);
    P.art('body', 'outer', 'front', 2, 0, ['r..r', '.rr.', 'r..r'], { r: 0xe83b3b }); for (let y = 4; y < w; y += 2) P.px('body', 'base', 'front', 4, y, GOLD); P.rect('body', 'outer', 'front', 6, 3, 1, 1, GOLD); belt(P, w, dk(A, .25));
    sleeves(P, d, S - 1, B, l); pants(P, d, 0x484a77); boots(P, d, 3, 0x7a3045);
  },
  // ---- warriors
  samurai(P, d, A, B) {
    const S = d.size, w = waist(S), l = lt(A, .25), s = dk(A, .28);
    torso(P, d, A); for (let y = 1; y < w; y++) P.band('body', 'base', y, 1, y % 2 ? A : s); P.rect('body', 'base', 'front', 1, 0, 6, 1, GOLD); for (const x of [1, 6]) P.rect('body', 'base', 'front', x, 0, 1, w, B);   // laced lamellae
    P.art('body', 'outer', 'front', 3, 2, ['GG', 'GG'], { G: GOLD }); P.band('body', 'base', w, 2, B); P.rect('body', 'base', 'front', 2, w, 4, 1, GOLD); sleeves(P, d, S, B); for (const a of ARMS) { P.sides(a, 'outer', d.segPx, S - d.segPx - 1, A); P.band(a, 'outer', d.segPx, 1, GOLD); P.band(a, 'outer', d.segPx + 2, 1, s); }
    pants(P, d, B); for (const g of LEGS) { P.sides(g, 'outer', d.segPx, S - d.segPx - 1, A); P.rect(g, 'outer', 'front', 1, d.segPx, 2, S - d.segPx - 1, l); P.band(g, 'outer', d.segPx, 1, GOLD); P.band(g, 'base', S - 1, 1, 0xead9b8); }
  },
  ninja(P, d, A, B) {
    const S = d.size, w = waist(S), l = lt(A, .18), g = dk(A, .3);
    torso(P, d, A); P.art('body', 'base', 'front', 1, 0, ['l.gg.l', '.lggl.', '..ll..', '...l..'], { l, g }); P.band('body', 'base', w, 1, B); P.rect('body', 'outer', 'front', 5, w, 1, 3, B);
    sleeves(P, d, S, A); for (const a of ARMS) { for (let y = d.segPx; y < S - 1; y += 2) P.band(a, 'base', y, 1, l); P.sides(a, 'outer', d.segPx + 1, 3, 0x9babb2); P.band(a, 'outer', d.segPx + 3, 1, 0x7f708a); }
    pants(P, d, A); for (const k of LEGS) { P.band(k, 'outer', d.segPx - 2, 1, B); for (let y = d.segPx + 1; y < S - 1; y += 2) P.band(k, 'base', y, 1, l); P.band(k, 'base', S - 1, 1, g); }
  },
  darkknight(P, d, A, B) {
    const S = d.size, w = waist(S), l = lt(A, .28), s = dk(A, .35), r = B;
    torso(P, d, s); for (const f of SIDES) { const [n] = P.size('body', f); P.rect('body', 'outer', f, 0, 0, n, w, A); P.rect('body', 'outer', f, 0, w - 1, n, 1, s); } P.rect('body', 'outer', 'top', 0, 0, 8, 4, A);
    P.art('body', 'outer', 'front', 1, 1, ['l....s', 'lr..rs', '.lrrs.', '..rr..'], { l, s, r }); belt(P, w, r, l); P.rect('body', 'outer', 'front', 2, w, 4, S - w, s); P.rect('body', 'outer', 'front', 3, w, 2, S - w, r);
    sleeves(P, d, S, s); shoulders(P, 3, A, r); for (const a of ARMS) { P.sides(a, 'outer', S - 4, 4, A); P.band(a, 'outer', S - 4, 1, l); }
    pants(P, d, s); for (const g of LEGS) { P.sides(g, 'outer', d.segPx - 1, S - d.segPx + 1, A); P.rect(g, 'outer', 'front', 1, d.segPx - 1, 2, 1, r); P.rect(g, 'outer', 'front', 1, d.segPx, 1, 3, l); P.band(g, 'outer', S - 1, 1, s); }
  },
  pirate(P, d, A, B) {
    const S = d.size, w = waist(S), s = dk(A, .25);
    torso(P, d, A); P.rect('body', 'base', 'front', 2, 0, 4, w, CREAM); P.art('body', 'base', 'front', 2, 0, ['.ss.', '.ss.'], { s: P.skin }); P.art('body', 'base', 'front', 3, 2, ['cc', '..', 'cc'], { c: dk(CREAM, .18) });
    for (const x of [1, 6]) for (let y = 1; y < S; y += 2) P.px('body', 'base', 'front', x, y, B); P.rect('body', 'base', 'front', 2, w - 1, 4, 2, 0x4d9be6); P.rect('body', 'base', 'front', 2, w + 1, 4, S, INK); belt(P, w, 0x7a3045, B);
    sleeves(P, d, S - 1, A, CREAM); for (const a of ARMS) P.band(a, 'outer', S - 4, 2, B); pants(P, d, 0x484a77); boots(P, d, Math.round(S * .55), INK, 0x7a3045);
  },
  // ---- requested costumes
  bunny(P, d, A, B, skin) {
    const S = d.size, w = waist(S), l = mix(A, WHITE, .5), m = mix(A, WHITE, .2);
    P.all('body', 'base', A); P.sides('body', 'base', 0, S, A); P.band('body', 'base', 0, 2, skin); P.rect('body', 'base', 'top', 0, 0, 8, 4, skin); P.rect('body', 'base', 'front', 3, 2, 2, 1, skin); P.rect('body', 'base', 'back', 1, 2, 6, 2, skin);
    P.rect('body', 'base', 'front', 1, 3, 1, w - 2, l); P.rect('body', 'base', 'front', 2, 3, 1, 1, l); P.rect('body', 'base', 'front', 6, 4, 1, w - 3, m); for (const f of ['left', 'right']) P.rect('body', 'base', f, 1, 3, 1, S - 4, m);   // glossy highlights
    P.band('body', 'outer', 0, 1, B); P.art('body', 'outer', 'front', 2, 0, ['rBBr', '.rr.'], { r: 0xe83b3b, B });                                                    // collar and bow tie
    for (const a of ARMS) { P.all(a, 'base', skin); P.band(a, 'outer', S - 3, 2, B); P.px(a, 'outer', 'front', 1, S - 2, GOLD); }
    const net = mix(skin, A, .72); for (const g of LEGS) { P.all(g, 'base', mix(skin, A, .16)); for (const f of SIDES) for (let y = 0; y < S; y++) for (let x = 0; x < 4; x++) if ((x + y) % 4 === 0 || (x - y + 40) % 4 === 0) P.px(g, 'base', f, x, y, net); } boots(P, d, 2, A);   // fishnets: a regular diamond grid
  },
  gothic(P, d, A, B, skin) {
    const S = d.size, w = waist(S), l = lt(B, .35), s = dk(B, .25);
    torso(P, d, A); P.rect('body', 'base', 'front', 2, 0, 4, 1, skin); P.rect('body', 'base', 'front', 1, 1, 6, 1, CREAM); P.rect('body', 'base', 'back', 1, 0, 6, 1, CREAM);
    for (const f of ['front', 'back']) { P.rect('body', 'base', f, 1, 2, 6, w - 1, B); P.rect('body', 'base', f, 1, 2, 1, w - 1, l); P.rect('body', 'base', f, 6, 2, 1, w - 1, s); for (let y = 2; y < w; y++) P.rect('body', 'base', f, 3, y, 2, 1, y % 2 ? CREAM : dk(A, .2)); }   // corset with lacing
    P.band('body', 'base', w + 1, 1, A); P.art('body', 'outer', 'front', 3, 0, ['gg', 'rr'], { g: GOLD, r: 0xff5d6c }); sleeves(P, d, S - 1, A, CREAM); shoulders(P, 3, A, B); pants(P, d, A); for (const g of LEGS) P.band(g, 'base', d.segPx - 1, 1, B); boots(P, d, Math.round(S * .4), dk(A, .3), B);
  },
  swim(P, d, A, B, skin, male) {
    const S = d.size, w = waist(S), l = lt(A, .4), s = dk(A, .2);
    for (const p of ['body', ...ARMS, ...LEGS]) P.all(p, 'base', skin);
    if (male) { P.sides('body', 'base', w, S - w, A); P.band('body', 'base', w, 1, B); P.rect('body', 'base', 'front', 3, w, 1, 2, B); for (const g of LEGS) { P.sides(g, 'base', 0, d.segPx - 1, A); P.rect(g, 'base', 'top', 0, 0, 4, 4, A); P.band(g, 'base', d.segPx - 2, 1, B); P.rect(g, 'base', g === 'legL' ? 'left' : 'right', 1, 0, 2, d.segPx - 2, l); } }
    else { P.sides('body', 'base', 2, S - 2, A); P.rect('body', 'base', 'bottom', 0, 0, 8, 4, A); for (const f of ['front', 'back']) { for (const x of [1, 6]) P.rect('body', 'base', f, x, 0, 1, 2, B); P.rect('body', 'base', f, 0, 2, 8, 1, B); } for (const f of ['left', 'right']) P.rect('body', 'base', f, 0, 0, 4, 2, skin); for (const x of [0, 7]) P.rect('body', 'base', 'front', x, 3, 1, S, s); P.band('body', 'base', w, 1, l); for (const g of LEGS) { P.sides(g, 'base', 0, 2, A); P.band(g, 'base', 1, 1, B); P.rect(g, 'base', 'top', 0, 0, 4, 4, A); } }
    for (const g of LEGS) { P.rect(g, 'base', 'bottom', 0, 0, 4, 4, B); P.rect(g, 'base', 'front', 1, S - 1, 2, 1, B); }
  },
  steampunk(P, d, A, B) {
    const S = d.size, w = waist(S), v = 0x9e4539, vl = 0xcd683d;
    torso(P, d, A); P.rect('body', 'base', 'front', 2, 0, 4, S, v); P.rect('body', 'base', 'front', 2, 0, 4, 2, CREAM); P.art('body', 'outer', 'front', 3, 0, ['tt', 'tt', '.t'], { t: 0x0eaf9b }); P.rect('body', 'base', 'front', 2, 2, 1, w - 2, vl);
    for (let y = 3; y < w; y += 2) P.rect('body', 'base', 'front', 4, y, 1, 1, B); P.art('body', 'outer', 'front', 4, w - 1, ['.B', 'B.'], { B }); belt(P, w, 0x7a3045, B);
    sleeves(P, d, S - 1, A, B); shoulders(P, 2, A, B); gloves(P, d, 2, 0x7a3045); pants(P, d, 0x625565); for (const g of LEGS) P.rect(g, 'base', g === 'legL' ? 'left' : 'right', 1, 0, 1, S, 0x7f708a); boots(P, d, Math.round(S * .42), 0x7a3045, B);
  },
  /* a laced corset with a sweetheart neckline, bare shoulders and midriff, briefs cut high, garters, stockings, boots over the knee; he wears an open waistcoat. The crest glows on the belly */
  succubus(P, d, A, B, skin, male) {
    const S = d.size, l = lt(A, .22), s = dk(A, .25), lace = lt(B, .28), sheer = mix(A, skin, .3), F = (y, rows, pal) => P.art('body', 'base', 'front', 0, y, rows, pal), K = (y, rows, pal) => P.art('body', 'base', 'back', 0, y, rows, pal), pal = { a: A, s, l, b: B, w: lace, g: GOLD };
    if (male) {
      F(0, ['ab....ba', 'ab....ba', 'ab....ba', 'ab....ba', 'ab....ba', 'aab..baa'], pal); for (const f of ['back', 'left', 'right']) { const [n] = P.size('body', f); P.rect('body', 'base', f, 0, 0, n, 6, A); P.rect('body', 'base', f, 0, 5, n, 1, B); } P.rect('body', 'base', 'top', 0, 0, 2, 4, A); P.rect('body', 'base', 'top', 6, 0, 2, 4, A);
      crest(P, 6, B, skin); P.band('body', 'base', S - 3, 3, s); P.band('body', 'base', S - 3, 1, A); P.art('body', 'outer', 'front', 3, S - 3, ['gg', 'gg'], pal);
      pants(P, d, A); for (const g of LEGS) P.rect(g, 'base', g === 'legL' ? 'left' : 'right', 1, 0, 1, S, B); boots(P, d, Math.round(S * .42), s, B);
    } else {
      corset(P, d, A, B); crest(P, 7, B, skin); F(S - 3, ['b......b', 'aa....aa', '.aawwaa.'], pal); K(S - 3, ['b......b', 'aaaaaaaa', 'saaaaaas'], pal); for (const f of ['left', 'right']) { P.rect('body', 'base', f, 0, S - 3, 4, 1, B); P.rect('body', 'base', f, 1, S - 2, 2, 1, A); } P.rect('body', 'base', 'bottom', 0, 0, 8, 4, A);
      P.band('body', 'outer', 0, 1, A); P.rect('body', 'outer', 'front', 3, 0, 2, 1, GOLD); P.px('body', 'base', 'front', 3, 1, B);   // a choker with a drop
      stockings(P, d, A, B, skin, sheer, 5);
    }
    longGloves(P, d, A, lace, male ? S - d.segPx + 1 : S - 3);
  },
  /* the corset over shorts with two crossed belts, off the shoulder; one thigh high is striped, the other is plain and shorter */
  succubus_shorts(P, d, A, B, skin) {
    const S = d.size, lace = lt(B, .28); corset(P, d, A, B); for (const f of ['front', 'back']) P.rect('body', 'base', f, 0, 1, 8, 1, lace); crest(P, 7, B, skin); P.band('body', 'base', S - 2, 2, A); P.rect('body', 'base', 'bottom', 0, 0, 8, 4, A);
    for (const g of LEGS) { P.all(g, 'base', skin); P.sides(g, 'base', 0, 2, A, false); P.rect(g, 'base', 'top', 0, 0, 4, 4, A); P.band(g, 'outer', 1, 1, B); P.px(g, 'base', 'front', 0, 0, lt(A, .3)); } thighHigh(P, d, 'legL', A, B, skin, 'stripe'); thighHigh(P, d, 'legR', A, B, skin, 'solid', 5);
    for (const a of ARMS) { P.all(a, 'base', skin); P.band(a, 'outer', 2, 3, A); P.band(a, 'outer', 2, 1, lace); P.band(a, 'outer', 4, 1, B); P.sides(a, 'base', S - 2, 2, A, false); P.rect(a, 'base', 'bottom', 0, 0, 4, 4, A); }
  },
  /* the corset over one shoulder, trousers with one leg, torn; a net on the other, one long glove */
  succubus_trousers(P, d, A, B, skin) {
    const S = d.size, l = lt(A, .3), lace = lt(B, .28); corset(P, d, A, B); P.art('body', 'base', 'front', 0, 0, ['aab.....', 'aaab....', 'aaaab...'], { a: A, b: B }); P.art('body', 'base', 'back', 4, 0, ['.baa', '.baa'], { a: A, b: B }); P.rect('body', 'base', 'top', 0, 0, 2, 4, A); crest(P, 7, B, skin); P.band('body', 'base', S - 2, 2, A); P.rect('body', 'base', 'bottom', 0, 0, 8, 4, A);
    P.all('legL', 'base', skin); P.band('legL', 'base', 0, 1, A); P.px('legL', 'base', 'front', 1, 1, A); P.px('legL', 'base', 'back', 2, 1, A); P.rect('legL', 'base', 'top', 0, 0, 4, 4, A); thighHigh(P, d, 'legL', A, B, skin, 'net');
    P.all('legR', 'base', A); P.rect('legR', 'base', 'front', 1, 1, 1, S - 5, l); P.rect('legR', 'base', 'right', 1, 0, 1, S - 2, B); P.rect('legR', 'base', 'front', 1, 5, 2, 1, skin); P.rect('legR', 'base', 'front', 0, 7, 3, 1, skin); P.band('legR', 'base', S - 2, 2, dk(A, .25)); P.px('legR', 'base', 'front', 1, S - 2, B);
    P.all('armR', 'base', skin); P.all('armL', 'base', skin); P.sides('armL', 'base', 3, S - 3, A, false); P.band('armL', 'base', 3, 1, lace); P.rect('armL', 'base', 'front', 1, 5, 1, S - 7, l); P.rect('armL', 'base', 'bottom', 0, 0, 4, 4, A);
  },
  /* two shells on a string of pearls (or a pair of sea stars, or a braid of weed): what is below the hips is no leg (vanilla/mermaids) */
  mermaid(P, d, A, B, skin) {
    const S = d.size, pearl = 0xfff6ea, pal = { a: A, d: lt(A, .3), b: B, l: lt(B, .4), p: pearl };
    P.art('body', 'base', 'front', 0, 1, ['..p..p..', 'pllbbllp', 'blbbbblb', '.bb..bb.'], pal); P.rect('body', 'base', 'back', 0, 3, 8, 1, pearl); for (const f of ['left', 'right']) P.rect('body', 'base', f, 0, 3, 4, 1, pearl);
    P.art('body', 'base', 'front', 0, S - 3, ['.a....a.', 'aadaadaa', 'adaadaad'], pal); P.art('body', 'base', 'back', 0, S - 3, ['a..aa..a', 'aadaadaa', 'daadaada'], pal); for (const f of ['left', 'right']) { P.rect('body', 'base', f, 0, S - 2, 4, 2, A); P.px('body', 'base', f, 1, S - 2, pal.d); P.px('body', 'base', f, 3, S - 1, pal.d); }
    for (const a of ARMS) { P.band(a, 'base', S - 3, 1, pearl); P.px(a, 'base', 'front', 1, 3, mix(A, skin, .5)); P.px(a, 'base', 'back', 2, 4, mix(A, skin, .5)); }
  },
  kigurumi(P, d, A, B) {
    const S = d.size, s = dk(A, .16);
    for (const p of ['body', ...ARMS, ...LEGS]) P.all(p, 'base', A);
    for (const f of SIDES) { const [n] = P.size('body', f); P.rect('body', 'outer', f, 0, 0, n, S, A); } P.rect('body', 'outer', 'top', 0, 0, 8, 4, A); P.rect('body', 'outer', 'front', 1, 2, 6, S - 3, B); P.rect('body', 'outer', 'front', 2, 1, 4, 1, B); for (let y = 3; y < S - 1; y += 3) P.rect('body', 'outer', 'front', 1, y, 6, 1, dk(B, .1)); for (let y = 2; y < S; y += 3) P.px('body', 'outer', 'front', 4, y, GOLD);
    for (const a of ARMS) { P.sides(a, 'outer', 0, S - 1, A); P.rect(a, 'outer', 'top', 0, 0, 4, 4, A); P.band(a, 'outer', S - 3, 2, s); } for (const g of LEGS) { P.sides(g, 'outer', 0, S, A); P.band(g, 'outer', S - 2, 2, s); P.rect(g, 'outer', 'front', 1, S - 1, 2, 1, B); P.rect(g, 'base', 'bottom', 0, 0, 4, 4, B); }
  },
  blazer(P, d, A, B, skin, male) {
    const S = d.size, w = waist(S), l = lt(A, .22), pl = male ? 0x7f8bb0 : B;
    torso(P, d, A); P.art('body', 'base', 'front', 1, 0, ['lwttwl', 'lwttwl', '.lttl.', '.lttl.', '..ll..'], { l, w: WHITE, t: B }); P.rect('body', 'base', 'back', 2, 0, 4, 1, WHITE); P.art('body', 'outer', 'front', 6, 3, ['G'], { G: GOLD }); for (let y = 5; y < S - 1; y += 2) P.px('body', 'base', 'front', 4, y, GOLD);
    sleeves(P, d, S - 1, A, WHITE); if (male) { pants(P, d, pl); boots(P, d, 2, 0x7a3045); } else { for (const g of LEGS) { P.all(g, 'base', skin); P.sides(g, 'base', d.segPx - 1, S, dk(A, .15)); P.band(g, 'base', d.segPx - 1, 1, WHITE); } boots(P, d, 2, 0x7a3045); }
  },
};

// ---- hair: base layer (scalp) + outer layer (volume, bangs). Rows: H hair, S shadow between locks, L light, '.' nothing.
// front = rows of the outer front face (bangs), side / back = number of rows covered on the outer sides / back.
// Shading is drawn, not random: a light ring around the crown, locks two or three pixels wide with a thin shadow
// between them, darker ends. hairTone() is shared with the 3D pieces (parts.js) so ponytails match the head.
export const HAIR = {
  short: { front: ['HLLHHLLH', 'HHHSHHHS', 'HS....SH'], side: 3, back: 5 },
  messy: { front: ['HLLHHLHH', 'HHSHHSHH', 'HS.HH.SH', 'S...H..S'], side: 4, back: 6, spikes: true },
  bob: { front: ['HLLHHLLH', 'HHHHHHHH', 'HSHHSHSH', 'H......H', 'H......H', 'S......S'], side: 7, back: 7 },
  long: { front: ['HLLHHLLH', 'HHHSHHHH', 'HH.HHS.H', 'H......H', 'H......H', 'H......H', 'H......H', 'S......S'], side: 8, back: 8, backPanel: .95 },
  ponytail: { front: ['HLLHHLLH', 'HHSHHHSH', 'HS....HH', 'S......S'], side: 3, back: 6, ponytail: true },
  twintails: { front: ['HLLHHLLH', 'HHSHHSHH', 'HH.HH.HH', 'S......S'], side: 4, back: 6, twintails: true },
  bun: { front: ['HLLHHLLH', 'HHHSSHHH', 'HS....SH', 'S......S'], side: 3, back: 6, bun: true },
  braid: { front: ['HLLHHLLH', 'HHHHHSHH', 'HHHS..HH', 'HS....SH'], side: 5, back: 7, braid: true },
  hime: { front: ['HLLHHLLH', 'HHHHHHHH', 'HSHHSHHS', 'H......H', 'HH....HH', 'H......H', 'H......H', 'SS....SS'], side: 8, back: 8, backPanel: .9, locks: true },
  wavy: { front: ['HLLHHLLH', 'HHSHHHHH', 'HS.H..SH', 'H......H', 'HH....HH', 'S......S'], side: 7, back: 8, backPanel: .55 },
  bald: null,
};
/** tone of hair colour H: 'L' | 'H' | 'S' */
export const hairTone = (H, ch) => ch === 'L' ? mix(H, 0xffffff, .24) : ch === 'S' ? dk(H, .24) : H;
/** drawn lock pattern for a hanging sheet of hair: x across, y down, `rows` tall */
export const lockTone = (x, y, rows, ring = 1) => y === ring && x % 4 !== 3 ? 'L' : y >= rows - 1 ? 'S' : y > ring && x % 4 === 3 ? 'S' : 'H';
function paintHair(P, app, opts) {
  const style = HAIR[opts.hair[app.hair].id]; if (!style) return;
  const H = app.hairColor, acc = opts.hairAccents[app.hairAccent].id, AC = app.accentColor;
  const col = (ch, x, y, last) => hairTone(acc === 'tips' && last || acc === 'streak' && (x === 2 || x === 1) ? AC : H, ch);
  // scalp: top, back, upper sides, hairline (inner colour shows under the outer layer)
  const inner = acc === 'inner' ? AC : dk(H, .18);
  P.rect('head', 'base', 'top', 0, 0, 8, 8, H); P.rect('head', 'base', 'back', 0, 0, 8, 8, inner);
  P.rect('head', 'base', 'left', 0, 0, 8, 2, H); P.rect('head', 'base', 'right', 0, 0, 8, 2, H); P.rect('head', 'base', 'left', 5, 2, 3, 6, inner); P.rect('head', 'base', 'right', 0, 2, 3, 6, inner);
  P.rect('head', 'base', 'bottom', 0, 0, 8, 8, P.skin);
  // outer: top (a light ring and a parting), bangs, sides, back
  const TOP = ['HHHHHHHH', 'HHLLLLHH', 'HLHHHHLH', 'HLHHHHLH', 'HLHSHHLH', 'HHLSLLHH', 'HHHSHHHH', 'HHHSHHHH'];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) P.px('head', 'outer', 'top', x, y, col(TOP[y][x], x, y, false));
  style.front.forEach((row, y) => { for (let x = 0; x < 8; x++) if (row[x] !== '.') P.px('head', 'outer', 'front', x, y, col(row[x], x, y, y > 0 && (y === style.front.length - 1 || style.front[y + 1]?.[x] === '.'))); });
  for (const f of ['left', 'right']) for (let y = 0; y < style.side; y++) for (let x = 0; x < 8; x++) {
    const front = f === 'left' ? x === 0 : x === 7;                              // the column next to the face stays a little shorter
    if (front && y >= Math.max(3, style.side - 2)) continue;
    P.px('head', 'outer', f, x, y, col(lockTone(f === 'left' ? x : 7 - x, y, style.side, 0), x, y, y === style.side - 1));
  }
  for (let y = 0; y < style.back; y++) for (let x = 0; x < 8; x++) P.px('head', 'outer', 'back', x, y, col(lockTone(x + (x > 3 ? 1 : 0), y, style.back, 0), x, y, y === style.back - 1));
}

// ---- the front of the head: skin, the hairline and freckles. Eyes, brows and mouth are not painted: client/render/models/face.js draws and moves them
export function paintFace(canvas, app, opts, dims = dimsOf(opts.sizes[app.size], opts.genders[app.gender].armWidth)) {
  const P = painter(canvas, dims), F = (x, y, c) => P.px('head', 'base', 'front', x, y, c); P.skin = app.skin; P.rect('head', 'base', 'front', 0, 0, 8, 8, app.skin);
  if (opts.hair[app.hair].id !== 'bald') { P.rect('head', 'base', 'front', 0, 0, 8, 1, app.hairColor); F(0, 1, app.hairColor); F(7, 1, app.hairColor); }
  if (opts.cheeks[app.cheeks].id === 'freckles') { const c = mix(app.skin, 0x7a4a2a, .4), y = 6 + app.eyeY; F(1, y, c); F(6, y, c); if (y < 7) { F(2, y + 1, c); F(5, y + 1, c); } }
  if (WHITED.has(opts.cheeks[app.cheeks].id)) whiten(P, F, app, opts);
}
// ---- theatre paint: a white face that ends a little before the ears, thin black marks, red on the cheeks and a small painted mouth
export const WHITED = new Set(['mime', 'tear']), CHALK = 0xf7f3ee;
function whiten(P, F, app, opts) {
  const bald = opts.hair[app.hair].id === 'bald', y = Math.min(6, 6 + app.eyeY), k = opts.cheeks[app.cheeks].id, red = 0xe0545e, soft = mix(CHALK, red, .5);
  for (let j = bald ? 0 : 1; j < 8; j++) for (let i = 0; i < 8; i++) if (bald || j > 1 || i && i < 7) F(i, j, (i === 0 || i === 7) && j === 7 ? app.skin : CHALK);
  for (const f of ['right', 'left']) for (let j = 2; j < 7; j++) P.px('head', 'base', f, f === 'right' ? 7 : 0, j, CHALK);
  F(0, y, soft); F(7, y, soft); F(3, 7, red); F(4, 7, red);
  if (k === 'mime') { for (const x of [1, 6]) { F(x, y, INK); } } else F(1, y, INK);
}

const GLOVED = new Set(['mime', 'adventurer', 'ranger', 'knight', 'princess', 'hero', 'demonlord', 'ninja', 'samurai', 'darkknight', 'steampunk', 'succubus', 'succubus_shorts', 'succubus_trousers']);
/** paint everything; returns the canvas (64x64) */
export function paintSkin(canvas, app, opts) {
  canvas.width = canvas.height = 64;
  const dims = dimsOf(opts.sizes[app.size], opts.genders[app.gender].armWidth), P = painter(canvas, dims);
  P.g.clearRect(0, 0, 64, 64); P.skin = app.skin;
  for (const part of ['head', 'body', 'armL', 'armR', 'legL', 'legR']) { P.all(part, 'base', app.skin); }
  for (const f of SIDES) P.rect('head', 'base', f, 0, 0, 8, 8, app.skin);
  const outfit = OUTFITS[opts.outfits[app.outfit].id] || OUTFITS.adventurer;
  outfit(P, dims, app.outfitColor, app.outfitAccent, app.skin, opts.genders[app.gender].id === 'male');
  if (!GLOVED.has(opts.outfits[app.outfit].id)) for (const a of ARMS) { P.band(a, 'base', dims.size - 1, 1, app.skin); P.rect(a, 'base', 'bottom', 0, 0, 4, 4, app.skin); }   // hands
  paintHair(P, app, opts);
  paintFace(canvas, app, opts, dims);
  return canvas;
}
