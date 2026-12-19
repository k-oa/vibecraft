// Skin painter: turns an appearance record into a 64x64 skin (Minecraft layout, client/render/models/character.js).
// Layers, in order: skin -> outfit (base + outer layer) -> hair (head base + outer layer) -> face (eyes, mouth, cheeks).
// paintFace() repaints only the front of the head, so expressions and blinking cost one small repaint.
// All designs are original pixel art. Each list entry of appearance.json is painted by the function with its id here.
import { faceRect, dimsOf } from '../../../client/render/models/character.js';

// ---- colours
export const hex = n => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
const rgb = n => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const pack = (r, g, b) => (Math.max(0, Math.min(255, Math.round(r))) << 16) | (Math.max(0, Math.min(255, Math.round(g))) << 8) | Math.max(0, Math.min(255, Math.round(b)));
export const shade = (n, k) => { const [r, g, b] = rgb(n); return pack(r * k, g * k, b * k); };
export const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return pack(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t); };
const WHITE = 0xffffff, LASH = 0x2a1f2d, EYE_W = 0xf6f4f2;
const hash = (a, b, c) => { let h = Math.imul(a + 7, 374761393) ^ Math.imul(b + 3, 668265263) ^ Math.imul(c + 11, 2246822519); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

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
    /** subtle cloth / hair grain over a region, deterministic */
    grain(part, layer, face, x, y, w, h, col, amt = .07, seed = 0) {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const n = hash(i, j, seed + face.length * 31 + part.length); if (n < .25) P.px(part, layer, face, i, j, shade(col, 1 - amt)); else if (n > .88) P.px(part, layer, face, i, j, shade(col, 1 + amt)); }
    },
    sides(part, layer, y, h, col, amt = .06, seed = 1) { for (const f of SIDES) { const [w] = P.size(part, f); P.rect(part, layer, f, 0, y, w, h, col); if (amt) P.grain(part, layer, f, 0, y, w, h, col, amt, seed); } },
  };
  return P;
}
const ARMS = ['armL', 'armR'], LEGS = ['legL', 'legR'];

// ---- outfits: (P, dims, A primary, B accent) -> paint; styles say which extra parts the outfit has (parts.js)
// skirt: short | knee | long | gown; legSwing < 1 = smaller steps (long skirts clip less); sleeves: wide kimono sleeves
export const OUTFIT_STYLE = {
  adventurer: {}, maid: { skirt: 'knee', apron: true }, mage: { skirt: 'long', legSwing: .6 }, ranger: { skirt: 'short' },
  kimono: { skirt: 'long', sleeves: true, legSwing: .5 }, sweater: {}, knight: {}, princess: { skirt: 'gown', legSwing: .5 },
  idol: { skirt: 'short' }, witch: { skirt: 'knee' },
};
const OUTFITS = {
  adventurer(P, d, A, B) {
    const S = d.size, w = waist(S);
    P.all('body', 'base', A); P.sides('body', 'base', 0, S, A);
    P.rect('body', 'base', 'front', 3, 0, 2, 1, null); skinV(P, 'body', [[3, 0], [4, 0], [3, 1]]);
    P.band('body', 'base', w, 1, shade(B, .8)); P.rect('body', 'base', 'front', 3, w, 2, 1, 0xd9b54a);
    for (const a of ARMS) { P.sides(a, 'base', 0, d.segPx, A); P.band(a, 'base', S - 3, 2, B); }
    for (const l of LEGS) { P.all(l, 'base', shade(B, .55)); P.sides(l, 'base', 0, S, shade(B, .55)); P.band(l, 'base', S - 3, 3, B); P.rect(l, 'base', 'bottom', 0, 0, 4, 4, shade(B, .6)); }
  },
  maid(P, d, A, B) {
    const S = d.size, w = waist(S);
    P.all('body', 'base', A); P.sides('body', 'base', 0, S, A, .04);
    P.rect('body', 'base', 'front', 1, 0, 6, 1, B); P.rect('body', 'base', 'back', 1, 0, 6, 1, B);            // collar
    P.rect('body', 'base', 'front', 2, 2, 4, w - 2, B); P.rect('body', 'base', 'front', 1, w + 1, 6, S - w - 1, B);   // apron bib and apron
    P.rect('body', 'base', 'top', 2, 0, 1, 4, B); P.rect('body', 'base', 'top', 5, 0, 1, 4, B);              // straps
    P.band('body', 'base', w, 1, B); P.rect('body', 'base', 'back', 3, w - 1, 2, 3, B);                      // waist ribbon + bow
    P.px('body', 'base', 'front', 3, 1, 0xc0303a); P.px('body', 'base', 'front', 4, 1, 0xc0303a);           // little red bow
    for (const a of ARMS) { P.sides(a, 'base', 0, S - 1, A, .04); P.sides(a, 'outer', 0, 2, A, 0); P.band(a, 'outer', 2, 1, B); P.band(a, 'base', S - 3, 1, B); }
    for (const l of LEGS) { P.all(l, 'base', B); P.sides(l, 'base', 0, S, mix(B, 0xd0d0d8, .3), .03); P.band(l, 'base', S - 2, 2, A); P.rect(l, 'base', 'bottom', 0, 0, 4, 4, A); }
  },
  mage(P, d, A, B) {
    const S = d.size, w = waist(S);
    P.all('body', 'base', A); P.sides('body', 'base', 0, S, A);
    for (let y = 0; y < 3; y++) { P.px('body', 'base', 'front', 2 + y, y, B); P.px('body', 'base', 'front', 5 - y, y, B); }   // V collar trim
    skinV(P, 'body', [[3, 0], [4, 0]]);
    P.band('body', 'base', w, 1, B); P.rect('body', 'base', 'front', 3, w + 1, 2, S - w - 1, B);
    stars(P, 'body', 'base', A, B, S);
    for (const a of ARMS) { P.sides(a, 'base', 0, S - 1, A); P.band(a, 'base', S - 2, 1, B); P.sides(a, 'outer', S - 3, 1, shade(A, .85), 0); }
    for (const l of LEGS) { P.all(l, 'base', A); P.sides(l, 'base', 0, S, A); P.band(l, 'base', S - 1, 1, 0x4a3426); P.rect(l, 'base', 'bottom', 0, 0, 4, 4, 0x4a3426); }
  },
  ranger(P, d, A, B) {
    const S = d.size, w = waist(S);
    P.all('body', 'base', A); P.sides('body', 'base', 0, S, A, .08);
    for (let y = 0; y < w; y++) { P.px('body', 'base', 'front', Math.min(7, Math.round(y * 8 / w)), y, B); P.px('body', 'base', 'back', 7 - Math.min(7, Math.round(y * 8 / w)), y, B); }   // quiver strap
    P.band('body', 'base', w, 1, B); P.rect('body', 'base', 'front', 3, w, 2, 1, 0xb8b8a0);
    for (const a of ARMS) { P.sides(a, 'base', 0, d.segPx, A, .08); P.sides(a, 'base', d.segPx, S - d.segPx - 1, B, .1); }
    for (const l of LEGS) { P.all(l, 'base', shade(A, .55)); P.sides(l, 'base', 0, S, shade(A, .55)); P.sides(l, 'base', S - 4, 4, B, .1); P.band(l, 'outer', S - 4, 1, shade(B, 1.15)); P.rect(l, 'base', 'bottom', 0, 0, 4, 4, shade(B, .7)); }
  },
  kimono(P, d, A, B) {
    const S = d.size, w = waist(S);
    P.all('body', 'base', A); P.sides('body', 'base', 0, S, A, .04);
    sakura(P, 'body', A, S);
    for (let y = 0; y < 4; y++) { P.px('body', 'base', 'front', 1 + y, y, 0xf2ece4); P.px('body', 'base', 'front', 6 - y, y, 0xf2ece4); }   // white collar, crossed
    skinV(P, 'body', [[2, 0], [3, 0], [4, 0], [5, 0], [3, 1], [4, 1]]);
    P.band('body', 'base', w - 1, 3, B); P.band('body', 'base', w, 1, mix(B, 0xe9c46a, .5));              // obi + cord
    P.rect('body', 'base', 'back', 2, w - 2, 4, 4, B);                                                     // obi knot
    for (const a of ARMS) { P.sides(a, 'base', 0, S - 1, A, .04); }
    for (const l of LEGS) { P.all(l, 'base', A); P.sides(l, 'base', 0, S, A, .04); P.band(l, 'base', S - 2, 2, 0xf2ece4); P.rect(l, 'base', 'bottom', 0, 0, 4, 4, 0x5a3a2a); }
  },
  sweater(P, d, A, B) {
    const S = d.size;
    P.all('body', 'base', A);
    for (const L of ['base', 'outer']) for (const f of SIDES) { const [wd] = P.size('body', f); for (let x = 0; x < wd; x++) P.rect('body', L, f, x, 0, 1, S, x % 2 ? A : shade(A, .9)); }   // knit ribs, oversized (outer layer too)
    P.band('body', 'outer', 0, 1, shade(A, .78)); P.band('body', 'outer', S - 2, 2, shade(A, .82));
    for (const a of ARMS) { P.sides(a, 'base', 0, S - 1, A, .05); P.sides(a, 'outer', 0, S - 1, A, .05); P.band(a, 'outer', S - 3, 2, shade(A, .82)); }
    for (const l of LEGS) { P.all(l, 'base', B); P.sides(l, 'base', 0, S, B, .03); P.sides(l, 'base', S - 3, 3, 0x7a5236, .08); P.band(l, 'outer', S - 4, 1, 0xf1e6d2); P.rect(l, 'base', 'bottom', 0, 0, 4, 4, 0x5a3a26); }
  },
  knight(P, d, A, B) {
    const S = d.size, w = waist(S), mail = shade(A, .65);
    const chain = (part, L, y, h) => { for (const f of SIDES) { const [wd] = P.size(part, f); for (let j = y; j < y + h; j++) for (let x = 0; x < wd; x++) P.px(part, L, f, x, j, (x + j) % 2 ? mail : shade(mail, .8)); } };
    P.all('body', 'base', mail); chain('body', 'base', 0, S);
    P.rect('body', 'outer', 'front', 0, 0, 8, w, A); P.rect('body', 'outer', 'back', 0, 0, 8, w, A); P.rect('body', 'outer', 'top', 0, 0, 8, 4, A);
    P.rect('body', 'outer', 'left', 0, 0, 4, w, A); P.rect('body', 'outer', 'right', 0, 0, 4, w, A);
    P.rect('body', 'outer', 'front', 1, 1, 1, w - 2, shade(A, 1.18));                                     // highlight
    P.rect('body', 'outer', 'front', 2, w, 4, S - w, B); P.rect('body', 'outer', 'back', 2, w, 4, S - w, B);   // tabard
    P.rect('body', 'outer', 'front', 3, 2, 2, 3, B);                                                    // crest
    P.band('body', 'base', w, 1, 0x3a2a20);
    for (const a of ARMS) { P.all(a, 'base', mail); chain(a, 'base', 0, S); P.sides(a, 'outer', 0, 3, A, 0); P.band(a, 'outer', 3, 1, shade(A, .8)); P.sides(a, 'outer', S - 3, 3, A, 0); P.rect(a, 'outer', 'top', 0, 0, 4, 4, A); }
    for (const l of LEGS) { P.all(l, 'base', mail); chain(l, 'base', 0, S); P.sides(l, 'outer', d.segPx - 1, S - d.segPx + 1, A, 0); P.band(l, 'outer', S - 1, 1, shade(A, .7)); P.rect(l, 'base', 'bottom', 0, 0, 4, 4, shade(A, .6)); }
  },
  princess(P, d, A, B, skin) {
    const S = d.size, w = waist(S);
    P.all('body', 'base', A); P.sides('body', 'base', 0, S, A, .04);
    P.band('body', 'base', 0, 1, skin); P.rect('body', 'base', 'front', 2, 1, 4, 1, skin);                // off the shoulders
    P.rect('body', 'base', 'front', 1, 2, 6, 1, B); P.rect('body', 'base', 'back', 0, 1, 8, 1, B);
    for (let y = 3; y < w; y += 2) P.px('body', 'base', 'front', 3 + (y % 4 === 1 ? 1 : 0), y, B);       // lacing
    P.band('body', 'base', w, 1, B);
    for (const a of ARMS) { P.sides(a, 'base', 0, S, skin, 0); P.sides(a, 'outer', 0, 3, mix(A, WHITE, .25), 0); P.band(a, 'outer', 3, 1, B); P.sides(a, 'base', d.segPx, S - d.segPx - 1, 0xf6f0f4, .03); }
    for (const l of LEGS) { P.all(l, 'base', A); P.sides(l, 'base', 0, S, A); P.band(l, 'base', S - 1, 1, B); P.rect(l, 'base', 'bottom', 0, 0, 4, 4, B); }
  },
  idol(P, d, A, B, skin) {
    const S = d.size, w = waist(S);
    P.all('body', 'base', A); P.sides('body', 'base', 0, S, A, .04);
    P.band('body', 'base', 0, 1, B); P.rect('body', 'base', 'front', 2, 1, 4, 1, B);                     // frilled collar
    P.rect('body', 'base', 'front', 2, 2, 1, 2, shade(A, .7)); P.rect('body', 'base', 'front', 5, 2, 1, 2, shade(A, .7)); P.rect('body', 'base', 'front', 3, 2, 2, 1, shade(A, .6));   // bow
    for (let x = 0; x < 8; x += 2) P.px('body', 'base', 'front', x, w - 1, B);
    P.band('body', 'base', w, 1, B);
    for (const a of ARMS) { P.sides(a, 'base', 0, S, skin, 0); P.sides(a, 'outer', 0, 2, B, 0); P.band(a, 'base', S - 3, 1, B); }
    for (const l of LEGS) { P.all(l, 'base', skin); P.sides(l, 'base', 0, S, skin, 0); P.sides(l, 'base', d.segPx - 1, S - d.segPx - 1, B, .02); P.band(l, 'base', d.segPx - 1, 1, A); P.band(l, 'base', S - 2, 2, A); P.rect(l, 'base', 'bottom', 0, 0, 4, 4, A); }
  },
  witch(P, d, A, B) {
    const S = d.size, w = waist(S);
    P.all('body', 'base', A); P.sides('body', 'base', 0, S, A, .05);
    P.band('body', 'base', 0, 1, B); P.band('body', 'base', w, 1, shade(A, .6)); P.rect('body', 'base', 'front', 3, w, 2, 1, 0xd9b54a);
    for (let y = 2; y < w; y++) P.px('body', 'base', 'front', y % 2 ? 3 : 4, y, B);
    for (const a of ARMS) { P.sides(a, 'base', 0, S - 1, A, .05); P.band(a, 'base', S - 3, 1, B); P.sides(a, 'outer', S - 4, 1, B, 0); }
    for (const l of LEGS) { P.all(l, 'base', A); for (let y = 0; y < S; y++) P.band(l, 'base', y, 1, y % 2 ? shade(A, .7) : B); P.band(l, 'base', S - 3, 3, 0x241c22); P.rect(l, 'base', 'bottom', 0, 0, 4, 4, 0x241c22); }
  },
};
const waist = S => Math.round(S * .62);
function skinV(P, part, pts) { for (const [x, y] of pts) P.px(part, 'base', 'front', x, y, P.skin); }
function stars(P, part, L, A, B, S) { for (const f of SIDES) { const [wd] = P.size(part, f); for (let j = 0; j < S; j++) for (let i = 0; i < wd; i++) if (hash(i, j, f.length * 7) > .94) P.px(part, L, f, i, j, mix(A, B, .7)); } }
function sakura(P, part, A, S) { for (const f of SIDES) { const [wd] = P.size(part, f); for (let j = 0; j < S; j++) for (let i = 0; i < wd; i++) if (hash(i, j, f.length * 13 + 5) > .9) P.px(part, 'base', f, i, j, mix(A, WHITE, .55)); } }

// ---- hair: base layer (scalp) + outer layer (volume, bangs). Patterns: H hair, S shade, '.' nothing.
// front = rows of the outer front face (bangs), side / back = number of rows covered on the outer sides / back.
export const HAIR = {
  short: { front: ['HHHHHHHH', 'HHSHHSHH', 'H......H'], side: 3, back: 5 },
  messy: { front: ['HHHHHHHH', 'HSHHSHHS', 'H.HS.H.H', '...H....'], side: 4, back: 6, spikes: true },
  bob: { front: ['HHHHHHHH', 'HHHHHHHH', 'HS....SH', 'H......H', 'H......H', 'H......H'], side: 7, back: 7 },
  long: { front: ['HHHHHHHH', 'HHSHHHSH', 'H.H..H.H', 'H......H', 'H......H', 'H......H', 'H......H', 'H......H'], side: 8, back: 8, backPanel: .95 },
  ponytail: { front: ['HHHHHHHH', 'HSHHHHSH', 'H......H'], side: 3, back: 6, ponytail: true },
  twintails: { front: ['HHHHHHHH', 'HHSHHSHH', 'HH....HH', 'H......H'], side: 4, back: 6, twintails: true },
  bun: { front: ['HHHHHHHH', 'HHHSSHHH', 'H......H'], side: 3, back: 6, bun: true },
  braid: { front: ['HHHHHHHH', 'HHHHHSHH', 'HHH...HH', 'H......H'], side: 5, back: 7, braid: true },
  hime: { front: ['HHHHHHHH', 'HHHHHHHH', 'HHHHHHHH', 'H......H', 'HH....HH', 'H......H', 'H......H', 'HH....HH'], side: 8, back: 8, backPanel: .9, locks: true },
  wavy: { front: ['HHHHHHHH', 'HSHHSHHH', 'H.H...SH', 'H......H', 'HS....HH', 'H......H'], side: 7, back: 8, backPanel: .55 },
  bald: null,
};
function paintHair(P, app, opts) {
  const style = HAIR[opts.hair[app.hair].id]; if (!style) return;
  const H = app.hairColor, S = shade(H, .78), acc = opts.hairAccents[app.hairAccent].id, AC = app.accentColor;
  const col = (ch, x, y, last) => {
    if (acc === 'tips' && last) return AC;
    if (acc === 'streak' && x === 2) return AC;
    const n = hash(x, y, 9); let c = ch === 'S' ? S : H;
    if (n < .18) c = shade(c, .88); else if (n > .9) c = mix(c, WHITE, .14);
    return c;
  };
  // scalp: top, back, upper sides, hairline (inner colour shows under the outer layer)
  const inner = acc === 'inner' ? AC : shade(H, .85);
  P.rect('head', 'base', 'top', 0, 0, 8, 8, H); P.rect('head', 'base', 'back', 0, 0, 8, 8, inner);
  P.rect('head', 'base', 'left', 0, 0, 8, 2, H); P.rect('head', 'base', 'right', 0, 0, 8, 2, H); P.rect('head', 'base', 'left', 5, 2, 3, 6, inner); P.rect('head', 'base', 'right', 0, 2, 3, 6, inner);
  P.rect('head', 'base', 'bottom', 0, 0, 8, 8, P.skin);
  // outer: top full, bangs, sides, back
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) P.px('head', 'outer', 'top', x, y, col('H', x, y, false));
  style.front.forEach((row, y) => { for (let x = 0; x < 8; x++) if (row[x] !== '.') P.px('head', 'outer', 'front', x, y, col(row[x], x, y, y === style.front.length - 1 || style.front[y + 1]?.[x] === '.')); });
  for (const f of ['left', 'right']) for (let y = 0; y < style.side; y++) for (let x = 0; x < 8; x++) {
    const front = f === 'left' ? x === 0 : x === 7;                              // the column next to the face stays a little shorter
    if (front && y >= Math.max(3, style.side - 2)) continue;
    P.px('head', 'outer', f, x, y, col('H', x, y, y === style.side - 1));
  }
  for (let y = 0; y < style.back; y++) for (let x = 0; x < 8; x++) P.px('head', 'outer', 'back', x, y, col(y % 3 === 2 && x % 3 === 1 ? 'S' : 'H', x, y, y === style.back - 1));
}

// ---- face: eyes (shape grids: K lash, W white, I iris, D dark iris, H highlight, '.' skin; drawn for the eye on the
// image left = the character's right eye, mirrored for the other), mouth, cheeks, expressions
export const EYES = {
  dot: ['K', 'K'], round: ['WI', 'WD'], soft: ['KK', 'IH', 'DD'], lashes: ['KKK', '.IH', '.ID'], tall: ['KK', 'IH', 'II', 'DD'],
  sharp: ['KKK', 'WDI'], sleepy: ['KK', 'DI'], sparkle: ['KK', 'HI', 'IH', 'DD'], wide: ['WWW', 'WIH', 'WDD'],
  gentle: ['.K', 'KI', 'WD'], fierce: ['K..', 'KKK', '.DI'], doll: ['KKK', 'KIH', 'KDD'],
};
const EXPR_EYES = {
  happy: ['.K.', 'K.K'], laugh: ['K..', '.KK', 'K..'], surprised: ['WWW', 'WKW', 'WWW'],
};
/** expr: {id: expression id string, blink: bool} */
export function paintFace(canvas, app, opts, expr = {}, dims = dimsOf(opts.sizes[app.size], opts.genders[app.gender].armWidth)) {
  const P = painter(canvas, dims); P.skin = app.skin;
  const ex = expr.id || 'neutral', blink = !!expr.blink && !['happy', 'laugh', 'surprised', 'wink'].includes(ex);
  const F = (x, y, c) => { if (x >= 0 && x < 8 && y >= 0 && y < 8) P.px('head', 'base', 'front', x, y, c); };
  P.rect('head', 'base', 'front', 0, 0, 8, 8, app.skin);
  if (opts.hair[app.hair].id !== 'bald') { P.rect('head', 'base', 'front', 0, 0, 8, 1, app.hairColor); F(0, 1, app.hairColor); F(7, 1, app.hairColor); }
  const shape = EYES[opts.eyes[app.eyes].id] || EYES.round, w = shape[0].length, bottom = 5 + app.eyeY, iris = app.eyeColor;
  const x0 = (w === 1 ? 2 : w === 3 ? 0 : 1) + (app.eyeGap ? 1 : 0);   // 3-wide eyes start at the face edge so the two never touch (unless 'close')
  const C = { K: LASH, W: EYE_W, I: iris, D: shade(iris, .55), H: WHITE };
  const draw = (grid, mirror, xs = x0) => {
    const h = grid.length, gw = grid[0].length;
    for (let r = 0; r < h; r++) for (let i = 0; i < gw; i++) {
      const ch = grid[r][i]; if (ch === '.') continue;
      const x = mirror ? 7 - xs - i : xs + i; F(x, bottom - (h - 1 - r), C[ch]);
    }
  };
  const brow = shade(app.hairColor, .6), top = bottom - shape.length + 1;
  const eye = (mirror, kind) => {
    if (kind === 'closed') return draw(['K'.repeat(w)], mirror);
    if (EXPR_EYES[kind]) return draw(EXPR_EYES[kind], mirror, Math.min(x0, 1));
    if (kind === 'sleepy') return draw(['K'.repeat(w), shape[shape.length - 1]], mirror);
    draw(shape, mirror);
  };
  const kind = blink ? 'closed' : ex;
  // angry / sad: the upper lid slants (always visible, even when bangs hide the brows)
  const slant = mirror => { if (blink || w < 2) return; const X = i => mirror ? 7 - x0 - i : x0 + i; if (ex === 'angry') { F(X(0), top, app.skin); F(X(w - 1), top, LASH); } else if (ex === 'sad') { F(X(w - 1), top, app.skin); F(X(0), top, LASH); } };
  if (ex === 'wink') { eye(false, 'happy'); eye(true, blink ? 'closed' : 'neutral'); }
  else for (const m of [false, true]) { eye(m, ['neutral', 'shy', 'angry', 'sad'].includes(kind) ? 'neutral' : kind); slant(m); }
  // brows for angry / sad (inner end low = angry, high = sad)
  const bw = Math.max(2, w), bx = Math.min(x0, 8);
  if (ex === 'angry' || ex === 'sad') for (const m of [false, true]) {
    const X = i => m ? 7 - bx - i : bx + i, hi = top - 2, lo = top - 1;
    if (ex === 'angry') { F(X(0), hi, brow); for (let i = 1; i < bw; i++) F(X(i), lo, brow); }
    else { F(X(bw - 1), hi, brow); for (let i = 0; i < bw - 1; i++) F(X(i), lo, brow); }
  }
  if (ex === 'sad' && !blink) F(x0, bottom + 1, 0x9fd0ff);                                                // a tear
  // cheeks
  const cheek = opts.cheeks[app.cheeks].id, blushRow = bottom + 1, BL = mix(app.skin, 0xff5a7a, .45);
  if (cheek === 'blush' || ex === 'shy' || ex === 'laugh' || ex === 'happy') { F(1, blushRow, BL); F(6, blushRow, BL); if (ex === 'shy') { F(0, blushRow, BL); F(7, blushRow, BL); } }
  if (cheek === 'freckles') { const fc = mix(app.skin, 0x7a4a2a, .4); F(1, blushRow, fc); F(2, blushRow + 1, fc); F(6, blushRow, fc); F(5, blushRow + 1, fc); }
  // mouth
  const m = Math.min(7, bottom + 2), MC = mix(shade(app.skin, .58), 0x7a2a3a, .3), pts = {
    small: [[3, m], [4, m]], smile: [[2, m - 1], [3, m], [4, m], [5, m - 1]], cat: [[2, m - 1], [3, m], [4, m - 1]], fang: [[3, m], [4, m]],
    frown: [[2, m], [3, m - 1], [4, m - 1], [5, m]], open: [[3, m - 1], [4, m - 1], [3, m], [4, m]], wavy: [[2, m], [3, m - 1], [4, m], [5, m - 1]],
  };
  const byExpr = { happy: 'smile', laugh: 'open', angry: 'frown', sad: 'frown', surprised: 'open', sleepy: 'small', wink: 'cat', shy: 'wavy' };
  const mouth = byExpr[ex] || opts.mouths[app.mouth].id;
  for (const [x, y] of pts[mouth] || []) F(x, y, MC);
  if (mouth === 'fang') F(4, m + 1 > 7 ? m : m + 1, WHITE);
  if (mouth === 'open' && ex === 'laugh') F(3, m, 0xe86a7a);
}

/** paint everything; returns the canvas (64x64) */
export function paintSkin(canvas, app, opts, expr = {}) {
  canvas.width = canvas.height = 64;
  const dims = dimsOf(opts.sizes[app.size], opts.genders[app.gender].armWidth), P = painter(canvas, dims);
  P.g.clearRect(0, 0, 64, 64); P.skin = app.skin;
  for (const part of ['head', 'body', 'armL', 'armR', 'legL', 'legR']) { P.all(part, 'base', app.skin); }
  for (const f of SIDES) P.rect('head', 'base', f, 0, 0, 8, 8, app.skin);
  const outfit = OUTFITS[opts.outfits[app.outfit].id] || OUTFITS.adventurer;
  outfit(P, dims, app.outfitColor, app.outfitAccent, app.skin);
  for (const a of ARMS) P.band(a, 'base', dims.size - 1, 1, app.skin);                                     // hands
  paintHair(P, app, opts);
  paintFace(canvas, app, opts, expr, dims);
  return canvas;
}
