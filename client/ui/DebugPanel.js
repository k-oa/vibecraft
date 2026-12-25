// The settings (gear of sun and cloud, top right: what players want to change), the Debug menu (button "Debug" top left, shown and hidden by
// /debug: cheats, overlays and every performance switch) and the Stats panel (frame graph, GPU timer, CPU/RAM, LOD and culling counters).
// Options are saved in localStorage. Other modules add to the Debug menu: toggles(section, [[label, get, set]]), buttons(section, [[label, fn]]).
import { FIELDS, FIELD_RAMPS, FIELD_ENDS, FIELD_RAMP_OF, biomeColour } from '../render/terrain/fieldColours.js';
import { icon } from './icons.js';
import { PRESETS } from '../config/Options.js';

export class DebugPanel {
  constructor({ options, renderer, terrainRenderer, net, scheduler }) {
    Object.assign(this, { options, renderer, terrain: terrainRenderer, net, scheduler });
    const O = options.values, M = this.menu = document.getElementById('menu'), btn = document.getElementById('dbgBtn');
    const DM = this.debugMenu = document.getElementById('debugMenu'), DB = this.debugBtn = document.getElementById('debugBtn');
    btn.onclick = () => { M.classList.toggle('open'); DM.classList.remove('open'); }; DB.onclick = () => { DM.classList.toggle('open'); M.classList.remove('open'); this.refresh(); };
    renderer.R.domElement.addEventListener('pointerdown', () => { M.classList.remove('open'); DM.classList.remove('open'); });   // a tap on the world closes it
    const section = (ic, title, open = false, box = M) => { const d = document.createElement('details'); d.open = open; d.innerHTML = `<summary>${icon(ic)}${title}</summary><div class="in"></div>`; box.append(d); return d.lastChild; };
    const note = (box, text) => { const p = document.createElement('p'); p.textContent = text; box.append(p); return p; };
    const refresh = this.fresh = [];   // shows every option's value again (after a reset)
    const row = (box, key, text, min, max, step, unit = '') => {
      const l = document.createElement('label'), i = document.createElement('input'), t = document.createElement('span'), range = max !== undefined;
      i.type = range ? 'range' : 'checkbox'; if (range) l.className = 'rng';
      if (range) { i.min = min; i.max = max; i.step = step; i.value = O[key]; } else i.checked = key === 'chunk' ? O.chunk === 16 : O[key];
      const show = () => { t.innerHTML = range ? `${text}<b>${typeof unit === 'function' ? unit(O[key]) : O[key] + unit}</b>` : text; };   /* unit: a suffix, or a function that names the value */ show(); l.append(t, i); box.append(l); refresh.push(() => { if (range) i.value = O[key]; else i.checked = key === 'chunk' ? O.chunk === 16 : O[key]; show(); });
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
    const q = section('lod', 'Quality', true);
    // LOD quality presets (client/config/Options.js explains the maths); moving a distance slider switches to Custom
    const pre = document.createElement('div'); q.append(pre);
    const showPresets = () => {
      const d = sc => this.options.lodDistance(sc);
      pre.innerHTML = '<div class="btns">' + [...Object.entries(PRESETS), ['custom', { label: 'Custom' }]].map(([k, p]) => `<button class="btn2${O.lodPreset === k ? ' on' : ''}" style="flex:1 1 40%" data-p="${k}">${p.label}</button>`).join('')
        + `</div><p>Real chunks to ${d(2)} m, less where no trees stand. Then cells of 2 blocks to ${d(4)} m, 4 to ${d(8)} m, 8 to ${d(16)} m</p>`;
    };
    pre.onclick = e => { const b = e.target.closest('[data-p]'); if (!b) return; options.choose(b.dataset.p); for (const f of refresh) f(); this.terrain.lodDirty = true; this.apply(); net.send('sync_radius', { r: options.syncRadius() }); };
    showPresets(); this.showPresets = showPresets; refresh.push(showPresets);
    row(q, 'radius', 'Draw distance', 250, 5000, 250, ' m'); row(q, 'res', 'Max pixel ratio', .5, 3, .25, 'x'); row(q, 'antialias', 'Antialiasing');
    const sk = section('graphics', 'Sky and weather', true);
    row(sk, 'clouds', '3D clouds'); row(sk, 'cloudShadows', 'Cloud shadows'); row(sk, 'sunFlare', 'Sun rays and lens ghosts'); row(sk, 'airflow', 'Airflow strings');
    row(sk, 'particles', 'Particles', 0, 1, .25); row(sk, 'shake', 'Camera shake'); row(sk, 'cinema', 'Slow motion on the last blow'); row(sk, 'speedFx', 'Wider view and wind at speed');
    const ct = section('jump', 'Controls', true); row(ct, 'targetButton', 'Target lock button (sword)'); row(ct, 'vibration', 'Phone vibration'); row(ct, 'ledgeClimb', 'Second jump climbs two-block ledges');
    const so = section('console', 'Sound');
    row(so, 'volume', 'Volume', 0, 1, .1); row(so, 'music', 'Music'); row(so, 'voice', 'Voices of the characters');
    const li = section('bulb', 'Light');
    row(li, 'brightness', 'Brightness', 0, 1, .1); row(li, 'shadows', 'Sun shadows'); row(li, 'smoothLight', 'Smooth light and corners'); row(li, 'ao', 'Corner shading', 0, 1, .25); row(li, 'dynLight', 'Held torches light the world');
    const lk = section('leaf', 'World looks');
    row(lk, 'fancyLeaves', 'See-through leaves'); row(lk, 'variedTextures', 'Turn textures per block'); row(lk, 'farTrees', 'Trees in the distance'); row(lk, 'smooth', 'Smooth distant textures');
    const hp = section('console', 'Help', true), act = (text, fn) => { const b = document.createElement('button'); b.className = 'btn2'; b.style.cssText = 'width:100%;margin-bottom:6px'; b.textContent = text; b.onclick = () => { M.classList.remove('open'); fn(); }; hp.append(b); };
    act('Report a problem', () => this.openReport?.()); act('Measure speed (about a minute)', () => this.measure?.()); act('Open console', () => this.openConsole?.());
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
    const rs = document.createElement('button'); rs.className = 'btn2'; rs.style.width = '100%'; rs.textContent = 'Reset to defaults'; rs.onclick = () => { options.reset(); for (const d of refresh) d(); showPresets(); this.terrain.spawnWorkers(); this.terrain.reset(); net.send('sync_radius', { r: options.syncRadius() }); this.terrain.lodDirty = true; this.apply(); }; M.append(rs);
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
    this.debugBtn.style.display = this.options.values.debug ? 'flex' : 'none';
    document.getElementById('stats').style.display = this.options.values.stats ? 'block' : 'none';
    document.body.classList.toggle('lockbtn', !!this.options.values.targetButton);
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
