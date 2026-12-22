// Character creator (the hanger button, and on the very first start). The world is replaced by a studio
// (renderer.stage) with a live preview character: the same model builder, animations, faces and secondary motion as
// in game. Changes are local until "Done": then the look is saved in this browser and sent to the server
// ('set_appearance'), which replicates it to everyone.
// Tabs and choices come from appearance.json; thumbnails are your own character, rendered by the game.
import { THREE } from '../../../client/lib/three.js';
import { addLights } from '../../../client/render/Renderer.js';
import { disposeCharacter } from '../../../client/render/models/character.js';
import { defaults, sanitize, randomAppearance } from '../appearance.js';
import { hex } from './paint.js';
import { icon } from '../../../client/ui/icons.js';

const STORE = 'vibecraft.appearance';
export function loadSaved(opts) { try { const s = JSON.parse(localStorage.getItem(STORE)); return s ? sanitize(s, opts) : null; } catch (e) { return null; } }
function save(app) { try { localStorage.setItem(STORE, JSON.stringify(app)); } catch (e) { /* storage unavailable (private mode): the look still applies this session */ } }

const CSS = `
#creator{position:fixed;inset:0;z-index:50;display:none;font-size:14px}
#creator .cr-view{position:absolute;inset:0;touch-action:none}
#creator .cr-panel{position:absolute;right:10px;top:10px;bottom:10px;width:min(440px,48vw);background:var(--panel);border-radius:24px;box-shadow:inset 0 0 0 2px var(--line);display:flex;flex-direction:column;overflow:hidden}
#creator .cr-tabs{display:flex;gap:4px;padding:10px 10px 8px}
#creator .cr-tabs b{flex:1;min-width:0;padding:5px 2px 6px;border-radius:14px;background:var(--raise);display:flex;flex-direction:column;align-items:center;gap:1px;font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap;transition:transform .15s cubic-bezier(.2,1.6,.4,1)}
#creator .cr-tabs b.on{background:var(--accSoft);box-shadow:inset 0 0 0 2px var(--acc)}
#creator .cr-body{flex:1;overflow:auto;padding:0 14px 12px;touch-action:pan-y;overscroll-behavior:contain}
#creator h4{margin:14px 0 7px;font-size:14px;font-weight:800;color:var(--dim)}
#creator .row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#creator .chip{padding:8px 13px;border-radius:13px;background:var(--raise);cursor:pointer;display:flex;align-items:center;gap:6px}
#creator .chip.on,#creator .seg b.on,#creator .cell.on{background:var(--accSoft);box-shadow:inset 0 0 0 2px var(--acc)}
#creator .grid{grid-template-columns:repeat(auto-fill,minmax(78px,1fr))}
#creator .cell{background:var(--raise);border-radius:14px;padding:8px 3px 7px;text-align:center;cursor:pointer;font-size:11px;line-height:1.1;color:var(--dim);min-width:0}
#creator .cell.on{color:var(--ink)}
#creator .cell img{width:64px;height:64px;display:block;margin:0 auto 2px}
#creator .cell img:not([src]){opacity:0}
#creator .cell img.doll{width:60px;height:120px;margin-top:-6px}
#creator .hint{margin:8px 0 0;font-size:12px;color:var(--dim)}
#creator .sw{width:34px;height:34px;border-radius:11px;cursor:pointer;box-shadow:inset 0 0 0 2px #0003}
#creator .sw.on{box-shadow:0 0 0 2px var(--panel),0 0 0 5px var(--acc)}
#creator input[type=color]{width:38px;height:38px;border:none;background:none;padding:0;cursor:pointer}
#creator input[type=color]::-webkit-color-swatch{border:2px dashed #fff9;border-radius:11px}
#creator .lbl{display:flex;justify-content:space-between;font-size:13px;color:var(--dim)}
#creator .seg{display:flex;gap:6px;width:max-content}
#creator .seg b{padding:8px 16px;border-radius:13px;background:var(--raise);cursor:pointer;display:flex;align-items:center;gap:6px}
#creator .chip:active,#creator .seg b:active,#creator .cell:active,#creator .sw:active,#creator .btn:active,#creator .cr-tabs b:active{transform:scale(.93)}
#creator .chip,#creator .seg b,#creator .cell,#creator .sw,#creator .btn{transition:transform .14s cubic-bezier(.2,1.6,.4,1)}
#creator .cr-foot{display:flex;gap:8px;padding:10px}
#creator .btn{flex:1;height:48px;border-radius:15px;background:var(--raise2);display:flex;align-items:center;justify-content:center;gap:6px;font-weight:800;font-size:15px;cursor:pointer}
#creator .btn.ok{background:#3f7d1f;box-shadow:inset 0 0 0 2px var(--green)}
#creator .cr-tool{position:absolute;left:12px;top:12px;bottom:12px;display:flex;gap:6px}
#creator .cr-tool .row{flex-direction:column;flex-wrap:wrap;max-height:100%;align-content:flex-start}
#creator .cr-tool .chip{background:var(--glass);padding:5px}
#creator .cr-tool .chip.on{background:#4d4420e6}
@media (max-height:460px){#creator .cr-tool .ic{width:16px;height:16px}#creator .cr-tool .chip{padding:9px}#creator .cr-tool .row{gap:4px}}
@media (max-aspect-ratio:1/1){#creator .cr-panel{left:10px;top:auto;width:auto;height:55vh}#creator .cr-tool{bottom:calc(55vh + 20px)}}
`;

export default {
  name: 'creator', order: 4,
  deps: ['ecs', 'events', 'renderer', 'resources', 'net', 'player', 'ui', 'system:avatars', 'system:emote'],
  create({ ecs, events, renderer, resources, net, player, ui, 'system:avatars': avatars, 'system:emote': emotes }) {
    const c = ecs.c, opts = resources.appearance, EX = opts.expressions;
    // expressions on the emote wheel (the local player's face; sent with the movement, see models.js)
    EX.forEach((x, i) => { if (i) emotes.addRadial({ icon: x.icon, label: x.label, run: () => c.expression.set(player, { id: i, t: 10 }) }); });
    // apply the saved look as soon as we are in the world
    const saved = loadSaved(opts);
    if (saved) net.send('set_appearance', saved);

    // ---- studio
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, .05, 50); addLights(scene);
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(.75, .8, .06, 40), new THREE.MeshLambertMaterial({ color: 0x6b3e75 })); floor.position.y = -.03; scene.add(floor);
    const back = new THREE.Mesh(new THREE.CircleGeometry(1.4, 40), new THREE.MeshBasicMaterial({ color: 0x4d9be6 })); back.position.set(0, 1.1, -1.6); scene.add(back);
    let prev = null, work = null, open = false, tab = 'body', anim = 'idle', yaw = .45, zoom = 0;
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    const root = document.createElement('div'); root.id = 'creator'; document.body.append(root);
    root.innerHTML = `<div class="cr-view"></div><div class="cr-tool"><div class="row" data-anim></div><div class="row" data-expr></div></div>
      <div class="cr-panel"><div class="cr-tabs"></div><div class="cr-body"></div>
      <div class="cr-foot"><div class="btn" data-act="random">${icon('dice')}Random</div><div class="btn" data-act="cancel">${icon('close')}Cancel</div><div class="btn ok" data-act="done">${icon('check')}Done</div></div></div>`;
    const $ = s => root.querySelector(s), body = $('.cr-body'), tabs = $('.cr-tabs');

    function rebuildPreview() {
      if (prev !== null) { const m = c.model.get(prev); if (m) disposeCharacter(m); ecs.destroy(prev); }
      prev = ecs.spawn();
      c.transform.set(prev, { pos: new THREE.Vector3(0, 0, 0), yaw });
      c.body.set(prev, { vx: 0, vy: 0, vz: 0, ground: true, wet: false });
      c.studio.set(prev, {});
      c.model.set(prev, avatars.makeModel(work, scene));
      const ex = previewExpr; if (ex) c.expression.set(prev, { id: ex, t: 0 });
      frame();
    }
    let previewExpr = 0;
    function frame() {
      const W = innerWidth, H = innerHeight, portrait = W <= H, m = c.model.get(prev), h = m ? m.dims.height : 1.8;
      const panelW = portrait ? 0 : Math.min(440, W * .48), panelH = portrait ? H * .55 : 0;
      cam.aspect = W / H; cam.clearViewOffset(); cam.setViewOffset(W, H, panelW / 2, panelH / 2, W, H); cam.updateProjectionMatrix();
      const target = zoom ? h - .22 : h * .5, dist = zoom ? 1.25 : h * 2.7 + .7;
      cam.position.set(0, target + (zoom ? .05 : .35), dist); cam.lookAt(0, target, 0);
    }
    addEventListener('resize', () => { if (open) frame(); });

    // ---- drag to turn, double-tap to zoom on the face
    const view = $('.cr-view'); let drag = null, lastTap = 0;
    view.addEventListener('pointerdown', e => { drag = e.clientX; view.setPointerCapture(e.pointerId); const t = performance.now(); if (t - lastTap < 300) { zoom = 1 - zoom; frame(); } lastTap = t; });
    view.addEventListener('pointermove', e => { if (drag === null) return; yaw += (e.clientX - drag) * .012; drag = e.clientX; });
    view.addEventListener('pointerup', () => { drag = null; });

    // ---- thumbnails: each choice worn by your own character, rendered in 3D by the game's renderer. One or two per
    // frame (a phone never stalls when a tab opens), cached by look; a cell shows up as soon as its picture is ready.
    const TW = 96, tScene = new THREE.Scene(), tCam = new THREE.PerspectiveCamera(26, 1, .05, 30), tCache = new Map(), tCanvas = document.createElement('canvas'), tQueue = [];
    addLights(tScene); let tTarget = null;
    // kind: doll (whole body, tall), head (from the front), back (tails)
    function thumbHTML(app, kind) { const key = kind + JSON.stringify(app), url = tCache.get(key); if (url) return `<img class="${kind}" src="${url}">`; tQueue.push({ key, app, kind }); return `<img class="${kind}" data-key="${tQueue.length - 1}">`; }
    function drawThumb(q) {
      const R = renderer.R, H = q.kind === 'doll' ? TW * 2 : TW, m = avatars.makeModel(q.app, tScene), h = m.dims.height; m.root.rotation.y = q.kind === 'back' ? 2.6 : .42;
      m.P.armL.rotation.z = .07; m.P.armR.rotation.z = -.07;
      tTarget = tTarget || new THREE.WebGLRenderTarget(TW, TW * 2, { samples: 4 }); tTarget.viewport.set(0, 0, TW, H); tTarget.scissor.set(0, 0, TW, H);
      const y = q.kind === 'doll' ? h * .53 + .02 : q.kind === 'back' ? h * .45 : h - .12, d = q.kind === 'doll' ? h * 2.45 + .5 : q.kind === 'back' ? 2.7 : 2.35;
      tCam.aspect = TW / H; tCam.position.set(0, y + .12 * d * .5, d); tCam.lookAt(0, y, 0); tCam.updateProjectionMatrix();
      const px = new Uint8Array(TW * H * 4); R.setRenderTarget(tTarget); R.setClearColor(0, 0); R.clear(); R.render(tScene, tCam); R.readRenderTargetPixels(tTarget, 0, 0, TW, H, px); R.setRenderTarget(null); disposeCharacter(m);
      tCanvas.width = TW; tCanvas.height = H; const g = tCanvas.getContext('2d'), im = g.createImageData(TW, H);
      for (let r = 0; r < H; r++) im.data.set(px.subarray((H - 1 - r) * TW * 4, (H - r) * TW * 4), r * TW * 4);
      g.putImageData(im, 0, 0); if (tCache.size > 400) tCache.clear(); const url = tCanvas.toDataURL(); tCache.set(q.key, url); return url;
    }
    function runThumbs(ms) { const t0 = performance.now(); for (let i = 0; i < tQueue.length && performance.now() - t0 < ms; i++) { const q = tQueue[i]; if (q.done) continue; q.done = true; const el = body.querySelector(`[data-key="${i}"]`); if (el) el.src = drawThumb(q); } }

    /** everything that changes when outfit v is put on: its colours and its own hat and tail (yours stay on otherwise) */
    function wearing(v) {
      const o = opts.outfits[v], now = opts.outfits[work.outfit], id = (list, x) => Math.max(0, list.findIndex(e => e.id === (x || 'none')));
      if (v === work.outfit) return {};
      const patch = { outfitColor: o.colors[0], outfitAccent: o.colors[1] };
      for (const [k, list, key] of [['headwear', opts.headwear, 'headwear'], ['tail', opts.tails, 'tail']]) { const own = work[k] === 0 || (now[key] && work[k] === id(list, now[key])); if (own) patch[k] = id(list, o[key]); }
      return patch;
    }

    // ---- controls
    const set = (patch, full = true) => { Object.assign(work, patch); work = sanitize(work, opts); rebuildPreview(); if (full) render(); };
    const chips = (field, list, label = x => x.label) => `<div class="row">${list.map((x, i) => `<b class="chip${work[field] === i ? ' on' : ''}" data-f="${field}" data-v="${i}">${label(x, i)}</b>`).join('')}</div>`;
    const seg = (field, items) => `<div class="seg">${items.map(([v, l]) => `<b class="${work[field] === v ? 'on' : ''}" data-f="${field}" data-v="${v}">${l}</b>`).join('')}</div>`;
    const colors = (field, palette) => `<div class="row">${palette.map(col => `<div class="sw${work[field] === col ? ' on' : ''}" style="background:${hex(col)}" data-f="${field}" data-v="${col}"></div>`).join('')}<input type="color" data-color="${field}" value="${hex(work[field])}"></div>`;
    const slider = (field, label) => `<div class="lbl"><span>${label}</span><span>${work[field]}%</span></div><input type="range" min="0" max="100" data-range="${field}" value="${work[field]}">`;
    const grid = (field, list, img) => `<div class="grid ${img}">${list.map((x, i) => `<div class="cell${work[field] === i ? ' on' : ''}" data-f="${field}" data-v="${i}">${img ? thumbHTML(sanitize({ ...work, [field]: i, ...(field === 'outfit' ? wearing(i) : {}) }, opts), img) : ''}${x.label}</div>`).join('')}</div>`;
    const TABS = {
      body: () => `<h4>Body</h4>${seg('gender', opts.genders.map((g, i) => [i, icon(g.icon) + g.label]))}
        <h4>Height</h4><div class="lbl"><span>${opts.sizes.join(' · ')} px</span><span>${opts.sizes[work.size]} px</span></div><input type="range" min="0" max="${opts.sizes.length - 1}" step="1" data-range="size" value="${work.size}">
        <h4>Skin</h4>${colors('skin', opts.palettes.skin)}`,
      face: () => `<h4>Eyes</h4>${grid('eyes', opts.eyes, 'head')}<h4>Eye color</h4>${colors('eyeColor', opts.palettes.eyes)}
        <h4>Eye position</h4>${seg('eyeY', [[-1, 'Up'], [0, 'Middle'], [1, 'Down']])} <div style="height:6px"></div>${seg('eyeGap', [[0, 'Apart'], [1, 'Close']])}
        <h4>Mouth</h4>${chips('mouth', opts.mouths)}<h4>Cheeks</h4>${chips('cheeks', opts.cheeks)}`,
      hair: () => `<h4>Hairstyle</h4>${grid('hair', opts.hair, 'head')}<h4>Hair color</h4>${colors('hairColor', opts.palettes.hair)}
        <h4>Two-tone</h4>${chips('hairAccent', opts.hairAccents)}${work.hairAccent ? `<h4>Second color</h4>${colors('accentColor', opts.palettes.hair)}` : ''}`,
      extras: () => `<h4>Headwear</h4>${grid('headwear', opts.headwear, 'head')}<h4>Ears</h4>${grid('ears', opts.ears, 'head')}<h4>Tail</h4>${grid('tail', opts.tails, 'back')}`,
      outfit: () => `<h4>Outfit</h4>${grid('outfit', opts.outfits, 'doll')}${opts.outfits[work.outfit].tall ? '<p class="hint">This outfit is cut for the tallest body.</p>' : ''}<h4>Main color</h4>${colors('outfitColor', opts.palettes.cloth)}<h4>Accent color</h4>${colors('outfitAccent', opts.palettes.cloth)}`,
      bust: () => `<h4>Chest</h4>${slider('bust', 'Size')}${slider('bustSep', 'Separation')}${slider('bustHeight', 'Height')}${slider('bustLift', 'Lift')}
        <h4>Physics</h4>${seg('bustPhysics', [[true, 'On'], [false, 'Off']])}<div style="height:8px"></div>${slider('bustBounce', 'Bounce')}${slider('bustFloppy', 'Floppiness')}`,
    };
    const TAB_LABELS = { body: 'Body', face: 'Face', hair: 'Hair', extras: 'Extras', outfit: 'Outfit', bust: 'Chest' };
    const TAB_ICONS = { body: 'body', face: 'happy', hair: 'hair', extras: 'ears', outfit: 'wardrobe', bust: 'chest' };
    function render() {
      const list = Object.keys(TABS).filter(t => t !== 'bust' || work.gender === 1); if (!list.includes(tab)) tab = 'body';
      tabs.innerHTML = list.map(t => `<b class="${t === tab ? 'on' : ''}" data-tab="${t}">${icon(TAB_ICONS[t])}${TAB_LABELS[t]}</b>`).join('');
      const scroll = body.scrollTop; tQueue.length = 0; body.innerHTML = TABS[tab](); body.scrollTop = scroll;
      $('[data-anim]').innerHTML = [['idle', 'stand', 'Stand'], ['walk', 'walk', 'Walk'], ['run', 'run', 'Run'], ...emotes.list.map((m, i) => ['emote' + i, m.icon, m.label])].map(([k, ic, l]) => `<b class="chip${anim === k ? ' on' : ''}" data-anim="${k}" title="${l}">${icon(ic)}</b>`).join('');
      $('[data-expr]').innerHTML = EX.map((x, i) => `<b class="chip${previewExpr === i ? ' on' : ''}" data-expr="${i}" title="${x.label}">${icon(x.icon)}</b>`).join('');
    }
    root.addEventListener('click', e => {
      const t = e.target.closest('[data-tab],[data-f],[data-act],[data-anim],[data-expr]'); if (!t) return;
      if (t.dataset.tab) { tab = t.dataset.tab; render(); return; }
      if (t.dataset.anim) { anim = t.dataset.anim; if (anim.startsWith('emote')) { emotes.play(+anim.slice(5), prev); anim = 'idle'; } render(); return; }
      if (t.dataset.expr !== undefined) { previewExpr = +t.dataset.expr; if (previewExpr) c.expression.set(prev, { id: previewExpr, t: 0 }); else c.expression.delete(prev); render(); return; }
      if (t.dataset.act === 'random') { set(randomAppearance(opts)); return; }
      if (t.dataset.act === 'cancel') { close(); return; }
      if (t.dataset.act === 'done') { save(work); net.send('set_appearance', work); close(); return; }
      const f = t.dataset.f; let v = t.dataset.v; v = v === 'true' ? true : v === 'false' ? false : +v;
      const patch = { [f]: v };
      if (f === 'gender' && v === 1 && !work.bust) patch.bust = (opts.femaleDefaults || {}).bust ?? 35;
      if (f === 'outfit') Object.assign(patch, wearing(v));
      set(patch);
    });
    root.addEventListener('input', e => {
      const r = e.target.dataset.range, col = e.target.dataset.color;
      if (r) { set({ [r]: +e.target.value }, false); const l = e.target.previousElementSibling; if (l && r !== 'size') l.lastChild.textContent = work[r] + '%'; else if (l) l.lastChild.textContent = opts.sizes[work.size] + ' px'; }
      if (col) set({ [col]: parseInt(e.target.value.slice(1), 16) }, false);
    });
    root.addEventListener('change', e => { if (e.target.dataset.color || e.target.dataset.range) render(); });

    function openCreator() {
      if (open) return; open = true;
      work = sanitize(c.appearance.get(player) || loadSaved(opts) || defaults(opts), opts);
      root.style.display = 'block'; renderer.stage = { scene, cam, clear: 0x484a77 };
      rebuildPreview(); render(); ui.set('creator', true);
    }
    function close() {
      open = false; root.style.display = 'none'; renderer.stage = null; ui.set('creator', false);
      if (prev !== null) { const m = c.model.get(prev); if (m) disposeCharacter(m); ecs.destroy(prev); prev = null; }
      renderer.bump();
    }
    events.on('creator:open', openCreator);
    if (!saved) setTimeout(openCreator, 0);   // first start: make your character
    return {
      open: openCreator, close, get isOpen() { return open; }, get work() { return work; },
      update(dt) {
        if (!open || prev === null) return;
        runThumbs(6);
        const t = c.transform.get(prev), b = c.body.get(prev); t.yaw = yaw;
        const sp = anim === 'walk' ? 1.6 : anim === 'run' ? 4.8 : 0;
        b.vx = Math.sin(yaw) * sp; b.vz = Math.cos(yaw) * sp;
        renderer.bump();
      },
    };
  },
};
