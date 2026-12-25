// Places to look at again and again. node tools/dev/vc.mjs scene lever cogs      one labelled picture (scene all = every one)
//                                    node tools/dev/vc.mjs compare lever cogs    the same on main and here, side by side, what differs marked
//                                    node tools/dev/vc.mjs scene my.txt          a file like the texts below, or "-" to read it from the terminal
//
// A scene is a text, read from top to bottom:
//   place plains | place 120 80 -40     where (default: prairie); time 11:00 · weather clear · survival on · size 420 320 (of one picture)
//   S = stone / L = lever:2             what a letter stands for (block:state)
//   y 0                                 begins a layer of the drawing; lines go from north to south, letters from west to east; . leaves a cell, _ is air
//   cam 35 25 9 some words              a picture: degrees around the middle of the drawing, degrees from above, blocks away, its label
//   player 180 -.1 4 some words         a picture of the player instead: degrees around (180 = the face), tilt of the camera, blocks away
//   eyes some words                     a picture through the player's own eyes, hands and all
//   watch goblin 30 6 1 some words      a picture of the nearest creature of a kind: degrees around (0 = its face), blocks away, height it looks at
//   screen some words                   a picture of the whole screen with what is open (open creator, tap #id)
//   wait 2 (seconds) · cmd /mime angry · item sword · wear headwear beret · open settings · tap #id · hold mx 1 sprint 1
//   block 2 0 1 lever:8                 change one cell of the drawing later on
//   js code                             anything else: runs in the page, o = [x, y, z] of the drawing's corner, `vc` and `vibecraft` as in run
// Everything is still: the server goes on tick by tick (wait), with the same dice every time.
export const SCENES = {
  places: ['plains', 'oak_forest', 'desert', 'taiga', 'savanna', 'cherry_grove'].map(b => `place ${b}\ntime 10:00\nplayer 160 -.1 7 ${b}`).join('\n'),
  hours: ['place plains', ...['6:00', '9:00', '12:00', '18:00', '19:30', '0:00'].map(t => `time ${t}\nplayer 200 .12 7 ${t}`)].join('\n'),
  skies: ['place plains\ntime 13:00', ...['clear', 'rain', 'storm'].map(w => `weather ${w}\nwait 1\nplayer 200 .1 7 ${w}`), 'place snowy_plains\nweather rain\nwait 1\nplayer 200 .1 7 rain where it is cold'].join('\n'),
  lever: `S = stone
W = iron_chunk:51
L = lever:2
P = piston:2
E = electric_lamp
y 0
SSSSSS
SSSSSS
SSSSSS
y 1
.....E
LWWWWP
.....E
cam 30 35 8 off
js { const n = vibecraft.container.get('net'), m = { on: true, back: false, e: 0, x: o[0], y: o[1] + 1, z: o[2] + 1 }; try { n.send('use_block', m); } catch { n.send('switch', m); } }
wait 1
cam 30 35 8 on`,
  cogs: `S = stone
c = cog:2
C = large_cog:2
h = hand_crank:2
G = gearbox
y 0
SSSSSS
SSSSSS
y 1
.C..cc
......
y 2
...c..
......
cam 0 15 8 cogs
cam 60 30 8 from the side`,
  shapes: `s = stone_slab
S = stone_stairs
o = oak_stairs:1
n = snow_layer:3
t = torch_orange
f = iron_chunk:1
F = iron_chunk:15
b = beam
g = glass
p = poppy
y 0
sSon.t
......
fFb.gp
cam 20 35 7 shapes
cam 110 35 7 from the side`,
  light: `time 0:00
S = stone_bricks
t = torch_orange
r = torch_pink
g = torch_green
l = lamp
y 0
SSSSSSS
S.....S
S.t.r.S
S.....S
S.g.l.S
y 1
SSSSSSS
S.....S
S.....S
S.....S
S.....S
cam 0 40 9 torches at night`,
  water: `S = stone
_ = air
y 0
SSSSSS
S....S
S....S
SSSSSS
js vibecraft.container.get('net').send('command', { line: 'water ' + (o[0] + 2) + ' ' + o[1] + ' ' + (o[2] + 1) })
wait 3
cam 30 35 8 a block of water in a basin`,
  goblin: 'place plains\ncmd /goblin\nwait .5\nwatch goblin 40 3 .7 face\nwatch goblin 270 3 .7 side\nwatch goblin 180 3 .7 back',
  mimes: 'place plains\nsurvival on\ncmd /mime angry boxin\nwait 1.5\nwatch mime 60 5.5 1 trap\nwait 3\nwatch mime 60 5.5 1 later\ncmd /clear\ncmd /mime balloons\nwait 1.5\nwatch mime 60 5.5 1 balloon animals',
  hands: ['place plains', ...['sword', 'torch_orange', 'apple', 'stone', 'iron_chunk', 'lever'].map(i => `item ${i}\nwait .3\nplayer 140 -.1 2.6 ${i}`)].join('\n'),
  first: ['place plains', ...['sword', 'stone_slab', 'snow_layer', 'stone', 'torch_orange', 'poppy', 'iron_chunk', 'lever', 'bucket'].map(i => `item ${i}\nwait .4\neyes ${i}`)].join('\n'),
  windows: 'place plains\nsize 640 360\nscreen game\nopen items\nscreen items\nopen settings\nscreen settings\nopen creator\nwait .5\nscreen creator\nopen debug\nscreen debug',
};
/** what compare shows when nobody says */
export const USUAL = ['shapes', 'lever', 'light', 'goblin', 'first', 'windows'];

/** plays a scene; snap(label, data URL) gets every picture */
export async function play(text, { vc, page, pg, snap }) {
  let size = [420, 320], built = null, drawing = [], began = false; const num = v => v !== undefined && /^-?\d*\.?\d+$/.test(v);
  /** everybody's dice from the beginning: page, server and the other workers */
  const dice = () => page(async () => { (globalThis.vcdice ||= new BroadcastChannel('vcdice')).postMessage(1); new BroadcastChannel('vcdice').postMessage(1); await new Promise(f => (globalThis.realTimeout || setTimeout)(f, 60)); });
  const begin = async () => { if (began) return; began = true; await vc.lock(true); await vc.closeAll(); await vc.hud(false); };
  /** goes somewhere in real time (the ground has to load), then everything stands still again */
  const place = async a => { await vc.lock(false); await vc.cmd('/clear'); await vc.go(a.length === 3 && a.every(num) ? a.map(Number) : a[0]); await vc.wait(.4); began = false; built = null; await begin(); };
  const said = new Set(), cmd = async line => { await dice(); await page(l => { vc.get('net').send('command', { line: l.replace(/^\//, '') }); }, line); await vc.walk(.1); };
  const flush = async () => { if (!drawing.length) return; if (!built) await home(); built = await vc.build(drawing.join('\n'), built ? { at: built.at, bare: true } : {}); drawing = []; await vc.walk(1.6); await vc.lock(false); await vc.wait(1.2); await vc.lock(true); };
  let there = false; const home = async () => { if (there) return; there = true; await vc.cmd('/survival off'); await vc.cmd('/weather clear now'); await vc.cmd('/time 11:00'); await place(['prairie']); };   // hardly any trees: what one clears does not fall down
  const lines = text.split('\n'), first = lines.find(l => /^place /.test(l)); if (first) there = true; if (first) { await vc.cmd('/survival off'); await vc.cmd('/weather clear now'); await vc.cmd('/time 11:00'); }
  const label = (a, from) => a.slice(from).join(' ');
  for (const raw of lines) {
    const l = raw.replace(/\s+$/, ''), a = l.trim().split(/\s+/), w = a.shift(); if (!w || w[0] === '#') continue;
    const say = { place, time: async a => { if (began) await cmd('/time ' + a[0]); else await vc.cmd('/time ' + a[0]); }, weather: a => began ? cmd(`/weather ${a[0]} now`) : vc.cmd(`/weather ${a[0]} now`), survival: a => began ? cmd('/survival ' + a[0]) : vc.cmd('/survival ' + a[0]), size: a => { size = a.map(Number); }, cmd: a => cmd(a.join(' ')),
      wait: a => vc.walk(+a[0]), item: a => vc.select(a[0]), wear: a => vc.wear({ [a[0]]: a[1] }), open: async a => { await vc.hud(true); await vc.open(a[0]); }, tap: a => vc.tap(a.join(' ')), hold: a => { const h = {}; for (let i = 0; i < a.length; i += 2) h[a[i]] = +a[i + 1]; return vc.hold(a.length ? h : null); },
      js: () => page(([src, o]) => (0, eval)(`(async o => { ${src} })`)(o), [l.trim().slice(3), built?.at || null]).then(() => vc.walk(.05)),
      block: async a => { const [n, s = 0] = a[3].split(':'), q = [0, 1, 2].map(i => built.at[i] + +a[i]); await cmd(`/fill ${q.join(' ')} ${q.join(' ')} ${n} ${s}`); await vc.lock(false); await vc.wait(.6); await vc.lock(true); },
      cam: async a => { const n = a.filter((v, i) => i < 3 && num(v)).length; await page(([m, s, u, d]) => { vc.orbit(m, { side: s, up: u, dist: d }); }, [built.mid, +(a[0] ?? 35), +(a[1] ?? 25), +(a[2] ?? 9)]); await snap(label(a, n), await vc.picture(...size)); },
      player: async a => { await vc.cam({ side: +(a[0] ?? 180), pitch: +(a[1] ?? -.1), dist: +(a[2] ?? 4) }); await vc.step(.02, .01); await snap(label(a, 3), await vc.picture(...size)); },
      eyes: async a => { await vc.cam({ first: true, pitch: -.15 }); await vc.step(.05); await vc.step(.02, .01); await snap(a.join(' '), await vc.picture(...size)); await vc.cam({ first: false }); },
      watch: async a => { await vc.watch(a[0], { side: +(a[1] ?? 30), dist: +(a[2] ?? 5), h: +(a[3] ?? 1), up: .8 }); await snap(label(a, 4), await vc.picture(...size)); },
      screen: async a => { await vc.hud(true); await vc.step(.02, .01); await snap(a.join(' '), 'data:image/png;base64,' + (await pg.screenshot({ scale: 'css' })).toString('base64'), size); } };
    const drawn = /^\s*\S\s*=\s*\w/.test(l) || w === 'y' || !Object.hasOwn(say, w); if (drawn) { drawing.push(l); continue; }
    if (!there && !['time', 'weather', 'survival', 'size'].includes(w)) { await home(); } await flush(); if (!there && w !== 'size') { await home(); }
    if (!said.has(w)) said.add(w); await say[w](a);
  }
  if (built) { const [x, y, z] = built.at, [w, h, d] = built.size; await cmd(`/fill ${x - 3} ${y} ${z - 3} ${x + w + 2} ${y + h + 3} ${z + d + 2} air`); await cmd(`/fill ${x - 3} ${y - 1} ${z - 3} ${x + w + 2} ${y - 1} ${z + d + 2} grass`); await cmd('/clear'); }   // the next scene finds a lawn
  await vc.lock(false); await vc.hold(null); await vc.closeAll(); await vc.hud(true);
}
