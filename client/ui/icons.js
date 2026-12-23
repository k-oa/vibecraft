// UI icons: 16x16 pixel outlines in one bright colour or two, after the hand-drawn graphics / social / wardrobe icons
// (client/ui/icons/*.png). One character = one pixel, '.' = transparent. Colours are DB32's, like those three.
//   icon('close')            -> '<img class="ic" ...>'      iconURL('close') -> data URL (or file URL)
// Expression faces share one outline and only list their features, so they stay one family.
const C = { y: '#fbf236', b: '#639bff', g: '#6abe30', r: '#ff5d6c', p: '#f78fc9', o: '#ff9a3d', w: '#ffffff', l: '#cbdbfc', v: '#b48cff', c: '#5fcde4', k: '#322a48', d: '#9a4a2c', n: '#e6904e', m: '#8a94b8', e: '#2f6b2a', h: '#b6ef6a', G: '#4b9a2c' };
const FILES = { graphics: 1, social: 1, wardrobe: 1 };
const G = {
  camera: ['', '', '', '', '.....bbbbbb.....', '...bb......bb...', '..b...yyyy...b..', '.b...y....y...b.', '.b...y.yy.y...b.', '..b...yyyy...b..', '...bb......bb...', '.....bbbbbb.....'],
  console: ['', '', '.gggggggggggggg.', 'g..............g', 'g..............g', 'g..y...........g', 'g...y..........g', 'g....y.........g', 'g...y..........g', 'g..y...yyyy....g', 'g..............g', 'g..............g', '.gggggggggggggg.'],
  jump: ['', '', '.......yy.......', '......y..y......', '.....y....y.....', '....y......y....', '...y........y...', '..yyyy....yyyy..', '.....y....y.....', '.....y....y.....', '.....yyyyyy.....', '', '.....bbbbbb.....', '....b......b....'],
  dodge: ['', '', '.........yyyy...', '..b......y..y...', '...b.....yyyy...', '.bb.b..gggg.....', '...b..gg..gg....', '..b..g..gg..g...', '.......g..g.....', '.bbb..g....g....', '....b.g.....g...', '.bbb.g.......g..', '....gg......gg..'],
  sprint: ['.........ggg....', '........ggggg...', '........ggggg...', '.........ggg....', 'yy...ggggg......', '....gg.ggg.gg...', '.yy.g..gggg.gg..', '......gggg......', 'yy....ggggg.....', '.....ggg..gg....', '.....gg....gg...', '.ggggg.....gg...', '.gg........gg...', '...........ggg..'],
  lock: ['', '.....bbbbbb.....', '....bb....bb....', '....b......b....', '....b......b....', '....b......b....', '...yyyyyyyyyy...', '...y........y...', '...y...yy...y...', '...y...yy...y...', '...y...yy...y...', '...y........y...', '...yyyyyyyyyy...'],
  target: ['', '.......yy.......', '.......yy.......', '....yyyyyyyy....', '...yy......yy...', '..yy........yy..', '..y....rr....y..', '.yy...rrrr...yy.', '.yy...rrrr...yy.', '..y....rr....y..', '..yy........yy..', '...yy......yy...', '....yyyyyyyy....', '.......yy.......', '.......yy.......'],
  heart: ['', '', '...rrr..rrr.....', '..rwwrrrrrrr....', '..rwrrrrrrrr....', '..rrrrrrrrrr....', '..rrrrrrrrrr....', '...rrrrrrrr.....', '....rrrrrr......', '.....rrrr.......', '......rr........'],
  down: ['', '', '.....yyyyyy.....', '.....y....y.....', '.....y....y.....', '..yyyy....yyyy..', '...y........y...', '....y......y....', '.....y....y.....', '......y..y......', '.......yy.......', '', '...bbbbbbbbbb...'],
  close: ['', '', '', '...rr......rr...', '...rrr....rrr...', '....rrr..rrr....', '.....rrrrrr.....', '......rrrr......', '......rrrr......', '.....rrrrrr.....', '....rrr..rrr....', '...rrr....rrr...', '...rr......rr...'],
  check: ['', '', '', '.............gg.', '............ggg.', '...........ggg..', '..........ggg...', '.gg......ggg....', '.ggg....ggg.....', '..ggg..ggg......', '...gggggg.......', '....gggg........', '.....gg.........'],
  dice: ['', '..vvvvvvvvvvvv..', '.v............v.', '.v..yy....yy..v.', '.v..yy....yy..v.', '.v............v.', '.v............v.', '.v.....yy.....v.', '.v.....yy.....v.', '.v............v.', '.v............v.', '.v..yy....yy..v.', '.v..yy....yy..v.', '.v............v.', '..vvvvvvvvvvvv..'],
  bag: ['', '.....oooooo.....', '....o......o....', '....o......o....', '..oooooooooooo..', '.o............o.', '.o............o.', '.oooooyyyyooooo.', '.o....y..y....o.', '.o....yyyy....o.', '.o............o.', '.o............o.', '.o............o.', '..oooooooooooo..'],
  craft: ['', '..bbbbbbb.......', '.b.......bb.....', '.b.........b....', '..bbbb...bbb....', '......y.yb......', '......y.y.......', '......y.y.......', '......y.y.......', '......y.y.......', '......y.y.......', '......y.y.......', '......y.y.......', '......yyy.......'],
  wave: ['', '......y..y..b...', '.....y.yy.y..b..', '..y..y.yy.y...b.', '.y.y.y.yy.yy..b.', '.y.y.y.yy.y.y...', '.y.y.y....y.y...', '..y.yy......y...', '..y.........y...', '...y........y...', '...y.......y....', '....y......y....', '....y.....y.....', '.....yyyyyy.....'],
  cheer: ['', '..y....y....y...', '...y...y...y....', '................', '......yyyy......', '..b...y..y...b..', '..b...y..y...b..', '...b..yyyy..b...', '....bbbbbbbb....', '......b..b......', '......b..b......', '......bbbb......', '.....b....b.....', '.....b....b.....', '....bb....bb....'],
  curtsy: ['', '................', '.........yyyy...', '........y....y..', '........y....y..', '.....bbbb....y..', '....b....yyyy...', '...b..bbb.......', '...b.b..b.......', '...b.b..b.......', '...b.bb.........', '...b..b.........', '...b..b.........', '...b..b.........', '...bbbb.........'],
  sit: ['', '', '....yyy.........', '...y...y........', '...y...y........', '....yyy.........', '....gg..........', '...gg...........', '...gg...bb......', '..ggg..b..b.....', '.g.gg.b....b....', 'g..gbb......b...', 'y..bbb.......bb.', '................', 'ooooooooooooooo.'],
  dance: ['', '...g........p...', '...gg.yyyy..pp..', '...g..y..y..p...', '..gg..y..y.pp...', '......yyyy......', '..b.bbbbbbb.....', '...b..b..b.b....', '......b..b..b...', '......bbbb......', '.....b...b......', '....b.....b.....', '...b......b.....', '...bb.....bb....'],
  stand: ['', '......yyyy......', '......y..y......', '......y..y......', '......yyyy......', '....bbbbbbbb....', '....b.b..b.b....', '....b.b..b.b....', '....b.b..b.b....', '....bbbbbbbb....', '......b..b......', '......b..b......', '......b..b......', '.....bb..bb.....'],
  walk: ['', '.......yyyy.....', '.......y..y.....', '.......y..y.....', '.......yyyy.....', '......bbbb......', '.....bb..bb.....', '....b.b..b.b....', '...b..b..b..b...', '......bbbb......', '......b..b......', '.....b....b.....', '....b......b....', '....bb.....bb...'],
  run: ['', '.........yyyy...', '..g......y..y...', '.........y..y...', '.ggg.....yyyy...', '.....bbbbbb.....', '..g.b..b..bb....', '....b.b..b..bb..', '.ggg..b..b......', '.....b..b.......', '....b...bb......', '.bbb......b.....', '..........b.....', '..........bb....'],
  male: ['', '.........bbbbb..', '............bb..', '...........b.b..', '..........b..b..', '....bbbbbb...b..', '...b.....b......', '..b.......b.....', '..b.......b.....', '..b.......b.....', '..b.......b.....', '...b.....b......', '....bbbbb.......'],
  female: ['', '.....ppppp......', '....p.....p.....', '...p.......p....', '...p.......p....', '...p.......p....', '....p.....p.....', '.....ppppp......', '.......p........', '.......p........', '....ppppppp.....', '.......p........', '.......p........', '.......p........'],
  body: ['', '.....yyyyyy.....', '.....y....y.....', '.....y....y.....', '.....y....y.....', '.....yyyyyy.....', '...bbbbbbbbbb...', '...b.b....b.b...', '...b.b....b.b...', '...b.b....b.b...', '...bbbbbbbbbb...', '.....b.bb.b.....', '.....b.bb.b.....', '.....b.bb.b.....', '.....bbbbbb.....'],
  hair: ['', '....oooooooo....', '...o........o...', '..o..........o..', '..o..o.oo.o..o..', '..o.o.o..o.o.o..', '..oo........oo..', '..oy.b....b.yo..', '..oy.b....b.yo..', '..oy........yo..', '..oy..yyyy..yo..', '..o.y......y.o..', '..o..yyyyyy..o..', '..o..........o..', '...oo......oo...'],
  ears: ['', '..p..........p..', '.p.p........p.p.', '.p..p......p..p.', '.p...pppppp...p.', '.p............p.', '.p............p.', '.p..y......y..p.', '.p..y......y..p.', '.p............p.', '.p.....yy.....p.', '..p...y..y...p..', '...pp......pp...', '.....pppppp.....'],
  chest: ['', '................', '..pppp....pppp..', '.p....p..p....p.', '.p.....pp.....p.', '.p............p.', '..p..........p..', '..p..........p..', '...p........p...', '....p......p....', '.....p....p.....', '......p..p......', '.......pp.......'],
  lod: ['', '......gg........', '.....g..g.......', '....g....g......', '...g......g..b..', '..g....g...gb.b.', '.g....g.g..b...b', 'g....g...gb.....', '....g.....g.....', '...g.......g....', '..g.........g...', '.g...........g..', 'gggggggggggggggg'],
  bulb: ['', '.....yyyyyy.....', '....y......y....', '...y........y...', '...y..y..y..y...', '...y...yy...y...', '...y........y...', '....y......y....', '.....y....y.....', '.....yyyyyy.....', '.....bbbbbb.....', '......b..b......', '......bbbb......'],
  leaf: ['', '..........gggg..', '.......ggg...g..', '.....gg......g..', '....g.....y..g..', '...g.....y..g...', '..g.....y...g...', '..g....y....g...', '..g...y....g....', '..g..y....g.....', '...gy...gg......', '...yggggg.......', '..y.............', '.y..............'],
  gear: ['', '......bbbb......', '...b..b..b..b...', '..b.bb....bb.b..', '...b........b...', '...b..yyyy..b...', '.bb..y....y..bb.', '.b...y....y...b.', '.b...y....y...b.', '.bb..y....y..bb.', '...b..yyyy..b...', '...b........b...', '..b.bb....bb.b..', '...b..b..b..b...', '......bbbb......'],
};
// faces: outline colour + features (x, y pairs per colour)
const FACE = ['....########....', '..##........##..', '.#............#.', '.#............#.', '#..............#', '#..............#', '#..............#', '#..............#', '#..............#', '#..............#', '#..............#', '.#............#.', '.#............#.', '..##........##..', '....########....'];
const FACES = {
  neutral: ['y', { y: [[4, 5], [4, 6], [4, 7], [11, 5], [11, 6], [11, 7], [6, 10], [7, 10], [8, 10], [9, 10]] }],
  happy: ['y', { y: [[3, 6], [4, 5], [5, 6], [10, 6], [11, 5], [12, 6], [5, 9], [6, 10], [7, 10], [8, 10], [9, 10], [10, 9]], p: [[2, 8], [3, 8], [12, 8], [13, 8]] }],
  laugh: ['g', { g: [[3, 4], [4, 5], [3, 6], [12, 4], [11, 5], [12, 6], [4, 8], [5, 8], [6, 8], [7, 8], [8, 8], [9, 8], [10, 8], [11, 8], [4, 9], [11, 9], [5, 10], [10, 10], [6, 11], [7, 11], [8, 11], [9, 11]], r: [[7, 10], [8, 10]] }],
  angry: ['r', { r: [[3, 4], [4, 5], [5, 6], [12, 4], [11, 5], [10, 6], [4, 7], [11, 7], [6, 10], [7, 9], [8, 9], [9, 10], [5, 11], [10, 11]] }],
  sad: ['b', { b: [[3, 6], [4, 5], [5, 5], [12, 6], [11, 5], [10, 5], [4, 7], [11, 7], [6, 11], [7, 10], [8, 10], [9, 11]], l: [[4, 9], [4, 10], [3, 10], [4, 11]] }],
  surprised: ['o', { o: [[3, 5], [4, 4], [5, 5], [4, 6], [10, 5], [11, 4], [12, 5], [11, 6], [7, 8], [8, 8], [6, 9], [9, 9], [6, 10], [9, 10], [7, 11], [8, 11]] }],
  sleepy: ['v', { v: [[3, 7], [4, 8], [5, 7], [10, 7], [11, 8], [12, 7], [7, 11], [8, 11]], l: [[9, 2], [10, 2], [11, 2], [10, 3], [9, 4], [10, 4], [11, 4]] }],
  wink: ['y', { y: [[4, 5], [4, 6], [4, 7], [10, 6], [11, 6], [12, 6], [5, 9], [6, 10], [7, 10], [8, 9], [9, 10], [10, 9]], p: [[13, 8], [12, 8], [2, 8], [3, 8]] }],
  shy: ['p', { p: [[4, 5], [4, 6], [11, 5], [11, 6], [6, 10], [7, 9], [8, 10], [9, 9]], r: [[2, 8], [3, 7], [4, 8], [5, 7], [10, 8], [11, 7], [12, 8], [13, 7]] }],
};
// item pictures: filled, a dark rim, light from the top-left (inventory and hotbar)
const ITEMS = {
  belt: ['', '', '..kkkkkkkkkkkk..', '.kddddddddddddk.', 'kdkkkkkkkkkkkkdk', 'kdk.nn....nn.kdk', 'kdknmmn..nmmnkdk', 'kdknmmn..nmmnkdk', 'kdk.nn....nn.kdk', 'kdkkkkkkkkkkkkdk', '.kddddddddddddk.', '..kkkkkkkkkkkk..'],
  slimeball: ['', '', '.....eeeee......', '...eeggggee.....', '..egghhggggee...', '..eghwhgggggge..', '.egghhggggggge..', '.egggggggggggee.', '.eggggggggggGGe.', '.egggggggggGGGe.', '..egggggggGGGe..', '..eegGGGGGGGee..', '....eeeeeeee....'],
  wrench: ['', '..........kkk...', '.........kllk...', '........kllk....', '........klk...k.', '........klmk.kmk', '........kllmkmmk', '.......kllmmmmk.', '......kllmkkkk..', '.....kllmk......', '....kllmk.......', '...kllmk........', '..kllmk.........', '..klmk..........', '...kk...........'],
  fire: ['.......r........', '.......rr.......', '......rrr..r....', '......rorr.rr...', '..r..rroor.rr...', '..rr.roooorror..', '..rrrroyoorroor.', '..rorooyyoroooor', '.rroooyyyoooooor', '.rooooywyyoooor.', '.roooyywwyyooor.', '.rrooywwwwyoor..', '..rooywwwwyoor..', '...rooywwyoor...', '....rroooorr....'],
  shock: ['', '.......kkkkk....', '......kyyyyk....', '.....kywyyk.....', '.....kywyk......', '....kywyk.......', '....kwyyykkk....', '...kyyyyyyyk....', '...kkkkywyk.....', '......kwyk......', '......kyyk......', '.....kyyk.......', '.....kyk........', '....kyk.........', '....kk..........'],
  apple: ['', '.........k......', '........kd.gg...', '....kkk.kdgggk..', '...krrrkkdkkk...', '..krrrrrrrrrrk..', '.krrwprrrrrrrrk.', '.krwprrrrrrrrrk.', '.krprrrrrrrrrrk.', '.krrrrrrrrrrrrk.', '.krrrrrrrrrrrrk.', '..krrrrrrrrrrk..', '..krrrrrrrrrrk..', '...kkrrkkrrkk...', '.....kk..kk.....'],
  baked_apple: ['.....l...l......', '....l...l.......', '.....l...l......', '....kkk.kd......', '...knnnkkdkkk...', '..knnnnnnnnnnk..', '.knnwynnnnnnnnk.', '.knwynnnnnnnnnk.', '.knynnnnnnnnnnk.', '.knnnnnnnnnnndk.', '.knnnnnnnnnnddk.', '..knnnnnnnnddk..', '..kdnnnnndddk...', '...kkddkkddkk...', '.....kk..kk.....'],
  bucket: ['', '....mmmmmmmm....', '...m........m...', '..m..........m..', '..kkkkkkkkkkkk..', '.klllllllllmmmk.', '..kkkkkkkkkkkk..', '..klwllllmmmmk..', '..klwllllmmmmk..', '...klllllmmmk...', '...klllllmmmk...', '...klllllmmmk...', '....klllmmmk....', '....kkkkkkkk....'],
  sword: ['.............kkk', '............kwck', '...........kwcbk', '..........kwcbk.', '.........kwcbk..', '........kwcbk...', '.......kwcbk....', '..kk..kwcbk.....', '..kykkwcbk......', '...kyycbk.......', '...kkyyk........', '..kvkkyyk.......', '.kvkk.kkyk......', 'kyvk....kk......', 'kyk.............', '.k..............'],
  bow: ['', '................', '...knnnnnkk.....', '....kkkknnnk....', '....w...kknnk...', '.....w....knnk..', '......w....knk..', '.......w...kvvk.', '........w..kvvk.', '.........w..knk.', '..........w.knk.', '...........wknk.', '............knk.', '.............k..'],
};
const cache = new Map();
function draw(set) { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); set((x, y, col) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); }); return c.toDataURL(); }
const grid = rows => draw(P => rows.forEach((r, y) => [...r].forEach((ch, x) => { if (C[ch]) P(x, y, C[ch]); })));
export function iconURL(name) {
  if (FILES[name]) return new URL(`./icons/${name}.png`, import.meta.url).href;
  let u = cache.get(name); if (u) return u;
  if (FACES[name]) { const [o, f] = FACES[name]; u = draw(P => { FACE.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') P(x, y, C[o]); })); for (const k in f) for (const [x, y] of f[k]) P(x, y, C[k]); }); }
  else if (G[name]) u = grid(G[name]); else if (ITEMS[name]) u = grid(ITEMS[name]); else throw new Error('No icon named ' + name);
  cache.set(name, u); return u;
}
export const icon = (name, cls = '') => `<img class="ic ${cls}" src="${iconURL(name)}" alt="" draggable="false">`;
/** an item's picture as pixels: rows of colours (null = nothing; without the dark rim), for its model in the hand (render/models/items.js) */
export const itemPixels = name => ITEMS[name] ? ITEMS[name].map(r => [...r.padEnd(16, '.')].map(c => c === '.' || c === 'k' ? null : C[c])) : null;
export const ICON_NAMES = [...Object.keys(FILES), ...Object.keys(G), ...Object.keys(FACES), ...Object.keys(ITEMS)];
