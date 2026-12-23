// The game's own remote control for tests and for whoever develops it (service-free: `globalThis.vc`, loaded with ?dev in the address).
// Everything has a plain name, so nobody has to look for buttons: vc.closeAll(), vc.cmd('/fly on'), vc.wear({headwear: 'beret'}),
// vc.die('cold'), vc.state(). From the terminal: tools/dev/vc.mjs (starts the game, runs a script, saves pictures). List: vc.help().
import { THREE } from '../lib/three.js';
import { addLights } from '../render/Renderer.js';
const CAUSES = ['', 'cold', 'heat', 'drown', 'quicksand', 'blow', 'lightning', 'fire'];
const sleep = ms => new Promise(f => (globalThis.realTimeout || setTimeout)(f, ms));

export function installTestKit(V) {
  const k = V.container, g = n => k.get(n), c = g('ecs').c, P = g('player'), pos = () => c.transform.get(P).pos, body = () => c.body.get(P), view = () => c.view.get(P), opts = g('resources').appearance, idle = { mx: 0, mz: 0, jump: false, down: false, sprint: false };
  let held = null, pinned = null;
  const errors = []; addEventListener('error', e => errors.push(e.message)); const ce = console.error; console.error = (...a) => { errors.push(a.map(x => x && x.stack || String(x)).join(' ').slice(0, 600)); ce.apply(console, a); };
  const lists = { outfit: 'outfits', headwear: 'headwear', hair: 'hair', ears: 'ears', tail: 'tails', gender: 'genders', size: 'sizes', eyes: 'eyes', mouth: 'mouths', cheeks: 'cheeks', hairAccent: 'hairAccents' };
  const index = (key, v) => { if (typeof v !== 'string' || !lists[key]) return v; const i = opts[lists[key]].findIndex(x => x.id === v); if (i < 0) throw new Error(`no ${key} "${v}": ${opts[lists[key]].map(x => x.id).join(' ')}`); return i; };
  const look = o => { const a = {}; for (const [key, v] of Object.entries(o)) a[key] = index(key, v); if (a.outfit !== undefined) { const f = opts.outfits[a.outfit]; a.outfitColor ??= f.colors[0]; a.outfitAccent ??= f.colors[1]; } return a; };
  const vc = {
    help: () => Object.keys(vc).join(' '),
    errors: () => errors.concat([...document.querySelectorAll('#err')].map(e => e.textContent)),
    /** a console command (server or client); resolves to its answer */
    async cmd(line) { const con = g('console'), n = con.log.children.length; con.run(line); for (let i = 0; i < 40; i++) { if (con.log.children.length > n + 1 || i > 3 && con.log.lastChild.className !== 'cmd') break; await sleep(50); } const l = con.log.lastChild; return l && l.className !== 'cmd' ? l.textContent : ''; },
    wait: s => sleep(s * 1000),
    // ---- time: frozen, the game only moves when stepped (only the last frame is drawn: fast without a graphics card)
    freeze() { V.paused = true; }, thaw() { V.paused = false; },
    step(sec = .0167, dt = 1 / 60) { V.paused = true; const R = g('renderer').R, real = R.render, n = Math.max(1, Math.round(sec / dt)); for (let i = 0; i < n; i++) { if (i === n - 1) { R.render = real; g('terrainRenderer').settle?.(); } else R.render = () => {}; if (held) Object.assign(c.intent.get(P), held); if (pinned) pinned(); V.scheduler.update(dt); } R.render = real; return n; },
    // ---- the screen
    /** every window closed: inventory, settings, debug, console, creator, report */
    closeAll() { document.getElementById('inv').style.display = 'none'; for (const id of ['menu', 'debugMenu']) document.getElementById(id)?.classList.remove('open'); g('console').toggle(false); document.querySelector('#creator [data-act=cancel]')?.click(); document.getElementById('report')?.remove(); document.activeElement?.blur(); },
    open(what) { vc.closeAll(); if (what === 'creator') return g('events').emit('creator:open'); if (what === 'settings') return document.getElementById('menu').classList.add('open'); if (what === 'debug') { g('debugPanel').setDebug(true); return document.getElementById('debugMenu').classList.add('open'); } if (what === 'console') return g('console').toggle(true); if (what === 'report') return g('debugPanel').openReport(); V.hud.open(what); },
    hud(on = true) { document.querySelectorAll('.u').forEach(e => { e.style.visibility = on ? '' : 'hidden'; }); },
    tap(target) { const el = typeof target === 'string' ? document.querySelector(target) : document.elementFromPoint(...target), r = el.getBoundingClientRect(), [x, y] = typeof target === 'string' ? [r.x + r.width / 2, r.y + r.height / 2] : target; touch('pointerdown', x, y); touch('pointerup', x, y); return el.id || el.className; },
    // ---- the player
    hold(o) { held = o ? { ...idle, ...o } : null; Object.assign(c.intent.get(P), held || idle); },
    /** camera: side = degrees around the player (0 from behind, 180 the face), or yaw; dist, pitch, first */
    cam({ side, yaw, pitch = -.2, dist = 4, first = false } = {}) { const v = view(); v.yaw = side !== undefined ? c.transform.get(P).yaw + Math.PI + side * Math.PI / 180 : yaw ?? v.yaw; v.pitch = pitch; v.dist = dist; v.first = first; v.cur = first ? 0 : dist; },
    /** one picture of the newest animal of a kind (critters.json), from `side` degrees around it (0 = its face): await vc.watch('troll', {side: 30, dist: 7, h: 2}) */
    watch(kind, { side = 30, dist = 6, h = 1.5, up = 1.2 } = {}) { let e = null; for (const [i, cr] of c.critter) if (g('resources').critters.kinds[cr.kind].name === kind) e = i; if (e === null) throw new Error('no ' + kind + ' here'); const r = c.rpos.get(e), a = c.critter.get(e).yaw + side * Math.PI / 180, cam = g('renderer').cam; V.paused = true; cam.position.set(r.x + Math.sin(a) * dist, r.y + h + up, r.z + Math.cos(a) * dist); cam.lookAt(r.x, r.y + h, r.z); cam.updateMatrixWorld(); g('renderer').bump(); g('system:render').update(0); },
    select(name) { const it = g('items').byName.get(name); if (!it) throw new Error('no item ' + name); g('hotbar').choose(it.id); },
    /** a flat dry spot (biome name optional), or coordinates; waits until the ground is there */
    async go(where = 'plains', up = 0) {
      const T = g('terrain'); let q = Array.isArray(where) ? where : null; if (!q) for (let r = 60; r < 14000 && !q; r += 70) for (let a = 0; a < 40; a++) { const x = Math.round(Math.cos(a / 6.366) * r), z = Math.round(Math.sin(a / 6.366) * r), h = T.height(x, z); if (h < T.SEA + 2 || T.biome(x, z).name !== where) continue; if ([[5, 0], [-5, 0], [0, 5], [0, -5]].every(([i, j]) => Math.abs(T.height(x + i, z + j) - h) < 2 && T.biome(x + i * 9, z + j * 9).name === where)) { q = [x, h + 1 + up, z]; break; } }
      if (!q) throw new Error('no place ' + where); const was = V.paused; V.paused = false; await vc.cmd(`/tp ${q.join(' ')}`); for (let i = 0; i < 120; i++) { await sleep(250); if (g('terrainRenderer').readyAt(q[0], q[2]) && i > 8) break; } V.paused = was; return q;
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
      const { makeModel } = await import('../../game/avatar/client/models.js'), { sanitize } = await import('../../game/avatar/appearance.js'), R = g('renderer').R, scene = new THREE.Scene(); addLights(scene);
      const n = looks.length * views.length, cols = Math.min(n, Math.max(views.length, Math.floor(8 / views.length) * views.length)), rows = Math.ceil(n / cols), W = cols * cell, ch = Math.round(cell * (head ? 1 : 1.35)), H = rows * ch, out = document.createElement('canvas'); out.width = W; out.height = H; const x = out.getContext('2d');
      const rt = new THREE.WebGLRenderTarget(cell, ch, { samples: 4 }), cam = new THREE.PerspectiveCamera(20, cell / (ch), .1, 60), px = new Uint8Array(cell * (ch) * 4), im = x.createImageData(cell, ch);
      looks.forEach((o, i) => views.forEach((deg, j) => {
        const m = makeModel(sanitize({ ...opts.defaults, size: 2, ...look(o) }, opts), opts, scene), top = m.dims.height, y = head ? top - .22 : top * .55, d = (head ? 2.6 : 6.4) / zoom, a = deg * Math.PI / 180; m.P.armL.rotation.z = .1; m.P.armR.rotation.z = -.1; cam.position.set(Math.sin(a) * d, y + d * .22, Math.cos(a) * d); cam.lookAt(0, y + (head ? .06 : 0), 0);
        R.setRenderTarget(rt); R.setClearColor(bg, 1); R.clear(); R.render(scene, cam); R.readRenderTargetPixels(rt, 0, 0, cell, ch, px); R.setRenderTarget(null); const h = ch; for (let r = 0; r < h; r++) im.data.set(px.subarray((h - 1 - r) * cell * 4, (h - r) * cell * 4), r * cell * 4); const at = i * views.length + j; x.putImageData(im, (at % cols) * cell, Math.floor(at / cols) * h); if (!j) { x.fillStyle = '#fff'; x.font = 'bold 13px sans-serif'; x.fillText(Object.values(o).filter(v => typeof v === 'string').join(' '), (at % cols) * cell + 6, Math.floor(at / cols) * h + 16); } scene.remove(m.root);
      })); rt.dispose(); return out.toDataURL('image/png');
    },
    /** faces of a model that lie in one plane, look the same way, overlap and differ in colour: they flicker. Returns lines of text; empty = fine */
    async flicker(looks, gap = .012) {
      const { makeModel } = await import('../../game/avatar/client/models.js'), { sanitize } = await import('../../game/avatar/appearance.js'), scene = new THREE.Scene(), out = []; for (const o of looks) { const m = makeModel(sanitize({ ...opts.defaults, size: 2, ...look(o) }, opts), opts, scene); m.root.updateMatrixWorld(true); const found = coplanar(m.root, gap * 1.8 / 32); scene.remove(m.root); for (const f of found.slice(0, 8)) out.push(`${Object.values(o).join(' ')}: ${f}`); } return out;
    },
    report: note => g('recorder').report(note || 'from vc'),
    /** plays a report from its segment `from` (default: as early as there is one). onFrame(second) may draw. Returns the end state next to the recorded one */
    async replay(rep, { from = 0, speed = 1, drawEvery = 12 } = {}) {
      const segs = rep.segs.filter(s => s.dt.length), s0 = segs[from], K = s0.key, R = g('renderer').R, rec = g('recorder'), realR = R.render, el = new Map(); rec.replaying = true; V.paused = true; vc.closeAll();
      if (rep.appearance) g('net').send('set_appearance', rep.appearance); await vc.cmd('/weather ' + (K.weather || 'clear') + ' now'); if (K.clock[1]) { const h = (K.clock[0] / K.clock[1] * 24 + 12) % 24; await vc.cmd(`/time ${Math.floor(h)}:${Math.floor(h % 1 * 60)}`); }
      for (const a of ['fly', 'noclip', 'god']) if (K.abilities[a]) await vc.cmd(`/${a} on`); await vc.go(K.pos); for (const [x, y, z, n, st, lq] of K.edits) g('net').send('command', { line: `fill ${x} ${y} ${z} ${x} ${y} ${z} ${n} ${st}` }), lq && g('net').send('command', { line: `water ${x} ${y} ${z}` }); await sleep(1200); V.paused = false; await sleep(300); await vc.cmd(`/tp ${K.pos.join(' ')}`); await sleep(400); V.paused = true;
      const H = g('hotbar'), b = body(), t = c.transform.get(P), v = view(); K.items.forEach((id, i) => { H.slots[i] = id; }); H.select(K.sel); [t.pos.x, t.pos.y, t.pos.z] = K.pos; t.yaw = K.yaw; [b.vx, b.vy, b.vz] = K.vel; b.stamina = K.stamina; [v.yaw, v.pitch, v.first, v.dist] = K.view; g('flight').setFlying(K.flying);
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
