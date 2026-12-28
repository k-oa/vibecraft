// The game's own remote control for tests and for whoever develops it (service-free: `globalThis.vc`, loaded with ?dev in the address).
// Everything has a plain name, so nobody has to look for buttons: vc.closeAll(), vc.cmd('/fly on'), vc.wear({headwear: 'beret'}),
// vc.die('cold'), vc.state(). From the terminal: tools/dev/vc.mjs (starts the game, runs a script, saves pictures). List: vc.help().
import { THREE } from '../lib/three.js';
import { addLights } from '../render/Renderer.js';
import { flatPlace, measure } from './Measure.js';
const CAUSES = ['', 'cold', 'heat', 'drown', 'quicksand', 'blow', 'lightning', 'fire'];
const sleep = ms => new Promise(f => (globalThis.realTimeout || setTimeout)(f, ms));

export function installTestKit(V) {
  const k = V.container, g = n => k.get(n), c = g('ecs').c, P = g('player'), pos = () => c.transform.get(P).pos, body = () => c.body.get(P), view = () => c.view.get(P), opts = g('resources').appearance, idle = { mx: 0, mz: 0, jump: false, down: false, sprint: false };
  let held = null, pinned = null;
  // scripts take whatever they need into the hand; those about surviving switch it off: await vc.survive()
  g('net').send('creative', { on: !new URLSearchParams(location.search).has('survive') });
  const errors = []; addEventListener('error', e => errors.push(e.message)); const ce = console.error; console.error = (...a) => { errors.push(a.map(x => x && x.stack || String(x)).join(' ').slice(0, 600)); ce.apply(console, a); };
  const lists = { outfit: 'outfits', headwear: 'headwear', hair: 'hair', ears: 'ears', tail: 'tails', gender: 'genders', size: 'sizes', eyes: 'eyes', cheeks: 'cheeks', hairAccent: 'hairAccents' };
  const index = (key, v) => { if (typeof v !== 'string' || !lists[key]) return v; const i = opts[lists[key]].findIndex(x => x.id === v); if (i < 0) throw new Error(`no ${key} "${v}": ${opts[lists[key]].map(x => x.id).join(' ')}`); return i; };
  const look = o => { const a = {}; for (const [key, v] of Object.entries(o)) a[key] = index(key, v); if (a.outfit !== undefined) { const f = opts.outfits[a.outfit]; a.outfitColor ??= f.colors[0]; a.outfitAccent ??= f.colors[1]; } return a; };
  const vc = {
    help: () => Object.keys(vc).join(' '),
    /** bodies drawn in the ground or in a block (vanilla/buried): every case so far, or with {now: true} what is too deep this very moment */
    buried(o = {}) { const b = g('system:buried'); return (o.now ? b.look() : b.cases).map(({ e, ...w }) => ({ ...w, d: Math.round(w.d * 100) / 100, x: Math.round(w.x * 10) / 10, y: Math.round(w.y * 10) / 10, z: Math.round(w.z * 10) / 10 })); },
    /** any part of the game by name: vc.get('terrain'), vc.get('system:weather'), vc.get('ecs').c */
    get: g,
    errors: () => errors.concat([...document.querySelectorAll('#err')].map(e => e.textContent)),
    /** a console command (server or client); resolves to its answer */
    async cmd(line) { const con = g('console'), n = con.log.children.length; con.run(line); for (let i = 0; i < 40; i++) { if (con.log.children.length > n + 1 || i > 3 && con.log.lastChild.className !== 'cmd') break; await sleep(50); } const l = con.log.lastChild; return l && l.className !== 'cmd' ? l.textContent : ''; },
    wait: s => sleep(s * 1000),
    // ---- time: frozen, the game only moves when stepped (only the last frame is drawn: fast without a graphics card)
    freeze() { V.paused = true; }, thaw() { V.paused = false; },
    /** freeze, and the server too, which goes on only with walk(): film what happens quickly just as it is. lock(false) = both in real time again */
    lock(on) { V.paused = on; window.vcWorker.postMessage({ dev: 'hold', on }); },
    async walk(sec) { for (let i = 0, n = Math.max(1, Math.round(sec * 20)); i < n; i++) { const ch = new MessageChannel(); await new Promise(r => { ch.port1.onmessage = r; window.vcWorker.postMessage({ dev: 'tick' }, [ch.port2]); }); await new Promise(r => setTimeout(r, 0)); this.step(.05, 1 / 60, i === n - 1); } },
    step(sec = .0167, dt = 1 / 60, draw = true) { V.paused = true; const R = g('renderer').R, real = R.render, n = Math.max(1, Math.round(sec / dt)); for (let i = 0; i < n; i++) { if (draw && i === n - 1) { R.render = real; g('terrainRenderer').settle?.(); } else R.render = () => {}; if (held) Object.assign(c.intent.get(P), held); if (pinned) pinned(); V.scheduler.update(dt); } R.render = real; return n; },
    // ---- the screen
    /** every window closed: inventory, settings, debug, console, creator, report */
    closeAll() { V.hud.close(); g('debugPanel').close(); document.getElementById('debugMenu').classList.remove('open'); g('console').toggle(false); document.querySelector('#creator [data-act=cancel]')?.click(); document.getElementById('report')?.remove(); document.activeElement?.blur(); },
    open(what) { vc.closeAll(); if (what === 'creator') return g('events').emit('creator:open'); if (what === 'settings') return g('debugPanel').open(); if (what === 'debug') { g('debugPanel').setDebug(true); return document.getElementById('debugMenu').classList.add('open'); } if (what === 'console') return g('console').toggle(true); if (what === 'report') return g('debugPanel').openReport(); V.hud.open(what); },
    hud(on = true) { document.querySelectorAll('.u').forEach(e => { e.style.visibility = on ? '' : 'hidden'; }); },
    tap(target) { const el = typeof target === 'string' ? document.querySelector(target) : document.elementFromPoint(...target), r = el.getBoundingClientRect(), [x, y] = typeof target === 'string' ? [r.x + r.width / 2, r.y + r.height / 2] : target; touch('pointerdown', x, y); touch('pointerup', x, y); return el.id || el.className; },
    // ---- the player
    /** creative off (or on again): blocks run out, the bag is the survival one */
    async survive(on = true) { g('net').send('creative', { on: !on }); await sleep(250); },
    hold(o) { held = o ? { ...idle, ...o } : null; Object.assign(c.intent.get(P), held || idle); },
    /** camera: side = degrees around the player (0 from behind, 180 the face), or yaw; dist, pitch, first */
    cam({ side, yaw, pitch = -.2, dist = 4, first = false } = {}) { const v = view(); v.yaw = side !== undefined ? c.transform.get(P).yaw + Math.PI + side * Math.PI / 180 : yaw ?? v.yaw; v.pitch = pitch; v.dist = dist; v.first = first; v.cur = first ? 0 : dist; },
    /** one picture of the newest animal of a kind near you (critters.json), from `side` degrees around it (0 = its face): await vc.watch('troll', {side: 30, dist: 7, h: 2}) */
    watch(kind, { side = 30, dist = 6, h = 1.5, up = 1.2 } = {}) { let e = null, near = 1e9; for (const [i, cr] of c.critter) if (g('resources').critters.kinds[cr.kind].name === kind && c.rpos.get(i)) { const q = c.rpos.get(i), d = Math.floor(Math.hypot(q.x - pos().x, q.z - pos().z) / 12); if (d <= near) { near = d; e = i; } } if (e === null) throw new Error('no ' + kind + ' here'); const r = c.rpos.get(e), a = c.critter.get(e).yaw + side * Math.PI / 180, cam = g('renderer').cam; V.paused = true; cam.position.set(r.x + Math.sin(a) * dist, r.y + h + up, r.z + Math.cos(a) * dist); cam.lookAt(r.x, r.y + h, r.z); cam.updateMatrixWorld(); g('renderer').bump(); g('system:render').update(0); },
    /** the camera anywhere: from and at are places in the world [x, y, z]; one frame is drawn (frozen) */
    aim(from, at) { const cam = g('renderer').cam; V.paused = true; cam.position.set(...from); cam.lookAt(...at); cam.updateMatrixWorld(); g('renderer').bump(); g('terrainRenderer').settle?.(); g('system:render').update(0); },
    /** the same around a place: side = degrees around it (0 = from +z), up = degrees above the ground */
    orbit(at, { side = 35, up = 25, dist = 9 } = {}) { const a = side * Math.PI / 180, b = up * Math.PI / 180; vc.aim([at[0] + Math.sin(a) * Math.cos(b) * dist, at[1] + Math.sin(b) * dist, at[2] + Math.cos(a) * Math.cos(b) * dist], at); },
    /** what the camera sees now, cut to w x h, as a data URL (drawn again: a browser forgets a frame as soon as it was shown) */
    picture(w = 400, h = 300) { g('renderer').bump(); g('system:render').update(0); const s = g('renderer').R.domElement, q = document.createElement('canvas'), f = Math.max(w / s.width, h / s.height); q.width = w; q.height = h; q.getContext('2d').drawImage(s, (w - s.width * f) / 2, (h - s.height * f) / 2, s.width * f, s.height * f); return q.toDataURL('image/png'); },
    /** pictures [[label, data URL], ...] in one, `cols` beside each other */
    async sheet(pics, { cols = Math.ceil(Math.sqrt(pics.length)) } = {}) {
      const L = await Promise.all(pics.map(async ([, u]) => { const m = new Image(); m.src = u; await m.decode(); return m; })), w = Math.max(...L.map(m => m.width)), h = Math.max(...L.map(m => m.height)), q = document.createElement('canvas'), x = q.getContext('2d'); q.width = Math.min(cols, L.length) * w; q.height = Math.ceil(L.length / cols) * h; x.font = 'bold 13px sans-serif';
      L.forEach((m, i) => { const X = i % cols * w, Y = Math.floor(i / cols) * h, t = pics[i][0] || ''; x.drawImage(m, X, Y); if (!t) return; x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(X, Y, x.measureText(t).width + 12, 19); x.fillStyle = '#fff'; x.fillText(t, X + 6, Y + 14); }); return q.toDataURL('image/png');
    },
    /**
     * Blocks from a drawing (tools/dev/scenes.mjs has examples). `S = stone`, `L = lever:2` say what a letter means, `y 0` begins a layer, its lines go from
     * north (-z) to south, letters from west (-x) to east; '.' and space leave a cell alone, '_' is air. The place around is emptied first (`bare`: not).
     * Returns { at: the corner in the world, size, mid }
     */
    async build(text, { at = null, margin = 3, bare = false } = {}) {
      const key = {}, cells = []; let y = 0, z = 0; for (const raw of text.split('\n')) { const l = raw.replace(/\s+$/, ''), d = l.match(/^\s*(\S)\s*=\s*([\w]+)(?::(\d+))?/), n = l.match(/^\s*y\s+(-?\d+)\s*$/); if (!l || l.trim()[0] === '#') continue; if (d) { key[d[1]] = [d[2], +(d[3] || 0)]; continue; } if (n) { y = +n[1]; z = 0; continue; } [...l].forEach((ch, x) => { if (ch === '.' || ch === ' ') return; const b = ch === '_' ? ['air', 0] : key[ch]; if (!b) throw new Error(`the drawing does not say what '${ch}' is`); cells.push([x, y, z, ...b]); }); z++; }
      const max = i => Math.max(...cells.map(q => q[i])), size = [max(0) + 1, max(1) + 1, max(2) + 1], p = pos(), o = at || [Math.floor(p.x) + 4, Math.floor(p.y + .01), Math.floor(p.z) - (size[2] >> 1)], net = g('net'), fill = (a, b, n, s = 0) => net.send('command', { line: `fill ${a.join(' ')} ${b.join(' ')} ${n} ${s}` });
      if (!bare) { const a = [o[0] - margin, o[1], o[2] - margin], b = [o[0] + size[0] + margin - 1, o[1] + size[1] + 4, o[2] + size[2] + margin - 1]; fill(a, b, 'air'); fill([a[0], o[1] - 1, a[2]], [b[0], o[1] - 1, b[2]], 'grass'); }
      cells.sort((a, b) => a[1] - b[1]); for (const [x, y, z, n, s] of cells) fill([o[0] + x, o[1] + y, o[2] + z], [o[0] + x, o[1] + y, o[2] + z], n, s);
      return { at: o, size, mid: [o[0] + size[0] / 2, o[1] + size[1] / 2, o[2] + size[2] / 2] };
    },
    select(name) { const it = g('items').byName.get(name); if (!it) throw new Error('no item ' + name); g('hotbar').choose(it.id); },
    /** a biome by name (as /go finds it: the nearest place of it), a flat dry spot (no name), or coordinates; waits until the ground is there */
    async go(where = null, up = 0) {
      const was = V.paused, there = async q => { for (let i = 0; i < 120; i++) { await sleep(250); if (g('terrainRenderer').readyAt(q[0], q[2]) && i > 8) break; } V.paused = was; return q; }; V.paused = false;
      if (typeof where === 'string') { const r = await vc.cmd('/go ' + where); if (!/ at -?\d/.test(r)) throw new Error('no place ' + where + ': ' + r); await sleep(300); const p = pos(), q = [Math.floor(p.x), Math.floor(p.y) + up, Math.floor(p.z)]; if (up) await vc.cmd(`/tp ${q.join(' ')}`); return there(q); }
      const q = where || flatPlace(g('terrain')); if (!q) throw new Error('no flat place'); if (!where) q[1] += up; await vc.cmd(`/tp ${q.join(' ')}`); return there(q);
    },
    /** blocks relative to the player: set(2, 0, 0, 'iron'), or a box set(1,0,1, 3,2,3, 'glass') */
    set(...a) { const p = pos(), n = a.pop(), q = [p.x, p.y + .01, p.z].map(Math.floor), A = a.slice(0, 3).map((v, i) => v + q[i]), B = (a.length > 3 ? a.slice(3, 6) : a.slice(0, 3)).map((v, i) => v + q[i]); return vc.cmd(`/fill ${A.join(' ')} ${B.join(' ')} ${n}`); },
    /** change the look: wear({outfit: 'maid', headwear: 'beret', gender: 'female'}) (ids from appearance.json or numbers) */
    wear(o) { g('net').send('set_appearance', { ...c.appearance.get(P), ...look(o) }); },
    /** play a way to go down (cold heat drown quicksand blow lightning fire), n picks the variant; null ends it */
    die(cause, n = 1) { const p = c.plight.get(P); p.d = cause ? CAUSES.indexOf(cause) + 16 * n : 0; p.k = !cause ? 0 : cause === 'cold' ? 3 : 5; },
    state() { const p = pos(), b = body(), v = view(), T = g('terrain'), q = c.vitals.get(P) || {}; return { pos: [p.x, p.y, p.z].map(x => +x.toFixed(2)), speed: +Math.hypot(b.vx, b.vz).toFixed(2), vy: +b.vy.toFixed(2), ground: b.ground, wet: b.wet, stamina: +(b.stamina ?? 1).toFixed(2), tired: !!b.tired, sprinting: !!b.sprinting, crouch: !!b.crouch, glide: !!b.glide, flying: g('flight').isFlying, first: v.first, item: g('hotbar').current().label, biome: T.biome?.(Math.floor(p.x), Math.floor(p.z))?.name, hp: q.hp, air: q.air, felt: q.felt, plight: { ...c.plight.get(P) }, entities: [...c.prefab].length, open: ['inv', 'menu', 'debugMenu', 'console', 'creator', 'report'].filter(i => { const e = document.getElementById(i); return e && getComputedStyle(e).display !== 'none'; }), errors: vc.errors().length }; },
    /** a sheet of characters on a plain ground. Every entry is a look; views = degrees. Returns a data URL (vc.mjs saves it) */
    async wardrobe(looks, { views = [25, 205], cell = 200, zoom = 1, head = false, bg = 0x484a77 } = {}) {
      const { makeModel } = await import('../../vanilla/avatar/client/models.js'), { sanitize } = await import('../../vanilla/avatar/appearance.js'), R = g('renderer').R, scene = new THREE.Scene(); addLights(scene);
      const n = looks.length * views.length, cols = Math.min(n, Math.max(views.length, Math.floor(8 / views.length) * views.length)), rows = Math.ceil(n / cols), W = cols * cell, ch = Math.round(cell * (head ? 1 : 1.35)), H = rows * ch, out = document.createElement('canvas'); out.width = W; out.height = H; const x = out.getContext('2d');
      const rt = new THREE.WebGLRenderTarget(cell, ch, { samples: 4 }), cam = new THREE.PerspectiveCamera(20, cell / (ch), .1, 60), px = new Uint8Array(cell * (ch) * 4), im = x.createImageData(cell, ch);
      looks.forEach((o, i) => views.forEach((deg, j) => {
        const m = makeModel(sanitize({ ...opts.defaults, size: 2, ...look(o) }, opts), opts, scene), top = m.dims.height, y = head ? top - .22 : top * .55, d = (head ? 2.6 : 6.4) / zoom, a = deg * Math.PI / 180; m.P.armL.rotation.z = .1; m.P.armR.rotation.z = -.1; cam.position.set(Math.sin(a) * d, y + d * .22, Math.cos(a) * d); cam.lookAt(0, y + (head ? .06 : 0), 0);
        R.setRenderTarget(rt); R.setClearColor(bg, 1); R.clear(); R.render(scene, cam); R.readRenderTargetPixels(rt, 0, 0, cell, ch, px); R.setRenderTarget(null); const h = ch; for (let r = 0; r < h; r++) im.data.set(px.subarray((h - 1 - r) * cell * 4, (h - r) * cell * 4), r * cell * 4); const at = i * views.length + j; x.putImageData(im, (at % cols) * cell, Math.floor(at / cols) * h); if (!j) { x.fillStyle = '#fff'; x.font = 'bold 13px sans-serif'; x.fillText(Object.values(o).filter(v => typeof v === 'string').join(' '), (at % cols) * cell + 6, Math.floor(at / cols) * h + 16); } scene.remove(m.root);
      })); rt.dispose(); return out.toDataURL('image/png');
    },
    /** clips (client/anim) without a world around: a row for each, columns are moments. list: 'wave', 'wall:3-6' (only these seconds), 'move+cry' (mixed; the first keeps going). who: player goblin mime troll,
     *  or several: a row for each. bones: draws them. Returns a data URL */
    async clips(list = [], { n = 11, side = 35, W = 118, H = 150, who = ['player'], zoom = 1, seed = 0, bones = false, group = '' } = {}) {
      const [{ CLIPS, demoOf }, { castOf }, { Stage }] = await Promise.all(['../anim/index.js', '../../vanilla/zoo/client/cast.js', '../../vanilla/mimes/client/props.js'].map(f => import(f)));
      const R = g('renderer').R, scene = new THREE.Scene(), names = list.length ? list : [...CLIPS.values()].filter(x => !group || x.group === group).map(x => x.name), rows = names.flatMap(x => [].concat(who).map(w => [x, w])), out = document.createElement('canvas'); addLights(scene); out.width = n * W; out.height = rows.length * H; const x = out.getContext('2d'), a0 = side * Math.PI / 180;
      const floor = new THREE.Mesh(new THREE.BoxGeometry(3, .02, 3), new THREE.MeshLambertMaterial({ color: 0x6a6c9a })), rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 }), cam = new THREE.PerspectiveCamera(24 / zoom, W / H, .1, 60), px = new Uint8Array(W * H * 4), im = x.createImageData(W, H); floor.position.y = -.011; scene.add(floor);
      rows.forEach(([row, w], r) => {
        const [name, part] = row.split(':'), mix = name.split('+').map(q => CLIPS.get(q)), clip = mix[mix.length - 1], [t0, dur] = part ? part.split('-').map(Number) : [0, clip.dur], b = castOf(w, r + seed, scene, opts, c.appearance.get(g('player'))), big = b.height / 1.8, mid = (zoom > 1.5 ? 1.5 : 1.12) * big, st = new Stage(scene, 0, 0, 0, 0); cam.fov = (clip.group === 'pantomime' ? 36 : 24) / zoom; cam.updateProjectionMatrix(); floor.scale.set(big, 1, big); cam.position.set(Math.sin(a0) * 6.6 * big, mid + 1.2 * big, Math.cos(a0) * 6.6 * big); cam.lookAt(0, mid, 0); if (bones) b.bones(true);
        for (let i = 0; i < n; i++) { const T = t0 + (dur - t0) * (i + .25) / n; b.anim.cut(); mix.forEach((q, j) => { const t = mix.length > 1 && j === 0 ? T * 1.6 : T; b.anim.add(q.name, t, { a: { ...demoOf(q, t), ...(q.group === 'pantomime' ? { place: st.place, n: i } : {}) } }); }); b.anim.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 }, mix[0].layer === 0 ? 1 : 0); b.after(T, b.anim.pose); st.show(b.anim.pose.props.map(([k, o]) => [k, { ...o, a: Math.max(.5, o.a ?? 0) }])); st.update(.05);
          R.setRenderTarget(rt); R.setClearColor(0x484a77, 1); R.clear(); R.render(scene, cam); R.readRenderTargetPixels(rt, 0, 0, W, H, px); R.setRenderTarget(null); for (let j = 0; j < H; j++) im.data.set(px.subarray((H - 1 - j) * W * 4, (H - j) * W * 4), j * W * 4); x.putImageData(im, i * W, r * H); x.fillStyle = '#fff'; x.font = '10px sans-serif'; x.fillText((i ? '' : name + ' ') + T.toFixed(1), i * W + 4, r * H + 12); }
        st.dispose(); b.dispose();
      }); rt.dispose(); return out.toDataURL('image/png');
    },
    /** the same clips before one's own eyes: hands and thing only, with the middle of the screen marked. items: names from items.json (one row each) */
    async eye(list = [], { n = 9, H = 120, items = [''], aspect = 1.78 } = {}) {
      const [{ CLIPS, FPS, demoOf }, { Hands }] = await Promise.all(['../anim/index.js', '../render/models/hands.js'].map(f => import(f))), W = Math.round(H * aspect), R = g('renderer').R, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(70, W / H, .01, 10), rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 }), px = new Uint8Array(W * H * 4), out = document.createElement('canvas'), x = out.getContext('2d'), im = x.createImageData(W, H), names = list.length ? list : [...FPS.keys()], rows = names.flatMap(q => items.map(i => [q, i])), hands = new Hands({ atlas: g('atlas'), registry: g('registry'), itemViews: g('itemViews') }); addLights(scene); scene.add(hands.root); hands.body(c.model.get(P)); out.width = n * W; out.height = rows.length * H;
      rows.forEach(([row, item], r) => { const [name, part] = row.split(':'), mix = name.split('+').map(q => CLIPS.get(q)), clip = mix[mix.length - 1], [t0, end] = part ? part.split('-').map(Number) : [0, clip.dur]; hands.hold(item ? g('items').byName.get(item) : null);
        for (let i = 0; i < n; i++) { const T = t0 + (end - t0) * (i + .25) / n; hands.t = T; hands.eye.cut(); hands.update(0, mix.map(q => ({ c: q, t: T, k: 1, a: demoOf(q, T), id: q.name })).sort((a, b) => a.c.layer - b.c.layer)); R.setRenderTarget(rt); R.setClearColor(0x6f8fb5, 1); R.clear(); R.render(scene, cam); R.readRenderTargetPixels(rt, 0, 0, W, H, px); R.setRenderTarget(null); for (let j = 0; j < H; j++) im.data.set(px.subarray((H - 1 - j) * W * 4, (H - j) * W * 4), j * W * 4); x.putImageData(im, i * W, r * H); x.fillStyle = '#fff'; x.font = '11px sans-serif'; x.fillText((i ? '' : row + ' ' + item + ' ') + T.toFixed(2), i * W + 4, r * H + 13); x.strokeStyle = '#ffffff66'; x.strokeRect(i * W + .5, r * H + .5, W, H); x.beginPath(); x.arc((i + .5) * W, (r + .5) * H, H * .14, 0, 7); x.stroke(); } });
      rt.dispose(); return out.toDataURL('image/png');
    },
    /** every feeling on a few looks (rows) as one picture: look: list of appearances by name (as in wear), default: every eye shape */
    async faces(looks = opts.eyes.map((x, i) => ({ eyes: x.id, gender: i & 1 ? 'female' : 'male', hair: opts.hair[i % 6 + 1].id })), S = 130) {
      const { makeModel } = await import('../../vanilla/avatar/client/models.js'), { sanitize } = await import('../../vanilla/avatar/appearance.js'), { disposeCharacter } = await import('../render/models/character.js'), scene = new THREE.Scene(), R = g('renderer').R, rt = new THREE.WebGLRenderTarget(S, S), cam = new THREE.PerspectiveCamera(31, 1, .05, 30), out = document.createElement('canvas'), x = out.getContext('2d'), ids = [...opts.expressions.keys(), 16, 64]; scene.background = new THREE.Color(0x5f86a8); scene.add(new THREE.AmbientLight(0xffffff, .8)); const sun = new THREE.DirectionalLight(0xffffff, .55); sun.position.set(1, 2, 3); scene.add(sun); out.width = ids.length * S; out.height = looks.length * S;
      looks.forEach((o, y) => { const m = makeModel(sanitize({ ...opts.defaults, size: 2, ...look(o) }, opts), opts, scene), h = m.dims.height - .22; m.root.rotation.y = .22; cam.position.set(0, h + .05, 1.62); cam.lookAt(0, h, 0); ids.forEach((id, i) => { const f = m.feel; f.set(id); f.next = f.sacc = 99; f.shut = -1; f.sx = f.sy = 0; for (let t = 0; t < 60; t++) f.update(1 / 60); f.v.t = .5; m.face.draw(f.v); m.mark.draw(f.v); const px = new Uint8Array(S * S * 4), im = x.createImageData(S, S); R.setRenderTarget(rt); R.clear(); R.render(scene, cam); R.readRenderTargetPixels(rt, 0, 0, S, S, px); R.setRenderTarget(null); for (let r = 0; r < S; r++) im.data.set(px.subarray((S - 1 - r) * S * 4, (S - r) * S * 4), r * S * 4); x.putImageData(im, i * S, y * S); }); disposeCharacter(m); }); rt.dispose(); return out.toDataURL('image/png');
    },
    /** faces of a model that lie in one plane, look the same way, overlap and differ in colour: they flicker. Returns lines of text; empty = fine */
    async flicker(looks, gap = .012) {
      const { makeModel } = await import('../../vanilla/avatar/client/models.js'), { sanitize } = await import('../../vanilla/avatar/appearance.js'), scene = new THREE.Scene(), out = []; const { buildTroll } = await import('../../vanilla/trolls/client/model.js'); for (const o of looks) { const m = o.troll !== undefined ? buildTroll(o.troll, scene) : makeModel(sanitize({ ...opts.defaults, size: 2, ...look(o) }, opts), opts, scene); m.root.updateMatrixWorld(true); const found = coplanar(m.root, gap * 1.8 / 32); scene.remove(m.root); for (const f of found.slice(0, 8)) out.push(`${Object.values(o).join(' ')}: ${f}`); } return out;
    },
    /** the 30 seconds of /measure as numbers; short: .3 = a third of the time */
    measure: (o = {}) => measure(k, o),
    report: note => g('recorder').report(note || 'from vc'),
    /** the world as it was at the start of a report's segment: weather, clock, the blocks the player changed, place, view, things in hand. Frozen */
    async place(rep, from = 0) {
      const K = rep.segs[from].key; V.paused = true; vc.closeAll();
      if (rep.appearance) g('net').send('set_appearance', rep.appearance); await vc.cmd('/weather ' + (K.weather || 'clear') + ' now'); if (K.clock[1]) { const h = (K.clock[0] / K.clock[1] * 24 + 12) % 24; await vc.cmd(`/time ${Math.floor(h)}:${Math.floor(h % 1 * 60)}`); }
      for (const a of ['fly', 'noclip', 'god']) if (K.abilities[a]) await vc.cmd(`/${a} on`); await vc.go(K.pos); for (const [x, y, z, n, st, lq] of K.edits) g('net').send('command', { line: `fill ${x} ${y} ${z} ${x} ${y} ${z} ${n} ${st}` }), lq && g('net').send('command', { line: `water ${x} ${y} ${z}` }); await sleep(1200); V.paused = false; await sleep(300); await vc.cmd(`/tp ${K.pos.join(' ')}`); await sleep(400); V.paused = true;
      const H = g('hotbar'), b = body(), t = c.transform.get(P), v = view(); K.items.forEach((id, i) => { H.slots[i] = id; }); H.select(K.sel); [t.pos.x, t.pos.y, t.pos.z] = K.pos; t.yaw = K.yaw; [b.vx, b.vy, b.vz] = K.vel; b.stamina = K.stamina; [v.yaw, v.pitch, v.first, v.dist] = K.view; v.cur = v.first ? 0 : v.dist; g('flight').setFlying(K.flying); return K;
    },
    /** plays a report from its segment `from` (default: as early as there is one). onFrame(second) may draw. Returns the end state next to the recorded one */
    async replay(rep, { from = 0, speed = 1, drawEvery = 12 } = {}) {
      const segs = rep.segs.filter(s => s.dt.length), s0 = segs[from], R = g('renderer').R, rec = g('recorder'), realR = R.render, el = new Map(); rec.replaying = true; await vc.place({ ...rep, segs }, from); const t = c.transform.get(P);
      // the clock the game sees is the recorded one
      const now0 = performance.now(), realNow = performance.now.bind(performance), realST = globalThis.setTimeout, realCT = globalThis.clearTimeout; let virt = now0, tid = 1e9; const timers = new Map(); globalThis.realTimeout = realST.bind(globalThis); performance.now = () => virt; globalThis.setTimeout = (f, ms = 0, ...a) => { timers.set(++tid, [virt + ms, f, a]); return tid; }; globalThis.clearTimeout = id => { if (!timers.delete(id)) realCT(id); };
      let frames = 0; const drift = [];
      try {
        for (const s of segs.slice(from)) { let e = 0; if (s !== s0) drift.push(+Math.hypot(t.pos.x - s.key.pos[0], t.pos.y - s.key.pos[1], t.pos.z - s.key.pos[2]).toFixed(2));
          for (let f = 0; f < s.dt.length; f++) { for (; e < s.ev.length && s.ev[e][0] <= f; e++) { const [, type, id, x, y, line] = s.ev[e]; if (type === 9) { g('console').run(line); await sleep(60); } else touch(['pointerdown', 'pointermove', 'pointerup', 'pointercancel'][type], x * innerWidth / rep.screen[0], y * innerHeight / rep.screen[1], id, el); }
            const dt = s.dt[f] / 1e4; virt += dt * 1000; for (const [id, q] of [...timers]) if (q[0] <= virt) { timers.delete(id); q[1](...q[2]); } R.render = frames++ % drawEvery ? () => {} : realR; V.scheduler.update(dt); const ahead = (virt - now0) / speed - (realNow() - now0); if (ahead > 4) await sleep(ahead); else if (frames % 30 === 0) await sleep(0); } }
      } finally { performance.now = realNow; globalThis.setTimeout = realST; globalThis.clearTimeout = realCT; R.render = realR; rec.replaying = false; }
      vc.step(); return { frames, seconds: +((virt - now0) / 1000).toFixed(1), drift, recordedEnd: rep.segs[rep.segs.length - 1].key.pos, state: vc.state(), errors: vc.errors() };
    },
  };
  /** pairs of overlapping triangles in one plane (positions in model pixels) */
  function coplanar(root, eps) {
    const tris = new Map(), PX = 1.8 / 32, out = new Map(), img = new Map(); let id = 0; const col = new THREE.Color();
    const sample = (mat, uv) => { const c = mat.map?.image; if (!c) return null; let d = img.get(c); if (!d) img.set(c, d = c.getContext('2d').getImageData(0, 0, c.width, c.height)); const x = Math.min(c.width - 1, Math.max(0, Math.floor(uv[0] * c.width))), y = Math.min(c.height - 1, Math.max(0, Math.floor((1 - uv[1]) * c.height))), i = (y * c.width + x) * 4; return d.data[i + 3] < 128 ? 'hole' : (d.data[i] << 16 | d.data[i + 1] << 8 | d.data[i + 2]).toString(16); };
    root.traverse(o => { if (!o.isMesh || !o.visible || !o.geometry.attributes.position.count) return; const g = o.geometry, p = g.attributes.position, uv = g.attributes.uv, vc_ = g.attributes.color, ix = g.index, n = ix ? ix.count : p.count, me = id++; const V = [0, 1, 2].map(() => new THREE.Vector3());
      for (let i = 0; i < n; i += 3) { const q = [0, 1, 2].map(j => ix ? ix.getX(i + j) : i + j); q.forEach((a, j) => V[j].fromBufferAttribute(p, a).applyMatrix4(o.matrixWorld)); const N = V[1].clone().sub(V[0]).cross(V[2].clone().sub(V[0])); if (N.length() < 1e-9) continue; N.normalize(); const key = [N.x, N.y, N.z].map(v => Math.round(v * 200)).join(); let a = tris.get(key); if (!a) tris.set(key, a = []); a.push({ me, N, d: N.dot(V[0]), v: V.map(v => v.clone()), uv: uv && q.map(j => [uv.getX(j), uv.getY(j)]), o, vc: vc_ && q.map(j => [vc_.getX(j), vc_.getY(j), vc_.getZ(j)]), name: o.name || o.parent?.name || g.type }); } });
    const colour = (t, c) => { const [a, b, d] = t.v, v0 = b.clone().sub(a), v1 = d.clone().sub(a), v2 = c.clone().sub(a), d00 = v0.dot(v0), d01 = v0.dot(v1), d11 = v1.dot(v1), d20 = v2.dot(v0), d21 = v2.dot(v1), den = d00 * d11 - d01 * d01, w1 = (d11 * d20 - d01 * d21) / den, w2 = (d00 * d21 - d01 * d20) / den, w = [1 - w1 - w2, w1, w2], m = t.o.material; if (m.map && t.uv) return sample(m, [0, 1].map(k => w.reduce((s, x, i) => s + x * t.uv[i][k], 0))); if (t.vc) return col.setRGB(...t.vc[0]).getHexString(); return m.color.getHexString(); };
    for (const list of tris.values()) { list.sort((a, b) => a.d - b.d); for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length && list[j].d - list[i].d < eps; j++) { const a = list[i], b = list[j]; if (a.me === b.me) continue; const ux = a.v[1].clone().sub(a.v[0]).normalize(), uy = a.N.clone().cross(ux), P2 = t => t.v.map(v => [v.dot(ux), v.dot(uy)]); let poly = P2(a); const clip = P2(b); for (let k = 0; k < 3 && poly.length; k++) { const [x0, y0] = clip[k], [x1, y1] = clip[(k + 1) % 3], side = ([x, y]) => (x1 - x0) * (y - y0) - (y1 - y0) * (x - x0), r = []; poly.forEach((p, m) => { const q = poly[(m + 1) % poly.length], s = side(p), t = side(q); if (s >= 0) r.push(p); if (s * t < 0) { const u = s / (s - t); r.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]); } }); poly = r; }
      if (poly.length < 3) continue; let area = 0; poly.forEach((p, m) => { const q = poly[(m + 1) % poly.length]; area += p[0] * q[1] - q[0] * p[1]; }); area = Math.abs(area) / 2 / PX / PX; if (area < .12) continue; const mx = poly.reduce((s, p) => s + p[0], 0) / poly.length, my = poly.reduce((s, p) => s + p[1], 0) / poly.length, c = ux.clone().multiplyScalar(mx).add(uy.clone().multiplyScalar(my)).add(a.N.clone().multiplyScalar(a.d)), ca = colour(a, c), cb = colour(b, c); if (ca === cb || ca === 'hole' || cb === 'hole') continue; const key = a.me + ',' + b.me, e = out.get(key); if (e) e.area += area; else out.set(key, { area, t: `${a.name} ${ca} / ${b.name} ${cb} at ${[c.x, c.y, c.z].map(v => (v / PX).toFixed(1)).join(' ')} facing ${[a.N.x, a.N.y, a.N.z].map(v => v.toFixed(1)).join(' ')}` }); } }
    return [...out.values()].sort((a, b) => b.area - a.area).map(e => `${e.area.toFixed(1)} px2  ${e.t}`);
  }
  /** a touch as a browser would make it: pointer events, capture, and the click after a release */
  function touch(type, x, y, id = 1, map = touch.map ||= new Map()) {
    const under = document.elementFromPoint(x, y) || document.body; let target = under; const m = map.get(id); if (m && type !== 'pointerdown') target = m.el; if (type === 'pointerdown') map.set(id, { el: under });
    try { target.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true, pointerType: 'touch', isPrimary: id === 1 })); } catch (e) { errors.push('touch: ' + e.message); }
    if (type === 'pointerup') { map.delete(id); const up = document.elementFromPoint(x, y); if (up) { up.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: true, cancelable: true })); if (up.matches('input,textarea')) up.focus(); } } if (type === 'pointercancel') map.delete(id);
  }
  const spc = Element.prototype.setPointerCapture; Element.prototype.setPointerCapture = function (id) { try { spc.call(this, id); } catch (e) { /* a made-up finger */ } };
  vc.pin = f => { pinned = f; }; globalThis.vc = vc; return vc;
}
