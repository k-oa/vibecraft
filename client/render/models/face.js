// Faces. Two halves, used by everybody who has one (people and goblins: vanilla/avatar, trolls: vanilla/trolls):
//   Feel   what a face does over time: numbers (lids, brows, pupils, mouth) that go quickly to an emotion, hold it and let go of it slowly; blinking; where the
//          eyes look. The emotions are rows of numbers in shared/resources/appearance.json (expressions), nothing here knows their names.
//   Face   draws those numbers on an 8 x 8 head: whites, irises, lids, cheeks, a drop, all flat and a hair in front of the skin, in one mesh. Lash and brow are one
//          thing: a line in the colour of the brows that lies on the edge of the upper lid, straight, tilting smoothly, never in steps of pixels. The eyes do the talking:
//          a closed mouth is not drawn at all, an open one is whole pixels on the grid of the head. Eyes are rows of numbers too (appearance.json, eyes). A feeling can
//          bring its own eye (expressions, eye): big wet ones when sad, wide ones when surprised; the shape glides from one to the other.
//   Mark   the anger mark that pops up beside a head.
// An emotion on the wire is one byte: the row in the low four bits, and two things the eyes can do along with any of them: SHUT, WINK.
import { THREE } from '../../lib/three.js';
export const SHUT = 16, WINK = 64;
/** name (with +shut, +wink) -> the byte that is sent */
export const faceCode = ids => { const memo = new Map(); return name => { let n = memo.get(name); if (n === undefined) { const [id, ...x] = name.split('+'); memo.set(name, n = (ids[id] || 0) | (x.includes('shut') ? SHUT : 0) | (x.includes('wink') ? WINK : 0)); } return n; }; };
const PX = 1.8 / 32, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), R = (a, b) => a + Math.random() * (b - a);
/** the numbers of a feeling. lid / low: upper and lower lid (0 open .. 1 shut, below 0 wide open); slant: upper lid, + inner end down; brow: lift in pixels;
 *  tilt: brow, + inner end down (brow and tilt: only trolls, whose brows are boxes of their own); bare: 1 = no eyes, only the brow line, bent (a smile); bend: its middle this many pixels up,
 *  droop: its outer end lower; pupil: size; x, y: where the eyes drift; open: mouth; shine: a wet glint in the eyes; mad: the anger mark; blush, sweat: 0..1 */
const REST = { lid: 0, low: 0, slant: 0, bare: 0, bend: 0, droop: 0, brow: 0, tilt: 0, pupil: 1, x: 0, y: 0, open: 0, shine: 0, mad: 0, blush: 0, sweat: 0 }, KEYS = Object.keys(REST);
const QUICK = new Set(['lid', 'low', 'slant', 'bare', 'bend', 'droop', 'brow', 'tilt', 'pupil']);

export class Feel {
  /** rows: expressions of appearance.json */
  constructor(rows) { this.rows = rows; this.id = -1; this.kick = 0; this.v = { ...REST }; this.gx = this.gy = 0; this.sx = this.sy = 0; this.sacc = R(.5, 2); this.next = R(1, 4); this.shut = 0; this.wink = 0; this.t = 0; this.v.was = this.v.now = 0; this.v.mix = 1; this.v.mark = 0; this.madT = 0; this.set(0); }
  set(id) {
    if (id === this.id) return; const old = this.id & 15, row = this.rows[id & 15] || this.rows[0], f = row.face || {}; this.id = id; this.f = f; this.to = { ...REST, ...f };
    this.calm = !(id & 15); if ((id & 15) !== old) { this.v.was = this.v.now; this.v.now = this.rows[id & 15] ? id & 15 : 0; this.v.mix = old < 0 || this.v.was === this.v.now ? 1 : 0; this.kick = this.calm ? 0 : 1; if (old >= 0 && Math.random() < .45) this.blink(); }   // a new feeling often starts with a blink
  }
  blink() { if (this.shut <= 0) this.shut = .15; }
  /** look: {x, y} from -1 to 1 (x to the character's left, y up) or null: then the eyes wander */
  update(dt, look = null, asleep = false) {
    this.t += dt; this.v.mix = Math.min(1, this.v.mix + dt * 9); if (this.to.mad) { this.madT += dt; if (this.madT > .1) this.v.mark = Math.min(1, this.v.mark + dt * 6); } else { this.madT = 0; this.v.mark = Math.max(0, this.v.mark - dt * 2.5); } this.v.t = this.t;
    const v = this.v, to = this.to, on = 1 - Math.exp(-dt * (this.calm ? 8 : 26)), slow = 1 - Math.exp(-dt * 13); this.kick = Math.max(0, this.kick - dt * 2.6);
    for (const k of KEYS) { const q = QUICK.has(k); v[k] += ((to[k] + (q && this.kick > 0 && k !== 'lid' ? (to[k] - REST[k]) * .4 * this.kick * this.kick : 0)) - v[k]) * (q ? on : slow); }   // brows and lids first, a little too far, then the mouth
    if ((this.next -= dt) < 0) { this.next = Math.random() < .15 ? .3 : R(1.8, 5); this.blink(); } this.shut -= dt; v.closed = asleep || this.id & SHUT ? 1 : 0; v.shut = v.closed || this.shut > 0 ? 1 : 0; v.wink = this.id & WINK ? 1 : 0;
    if ((this.sacc -= dt) < 0) { this.sacc = R(.7, 3.2); const c = Math.random() < .45; this.sx = c ? 0 : R(-.9, .9); this.sy = c ? 0 : R(-.5, .35); }
    const x = clamp((look ? look.x : this.sx * .8) + v.x, -1, 1), y = clamp((look ? look.y : this.sy) + v.y, -1, 1), g = 1 - Math.exp(-dt * 24); if (Math.abs(x - this.gx) > 1.1) this.blink(); this.gx += (x - this.gx) * g; this.gy += (y - this.gy) * g; v.gx = this.gx; v.gy = this.gy; return v;
  }
}

/** an eye, in pixels: white w x h, iris iw x ih (upper part dark down to `split`), lash = the line over it, lid = heavy lid, slant = + inner
 *  corner low, rest / high = where the iris rests, hl, hl2 = glints (seen when sad). Make-up and strange eyes, all off for most: wing = the line goes on past the outer corner, upwards;
 *  shadow = height of the colour over the lash; under = the line below; slit = width of an upright pupil; heart = size of a heart for a pupil; night = 1: the white is black; glint = a light that is always there; ink = 1: lashes nearly black, whatever the hair.
 *  love (in a row of `eyes`) = the numbers that change when face.love goes to 1: bigger eyes, and the heart in them beats */
const EYE = { w: 2, h: 2, iw: 1.4, ih: 2, lash: .8, lid: 0, slant: 0, rest: .15, high: .6, split: .5, hl: .55, hl2: 0, wing: 0, shadow: 0, under: 0, slit: 0, heart: 0, night: 0, glint: 0, ink: 0 }, HEART = [[0, .4, 0, .25], [.6, 1, 0, .25], [0, 1, .25, .5], [.2, .8, .5, .75], [.4, .6, .75, 1]];
const LASH = 0x2a1f2d, WHITE = 0xf6f4f2, MAX = 80, C = new THREE.Color(), rgb = n => { C.set(n); return [C.r, C.g, C.b]; };
const shade = (c, k) => ((c >> 16 & 255) * k << 16) | ((c >> 8 & 255) * k << 8) | (c & 255) * k, blend = (a, b, t) => { const m = s => Math.round((a >> s & 255) * (1 - t) + (b >> s & 255) * t) << s; return m(16) | m(8) | m(0); };
export class Face {
  /** look: {eye (a row of `eyes`), rows (expressions), iris, skin, hair (colours), y (-1..1: eyes lower), close (bool), blush (bool), fringe (hair in front, bool)} */
  constructor(parent, o) {
    this.o = o; const g = this.g = new THREE.BufferGeometry(), n = new Float32Array(MAX * 12); for (let i = 2; i < n.length; i += 3) n[i] = 1; const ix = []; for (let i = 0; i < MAX; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    g.setAttribute('position', this.p = new THREE.BufferAttribute(new Float32Array(MAX * 12), 3)); g.setAttribute('color', this.c = new THREE.BufferAttribute(new Float32Array(MAX * 12), 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4 * PX, 4 * PX), 8 * PX);
    // the rectangles lie on each other in the order they are drawn: no depth between them, only against the head and the hair
    const m = this.mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })); m.renderOrder = 1; m.name = 'face'; m.userData.face = true; parent.add(m);
    // the eye for every feeling: its own, or the one the feeling brings, unless the row of the eye says otherwise (sad: false = keeps its own; sad: {...} = changes to that one)
    this.eyes = o.rows.map(r => { const own = { ...EYE, ...o.eye }, x = o.eye[r.id]; return !r.eye || x === false ? own : { ...own, ...r.eye, ...x }; }); this.love = 0; this.eyes2 = o.eye.love ? this.eyes.map(e => ({ ...e, ...o.eye.love })) : null; const E = o.eye, K = this.K = { gap: (o.close ? 1.5 : 2) / 2, bottom: 6 + o.y };
    const lit = o.iris, dark = E.dark ? LASH : shade(lit, .42); this.col = { white: rgb(E.night ? 0x1c1220 : WHITE), slit: rgb(0x160c1a), heart: rgb(0xffd0ea), shadow: rgb(blend(o.skin, 0x8a2466, .6)), lit: rgb(E.dark ? shade(lit, .6) : lit), dark: rgb(dark), brow: rgb(E.ink ? blend(0x1e1020, o.hair, .14) : shade(o.hair, .55)), hl: rgb(0xffffff), mouth: rgb(blend(shade(o.skin, .3), 0x4a1424, .6)), drop: rgb(0x9fd8ff) };
  }
  /** a flat piece from x0 to x1 with sloping ends: t0, b0 = top and bottom at x0, t1, b1 at x1 (pixels from the top of the head) */
  slope(x0, x1, t0, t1, b0, b1, c, z = 4.03) {
    if (x0 > x1) { [x0, x1] = [x1, x0]; [t0, t1] = [t1, t0]; [b0, b1] = [b1, b0]; } if (x1 - x0 < .02 || (b0 - t0 < .02 && b1 - t1 < .02) || this.n >= MAX) return; const i = this.n++ * 12, p = this.p.array, q = this.c.array, Z = z * PX, y = v => (8 - Math.max(.02, v)) * PX;
    p[i] = x0 * PX; p[i + 1] = y(b0); p[i + 3] = x1 * PX; p[i + 4] = y(b1); p[i + 6] = x1 * PX; p[i + 7] = y(t1); p[i + 9] = x0 * PX; p[i + 10] = y(t0); for (let k = 0; k < 12; k += 3) { p[i + k + 2] = Z; q[i + k] = c[0]; q[i + k + 1] = c[1]; q[i + k + 2] = c[2]; }
  }
  quad(x0, x1, t, b, c, z) { this.slope(x0, x1, t, t, b, b, c, z); }
  /** v: the numbers of a Feel */
  draw(v) {
    const K = this.K, c = this.col, A = this.eyes[v.was ?? 0], B = this.eyes[v.now ?? 0], k = v.mix ?? 1; let E = B; if (k < 1 && A !== B) { E = this.E || (this.E = {}); for (const q in EYE) E[q] = A[q] + (B[q] - A[q]) * k * (2 - k); } if (this.eyes2 && this.love > .01) { const T = this.eyes2[v.now ?? 0], L = this.L || (this.L = {}), beat = 1 + .12 * Math.max(0, Math.sin((v.t || 0) * 7)) * this.love; for (const q in EYE) L[q] = E[q] + (T[q] - E[q]) * this.love; L.heart *= beat; E = L; } const one = E.w < 1.5, TOP = K.bottom - E.h; this.n = 0;
    const blush = Math.max(v.blush, this.o.blush ? .55 : 0); if (blush > .04) for (const s of [-1, 1]) { const col = rgb(blend(this.o.skin, 0xff5a7a, .55 * Math.min(1, blush))); this.quad(s * 2.75 - .75, s * 2.75 + .75, K.bottom + .12, K.bottom + .92, col); }
    for (const s of [-1, 1]) {
      const X = a => s * (K.gap + a);   // a: pixels from the inner corner outwards
      const wide = Math.max(0, -v.lid), top = TOP - wide * 1.2, h = K.bottom - top, W = E.w + (one ? 0 : wide * .3), shut = v.shut || (v.wink && s < 0), ps = v.pupil, iw = Math.min(W, E.iw * ps), ih = E.ih * (ps < 1 ? .3 + .7 * ps : ps), slot = Math.max(W - iw, .3);
      const out = one ? v.gx * s * .45 : clamp(slot * E.rest + v.gx * s * slot, W < 1.5 ? -.4 : 0, W - iw), it = clamp(top + (h - ih) * E.high - v.gy * Math.max(.45, (h - ih) * .6), top - ih * .35, K.bottom - ih * .6), th = E.lash;
      // the edge of the upper lid: a straight line from the inner corner (li) to the outer one (lo); neither end above the eye
      const o0 = one ? out - .25 : 0, o1 = one ? out + W + .25 : W, sl = (v.slant + E.slant) * (one ? .5 : .62) * Math.min(1, h / 2), lid = Math.max(0, v.lid) + E.lid * Math.max(0, 1 - wide * 3), low = K.bottom - h * clamp(v.low, 0, .9) * (1 - clamp(lid, 0, 1) * .5);
      let li = top + h * lid + sl * .5, lo = top + h * lid - sl * .5; const up = Math.max(0, top - Math.min(li, lo)); li = Math.min(li + up, low - .12); lo = Math.min(lo + up, low - .12); const L = a => li + (lo - li) * (a - o0) / (o1 - o0);
      if (v.bare > .5) {   // a smile: no eye, the brow line alone, bent, where the eye was
        const N = 10, w = 2, y = K.bottom - 1.05, at = u => y + v.droop * (u - .5) - v.bend * (4 * u * (1 - u) - .5); for (let i = 0; i < N; i++) { const p = i / N, q = (i + 1) / N; this.slope(X(w * p), X(w * q), at(p) - .27, at(q) - .27, at(p) + .27, at(q) + .27, c.brow); }
      } else if (shut) { const y = K.bottom - h * .34; this.slope(X(o0 - (one ? .1 : 0)), X(o1), y - .3, y - .3, y + .3, y + .3, c.brow); }
      else {
        // a piece of the eye below the lid's edge
        const cut = (a, b, t, bt, col) => { bt = Math.min(bt, low); if (b - a < .02 || bt - t < .02) return; const at = y => Math.abs(lo - li) < 1e-4 ? NaN : o0 + (y - li) / (lo - li) * (o1 - o0), xs = [a, b]; for (const y of [t, bt]) { const x = at(y); if (x > a + .01 && x < b - .01) xs.push(x); } xs.sort((p, q) => p - q); const T = x => clamp(L(x), t, bt); for (let i = 0; i + 1 < xs.length; i++) this.slope(X(xs[i]), X(xs[i + 1]), T(xs[i]), T(xs[i + 1]), bt, bt, col); };
        const mid = it + ih * E.split, hs = E.hl * v.shine, hx = clamp(out + iw * .5 + (s > 0 ? iw * .5 - hs - .08 : -iw * .5 + .08), 0, Math.max(0, W - hs)), hy = Math.max(it, Math.max(li, lo)) + .1; if (!one) cut(0, W, top, K.bottom, c.white);
        const a0 = Math.max(one ? -9 : 0, out), a1 = one ? out + iw : Math.min(W, out + iw), y0 = Math.max(top, it), y1 = Math.min(K.bottom, it + ih);
        cut(a0, a1, y0, mid, c.dark); cut(a0, a1, Math.max(top, mid), y1, c.lit);
        const cx = (a0 + a1) / 2, cy = (y0 + y1) / 2; if (E.slit > .05) cut(cx - E.slit * ps / 2, cx + E.slit * ps / 2, y0 + ih * .08, y1 - ih * .08, c.slit); if (E.heart > .1) { const q = E.heart * ps; for (const [x0, x1, t, b] of HEART) cut(cx + (x0 - .5) * q, cx + (x1 - .5) * q, cy + (t - .5) * q, cy + (b - .5) * q, c.heart); }
        if (E.glint > .05) { const q = E.glint, x = clamp(s > 0 ? a1 - q - .12 : a0 + .12, 0, W - q); const y = Math.max(y0, L(x), L(x + q)) + .14; cut(x, x + q, y, y + q, c.hl); }
        if (v.shine > .1) cut(hx, hx + hs, hy, hy + hs, c.hl); if (E.hl2 > .5 && v.shine > .1) { const x = clamp(hx + (s > 0 ? -.75 : .75), 0, W - .35); cut(x, x + .35, it + ih * .66, it + ih * .66 + .35, c.hl); }
        if (E.shadow > .05) { const e = o1 + E.wing * .7, z = lo - E.wing * .4; this.slope(X(o0 + W * .1), X(o1), li - th - E.shadow * .45, lo - th - E.shadow, li, lo, c.shadow); if (E.wing > .05) this.slope(X(o1), X(e), lo - th - E.shadow, z - th - E.shadow * .3, lo, z, c.shadow); }
        if (E.under > .05) this.slope(X(W * .3), X(o1), low - .02, low - .06, low + E.under * .5, low + E.under, c.brow);
        if (E.wing > .05) this.slope(X(o1 - .02), X(o1 + E.wing), lo - th + .04, lo - th - E.wing * .62, lo + .06, lo - th - E.wing * .62 + .16, c.brow);
        // the one line over the eye
        this.slope(X(o0), X(o1), li - th + .04, lo - th + .04, li + .06, lo + .06, c.brow);
      }
    }
    if (v.sweat > .05) { const u = (v.t ?? 0) % 1.7 / 1.7, y = 1.6 + u * 1.7; this.quad(3.1, 3.7, y, y + .8 * v.sweat * Math.min(1, (1 - u) * 4), c.drop, this.o.fringe ? 4.6 : 4.05); }
    // the mouth: only when it is open (surprise, fear), whole pixels of the head's own grid
    if (v.open > .3) this.quad(-1, 1, 7, 8, c.mouth);
    this.p.needsUpdate = this.c.needsUpdate = true; this.g.setDrawRange(0, this.n * 6);
  }
}

const MARK = ['..#.#..', '..#.#..', '###.###', '.......', '###.###', '..#.#..', '..#.#..'];
let markMap = null;
function markTexture() {   // red with a white rim, so that it shows on any hair
  if (markMap) return markMap; const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 9; const put = (col, r) => { g.fillStyle = col; MARK.forEach((row, y) => [...row].forEach((q, x) => { if (q === '#') g.fillRect(x + 1 - r, y + 1 - r, 1 + 2 * r, 1 + 2 * r); })); }; put('#ffffff', 1); put('#e3263a', 0);
  markMap = new THREE.CanvasTexture(c); markMap.magFilter = markMap.minFilter = THREE.NearestFilter; markMap.generateMipmaps = false; markMap.colorSpace = THREE.SRGBColorSpace; return markMap;
}
/** the anger mark beside a head: always turned to the camera, pops up, throbs. Made when it is needed for the first time */
export class Mark {
  constructor(parent, x, y, z, size) { this.parent = parent; this.at = [x, y, z]; this.size = size; this.s = null; }
  draw(v) {
    const k = v.mark || 0; if (!this.s) { if (!k) return; this.s = new THREE.Sprite(new THREE.SpriteMaterial({ map: markTexture(), alphaTest: .5 })); this.s.userData.face = true; this.s.renderOrder = 2; this.s.position.set(...this.at); this.parent.add(this.s); }
    this.s.visible = k > .02; const beat = Math.max(0, Math.sin(v.t * 9)) ** 3; this.s.scale.setScalar(this.size * Math.min(1, k * 1.6) * (1 + .35 * Math.max(0, 1 - Math.abs(k - .6) * 3) + .1 * beat));
  }
}
