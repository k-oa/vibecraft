// The settings (menu > Settings: what players want to change, five short pages), the Debug menu (button "Debug" top left, shown and hidden by
// /debug: cheats, overlays and every performance switch) and the Stats panel (frame graph, GPU timer, CPU/RAM, LOD and culling counters).
// Options are saved in localStorage. Other modules add to the Debug menu: toggles(section, [[label, get, set]]), buttons(section, [[label, fn]]).
import { FIELDS, FIELD_RAMPS, FIELD_ENDS, FIELD_RAMP_OF, biomeColour } from '../render/terrain/fieldColours.js';
import { icon } from './icons.js';
import { glyph, sample, setIconStyle, STYLES } from './glyphs.js';
import { THEMES, PAPER_NAMES, setTheme, setBelt, themeSample } from './themes.js';
import { PRESETS } from '../config/Options.js';

export class DebugPanel {
  constructor({ options, renderer, terrainRenderer, net, scheduler }) {
    Object.assign(this, { options, renderer, terrain: terrainRenderer, net, scheduler });
    const O = options.values, M = this.menu = document.getElementById('menu'), IN = document.createElement('div');
    const DM = this.debugMenu = document.getElementById('debugMenu'), DB = this.debugBtn = document.getElementById('debugBtn');
    
    // ---- the window: names of the pages left, the page right. page(id, sign, name) -> its box; more(box) -> a drawer in it for what few people need
    IN.className = 'sheet'; IN.innerHTML = `<div class="rail"><h3>Settings</h3></div><div class="pages"></div><button class="b x" aria-label="Close">${glyph('close')}</button>`; M.append(IN); const rail = IN.children[0], pages = IN.children[1];
    const turnTo = id => { for (const e of IN.querySelectorAll('[data-page]')) e.classList.toggle('on', e.dataset.page === id); pages.scrollTop = 0; };
    const page = (id, g, name) => { const b = document.createElement('b'), d = document.createElement('div'); b.dataset.page = d.dataset.page = id; b.innerHTML = glyph(g) + name; d.className = 'page'; rail.append(b); pages.append(d); return d; };
    const more = (box, name = 'More') => { const d = document.createElement('details'); d.innerHTML = `<summary>${name}</summary><div></div>`; box.append(d); return d.lastChild; };
    M.onclick = e => { const b = e.target.closest('.rail [data-page]'); if (b) turnTo(b.dataset.page); else if (e.target === M || e.target.closest('.x')) this.close(); };
    // the whole row under the mouse or the last touched one lights up: which switch belongs to which name
    let hot = null; const light = e => { const r = e.target.closest?.('.page label, .page summary, .page .btn2'); if (r === hot) return; hot?.classList.remove('hot'); hot = r; r?.classList.add('hot'); }; pages.addEventListener('pointerover', light); pages.addEventListener('pointerdown', light); pages.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hot?.classList.remove('hot'); hot = null; } });
    this.open = (id = 'picture') => { DM.classList.remove('open'); this.skin?.(null); turnTo(id); for (const f of this.fresh) f(); M.classList.add('open'); document.body.classList.add('busy'); }; this.close = () => { M.classList.remove('open'); document.body.classList.remove('busy'); };
    DB.onclick = () => { DM.classList.toggle('open'); this.refresh(); };
    renderer.R.domElement.addEventListener('pointerdown', () => { DM.classList.remove('open'); });   // a tap on the world closes it
    const section = (ic, title, open = false, box = DM) => { const d = document.createElement('details'); d.open = open; d.innerHTML = `<summary>${icon(ic)}${title}</summary><div class="in"></div>`; box.append(d); return d.lastChild; };
    const note = (box, text) => { const p = document.createElement('p'); p.textContent = text; box.append(p); return p; };
    const refresh = this.fresh = [];   // shows every option's value again (after a reset)
    const row = (box, key, text, min, max, step, unit = '') => {
      const l = document.createElement('label'), i = document.createElement('input'), t = document.createElement('span'), range = max !== undefined, own = box.closest('.page'), v = document.createElement('b');   // own: a row of the Settings: name, value, control; elsewhere the value stands in the name's line
      i.type = range ? 'range' : 'checkbox'; if (range) l.className = 'rng';
      if (range) { i.min = min; i.max = max; i.step = step; i.value = O[key]; } else i.checked = key === 'chunk' ? O.chunk === 16 : O[key];
      const name = Array.isArray(text) ? `<span class="nm">${text[0]}<small>${text[1]}</small></span>` : text, value = () => range ? typeof unit === 'function' ? unit(O[key]) : O[key] + unit : O[key] ? 'On' : 'Off', show = () => { if (range) i.style.setProperty('--v', (O[key] - min) / (max - min) * 100 + '%'); if (!own) { t.innerHTML = range ? `${name}<b>${value()}</b>` : name; return; } v.textContent = value(); l.classList.toggle('lit', !range && !!O[key]); }; if (own) t.innerHTML = name;   /* unit: a suffix, or a function that names the value */ show(); own ? l.append(t, v, i) : l.append(t, i); box.append(l); refresh.push(() => { if (range) i.value = O[key]; else i.checked = key === 'chunk' ? O.chunk === 16 : O[key]; show(); });
      i.oninput = () => { const to = range ? +i.value : key === 'chunk' ? (i.checked ? 16 : 32) : i.checked; if (O.lodPreset !== 'custom' && (/^d\d+$/.test(key) || key in PRESETS.midrange.set)) { options.choose('custom'); refresh.forEach(f => f()); } O[key] = to; if (range) i.value = to; else i.checked = key === 'chunk' ? to === 16 : to; show(); };
      i.onchange = () => {
        options.save();
        if (key === 'antialias') return renderer.bump();
        if (key === 'workers') { this.terrain.spawnWorkers(); this.terrain.reset(); }
        if (['chunk', 'greedy', 'lod', 'farTrees', 'smoothLight', 'fancyLeaves', 'leafDepth'].includes(key)) this.terrain.reset();
        if (['chunk', 'lod', 'radius', 'd2'].includes(key)) net.send('sync_radius', { r: options.syncRadius() });
        this.terrain.lodDirty = true;
        this.apply();
      };
      return i;
    };
    // LOD quality presets (client/config/Options.js explains the maths); moving a distance slider switches to Custom
    // Every setting has the name it has in other games, and below it, small, what one sees of it: whoever knows the name finds it, whoever does not reads on
    const q = page('picture', 'picture', 'Graphics'), pre = document.createElement('div'), WORDS = { budget: ['Low', 'Older phones, saves battery'], midrange: ['Medium', 'Looks good, runs smoothly'], flagship: ['High', 'Fast phones'] }; q.append(pre);
    const showPresets = () => { pre.innerHTML = '<h4>Quality</h4><div class="choice">' + Object.keys(WORDS).map(k => `<button class="${O.lodPreset === k ? 'on' : ''}" data-p="${k}">${WORDS[k][0]}<small>${WORDS[k][1]}</small></button>`).join('') + '</div>' + (O.lodPreset === 'custom' ? '<p>Custom: you changed something below. Choose one above to go back to it.</p>' : ''); };
    pre.onclick = e => { const b = e.target.closest('[data-p]'); if (!b) return; options.choose(b.dataset.p); for (const f of refresh) f(); this.terrain.lodDirty = true; this.apply(); net.send('sync_radius', { r: options.syncRadius() }); };
    showPresets(); this.showPresets = showPresets; refresh.push(showPresets);
    const pc = v => Math.round(v * 100) + ' %';
    row(q, 'radius', ['Render distance', 'How far you see'], 250, 5000, 250, ' m'); row(q, 'brightness', ['Brightness', 'Of caves and nights'], 0, 1, .1, pc); row(q, 'shadows', ['Shadows', 'Cast by the sun']); row(q, 'clouds', ['3D clouds', 'Off: an empty sky']);
    row(q, 'shake', ['Camera shake', 'At explosions and hard landings']); row(q, 'speedFx', ['Speed effects', 'Wider view and rushing air when you are fast']); row(q, 'cinema', ['Slow motion', 'On the last blow of a fight']);
    const qm = more(q, 'Advanced');
    row(qm, 'res', ['Resolution', 'Lower is faster'], .5, 3, .25, v => +v.toFixed(2) + 'x'); row(qm, 'antialias', ['Anti-aliasing', 'No jagged edges']); row(qm, 'smoothLight', ['Smooth lighting', 'Light fades softly from block to block']); row(qm, 'ao', ['Ambient occlusion', 'Darker corners'], 0, 1, .25, pc); row(qm, 'dynLight', ['Dynamic lights', 'A torch in the hand lights the way']);
    row(qm, 'particles', ['Particles', 'Dust, sparks and splashes'], 0, 1, .25, pc); row(qm, 'fancyLeaves', ['Fancy leaves', 'You can see through them']); row(qm, 'farTrees', ['Distant trees', 'Forests on the horizon']); row(qm, 'smooth', ['Texture filtering', 'Less flicker far away']); row(qm, 'variedTextures', ['Random textures', 'The ground does not repeat']);
    row(qm, 'cloudShadows', ['Cloud shadows', 'They move over the land']); row(qm, 'sunFlare', ['Lens flare', 'Rays and glow around the sun']); row(qm, 'airflow', ['Wind lines', 'White strings that show where the wind blows']);
    const ct = page('controls', 'touch', 'Controls'); row(ct, 'lookSpeed', ['Camera sensitivity', 'How fast a swipe turns you'], .5, 2, .1, pc); row(ct, 'handButton', ['Use button', 'A big one for bow, blocks and tools']); row(ct, 'targetButton', ['Lock-on button', 'With the sword: the camera stays on one enemy']); row(ct, 'ledgeClimb', ['Ledge climb', 'A second jump pulls you up two blocks']); row(ct, 'vibration', ['Vibration', 'Short buzzes at landings and hits']);
    const itf = page('interface', 'layout', 'Interface'), looks = document.createElement('div'); itf.append(looks);
    const LOOKS = { buttonIcons: ['Buttons while playing', ['colour', 'pixel'], ['jump', 'sneak', 'dash', 'glide', 'up', 'run', 'bag']], iconStyle: ['Icons in menus', Object.keys(STYLES), ['bag', 'gear', 'person', 'search', 'fire', 'bolt', 'float']] };
    const showLooks = () => { setIconStyle(O.iconStyle, O.buttonIcons); setTheme(O.theme); setBelt(O.belt); looks.innerHTML = [['Theme', ['dusk', ...Object.keys(THEMES).filter(k => k !== 'dusk' && !PAPER_NAMES.includes(k))]], ['Paper themes', PAPER_NAMES]].map(([title, list]) => `<h4>${title}</h4><div class="choice four">${list.map(k => `<button class="${O.theme === k ? 'on' : ''}" data-key="theme" data-look="${k}">${themeSample(k)}${THEMES[k].name}</button>`).join('')}</div>`).join('') + Object.entries(LOOKS).map(([key, [title, list, signs]]) => `<h4>${title}</h4><div class="choice two">${list.map(k => `<button class="${O[key] === k ? 'on' : ''}" data-key="${key}" data-look="${k}">${STYLES[k]}<span class="six">${signs.map(n => sample(n, k)).join('')}</span></button>`).join('')}</div>`).join(''); };
    looks.onclick = e => { const b = e.target.closest('[data-look]'); if (!b) return; O[b.dataset.key] = b.dataset.look; options.save(); showLooks(); }; showLooks(); refresh.push(showLooks); row(itf, 'tabThemes', ['Own material for each place', 'Machines on blueprint, clothes in a wardrobe']); row(itf, 'belt', ['Belt hotbar', 'Leather pouches instead of plain glass']); row(itf, 'candle', ['Candlelight', 'Light pages get darker at night']); row(itf, 'pixelFont', ['Pixel font', 'Fits the icons, harder to read']);
    const so = page('sound', 'sound', 'Sound'); row(so, 'volume', ['Master volume', 'Everything'], 0, 1, .1, pc); row(so, 'music', 'Music'); row(so, 'voice', ['Voices', 'You and everybody else']);
    const hp = page('help', 'help', 'Help'), act = (text, fn) => { const b = document.createElement('button'); b.className = 'btn2'; b.textContent = text; b.onclick = () => { this.close(); fn(); }; hp.append(b); };
    act('Show hints again', () => this.hintsAgain?.()); act('Report a problem', () => this.openReport?.()); act('Speed test (about a minute)', () => this.measure?.()); act('Console', () => this.openConsole?.());
    // ---- the Debug menu
    this.sections = new Map(); this.section = name => { let b = this.sections.get(name); if (!b) this.sections.set(name, b = section({ Player: 'run', Show: 'target', 'Time and weather': 'graphics' }[name] || 'gear', name, true, DM)); return b; };
    for (const n of ['Player', 'Show', 'Time and weather']) this.section(n); row(this.section('Player'), 'flySpeed', 'Flying speed', 4, 80, 2, ' m/s'); const pf = section('gear', 'Performance', false, DM);
    row(this.section('Show'), 'stats', 'Stats'); row(pf, 'workers', 'Worker threads', 1, 8, 1); row(pf, 'idle', 'Skip frames when nothing moves'); row(pf, 'frustum', 'Frustum culling'); row(pf, 'backface', 'Backface culling'); row(pf, 'faceCull', 'Face-direction culling');
    row(pf, 'occlusion', 'Occlusion culling'); row(pf, 'lod', 'Levels of detail'); row(pf, 'greedy', 'Greedy meshing'); row(pf, 'chunk', '16-block chunks'); row(pf, 'leafDepth', 'Leaves drawn into a crown (0 = all)', 0, 3, 1);
    note(pf, 'Custom detail distances');
    [400, 800, 1600, 2500, 4000, 5000].forEach((max, i) => row(pf, 'd' + (2 << i), (1 << i) + 'x detail up to', 50, max, 50, ' m'));
    const dv = this.section('Show'); row(dv, 'dirSun', 'Directional sun with the clock stopped'); row(dv, 'showLod', 'Colour detail levels'); row(dv, 'showGreedy', 'Colour merged faces');
    // colour the land by one of the generator's numbers (FieldView.js); the legend below follows the choice
    const fin = row(dv, 'showField', 'Colour the land by', 0, FIELDS.length - 1, 1, v => FIELDS[v] || 'Off'), fleg = document.createElement('p'); dv.append(fleg);
    const showFieldLegend = () => {
      const f = O.showField | 0, sw = c => `<span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:rgb(${c.map(Math.round).join(',')});margin:0 3px 0 6px"></span>`;
      if (!f) fleg.innerHTML = ''; else if (f === 7) {   // 150 biomes: the legend names the ones around you (a 600-block square), commonest first
        const T = this.terrain.world?.terrain, p = this.renderer.cam.position, n = new Map(); if (T?.fieldsAt) for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const q = T.fieldsAt(Math.floor(p.x) + i * 50, Math.floor(p.z) + j * 50).biome; n.set(q, (n.get(q) || 0) + 1); }
        fleg.innerHTML = 'Around you: ' + [...n].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([i]) => sw(biomeColour(i)) + T.biomes[i].label).join(' ');
      }
      else { const r = FIELD_RAMPS[FIELD_RAMP_OF[f]], e = FIELD_ENDS[f] || ['low', 'high']; fleg.innerHTML = `${e[0]} <span style="display:inline-block;width:120px;height:10px;border-radius:3px;vertical-align:middle;background:linear-gradient(90deg,${r.map(c => `rgb(${c.join(',')})`).join(',')})"></span> ${e[1]}`; }
    };
    showFieldLegend(); refresh.push(showFieldLegend); fin.addEventListener('input', showFieldLegend);
    const legend = document.createElement('p'); dv.append(legend);
    legend.innerHTML = [['1x', '#33d94d'], ['2x', '#33d9e6'], ['4x', '#4066ff'], ['8x', '#994dff'], ['16x', '#ff4dd9'], ['32x', '#ff991f'], ['64x', '#ff3333']]
      .map(([t, c]) => `<span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${c};margin:0 3px 0 6px"></span>${t}`).join('');
    const rs = document.createElement('button'); rs.className = 'btn2'; rs.textContent = 'Reset all settings'; let sure = 0; rs.onclick = () => { if (!sure) { rs.textContent = 'Tap again to reset everything'; rs.classList.add('on'); sure = setTimeout(() => { sure = 0; rs.textContent = 'Reset all settings'; rs.classList.remove('on'); }, 3000); return; } clearTimeout(sure); sure = 0; rs.classList.remove('on'); rs.textContent = 'All settings are back to normal'; setTimeout(() => { if (!sure) rs.textContent = 'Reset all settings'; }, 2000); options.reset(); for (const d of refresh) d(); showPresets(); this.terrain.spawnWorkers(); this.terrain.reset(); net.send('sync_radius', { r: options.syncRadius() }); this.terrain.lodDirty = true; this.apply(); }; hp.append(rs);
    this.toggles = (name, list) => { const box = this.section(name); for (const [text, get, set] of list.slice().reverse()) { const l = document.createElement('label'), i = document.createElement('input'), t = document.createElement('span'); i.type = 'checkbox'; t.textContent = text; l.append(t, i); box.prepend(l); i.onchange = () => { set(i.checked); setTimeout(() => this.refresh(), 150); }; refresh.push(() => { i.checked = !!get(); }); } };
    this.buttons = (name, list) => { const d = document.createElement('div'); d.className = 'btns'; d.style.marginTop = '6px'; for (const [text, fn] of list) { const b = document.createElement('button'); b.className = 'btn2'; b.textContent = text; b.onclick = fn; d.append(b); } this.section(name).append(d); };
    // profiler: bar = frame interval, green = main thread busy, yellow = GPU, red line = refresh budget
    const gl = this.gl = renderer.R.getContext(); this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.q = null; this.pending = false; this.gpu = null; this.busy = 0; this.budget = 16.7;
    this.HN = 80; this.hI = new Float32Array(80); this.hC = new Float32Array(80); this.hG = new Float32Array(80).fill(-1); this.rec = new Float32Array(300);
    this.hp = 0; this.rp = 0; this.gc = null; this.memT = -1e9; this.memS = ''; this.acc = 0; this.frames = 0; this.skipped = 0;
    this.apply();
  }
  /** every switch shows what is true now */
  refresh() { for (const f of this.fresh) f(); }
  setDebug(on) { this.options.values.debug = on; this.options.save(); this.apply(); if (!on) this.debugMenu.classList.remove('open'); }
  apply() {
    setBelt(this.options.values.belt);
    document.documentElement.dataset.font = this.options.values.pixelFont ? 'pixel' : 'smooth';
    this.debugBtn.style.display = this.options.values.debug ? 'flex' : 'none';
    document.getElementById('stats').style.display = this.options.values.stats ? 'block' : 'none';
    document.body.classList.toggle('lockbtn', !!this.options.values.targetButton); document.body.classList.toggle('handbtn', !!this.options.values.handButton); this.onApply?.();
    this.terrain.applyOptions(); this.renderer.resize(); this.scheduler.profile = this.options.values.stats || !!this.measuring;
  }
  gpuBegin() {
    const gl = this.gl, ext = this.ext; if (!ext || !this.options.values.stats && !this.measuring) return false;
    if (this.pending && gl.getQueryParameter(this.q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) this.gpu = gl.getQueryParameter(this.q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(this.q); this.pending = false; }
    if (this.pending) return false;
    this.q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, this.q); return true;
  }
  gpuEnd(started) { if (started) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.pending = true; } }
  /** called once per frame by the render system */
  frame(interval, used, skipped) {
    this.acc += interval; this.frames++; this.busy += used; if (skipped) this.skipped++;
    this.hI[this.hp] = interval; this.hC[this.hp] = used; this.hG[this.hp] = this.gpu == null ? -1 : this.gpu; this.hp = (this.hp + 1) % this.HN; this.rec[this.rp++ % 300] = interval;
    if (!this.options.values.stats) { if (this.acc > 500) this.acc = this.frames = this.busy = this.skipped = 0; return; }
    if (this.frames % 6 === 0) this.drawGraph();
    if (this.acc > 500) this.report();
  }
  drawGraph() {
    const so = Array.from(this.rec.subarray(0, Math.min(this.rp, 300))).sort((a, b) => a - b); this.budget = Math.min(16.7, Math.max(6.9, so[so.length / 10 | 0] || 16.7));
    const c = this.gc || (this.gc = document.getElementById('g').getContext('2d')), sy = v => Math.min(72, v * 72 / 50); c.clearRect(0, 0, 240, 72);
    for (let n = 0; n < this.HN; n++) {
      const i = (this.hp + n) % this.HN; c.fillStyle = '#666'; c.fillRect(n * 3, 72 - sy(this.hI[i]), 2, sy(this.hI[i])); c.fillStyle = '#4d4'; c.fillRect(n * 3, 72 - sy(this.hC[i]), 2, sy(this.hC[i]));
      if (this.hG[i] >= 0) { c.fillStyle = '#fd0'; c.fillRect(n * 3, 72 - sy(this.hG[i]), 2, 2); }
    }
    c.fillStyle = "#f44"; c.fillRect(0, 72 - sy(this.budget), 240, 1);
  }
  report() {
    const O = this.options.values, s = this.terrain.stats(), R = this.renderer.R, p = this.renderer.cam.position, acc = this.acc, f = this.frames;
    const cpu = this.busy / f, worst = Math.max(cpu, this.gpu || 0), gpu = this.gpu;
    let t = `FPS ${(f * 1000 / acc).toFixed(0)}\nFrame ${(acc / f).toFixed(1)} ms\nStatic frames reused ${(this.skipped / f * 100).toFixed(0)}%\nXYZ ${p.x.toFixed(0)} ${p.y.toFixed(0)} ${p.z.toFixed(0)}\nDraw calls ${R.info.render.calls + s.calls} (terrain ${s.calls})\nTriangles ${((R.info.render.triangles + s.quads * 2) / 1000).toFixed(0)}k\nMeshes drawn ${s.drawn}/${s.total}\nOccluded ${s.hidden} (worker ${s.occMs.toFixed(0)} ms)\nLOD nodes ${Object.entries(s.lv).map(([k, v]) => k + 'x:' + v).join(' ')}\nQueue ${s.queue}, workers ${O.workers}, uploads waiting ${s.inbox}\nRadius ${O.lod ? O.radius : Math.min(O.radius, 480)}`;
    t += `\n\nMain thread ${cpu.toFixed(1)} ms = ${(this.busy / acc * 100).toFixed(0)}% load\nWorkers ${(this.terrain.workMs / acc / O.workers * 100).toFixed(0)}% load\nGPU ${gpu == null ? 'timer not available' : gpu.toFixed(1) + ' ms'}\nBudget ${this.budget.toFixed(1)} ms, free ${gpu == null ? 'at most ' : ''}${Math.max(0, this.budget - worst).toFixed(1)} ms\nMesh buffers ${(s.bytes / 1048576).toFixed(0)} MB, light probes ${(s.probeBytes / 1048576).toFixed(1)} MB\nDynamic light ${O.dynLight ? s.dynJobs + ' jobs, ' + s.dynMs.toFixed(1) + ' ms' : 'off'}`;
    { const T = this.terrain.world?.terrain; if (T?.fieldsAt) { const x = Math.floor(p.x), z = Math.floor(p.z), q = T.fieldsAt(x, z), b = T.biomes[q.biome]; t += `\nBiome ${b.label} (${b.name}), land: ${q.cls}\n  temperature ${q.t.toFixed(2)} humidity ${q.m.toFixed(2)} erosion ${q.e.toFixed(2)}`; } }
    if (performance.memory) t += `\nJS heap ${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB`;
    if (globalThis.Droid) { const now = performance.now(); if (now - this.memT > 3000) { this.memS = Droid.mem(); this.memT = now; } t += '\n' + this.memS; }
    const top = [...this.scheduler.timing].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, ms]) => `  ${n} ${ms.toFixed(2)} ms`).join('\n');
    t += `\nSlowest systems:\n${top}`;
    document.getElementById('txt').textContent = t;
    this.acc = this.frames = this.busy = this.skipped = 0; this.terrain.workMs = 0;
  }
}
