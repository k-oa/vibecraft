// Goblin things: spears and bows like cave people make them (crooked sticks, chipped stone, sinew), pebbles, the rack in the middle of the
// camp, and speech bubbles drawn in pixels.
import { THREE } from '../../../client/lib/three.js';
import { texMat, vbox } from '../../../client/render/models/items.js';
import { PX } from '../../../client/render/models/character.js';
import { SAY, kind, SPEAR, BOW, CLUB, TORCH, ROD, STICK, LEG, PAN, DONE, LIT } from '../shared.js';
const u = PX, WOOD = texMat(['#5c3a2c', '#8a5a3a', '#b07848']), STONE = texMat(['#4a5462', '#7f8fa0', '#c7dcd0']), SINEW = texMat(['#b08a5a', '#e0c8a0', '#fdf6e6']), RED = texMat(['#7a2038', '#e83b3b', '#fb6b6b']), BONE = texMat(['#c8b090', '#f3e6cc', '#ffffff']), STRING = new THREE.MeshLambertMaterial({ color: 0xf3e6cc });
const share = g => { g.traverse(o => { if (o.material) o.material.userData.shared = true; }); return g; };
/** shaft along y, tip up, held at the origin */
export function spear() {
  const g = new THREE.Group(); [[0, -9, 0], [.5, -2, .3], [0, 5, 0], [-.4, 12, .2]].forEach(([x, y, z]) => g.add(vbox(1.3, 7.4, 1.3, WOOD, x, y, z, u))); g.add(vbox(2, 2.4, 2, SINEW, -.2, 15.5, 0, u), vbox(3, 2, 1, STONE, -.2, 17.6, 0, u), vbox(2.2, 2, 1, STONE, -.2, 19.4, 0, u), vbox(1, 1.8, .9, STONE, -.2, 21, 0, u));
  const f = vbox(.6, 4, 1.6, RED, 1.4, 13, 0, u); f.rotation.z = .35; g.add(f); return share(g);
}
/** limbs along x, belly towards -y; userData.draw(k): 0 rest .. 1 full */
export function bow() {
  const g = new THREE.Group(); g.add(vbox(3.4, 1.8, 1.8, SINEW, 0, 0, 0, u)); const ends = []; for (const s of [-1, 1]) { const l = new THREE.Group(); l.position.x = s * 1.6 * u; l.rotation.z = s * .42; l.add(vbox(5.4, 1.5, 1.5, WOOD, s * 2.6, 0, 0, u)); const t = new THREE.Group(); t.position.x = s * 5 * u; t.rotation.z = s * .3; t.add(vbox(4, 1.1, 1.1, WOOD, s * 1.8, 0, 0, u), vbox(1.4, 1.7, 1.7, BONE, s * 3.6, 0, 0, u)); l.add(t); g.add(l); ends.push([s * 9.6 * u, 4.1 * u]); }
  const str = [0, 1].map(() => { const q = new THREE.Mesh(new THREE.BoxGeometry(1, .014, .014), STRING); g.add(q); return q; }), ar = arrow(); ar.rotation.x = Math.PI / 2; g.add(ar);
  g.userData.draw = k => { const ny = (4.1 + 7.5 * k) * u; str.forEach((q, i) => { const [ex, ey] = ends[i], dx = -ex, dy = ny - ey, L = Math.hypot(dx, dy); q.position.set(ex / 2, (ey + ny) / 2, 0); q.scale.x = L; q.rotation.z = Math.atan2(dy, dx); }); ar.visible = k > .05; ar.position.y = ny; }; g.userData.draw(0); return share(g);
}
/** points towards +z from the nock */
export function arrow() { const g = new THREE.Group(); g.add(vbox(.7, .7, 10, WOOD, 0, 0, 5, u), vbox(1.8, .8, 1.6, STONE, 0, 0, 10.4, u), vbox(.9, .7, 1.2, STONE, 0, 0, 11.6, u), vbox(2.2, .4, 2.4, RED, 0, 0, 1.4, u)); return share(g); }
export const pebble = () => share(new THREE.Group().add(vbox(2.2, 1.7, 1.9, STONE, 0, 0, 0, u)));
export const meat = () => share(new THREE.Group().add(vbox(1, 4, 1, BONE, 0, .6, 0, u), vbox(1.8, 1.2, 1.4, BONE, 0, -1.6, 0, u), vbox(3.4, 3.6, 3, texMat(['#7a3045', '#b5503a', '#e6904e']), 0, 3.6, 0, u)));

// everything held in one hand: grip at the origin, the business end up (+y); userData.tip = where it burns (blocks above the grip)
const EMBER = texMat(['#5c1f1a', '#fb6b1d', '#f9c22b']), CHAR = texMat(['#1a1420', '#2e222f', '#4a3a48']), IRON = texMat(['#2f3a48', '#4a5b6e', '#8494a8']), MEAT = texMat(['#a34a3c', '#e08a6a', '#ffc0a0']), ROAST = texMat(['#5c2a1a', '#a3522a', '#e6904e']), LEATHER = texMat(['#6b3a2a', '#a3623c', '#d08a56']);
const box = (g, ...a) => { const b = vbox(...a, u); g.add(b); return b; }, tipped = (g, y) => { g.userData.tip = y * u; return share(g); };
/** a knotty club, thicker towards the end, bone splinters around it */
export function club() { const g = new THREE.Group(); box(g, 1.6, 6, 1.6, WOOD, 0, 0, 0); box(g, 2, 1, 2, SINEW, 0, -2.4, 0); box(g, 2.4, 5, 2.4, WOOD, 0, 5, 0); box(g, 3.8, 6, 3.8, WOOD, .2, 10, 0); box(g, 3, 1.4, 3, WOOD, .2, 13.6, 0); box(g, 4.2, 1, 4.2, SINEW, .2, 8.2, 0); for (const [x, y, z] of [[2.7, 11.4, 0], [-2.4, 10.2, 0], [.2, 11.8, 2.6], [.2, 9.8, -2.6]]) box(g, x ? 1.8 : 1, 1, z ? 1.8 : 1, BONE, x, y, z); return tipped(g, 12); }
export function torch() { const g = new THREE.Group(); box(g, 1.4, 12, 1.4, WOOD, 0, 2, 0); box(g, 2.4, 2, 2.4, SINEW, 0, 7.4, 0); box(g, 2.8, 2.6, 2.8, CHAR, 0, 9.4, 0); return tipped(g, 10.8); }
export function stick() { const g = new THREE.Group(); box(g, 1.2, 7, 1.2, WOOD, 0, 0, 0); box(g, 1.1, 6, 1.1, WOOD, .5, 6, .2); box(g, 1, 4, 1, WOOD, .1, 10.6, 0); const t = box(g, .8, 3.4, .8, WOOD, 1.7, 7.6, 0); t.rotation.z = -.7; box(g, 1.6, .5, 1.2, texMat(['#239063', '#1ebc73', '#91db69']), 3.1, 9.2, 0); return tipped(g, 11.5); }
/** a rod of two canes; the line is drawn by the view from userData.end */
export function rod() { const g = new THREE.Group(); box(g, 1.3, 8, 1.3, WOOD, 0, 0, 0); box(g, 1.8, 1.6, 2.4, SINEW, 0, 1.6, .6); const a = new THREE.Group(); a.position.y = 4 * u; a.rotation.x = .06; box(a, .9, 9, .9, WOOD, 0, 4.5, 0); const b = new THREE.Group(); b.position.y = 9 * u; b.rotation.x = .12; box(b, .6, 8, .6, WOOD, 0, 4, 0); const end = new THREE.Object3D(); end.position.y = 8 * u; b.add(end); a.add(b); g.add(a); g.userData.end = end; g.userData.bend = k => { a.rotation.x = .06 + k * .3; b.rotation.x = .12 + k * .5; }; return tipped(g, 15); }
export function leg(done) { const g = new THREE.Group(), M = done ? ROAST : MEAT; box(g, 1.2, 6, 1.2, BONE, 0, 1, 0); box(g, 2.4, 1.2, 1.6, BONE, 0, -2.2, 0); box(g, 3, 3, 3, M, 0, 4.4, 0); box(g, 5, 5, 4.4, M, .3, 8, 0); box(g, 3.6, 1.6, 3.2, M, .3, 11, 0); if (done) for (const y of [6.6, 8.4]) box(g, 5.2, .7, 4.6, CHAR, .3, y, 0); return tipped(g, 9); }
export function pan() { const g = new THREE.Group(); box(g, 1.4, 7, 1.2, LEATHER, 0, 0, 0); box(g, 1.6, 2, 1.2, IRON, 0, 4.2, 0); box(g, 8, 8, .8, IRON, 0, 9.4, -.6); for (const [w, h, x, y] of [[8, 1, 0, 13.6], [8, 1, 0, 5.4], [1, 8, 4.1, 9.4], [1, 8, -4.1, 9.4]]) box(g, w, h, 2, IRON, x, y, .2); return tipped(g, 9); }
/** what a weapon byte looks like */
export const TOOL = { [SPEAR]: spear, [BOW]: bow, [CLUB]: club, [TORCH]: torch, [ROD]: rod, [STICK]: stick, [LEG]: leg, [PAN]: pan };
export function tool(w) { const g = TOOL[kind(w)](!!(w & DONE)); if (w & LIT && kind(w) !== TORCH) { const e = vbox(1.8, 2.4, 1.8, EMBER, 0, (g.userData.tip || 18 * u) / u, 0, u); e.material.userData.shared = true; g.add(e); } return g; }
export const ball = () => { const g = new THREE.Group(); for (const [w, h, d] of [[5, 7, 6.86], [6.86, 5, 7.08], [7.08, 6.78, 5]]) box(g, w, h, d, LEATHER, 0, 0, 0); for (const [w, h, d] of [[7.4, .8, 7.4], [.8, 7.54, 7.54]]) box(g, w, h, d, SINEW, 0, 0, 0); return share(g); };

/** the stash: two forked posts and a beam over a hide; weapons lean on it, as many as are left */
export function stash(items) {
  const g = new THREE.Group(), hide = texMat(['#8a5a4a', '#c9a06a', '#d8b888']); g.add(vbox(30, 1, 20, hide, 0, .2, 0, u), vbox(24, 1.6, 25, hide, 0, .5, 0, u)); for (const s of [-1, 1]) { g.add(vbox(2, 17, 2, WOOD, s * 11, 8.5, 0, u)); for (const q of [-1, 1]) { const f = vbox(1.4, 5, 1.4, WOOD, s * 11, 18, q * 1.4, u); f.rotation.x = q * .5; g.add(f); } } g.add(vbox(27, 1.8, 1.8, WOOD, 0, 16.4, 0, u), vbox(4.4, 4, 4, BONE, 0, 19.4, 0, u), vbox(3, 1.4, 1, BONE, 0, 17.2, 1.8, u)); for (const s of [-1, 1]) { g.add(vbox(1.1, 1.1, .4, texMat(['#2e222f', '#2e222f', '#2e222f']), s * 1.1, 19.4, 2.1, u)); const h = vbox(1.4, 4.4, 1.4, BONE, s * 3.4, 21.6, 0, u); h.rotation.z = -s * .5; g.add(h); const r = vbox(.8, 5, 1.8, RED, s * 8, 13.4, .8, u); g.add(r); }
  let n = 0; for (const [k, h] of [[SPEAR, 11], [CLUB, 4], [ROD, 5], [TORCH, 5], [STICK, 3], [LEG, 4], [PAN, 4]]) for (let i = 0; i < Math.min(items[k] || 0, 3) && n < 7; i++, n++) { const p = TOOL[k](), side = n & 1 ? -1 : 1; p.position.set((-9 + n * 3) * u, h * u, side * 3.8 * u); p.rotation.set(-.32 * side, n * .7, .05 * (n - 3)); if (k === PAN) { p.position.set((-9 + n * 3) * u, 12 * u, side * 2.4 * u); p.rotation.set(0, 0, 3.14); } g.add(p); }
  const bows = items[BOW] || 0;
  for (let i = 0; i < Math.min(bows, 4); i++) { const p = bow(); p.position.set((4 + i * 3.2) * u, 9.6 * u, (-3.4 - i * .5) * u); p.rotation.set(.26, 0, Math.PI / 2); p.rotation.order = 'YXZ'; g.add(p); } return share(g);
}

/** the camp fire: crossed logs and a roast on a spit; userData.turn = the roast */
export function campfire() {
  const g = new THREE.Group(), roast = texMat(['#7a3045', '#b5503a', '#e6904e']); for (let i = 0; i < 4; i++) { const l = vbox(2.6, 2.6, 14, WOOD, 0, 2 + (i & 1) * 1.6 + (i >> 1) * .7, 0, u); l.rotation.y = i * Math.PI / 4 + .2; g.add(l); }
  for (const s of [-1, 1]) for (const q of [-1, 1]) { const p = vbox(1.4, 24, 1.4, WOOD, s * 15, 11, q * 1.2, u); p.rotation.x = q * .16; g.add(p); } const turn = new THREE.Group(); turn.position.y = 20 * u; turn.add(vbox(36, 1.2, 1.2, WOOD, 0, 0, 0, u), vbox(12, 6, 6, roast, 0, 0, 0, u), vbox(4, 4, 4, roast, 8, .6, 0, u)); for (const [x, z] of [[-4, 2], [-4, -2], [3.4, 2], [3.4, -2]]) turn.add(vbox(1.8, 3.4, 1.8, roast, x, -4, z, u)); g.add(turn); g.userData.turn = turn; return share(g);
}

// ---- speech bubbles: 9 x 9 pictures. k ink, w white, r red, o orange, y yellow, g green, b blue, p pink, v violet, n brown, s grey
const PAL = { k: '#2e222f', w: '#ffffff', r: '#e83b3b', o: '#fb6b1d', y: '#f9c22b', g: '#1ebc73', b: '#4d9be6', p: '#ff8fb8', v: '#a884f3', n: '#9e4539', s: '#7f8fa0', m: '#cd683d' };
const ART = {
  alert: '...rrr...|...rrr...|...rrr...|...rrr...|...rrr...|....r....|.........|...rrr...|...rrr...', what: '..bbbb...|.bb..bb..|.....bb..|....bb...|...bb....|...bb....|.........|...bb....|...bb....',
  meat: '......nn.|...mmnnn.|..mmmmn..|.mmommm..|.mommmm..|.mmmmm...|..mmm....|.w.......|ww.......', heart: '.........|.rr...rr.|rprr.rrrr|rprrrrrrr|rrrrrrrrr|.rrrrrrr.|..rrrrr..|...rrr...|....r....',
  laugh: '.yyyyyyy.|yyyyyyyyy|ykkyyykky|kyykykyyk|yyyyyyyyy|ykkkkkkky|yykrrrkyy|yyykkkyyy|.yyyyyyy.', sleep: '....bbbbb|.......b.|......b..|.....b...|bbb.bbbbb|..b......|.b.......|bbb......|.........',
  skull: '..kkkkk..|.kwwwwwk.|kwwwwwwwk|kwkkwkkwk|kwkkwkkwk|kwwwkwwwk|.kwwwwwk.|..kwkwk..|..kkkkk..', star: '....y....|....y....|...yyy...|yyyyyyyyy|.yyyyyyy.|..yyyyy..|..yyyyy..|.yyy.yyy.|.y.....y.',
  fire: '....o....|...oo....|...ooo.o.|.o.ooooo.|.oooyooo.|ooyyyyoo.|ooywwyoo.|.oywwyo..|..oyyo...', bow: '..nnn....|.n..wnn..|....w..n.|.....w.n.|rssssssmm|.....w.n.|....w..n.|.n..wnn..|..nnn....',
  spear: '......sss|......sss|.....nnss|....nn...|...nn....|..nn.....|.nn......|nn.......|n........', music: '...vvvvvv|...vvvvvv|...v....v|...v....v|...v....v|.vvv..vvv|vvvv.vvvv|vvv..vvv.|.........',
  fish: '.........|...bbb..b|.bbbbbbbb|bkbbbbbbb|bbbbbbbb.|.bbbbbbbb|...bbb..b|.........|.........', sun: '....y....|.y.....y.|...ooo...|..ooooo..|y.ooooo.y|..ooooo..|...ooo...|.y.....y.|....y....',
  moon: '...yyy...|..yyy....|.yyy.....|.yyy.....|.yyy.....|.yyyy...y|..yyyyyy.|...yyyy..|.........', flower: '...pp....|..pppp.pp|.pppyyppp|..ppyypp.|.pppppppp|.pp..g.pp|.....g...|..gg.g...|...ggg...',
  angry: '..r...r..|.rr...rr.|rr.....rr|.........|.........|rr.....rr|.rr...rr.|..r...r..|.........', dots: '.........|.........|.........|ss.ss.ss.|ss.ss.ss.|.........|.........|.........|.........',
  mushroom: '..rrrrr..|.rwrrrwr.|rrrrwrrrr|rwrrrrrwr|rrrrrrrrr|...www...|...www...|..wwwww..|.........', sheep: '..wwwww..|.wwwwwwkk|wwwwwwkwk|wwwwwwkkk|wwwwwwww.|.wwwwww..|..k..k...|..k..k...|.........',
  tear: '....b....|....b....|...bbb...|...bbb...|..bbbbb..|.bbbbwbb.|.bbbbbwb.|.bbbbbbb.|..bbbbb..', bolt: '.....yyy.|....yyy..|...yyy...|..yyyyyy.|....yyy..|...yyy...|..yyy....|..yy.....|..y......',
  rain: '...sss...|..sssss..|.sssssss.|sssssssss|.........|.b..b..b.|b..b..b..|.........|..b..b...', ball: '..nnnnn..|.nmmmmmn.|nmmwmmmmn|nmwwwmmmn|wwwmwwwww|nmmmmmwmn|nmmmmmwmn|.nmmmwmn.|..nnnnn..',
  club: '......nnn|.....nnnn|....wnnnw|.....nnn.|...wnnw..|...nn....|..nn.....|.nn......|nn.......', cold: '....b....|.b..b..b.|..b.b.b..|...bbb...|bbbbwbbbb|...bbb...|..b.b.b..|.b..b..b.|....b....',
  swirl: '..vvvvv..|.v.....v.|v..vvv..v|v.v...v.v|v.v.v.v.v|v.v.vv..v|v..v...v.|.v..vvv..|..vv.....', thumb: '....oo...|....oo...|...ooo...|..oooo...|yyoooooo.|yyoooooo.|yyoooooo.|yyooooo..|yy.......',
  hat: '...nnn...|...nnn...|..nnnnn..|..rrrrr..|..nnnnn..|nnnnnnnnn|.nnnnnnn.|.........|.........',
};
const cache = new Map();
function picture(id) {
  if (cache.has(id)) return cache.get(id); const W = 15, H = 18, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  px(1, 0, 13, 15, '#2e222f'); px(0, 1, 15, 13, '#2e222f'); px(1, 1, 13, 13, '#fff8ea'); px(1, 13, 13, 1, '#e3d2c0'); px(4, 14, 4, 1, '#2e222f'); px(5, 14, 2, 1, '#fff8ea'); px(4, 15, 3, 1, '#2e222f'); px(5, 15, 1, 1, '#fff8ea'); px(4, 16, 2, 1, '#2e222f');
  const light = id === 'sheep' || id === 'mushroom'; if (light) px(2, 2, 11, 11, '#91db69'); (ART[id] || ART.dots).split('|').forEach((r, y) => [...r].forEach((ch, x) => { if (PAL[ch]) px(3 + x, 3 + y, 1, 1, PAL[ch]); }));
  const t = new THREE.CanvasTexture(cv); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; cache.set(id, t); return t;
}
export function bubble(scene) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, alphaTest: .4 })); s.center.set(.33, 0); s.renderOrder = 45; s.userData.noTint = true; s.visible = false; scene.add(s); let k = 0, was = 0;
  return { sprite: s, update(say, x, y, z, dt, t) { if (say && say !== was) { s.material.map = picture(SAY[say]); s.material.needsUpdate = true; k = 0; } was = say; k = Math.max(0, Math.min(1, k + (say ? dt * 5.5 : -dt * 7))); s.visible = k > 0 && !!s.material.map; if (!s.visible) return; const p = say ? 1 + Math.sin(k * 3.14) * .28 : 1, q = k * p; s.scale.set(15 * u * q, 18 * u * q, 1); s.position.set(x, y + Math.sin(t * 2.6) * .03, z); }, dispose() { scene.remove(s); s.material.dispose(); } };
}
