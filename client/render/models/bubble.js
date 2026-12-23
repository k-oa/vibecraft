// Speech bubbles drawn in pixels: what goblins and trolls have on their minds. Pictures are 9 x 9: k ink, w white, r red, o orange, y yellow, g green, b blue, p pink, v violet, n brown, s grey
import { THREE } from '../../lib/three.js';
import { PX as u } from './character.js';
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
  // a troll's thoughts: somebody to eat, get off, a belly that rumbles, an apple
  prey: '..www....|.wkwkw...|..www....|.bbbbb...|w.bbb.w..|..bbb....|..n.n....|..n.n....|.........', shoo: 'k..kk..k.|k..kk..k.|.kk..kk..|...rr....|r..rr..r.|.r.rr.r..|..rrrr...|...rr....|.........', belly: '.........|..rrrrr..|.r.....r.|r.wwwww.r|r.w.w.w.r|r.......r|r.w.w.w.r|.r.www.r.|..rrrrr..', apple: '....n....|...ng....|.rrngrr..|rwrrrrrr.|rwrrrrrr.|rrrrrrrr.|rrrrrrrr.|.rrrrrr..|..rr.rr..',
  horn: '.......yy|......yyy|yy...yyyy|nnyyyyyyy|nnyyyyyyy|yy...yyyy|......yyy|.......yy|.........', flag: '.nwwwww..|.nwwwwww.|.nwwwwwww|.nwwwwww.|.nwwwww..|.n.......|.n.......|.n.......|nnn......',
  hat: '...nnn...|...nnn...|..nnnnn..|..rrrrr..|..nnnnn..|nnnnnnnnn|.nnnnnnn.|.........|.........',
};
const cache = new Map();
function picture(id) {
  if (cache.has(id)) return cache.get(id); const W = 15, H = 18, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  px(1, 0, 13, 15, '#2e222f'); px(0, 1, 15, 13, '#2e222f'); px(1, 1, 13, 13, '#fff8ea'); px(1, 13, 13, 1, '#e3d2c0'); px(4, 14, 4, 1, '#2e222f'); px(5, 14, 2, 1, '#fff8ea'); px(4, 15, 3, 1, '#2e222f'); px(5, 15, 1, 1, '#fff8ea'); px(4, 16, 2, 1, '#2e222f');
  const light = id === 'sheep' || id === 'mushroom'; if (light) px(2, 2, 11, 11, '#91db69'); (ART[id] || ART.dots).split('|').forEach((r, y) => [...r].forEach((ch, x) => { if (PAL[ch]) px(3 + x, 3 + y, 1, 1, PAL[ch]); }));
  const t = new THREE.CanvasTexture(cv); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; cache.set(id, t); return t;
}
/** names[n] = the picture for the number n; size 1 = as large as a goblin needs it */
export function bubble(scene, names, size = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, alphaTest: .4 })); s.center.set(.33, 0); s.renderOrder = 45; s.userData.noTint = true; s.visible = false; scene.add(s); let k = 0, was = 0;
  return { sprite: s, update(say, x, y, z, dt, t) { if (say && say !== was) { s.material.map = picture(names[say]); s.material.needsUpdate = true; k = 0; } was = say; k = Math.max(0, Math.min(1, k + (say ? dt * 5.5 : -dt * 7))); s.visible = k > 0 && !!s.material.map; if (!s.visible) return; const p = say ? 1 + Math.sin(k * 3.14) * .28 : 1, q = k * p; s.scale.set(15 * u * q * size, 18 * u * q * size, 1); s.position.set(x, y + Math.sin(t * 2.6) * .03 * size, z); }, dispose() { scene.remove(s); s.material.dispose(); } };
}
