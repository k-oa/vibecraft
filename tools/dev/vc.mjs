#!/usr/bin/env node
// Plays the game from the terminal: starts a web server and a headless Chrome, loads the game with ?dev and runs a script.
//   node tools/dev/vc.mjs run 'await vc.go("plains"); await shot("a")'      or a file: run my.mjs.txt
//   node tools/dev/vc.mjs shot plains [side] [pitch] [dist]                 one picture of the player somewhere
//   node tools/dev/vc.mjs wardrobe headwear [ids...] [--head] [--female]    a sheet of outfits / headwear / hair / ears / tail
//   node tools/dev/vc.mjs faces                                             every feeling on every eye shape
//   node tools/dev/vc.mjs eye use slash:0-.6 [--items sword,bow,stone] [--n 9]      the first-person clips (all, if none is named)
//   node tools/dev/vc.mjs clips wave wall:0-9 move+cry [--who player,goblin,mime,troll] [--group dances] [--bones] [--side 35] [--zoom 1] [--n 11]
//                                                                           any animation on any body, a row each (client/anim); a+b = mixed
//   node tools/dev/vc.mjs flicker                                           every part of every outfit: faces that share a plane
//   node tools/dev/vc.mjs anims [ground change emotes use sword water air] [--fps]   films of how a player moves (tools/dev/anims.mjs)
//   node tools/dev/vc.mjs deaths                                            films of every way to go down
//   node tools/dev/vc.mjs replay report.json [segment] [--film]             plays a player's problem report again
//   node tools/dev/vc.mjs info report.json                                  what is in a report (no browser needed)
// In scripts: vc.* is client/debug/TestKit.js (every call is awaited in the page), and
//   shot(name, [x, y, w, h]?)   picture -> <out>/name.png      film(name, n, seconds, {side, dist, pitch})   n frames in one sheet
//   page(fn, arg)               any code in the page (globals: vibecraft, vc)      print(...)
// Options: --out dir (default /tmp/vc)  --seed n (0)  --size 800x450  --query a=b&c=d  --radius n (120)  --quiet
// Without a graphics card a drawn frame takes 0.1 to 0.5 s: freeze and step (vc.step draws only the last frame), small sizes.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), argv = process.argv.slice(2), O = { out: '/tmp/vc', seed: '0', size: '800x450', query: '', radius: '120', who: '', group: '', side: '', zoom: '', n: '', items: '' }, args = [];
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { const n = argv[i].slice(2); if (n in O) O[n] = argv[++i]; else O[n] = true; } else args.push(argv[i]);
const [cmd, ...rest] = args; fs.mkdirSync(O.out, { recursive: true });
const load = f => JSON.parse(fs.readFileSync(f, 'utf8'));
if (!cmd || cmd === 'help') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); process.exit(0); }
if (cmd === 'info') {
  const r = load(rest[0]), secs = r.segs.reduce((a, s) => a + s.dt.reduce((x, y) => x + y, 0) / 1e4, 0);
  console.log(`${r.version}  ${r.when}  ${r.mode}\nnote: ${r.note || '-'}\ndevice: ${r.device}\ngpu: ${r.gpu}  screen: ${r.screen.join(' x ')}  memory: ${r.memory}\nseed: ${r.seed}  recorded: ${secs.toFixed(0)} s in ${r.segs.length - 1} segments, slow frames ${r.slowFrames}\nslowest: ${r.slowest.map(s => s.join(' ')).join(', ')}`);
  r.segs.forEach((s, i) => console.log(`  [${i}] t=${s.key.t} pos ${s.key.pos.join(' ')} hp ${s.key.vitals.hp} ${s.key.weather} item ${s.key.sel} frames ${s.dt.length} touches ${s.ev.length} edits ${s.key.edits.length} near ${s.key.near.map(n => n[0] === 'critter' ? n[1] : n[0]).join(',').slice(0, 90)}`));
  console.log('log:'); for (const l of r.log) console.log(`  ${l[0]}  ${l[1]}  ${l[2]}${l[3] ? ` (x${l[3]})` : ''}`); if (r.picture) { const f = path.join(O.out, 'report.jpg'); fs.writeFileSync(f, Buffer.from(r.picture.split(',')[1], 'base64')); console.log('picture: ' + f); } process.exit(0);
}
let chromium; for (const p of ['playwright', '/opt/npm-tools/node_modules/playwright/index.mjs']) try { ({ chromium } = await import(p)); break; } catch (e) { /* next */ } if (!chromium) { console.error('needs playwright: npm i playwright'); process.exit(2); }
const MIME = { js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', woff2: 'font/woff2', html: 'text/html' };
const web = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } fs.readFile(f, (e, b) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': MIME[f.split('.').pop()] || 'application/octet-stream' }); s.end(b); }); }); await new Promise(f => web.listen(0, '127.0.0.1', f));
const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(f => fs.existsSync(f));
const browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const rep = cmd === 'replay' ? load(rest[0]) : null, [W, H] = rep ? rep.screen : O.size.split('x').map(Number), errs = [];
const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true }), pg = await ctx.newPage(); pg.setDefaultTimeout(570000);
const seen = new Set(), say = t => { if (seen.has(t) || /Failed to load resource|GPU stall|WebGLRenderer/.test(t)) return; seen.add(t); errs.push(t); if (!O.quiet) console.log('! ' + t.slice(0, 700)); };
pg.on('pageerror', e => say(e.message)); ctx.on('console', m => { if (m.type() === 'error') say(m.text()); });
const settings = { ...(rep ? rep.options : {}), radius: +O.radius, res: 1, antialias: false, workers: 1, volume: 0 };
await pg.addInitScript(o => { localStorage.vibecraftOptions = JSON.stringify(o); localStorage['vibecraft.appearance'] ??= '{}'; }, settings);
await pg.goto(`http://127.0.0.1:${web.address().port}/client/index.html?dev&lan=0&seed=${rep ? rep.seed : O.seed}&${O.query}`);
await pg.waitForFunction(() => document.getElementById('err') || globalThis.vc && document.getElementById('loading').style.display === 'none', null, { timeout: 120000 });
if (!await pg.evaluate(() => !!globalThis.vc)) { console.error('the game did not start: ' + await pg.evaluate(() => document.getElementById('err').textContent)); await browser.close(); process.exit(1); }
const vc = new Proxy({}, { get: (_, name) => (...a) => pg.evaluate(([n, a]) => { if (typeof vc[n] !== 'function') throw new Error('no vc.' + n + ': ' + vc.help()); return vc[n](...a); }, [name, a]) });
const save = (name, url) => { const f = path.join(O.out, name + '.png'); fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); console.log(f); return f; };
const shot = async (name, clip) => { const f = path.join(O.out, name + '.png'); await pg.screenshot({ path: f, ...(clip ? { clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3] } } : {}) }); console.log(f); return f; };
/** n moments of a movement in one picture. rows: several films under each other when `setup`s are given */
const film = async (name, n, seconds, { side = 70, dist = 3.4, pitch = -.2, rows = [null], w = 220, h = 220, watch = null, look = {}, first = false, lock = false } = {}) => {   // watch: an animal's name instead of the player
  await vc.freeze(); const pics = []; for (const setup of rows) { if (setup) await setup(); if (lock) await vc.lock(true); for (let i = 0; i < n; i++) { await (lock ? vc.walk(seconds / n) : vc.step(seconds / n)); pics.push(await pg.evaluate(([side, dist, pitch, w, h, watch, look, first]) => { const v = vibecraft.container.get('ecs').c.view.get(vibecraft.container.get('player')), was = { ...v }; if (watch) vc.watch(watch, look); else if (first) { v.first = true; v.cur = 0; v.pitch = -.42; vc.step(1e-4, 1e-4); } else { vc.cam({ side, dist, pitch }); v.pull = 0; vc.step(1e-4, 1e-4); } const s = vibecraft.container.get('renderer').R.domElement, c = document.createElement('canvas'), k = Math.min(s.width, s.height * w / h); c.width = w; c.height = h; c.getContext('2d').drawImage(s, (s.width - k) / 2, 0, k, s.height, 0, 0, w, h); if (!first) Object.assign(v, was); return c.toDataURL('image/jpeg', .85); }, [side, dist, pitch, w, h, watch, look, first])); } }
  if (lock) await vc.lock(false);
  return save(name, await pg.evaluate(async ([pics, n, w, h]) => { const c = document.createElement('canvas'); c.width = n * w; c.height = Math.ceil(pics.length / n) * h; const x = c.getContext('2d'); for (let i = 0; i < pics.length; i++) { const m = new Image(); m.src = pics[i]; await m.decode(); x.drawImage(m, (i % n) * w, Math.floor(i / n) * h); } return c.toDataURL('image/png'); }, [pics, n, w, h]));
};
const page = (f, a) => pg.evaluate(f, a), print = (...a) => console.log(...a.map(x => typeof x === 'string' ? x : JSON.stringify(x, null, 1)));
const FNS = { vc, shot, film, page, print, save, pg }, exec = src => new (Object.getPrototypeOf(async () => {}).constructor)(...Object.keys(FNS), src)(...Object.values(FNS));
try {
  if (cmd === 'run') await exec(fs.existsSync(rest[0]) ? fs.readFileSync(rest[0], 'utf8') : rest[0]);
  else if (cmd === 'shot') { await vc.cmd('/time 10:30'); await vc.go(rest[0] || 'plains'); await vc.freeze(); await vc.hud(false); await vc.step(.5); await vc.cam({ side: +(rest[1] || 180), pitch: +(rest[2] || -.2), dist: +(rest[3] || 4) }); await vc.step(); await shot('shot'); print(await vc.state()); }
  else if (cmd === 'wardrobe') { const key = rest[0] || 'outfit', list = rest.length > 1 ? rest.slice(1) : await page(k => { const o = vibecraft.container.get('resources').appearance, L = { outfit: 'outfits', headwear: 'headwear', hair: 'hair', ears: 'ears', tail: 'tails' }[k]; return o[L].map(x => x.id); }, key); save('wardrobe_' + key, await vc.wardrobe(list.map(id => ({ gender: O.female ? 'female' : 'male', [key]: id })), { head: !!O.head, views: O.head ? [30, 90, 200] : [25, 205], cell: O.head ? 170 : 160 })); }
  else if (cmd === 'eye') save('eye', await vc.eye(rest, { n: +(O.n || 9), items: String(O.items || '').split(',') }));
  else if (cmd === 'clips') save('clips', await vc.clips(rest, { who: String(O.who || 'player').split(','), group: O.group || '', bones: !!O.bones, side: +(O.side || 35), zoom: +(O.zoom || 1), n: +(O.n || 11) }));
  else if (cmd === 'faces') save('faces', await vc.faces());
  else if (cmd === 'flicker') { const looks = await page(() => { const o = vibecraft.container.get('resources').appearance, L = { headwear: 'headwear', ears: 'ears', tail: 'tails', hair: 'hair' }, r = []; for (const g of ['male', 'female']) { for (const x of o.outfits) r.push({ gender: g, outfit: x.id }); } for (const [k, l] of Object.entries(L)) for (const x of o[l]) r.push({ [k]: x.id }); return r; }), r = await vc.flicker(looks); r.forEach(l => print(l)); print(`${looks.length} looks, ${r.length} places that would flicker`); if (r.length) process.exitCode = 1; }
  else if (cmd === 'anims') {
    const { GROUPS } = await import('./anims.mjs'); await vc.cmd('/survival off'); await vc.cmd('/time 11:00'); await vc.cmd('/weather clear now'); await vc.hud(false);
    for (const n of rest.length ? rest : Object.keys(GROUPS)) { const G = GROUPS[n]; if (!G) { print('no group ' + n); continue; }
      if (G.place === 'lake') { const q = await page(() => { const T = vibecraft.container.get('terrain'); for (let r = 60; r < 9000; r += 40) for (let a = 0; a < 40; a++) { const x = Math.round(Math.cos(a / 6.366) * r), z = Math.round(Math.sin(a / 6.366) * r); if ([[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]].every(([i, j]) => T.height(x + i, z + j) < T.SEA - 9)) return [x, T.SEA + 1, z]; } }); await vc.go(q); } else { await vc.go('plains'); await vc.set(-22, 0, -22, 22, 9, 22, 'air'); await vc.set(-22, -1, -22, 22, -1, 22, 'grass'); await vc.wait(1.5); }
      await vc.freeze(); if (G.before) await G.before(vc, page); await page(() => { delete globalThis.home; }); if (O.fps) await page(() => { const v = vibecraft.container.get('ecs').c.view.get(vibecraft.container.get('player')); v.first = true; v.cur = 0; v.pitch = -.12; }); await film((O.fps ? 'fps_' : 'an_') + n, 9, G.secs, { side: G.side, dist: G.dist || 2.7, pitch: -.1, first: !!O.fps, w: O.fps ? 260 : 190, h: 190, rows: G.rows.map(r => async () => { await vc.hold(null); await page(() => { const K = vibecraft.container, t = K.get('ecs').c.transform.get(K.get('player')), b = K.get('ecs').c.body.get(K.get('player')); globalThis.home ??= [t.pos.clone(), t.yaw, K.get('ecs').c.view.get(K.get('player')).yaw]; t.pos.copy(home[0]); t.yaw = home[1]; K.get('ecs').c.view.get(K.get('player')).yaw = home[1] + Math.PI; b.vx = b.vy = b.vz = 0; }); await r[1](vc, page); }) }); if (G.after) await G.after(page); await vc.hold(null); print(n + ': ' + G.rows.map(r => r[0]).join(', ')); await vc.thaw(); }
    print(await vc.errors());
  }
  else if (cmd === 'deaths') { await vc.cmd('/survival off'); await vc.go('plains'); await vc.hud(false); await film('deaths', 9, 2.8, { rows: ['cold', 'heat', 'drown', 'quicksand', 'blow', 'lightning', 'fire'].map(d => async () => { await vc.die(null); await vc.step(.6); await vc.die(d, 1); }) }); }
  else if (cmd === 'replay') { const seg = +(rest[1] || 0), r = await page(([rep, o]) => vc.replay(rep, o), [rep, { from: seg, drawEvery: O.film ? 6 : 20 }]); print(r); await shot('replay_end'); if (rep.picture) { fs.writeFileSync(path.join(O.out, 'recorded_end.jpg'), Buffer.from(rep.picture.split(',')[1], 'base64')); print(path.join(O.out, 'recorded_end.jpg')); } }
  else { console.error('unknown: ' + cmd); process.exitCode = 2; }
} catch (e) { console.error(e.stack || e); process.exitCode = 1; }
const shown = await page(() => vc.errors()).catch(() => []); for (const e of shown) say(e); if (errs.length) { console.log(errs.length + ' error(s) in the game'); process.exitCode ||= 3; }
await browser.close(); web.close();
