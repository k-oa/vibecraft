// Character creator (inventory > 👤 Character, and on the very first start). The world is replaced by a studio
// (renderer.stage) with a live preview character: the same model builder, animations, faces and secondary motion as
// in game. Changes are local until "Done": then the look is saved in this browser and sent to the server
// ('set_appearance'), which replicates it to everyone.
// Tabs and choices come from appearance.json; thumbnails are painted with the game's own painter (paint.js).
import { THREE } from '../../../client/lib/three.js';
import { addLights } from '../../../client/render/Renderer.js';
import { disposeCharacter } from '../../../client/render/models/character.js';
import { defaults, sanitize, randomAppearance } from '../appearance.js';
import { paintSkin, hex } from './paint.js';

const STORE = 'vibecraft.appearance';
export function loadSaved(opts) { try { const s = JSON.parse(localStorage.getItem(STORE)); return s ? sanitize(s, opts) : null; } catch (e) { return null; } }
function save(app) { try { localStorage.setItem(STORE, JSON.stringify(app)); } catch (e) { /* storage unavailable (private mode): the look still applies this session */ } }

const CSS = `
#creator{position:fixed;inset:0;z-index:50;display:none;font:14px system-ui,sans-serif;color:#f4eefa;user-select:none;-webkit-user-select:none}
#creator .cr-view{position:absolute;inset:0;touch-action:none}
#creator .cr-panel{position:absolute;right:0;top:0;bottom:0;width:min(440px,48vw);background:#1d1826ee;display:flex;flex-direction:column;border-left:2px solid #ffffff22}
#creator .cr-tabs{display:flex;flex-wrap:wrap;gap:4px;padding:10px 10px 0}
#creator .cr-tabs b{padding:7px 11px;border-radius:9px 9px 0 0;background:#ffffff14;font-weight:600;cursor:pointer}
#creator .cr-tabs b.on{background:#ff9ec7;color:#2a1830}
#creator .cr-body{flex:1;overflow:auto;padding:10px 14px;border-top:2px solid #ff9ec7}
#creator h4{margin:12px 0 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;opacity:.75}
#creator .row{display:flex;flex-wrap:wrap;gap:6px}
#creator .chip{padding:6px 10px;border-radius:999px;background:#ffffff18;cursor:pointer;border:2px solid transparent}
#creator .chip.on{border-color:#ff9ec7;background:#ff9ec733}
#creator .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:6px}
#creator .cell{background:#ffffff12;border-radius:10px;padding:5px 3px;text-align:center;cursor:pointer;border:2px solid transparent;font-size:11px}
#creator .cell.on{border-color:#ff9ec7;background:#ff9ec72a}
#creator .cell img{width:40px;height:40px;image-rendering:pixelated;display:block;margin:0 auto 3px}
#creator .cell img.doll{width:20px;height:40px}
#creator .sw{width:28px;height:28px;border-radius:8px;cursor:pointer;border:2px solid #0006}
#creator .sw.on{outline:3px solid #ff9ec7;outline-offset:1px}
#creator input[type=color]{width:34px;height:30px;border:none;background:none;padding:0}
#creator input[type=range]{width:100%;accent-color:#ff9ec7}
#creator .lbl{display:flex;justify-content:space-between;font-size:12px;opacity:.85}
#creator .seg{display:flex;border-radius:10px;overflow:hidden;width:max-content}
#creator .seg b{padding:7px 16px;background:#ffffff18;cursor:pointer;font-size:16px}
#creator .seg b.on{background:#ff9ec7;color:#2a1830}
#creator .cr-foot{display:flex;gap:8px;padding:10px;border-top:2px solid #ffffff18}
#creator .btn{flex:1;padding:11px 8px;border-radius:12px;background:#ffffff1c;text-align:center;font-weight:700;cursor:pointer}
#creator .btn.ok{background:#8de0a8;color:#14301e}
#creator .cr-tool{position:absolute;left:12px;top:12px;display:flex;flex-direction:column;gap:8px;max-width:calc(52vw - 30px)}
#creator .cr-tool .row .chip{background:#0006;font-size:13px}
#creator .cr-title{position:absolute;left:12px;bottom:12px;font-size:22px;font-weight:800;text-shadow:0 2px 0 #0008}
@media (max-aspect-ratio:1/1){#creator .cr-panel{left:0;top:auto;width:auto;height:55vh;border-left:none;border-top:2px solid #ffffff22}#creator .cr-tool{max-width:none;right:12px}#creator .cr-title{bottom:calc(55vh + 12px)}}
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
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(.75, .8, .06, 40), new THREE.MeshLambertMaterial({ color: 0x3a3048 })); floor.position.y = -.03; scene.add(floor);
    const back = new THREE.Mesh(new THREE.CircleGeometry(1.4, 40), new THREE.MeshBasicMaterial({ color: 0x3b3150 })); back.position.set(0, 1.1, -1.6); scene.add(back);
    let prev = null, work = null, open = false, tab = 'body', anim = 'idle', yaw = .45, zoom = 0;
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    const root = document.createElement('div'); root.id = 'creator'; document.body.append(root);
    root.innerHTML = `<div class="cr-view"></div><div class="cr-title">Character</div><div class="cr-tool"><div class="row" data-anim></div><div class="row" data-expr></div></div>
      <div class="cr-panel"><div class="cr-tabs"></div><div class="cr-body"></div>
      <div class="cr-foot"><div class="btn" data-act="random">🎲 Random</div><div class="btn" data-act="cancel">✕ Cancel</div><div class="btn ok" data-act="done">✓ Done</div></div></div>`;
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

    // ---- thumbnails (painted with the game's painter)
    const thumbCanvas = document.createElement('canvas');
    function thumb(app, kind) {
      paintSkin(thumbCanvas, app, opts);
      const out = document.createElement('canvas'), g = out.getContext('2d'); g.imageSmoothingEnabled = false;
      if (kind === 'face') { out.width = out.height = 8; g.drawImage(thumbCanvas, 8, 8, 8, 8, 0, 0, 8, 8); g.drawImage(thumbCanvas, 40, 8, 8, 8, 0, 0, 8, 8); }
      else {                                                             // flat front view ("paper doll")
        const S = opts.sizes[app.size], A = opts.genders[app.gender].armWidth; out.width = 16; out.height = 32; const top = 32 - 8 - 2 * S;
        const blit = (sx, sy, w, h, dx, dy) => g.drawImage(thumbCanvas, sx, sy, w, h, dx, dy + top, w, h);
        blit(8, 8, 8, 8, 4, 0); blit(40, 8, 8, 8, 4, 0);
        blit(20, 20, 8, S, 4, 8); blit(20, 36, 8, S, 4, 8);
        blit(44, 20, A, S, 4 - A, 8); blit(44, 36, A, S, 4 - A, 8); blit(36, 52, A, S, 12, 8); blit(52, 52, A, S, 12, 8);
        blit(4, 20, 4, S, 4, 8 + S); blit(4, 36, 4, S, 4, 8 + S); blit(20, 52, 4, S, 8, 8 + S); blit(4, 52, 4, S, 8, 8 + S);
      }
      return out.toDataURL();
    }

    // ---- controls
    const set = (patch, full = true) => { Object.assign(work, patch); work = sanitize(work, opts); rebuildPreview(); if (full) render(); };
    const chips = (field, list, label = x => x.label) => `<div class="row">${list.map((x, i) => `<b class="chip${work[field] === i ? ' on' : ''}" data-f="${field}" data-v="${i}">${label(x, i)}</b>`).join('')}</div>`;
    const seg = (field, items) => `<div class="seg">${items.map(([v, l]) => `<b class="${work[field] === v ? 'on' : ''}" data-f="${field}" data-v="${v}">${l}</b>`).join('')}</div>`;
    const colors = (field, palette) => `<div class="row">${palette.map(col => `<div class="sw${work[field] === col ? ' on' : ''}" style="background:${hex(col)}" data-f="${field}" data-v="${col}"></div>`).join('')}<input type="color" data-color="${field}" value="${hex(work[field])}"></div>`;
    const slider = (field, label) => `<div class="lbl"><span>${label}</span><span>${work[field]}%</span></div><input type="range" min="0" max="100" data-range="${field}" value="${work[field]}">`;
    const grid = (field, list, img) => `<div class="grid">${list.map((x, i) => `<div class="cell${work[field] === i ? ' on' : ''}" data-f="${field}" data-v="${i}">${img ? `<img class="${img === 'doll' ? 'doll' : ''}" src="${thumb({ ...work, [field]: i }, img)}">` : ''}${x.label}</div>`).join('')}</div>`;
    const TABS = {
      body: () => `<h4>Body</h4>${seg('gender', opts.genders.map((g, i) => [i, g.label]))}
        <h4>Height</h4><div class="lbl"><span>${opts.sizes.join(' · ')} px</span><span>${opts.sizes[work.size]} px</span></div><input type="range" min="0" max="${opts.sizes.length - 1}" step="1" data-range="size" value="${work.size}">
        <h4>Skin</h4>${colors('skin', opts.palettes.skin)}`,
      face: () => `<h4>Eyes</h4>${grid('eyes', opts.eyes, 'face')}<h4>Eye color</h4>${colors('eyeColor', opts.palettes.eyes)}
        <h4>Eye position</h4>${seg('eyeY', [[-1, 'Up'], [0, 'Middle'], [1, 'Down']])} <div style="height:6px"></div>${seg('eyeGap', [[0, 'Apart'], [1, 'Close']])}
        <h4>Mouth</h4>${chips('mouth', opts.mouths)}<h4>Cheeks</h4>${chips('cheeks', opts.cheeks)}`,
      hair: () => `<h4>Hairstyle</h4>${grid('hair', opts.hair, 'face')}<h4>Hair color</h4>${colors('hairColor', opts.palettes.hair)}
        <h4>Two-tone</h4>${chips('hairAccent', opts.hairAccents)}${work.hairAccent ? `<h4>Second color</h4>${colors('accentColor', opts.palettes.hair)}` : ''}`,
      extras: () => `<h4>Ears</h4>${chips('ears', opts.ears)}<h4>Tail</h4>${chips('tail', opts.tails)}<h4>Headwear</h4>${chips('headwear', opts.headwear)}`,
      outfit: () => `<h4>Outfit</h4>${grid('outfit', opts.outfits, 'doll')}<h4>Main color</h4>${colors('outfitColor', opts.palettes.cloth)}<h4>Accent color</h4>${colors('outfitAccent', opts.palettes.cloth)}`,
      bust: () => `<h4>Chest</h4>${slider('bust', 'Size')}${slider('bustSep', 'Separation')}${slider('bustHeight', 'Height')}${slider('bustLift', 'Lift')}
        <h4>Physics</h4>${seg('bustPhysics', [[true, 'On'], [false, 'Off']])}<div style="height:8px"></div>${slider('bustBounce', 'Bounce')}${slider('bustFloppy', 'Floppiness')}`,
    };
    const TAB_LABELS = { body: 'Body', face: 'Face', hair: 'Hair', extras: 'Ears & Tail', outfit: 'Outfit', bust: 'Chest' };
    function render() {
      const list = Object.keys(TABS).filter(t => t !== 'bust' || work.gender === 1); if (!list.includes(tab)) tab = 'body';
      tabs.innerHTML = list.map(t => `<b class="${t === tab ? 'on' : ''}" data-tab="${t}">${TAB_LABELS[t]}</b>`).join('');
      const scroll = body.scrollTop; body.innerHTML = TABS[tab](); body.scrollTop = scroll;
      $('[data-anim]').innerHTML = [['idle', 'Idle'], ['walk', 'Walk'], ['run', 'Run'], ['wave', '👋 Wave']].map(([k, l]) => `<b class="chip${anim === k ? ' on' : ''}" data-anim="${k}">${l}</b>`).join('');
      $('[data-expr]').innerHTML = EX.map((x, i) => `<b class="chip${previewExpr === i ? ' on' : ''}" data-expr="${i}" title="${x.label}">${x.icon}</b>`).join('');
    }
    root.addEventListener('click', e => {
      const t = e.target.closest('[data-tab],[data-f],[data-act],[data-anim],[data-expr]'); if (!t) return;
      if (t.dataset.tab) { tab = t.dataset.tab; render(); return; }
      if (t.dataset.anim) { anim = t.dataset.anim; if (anim === 'wave') { emotes.play(0, prev); anim = 'idle'; } render(); return; }
      if (t.dataset.expr !== undefined) { previewExpr = +t.dataset.expr; if (previewExpr) c.expression.set(prev, { id: previewExpr, t: 0 }); else c.expression.delete(prev); render(); return; }
      if (t.dataset.act === 'random') { set(randomAppearance(opts)); return; }
      if (t.dataset.act === 'cancel') { close(); return; }
      if (t.dataset.act === 'done') { save(work); net.send('set_appearance', work); close(); return; }
      const f = t.dataset.f; let v = t.dataset.v; v = v === 'true' ? true : v === 'false' ? false : +v;
      const patch = { [f]: v };
      if (f === 'gender' && v === 1 && !work.bust) patch.bust = (opts.femaleDefaults || {}).bust ?? 35;
      if (f === 'outfit') { patch.outfitColor = opts.outfits[v].colors[0]; patch.outfitAccent = opts.outfits[v].colors[1]; }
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
      root.style.display = 'block'; renderer.stage = { scene, cam, clear: 0x2a2433 };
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
        const t = c.transform.get(prev), b = c.body.get(prev); t.yaw = yaw;
        const sp = anim === 'walk' ? 1.6 : anim === 'run' ? 4.8 : 0;
        b.vx = Math.sin(yaw) * sp; b.vz = Math.cos(yaw) * sp;
        renderer.bump();
      },
    };
  },
};
