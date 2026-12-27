// Terrain renderer (Project 1's chunks.js + culling.js + occlusion.js): worker pool, LOD quadtree, mesh upload under a
// byte budget, frustum + occlusion + per-direction face culling. Each chunk mesh can have an opaque and a transparent part.
// Meshes are plain records {buf, ox, oz, gr, box...} drawn by TerrainPass (raw WebGL), not three.js objects.
// World edits come from ClientWorld (server updates); a chunk is re-meshed when an edit touches it or its border, and
// every chunk within light range (15 blocks) when the edit can change light (render/workers/mesher.worker.js lights the
// chunk + a 15-block border). The light of full-detail chunks is kept in a LightField for entities; dynamic light (held
// torches) is a separate worker job (render/lighting/DynamicLight.js).
import { THREE } from '../../lib/three.js';
import { TerrainPass } from './TerrainPass.js';
import { cellKey, cellFromKey } from '../../../shared/world/coords.js';
import { LightField } from '../lighting/LightField.js';
import { DynamicLight } from '../lighting/DynamicLight.js';

const MG = 15;   // light border around a full-detail chunk (= mesher.worker.js MG)

const EDITS_TO = 16;   // far nodes up to this scale show what players changed
const UPLOAD_BUDGET = 768 * 1024;
import { FieldView } from './FieldView.js';
import { TintView, tintKinds } from './TintView.js';
import { Reach } from './Reach.js';
import { TileShare } from '../../../shared/worldgen/TileShare.js';
import { compiled } from '../../../shared/native/native.js';
const MESHER_URL = new URL('../workers/mesher.worker.js', import.meta.url), OCC_URL = new URL('../workers/occlusion.worker.js', import.meta.url);

export class TerrainRenderer {
  constructor({ renderer, options, atlas, resources, seed, clientWorld, registry, net }) {
    this.r = renderer; this.O = options.values; this.options = options; this.world = clientWorld; this.reg = registry;
    this.init = { type: 'init', blocks: resources.blocks, liquids: resources.liquids, worldgen: resources.worldgen, seed, native: compiled() };
    // rivers are worked out once, by whoever is free, and handed to every thread (shared/worldgen/TileShare.js)
    this.tiles = new TileShare(clientWorld.terrain); this.wanted = []; this.tiles.listeners.add(() => this.pumpSoon()); if (net?.tiles) net.tiles(this.tiles);
    this.pass = new TerrainPass(renderer.R, atlas.arrayTex);
    this.pass.waterTile = registry.tiles.indexOf('water');
    atlas.setAnisotropy(Math.min(4, renderer.R.capabilities.getMaxAnisotropy()));
    this.nodes = new Map(); this.chunkEdits = new Map(); this.queue = []; this.idle = []; this.pool = []; this.epoch = 0; this.workMs = 0;
    this.inbox = []; this.queueDirty = true; this.meshId = 0; this.allList = null;
    this.lodDirty = true; this.last = [1e9, 1e9, 1e9]; this.tick = 0;
    // lodDirty: choose the nodes anew now; lodSoon: within a tenth of a second (a mesh has come, or word of what can be seen)
    this.lodSoon = false; this.lodT = 0; this.round = 1; this.shown = []; this.leaving = new Set(); this.fades = false; this.fadeT = 0; this.vis = []; this.visTr = []; this.cand = []; this.hidden = 0;
    this.under = { deep: false, open: true };   // vanilla/ambience: is the eye under the ground, and is an entrance near?
    this.fr = new THREE.Frustum(); this.M = new THREE.Matrix4();
    this.spawnWorkers();
    // occlusion worker: only when the eye moves or the candidate list changes
    this.occ = this.worker(OCC_URL, data => { this.occBusy = false; this.occMs = data.ms; this.saw(data); });
    this.fieldView = new FieldView(this.pass, this, () => this.r.bump());   // debug: colour the land by a generator number
    this.tintView = new TintView(this.pass, this, () => this.r.bump()); this.atlas = atlas; this.tintsFor = -1;   // grass and leaves take the colours of the biomes
    this.occBusy = false; this.occMs = 0; this.occT = 0; this.occSig = ''; this.seen = null; this.changedVer = 0; this.changed = new Map(); this.stale = new Set(); this.staleT = 0;   // seen: what the land lets the eye see (sight), changed: per chunk the lowest and highest cell a player changed
    this.lightField = new LightField(this.O.chunk); this.reach = new Reach(this.O.chunk);   // what no way leads to cannot be seen (Reach.js)
    this.dyn = new DynamicLight({ terrain: this, workerUrl: MESHER_URL });
    clientWorld.onEdit((x, y, z, v) => this.edit(x, y, z, v));
    this.applyOptions();
  }
  applyOptions() {
    const O = this.O;
    this.pass.backface = O.backface; this.pass.smooth = O.smooth ? 1 : 0;
    this.pass.debugView = (O.showLod ? 1 : 0) | (O.showGreedy ? 2 : 0); this.pass.rotate = O.variedTextures ? 1 : 0;
    this.lodDirty = true; this.r.bump();
  }
  /** a worker with its own copy of the world, that shares river tiles with the others; f(data): what it answers */
  worker(url, f) {
    const w = new Worker(url, { type: 'module' }), post = m => w.postMessage(m); post(this.init); w.leave = this.tiles.join(w, post);
    w.onmessage = ({ data }) => { if (data.type === 'tile') this.tiles.add(data, post); else f(data); }; w.onerror = e => console.error('worker ' + url.pathname.split('/').pop(), e.message); return w;
  }
  /** are the rivers known for x0..x1, z0..z1? If not they are worked out when a worker has nothing more urgent to do */
  landReady(x0, z0, x1, z1) { const l = this.tiles.lacks(x0, z0, x1, z1); if (!l.length) return true; for (const t of l) if (!this.wanted.some(q => q[0] === t[0] && q[1] === t[1])) this.wanted.push(t); this.pumpSoon(); return false; }
  spawnWorkers() {
    this.pool.forEach(w => { w.leave?.(); w.terminate(); }); this.tiles.asked.clear(); this.pool = [];
    for (let i = 0; i < this.O.workers; i++) {
      const w = this.worker(MESHER_URL, data => { this.idle.push(w); this.workMs += data.ms; if (data.out) this.inbox.push(data); this.pump(); });
      this.pool.push(w);
    }
    this.idle = [...this.pool];
  }
  // ---- edits
  // per render chunk: Map<cellKey, packed cell> (constant time per edit, even during big automaton cascades)
  indexEdit(x, y, z, v) {
    const N = this.O.chunk, ck = Math.floor(x / N) + ',' + Math.floor(z / N); let m = this.chunkEdits.get(ck);
    if (!m) { m = new Map(); this.chunkEdits.set(ck, m); }
    m.set(cellKey(x, y, z), v); const c = this.changed.get(ck); if (!c) { this.changed.set(ck, [y, y]); this.changedVer++; } else if (y < c[0] || y > c[1]) { c[0] = Math.min(c[0], y); c[1] = Math.max(c[1], y); this.changedVer++; }
  }
  /** edits in the columns [xa..xb] x [za..zb] (inclusive) as [x,y,z,packed]... */
  collectRange(xa, za, xb, zb) {
    const N = this.O.chunk, out = [];
    if (!this.chunkEdits.size) return new Int32Array(0);
    const c = [0, 0, 0];
    for (let cz = Math.floor(za / N); cz <= Math.floor(zb / N); cz++) for (let cx = Math.floor(xa / N); cx <= Math.floor(xb / N); cx++) {
      const m = this.chunkEdits.get(cx + ',' + cz); if (!m) continue;
      const inside = cx * N >= xa && cx * N + N - 1 <= xb && cz * N >= za && cz * N + N - 1 <= zb;
      for (const [key, v] of m) { cellFromKey(key, c); if (inside || (c[0] >= xa && c[0] <= xb && c[2] >= za && c[2] <= zb)) out.push(c[0], c[1], c[2], v); }
    }
    return new Int32Array(out);
  }
  collectEdits(x0, z0) { const N = this.O.chunk; return this.collectRange(x0 - MG, z0 - MG, x0 + N + MG - 1, z0 + N + MG - 1); }
  // the part of a cell that light depends on: block + state, and whether there is liquid
  lightSig(v) { return (v & 0xFFFFF) * 2 + (v >>> 20 ? 1 : 0); }
  edit(x, y, z, v) {
    const N = this.O.chunk, ck = Math.floor(x / N) + ',' + Math.floor(z / N), m = this.chunkEdits.get(ck), k = cellKey(x, y, z);
    const old = m && m.has(k) ? m.get(k) : this.world.gen(x, y, z);
    this.indexEdit(x, y, z, v);
    this.dyn.edit(x, y, z); if (this.onEditHook) this.onEditHook(x, y, z);
    const reg = this.reg, oid = old & 4095, nid = v & 4095;
    // light can change: a different block/state/liquid next to light (or an emitter placed/removed). Dark caves under the
    // sea floor (sand automata) do not re-light their neighbours.
    const wide = this.lightSig(old) !== this.lightSig(v) && (reg.lightEmit[oid] || reg.lightEmit[nid] || this.lightField.maxNear(x, y, z) > 1);
    const R = wide ? MG : 1, cx = Math.floor(x / N), cz = Math.floor(z / N);
    for (let a = Math.floor((x - R) / N); a <= Math.floor((x + R) / N); a++) for (let b = Math.floor((z - R) / N); b <= Math.floor((z + R) / N); b++) {
      const n = this.nodes.get(a * N + ',' + b * N + ',1,' + this.epoch); if (!n) continue;
      if (!wide && a !== cx && b !== cz) continue;   // diagonal neighbour: meshing never reads corner cells (without light)
      n.pri = a === cx && b === cz ? -1e9 : -1e8; if (n.busy) n.dirty = true; else this.enqueue(n);
    }
    // far land shows what players build, too: its nodes are made again a little later, all changes at once
    for (let sc = 2; sc <= EDITS_TO; sc *= 2) { const S = N * sc, n = this.nodes.get(Math.floor(x / S) * S + ',' + Math.floor(z / S) * S + ',' + sc + ',' + this.epoch); if (n) { if (!this.stale.size) this.staleT = performance.now(); this.stale.add(n); } }
    this.pumpSoon();
  }
  // many edits arrive together: start the jobs once per frame instead of after every cell
  pumpSoon() { if (!this.pumpPending) { this.pumpPending = true; queueMicrotask(() => { this.pumpPending = false; this.pump(); }); } }
  // ---- jobs
  enqueue(n) { if (!n.queued) { n.queued = true; this.queue.push(n); } this.queueDirty = true; }
  // queue sorted by descending priority value, taking the most urgent job is a pop()
  pump() {
    this.tiles.own(); const q = this.queue; if (!this.idle.length || !(q.length || this.wanted.length)) return; const wait = [], make = t => this.idle.length && this.tiles.ask(t, m => this.idle.pop().postMessage(m));
    if (this.queueDirty) { q.sort((a, b) => b.pri - a.pri); this.queueDirty = false; }
    while (this.idle.length && q.length && wait.length < 200) {
      const n = q.pop(); if (n.dead) { n.queued = false; continue; }
      // the rivers of its land first, each tile by one worker while the others make other tiles or meshes that have all they need
      const l = this.tiles.lacks(n.x, n.z, n.x + this.O.chunk * n.sc, n.z + this.O.chunk * n.sc); if (l.length) { wait.push(n); for (const t of l) make(t); continue; }
      n.queued = false; n.dirty = false; n.busy = true; const w = this.O.chunk * n.sc, edits = n.sc === 1 ? this.collectEdits(n.x, n.z) : n.sc <= EDITS_TO ? this.collectRange(n.x - n.sc, n.z - n.sc, n.x + w + n.sc - 1, n.z + w + n.sc - 1) : new Int32Array(0);
      this.idle.pop().postMessage({ key: n.key, x0: n.x, z0: n.z, sc: n.sc, edits, N: this.O.chunk, merge: this.O.greedy, trees: this.O.farTrees, smooth: this.O.smoothLight, fancy: this.O.fancyLeaves, leafDepth: this.O.leafDepth }, [edits.buffer]);
    }
    while (wait.length) q.push(wait.pop());
    if (this.wanted.length) { this.wanted = this.wanted.filter(([i, j]) => !this.tiles.T.has(i, j)); for (const t of this.wanted) make(t); }
  }
  // ---- levels of detail take over from each other softly: for a moment both are drawn, each in its own share of the pixels (TerrainPass: fade)
  /** who comes and who goes: called with the nodes shown before and now */
  swap(was) {
    const now = this.round; for (const n of this.shown) { const old = n.on === now - 1; n.on = now; if (!old) { const l = n.leave; if (l) { this.leaving.delete(l); n.leave = null; n.in = 1 - l.t; } else if (n.in === undefined || n.in >= 1) n.in = 0; } }
    for (const n of was) if (n.on !== now && n.meshes.length && !n.leave) { n.leave = { n, meshes: n.meshes, t: 0, own: false }; this.leaving.add(n.leave); }
    this.fades = true;
  }
  /** end every crossfade now (pictures of a frozen game) */
  settle() { for (const l of this.leaving) l.t = 1; for (const n of this.shown) if (n.in < 1) n.in = .999; this.fades = true; this.fadeT = performance.now() - 50; this.fading(); }
  fading() {
    const t = performance.now(), dt = Math.min(.1, (t - this.fadeT) / 1000) / .5; this.fadeT = t; if (!this.fades) return; let any = false, gone = false;
    for (const l of this.leaving) { l.t += dt; if (l.t >= 1) { this.leaving.delete(l); if (l.n.leave === l) l.n.leave = null; for (const m of l.meshes) { m.fade = 1; if (l.own) this.pass.deleteBuffer(m.buf); } gone = true; } else { any = true; for (const m of l.meshes) m.fade = -(l.t + 1e-4); } }
    for (const n of this.shown) if (n.in < 1) { n.in = Math.min(1, n.in + dt); any = any || n.in < 1; for (const m of n.meshes) m.fade = n.in; } this.fades = any; if (gone) this.allList = null; this.r.bump();
  }
  drop(n) {
    const l = n.leave; if (l) { if (n.dead) { l.own = true; n.meshes = []; return; } this.leaving.delete(l); n.leave = null; this.allList = null; }
 for (const m of n.meshes) this.pass.deleteBuffer(m.buf); if (n.meshes.length) this.r.bump(); n.meshes = []; }
  done({ key, out, probe, links, wooded }) {
    const n = this.nodes.get(key); if (!n) return; n.busy = false; this.drop(n); n.bytes = n.quads = 0; n.wooded = wooded;
    if (probe) { const N = this.O.chunk; this.lightField.set(n.x / N, n.z / N, probe); n.probeBytes = probe.d.byteLength; } if (links) this.reach.set(n.x / n.sc / this.O.chunk, n.z / n.sc / this.O.chunk, links);
    for (const d of out) {
      const nq = d.gr[16] + d.gr[15], buf = this.pass.createBuffer(d.p); n.bytes += d.p.byteLength; n.quads += nq;
      const lo = new THREE.Vector3(d.bb[0], d.bb[1], d.bb[2]), hi = new THREE.Vector3(d.bb[3], d.bb[4], d.bb[5]);
      n.meshes.push({ n, buf, ox: n.x, oz: n.z, sc: n.sc, gr: d.gr, total: nq, tr: d.tr, lit: d.lit, cave: !!d.cave, sec: d.sec, cx: n.x / this.O.chunk, cz: n.z / this.O.chunk, id2: ++this.meshId, box: new THREE.Box3(lo, hi).translate(new THREE.Vector3(n.x, 0, n.z)), ranges: [0, nq], fade: n.in ?? 1 });
    }
    this.allList = null; this.lodSoon = true; n.ready = true; this.r.bump(); if (n.dirty) this.enqueue(n);
  }
  integrate() { let bytes = 0, k = 0; const ib = this.inbox; while (k < ib.length && (k === 0 || bytes < UPLOAD_BUDGET)) { const d = ib[k++]; for (const o of d.out) bytes += o.p.byteLength; this.done(d); } if (k) ib.splice(0, k); }
  // ---- LOD quadtree: scale 1,2,4..64
  node(x, z, sc) { const key = x + ',' + z + ',' + sc + ',' + this.epoch; let n = this.nodes.get(key); if (!n) { n = { key, x, z, sc, meshes: [] }; this.nodes.set(key, n); this.enqueue(n); } return n; }
  /** how much of the usual distance a node needs its finer level for: by what it is made of (Options.need), and little of it behind a hill. What was seen lately counts as seen: who walks along a ridge should not have the land made again and again */
  need(n, d) {
    const O = this.options, f = O.need(n.wooded, n.sc, n.quads); if (d <= 96 || !this.O.occlusion || !this.seen) return f;
    if (this.sees(n)) { n.seenT = this.lodT; return f; } return this.lodT - n.seenT < 8000 ? f : f * O.unseen();
  }
  // ---- what the land lets the eye see (render/workers/occlusion.worker.js). Asked again when the eye has moved, used while it is near where it was asked for
  saw({ bits, eye, far }) { this.seen = { bits, eye, far, whole: far > this.O.radius }; this.lodSoon = true; this.r.bump(); }
  /** can anything of this node be seen? (yes, as long as nobody knows) */
  sees(n) {
    const q = this.seen; if (!q || this.under.deep) return true; const w = this.O.chunk * n.sc; if (Math.max(Math.abs(n.x - q.eye[0]), Math.abs(n.z - q.eye[2])) >= (q.whole ? w * 24 : Math.min(w * 24, q.far - w))) return true;
    const i = Math.floor(n.x / w) & 63, j = Math.floor(n.z / w) & 63; return (q.bits[(31 - Math.clz32(n.sc)) * 128 + j * 2 + (i >> 5)] >>> (i & 31) & 1) === 1;
  }
  /** are the rivers of the land around p known, r blocks far? The worker would work out each of them itself, for a second or more; so it is asked when they are there */
  known(p, r) {
    const t = this.tiles; let all = true; for (const [i, j] of t.lacks(p.x - r, p.z - r, p.x + r, p.z + r)) { const S = t.span; if (Math.hypot(Math.max(i * S - p.x, 0, p.x - i * S - S), Math.max(j * S - p.z, 0, p.z - j * S - S)) > r + t.T.reach) continue; all = false; if (!this.wanted.some(q => q[0] === i && q[1] === j)) this.wanted.push([i, j]); }
    if (!all) this.pumpSoon(); return all;
  }
  look(p) {
    const q = this.seen, R = this.O.radius + this.O.chunk * 2, sig = this.changedVer; if (this.occBusy || q && q.far === R && sig === this.occSig && Math.hypot(p.x - q.eye[0], (p.y - q.eye[1]) * 2, p.z - q.eye[2]) < 4) return;
    const now = performance.now(); if (now - this.occT < (q ? Math.max(250, this.occMs * 5) : 60)) return; this.occT = now;   // a sixth of one core at most
    const far = this.known(p, R) ? R : R > 700 && this.known(p, 700) ? 700 : 0; if (!far) return; this.occSig = sig; this.occBusy = true; const e = [];
    for (const [ck, [a, b]] of this.changed) { const i = ck.indexOf(','); e.push(+ck.slice(0, i), +ck.slice(i + 1), a, b); } const edits = Int32Array.from(e);
    this.occ.postMessage({ eye: [p.x, p.y, p.z], chunk: this.O.chunk, far, edits }, [edits.buffer]);
  }
  visit(x, z, sc, p, up = null, k = 0) {
    const O = this.O, size = O.chunk * sc, d = Math.hypot(Math.max(x - p.x, 0, p.x - x - size), Math.max(z - p.z, 0, p.z - z - size)); if (d > O.radius) return true;
    let n = up && up.kids[k]; if (!n || n.dead) { n = this.node(x, z, sc); if (up) up.kids[k] = n; } n.round = this.round; n.pri = d / sc - sc * .01;   // kids: found once, not looked up by name every time
    if (sc > 1 && d < this.options.lodDistance(sc) * this.need(n, d)) {
      const mark = this.shown.length, h = size / 2; let ok = true; n.kids ||= [null, null, null, null];
      for (let i = 0; i < 4; i++) ok = this.visit(x + (i & 1) * h, z + (i >> 1) * h, sc / 2, p, n, i) && ok;
      if (ok) return true; if (n.ready) { this.shown.length = mark; this.shown.push(n); return true; } return false;
    }
    if (n.ready) this.shown.push(n); return !!n.ready;
  }
  lod(p) {
    const O = this.O, was = this.shown; this.shown = []; this.round++;
    const sc = O.lod ? 64 : 1, T = O.chunk * sc, r = O.lod ? O.radius : Math.min(O.radius, 480);
    this.last = [p.x, p.y, p.z]; this.lodDirty = this.lodSoon = false; this.lodT = performance.now();
    for (let x = Math.floor((p.x - r) / T); x <= (p.x + r) / T; x++) for (let z = Math.floor((p.z - r) / T); z <= (p.z + r) / T; z++) this.visit(x * T, z * T, sc, p);
    this.swap(was); this.pass.lodFar = O.lod ? this.options.lodDistance(2) + O.chunk * .4 : 1e9;
    for (const [k, n] of this.nodes) if (n.round !== this.round) { n.dead = true; this.drop(n); this.nodes.delete(k); if (n.sc === 1) { this.lightField.delete(n.x / O.chunk, n.z / O.chunk); this.reach.set(n.x / O.chunk, n.z / O.chunk, null); } }
    let j = 0; const q = this.queue; for (let i = 0; i < q.length; i++) { const n = q[i]; if (n.dead) n.queued = false; else q[j++] = n; } q.length = j;
    this.queueDirty = true; this.allList = null; this.r.bump(); this.pump();
  }
  reset() {
    for (const l of this.leaving) { l.n.leave = null; if (l.own) for (const m of l.meshes) this.pass.deleteBuffer(m.buf); } this.leaving.clear(); this.epoch++; for (const n of this.nodes.values()) { n.dead = true; this.drop(n); } this.nodes.clear(); this.chunkEdits.clear(); this.changed.clear(); this.stale.clear(); this.seen = null; this.changedVer++; this.lightField = new LightField(this.O.chunk); this.reach = new Reach(this.O.chunk);
    for (const [k, v] of this.world.edits) { const c = this.world.unkey(k); this.indexEdit(c[0], c[1], c[2], v); }
    for (const n of this.queue) n.queued = false; this.queue.length = 0; this.inbox.length = 0; this.shown = []; this.vis = []; this.visTr = []; this.allList = null; this.lodDirty = true; this.last = [1e9, 1e9, 1e9]; this.tick = 0; this.r.bump();
  }
  // ---- culling
  /** is one of the ways down (or up) near this point? */
  mouthNear(x, z, r) {
    const C = this.world.terrain.caves; if (!C) return true; const c = C.entranceCell;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) { const e = C.entrance(i, j); if (e && (Math.hypot(e.x - x, e.z - z) < r || (!e.shaft && Math.hypot(e.ex - x, e.ez - z) < r))) return true; }
    return false;
  }
  /** two layers of world: from the ground, caves are drawn only close by and around entrances; from a cave, the ground above is not */
  otherLayer(m, p) {
    const b = m.box, U = this.under, d = Math.hypot(Math.max(b.min.x - p.x, 0, p.x - b.max.x), Math.max(b.min.z - p.z, 0, p.z - b.max.z)); if (d < 36) return false;
    if (U.deep) return !U.open && (m.sc > 1 || b.min.y >= 56 || d > 170);
    if (!m.cave) return false; if (d > 130) return true; if (m.mouth === undefined) m.mouth = this.mouthNear((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2, 52); return !m.mouth;
  }
  // exact per-direction backface culling: a direction's faces are skipped when the eye is behind all of their planes.
  // Contiguous visible directions are merged into one range (one draw). Transparent meshes are double sided (seen from
  // under water), so they only get frustum + occlusion culling.
  cullFaces(m, e) {
    const gr = m.gr, total = m.total, r = m.ranges;
    if (!total) return false;
    if (m.tr || !this.O.faceCull) { r.length = 2; r[0] = 0; r[1] = total; return true; }
    const ex = e.x - m.ox, ey = e.y, ez = e.z - m.oz; let n = 0;
    for (let k = 0; k < 6; k++) {
      const c = gr[k * 3 + 1]; if (!c) continue; const P = gr[k * 3 + 2], v = k < 2 ? ex : k < 4 ? ey : ez;
      if (!((k & 1) ? v < P : v > P)) continue; const st = gr[k * 3];
      if (n && r[n - 2] + r[n - 1] === st) r[n - 1] += c; else { r[n++] = st; r[n++] = c; }
    }
    r.length = n; return n > 0;
  }
  /** /freeze: keep LOD and culling at a copy of this camera (null = follow the real camera again) */
  freeze(cam) { if (cam) { this.frozen = cam.clone(); this.frozen.updateMatrixWorld(); } else this.frozen = null; this.lodDirty = true; this.r.bump(); }
  /** once per frame: uploads, LOD and job queue. eye = camera used for LOD and culling */
  update(eye) {
    if (this.frozen) eye = this.frozen;
    this.integrate();
    const p = eye.position, O = this.O, mv = Math.abs(p.x - this.last[0]) + Math.abs(p.y - this.last[1]) + Math.abs(p.z - this.last[2]);
    if (this.lodDirty || this.lodSoon && performance.now() - this.lodT > 100 || mv > O.chunk * .25 || (this.tick % 30 === 0 && this.queue.length)) this.lod(p);
    if (this.stale.size && performance.now() - this.staleT > 2500) { for (const n of this.stale) if (!n.dead) { if (n.busy) n.dirty = true; else this.enqueue(n); } this.stale.clear(); this.pumpSoon(); }
    if (O.occlusion && !this.under.deep) this.look(p);
    this.tick++; this.fading(); this.fieldView.update(O.showField | 0, p); { const has = !!this.world?.terrain?.fieldsAt; if (has && this.tintsFor !== this.atlas.version) { this.tintsFor = this.atlas.version; this.pass.setTintKinds(tintKinds(this.reg, this.atlas)); } this.tintView.update(has, p); }
  }
  /** right before rendering: choose visible meshes (opaque front to back, transparent back to front) */
  cull(eye) {
    if (this.frozen) eye = this.frozen;
    const O = this.O, ep = eye.position;
    this.fr.setFromProjectionMatrix(this.M.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
    this.vis.length = 0; this.visTr.length = 0; this.cand.length = 0; this.hidden = 0;
    const all = this.allList || (this.allList = [...this.shown.flatMap(n => n.meshes), ...[...this.leaving].flatMap(l => l.meshes)]);
    // frustum cull BEFORE occlusion so the occlusion worker never traces meshes behind the camera
    if (O.occlusion) this.reach.update(ep.x, ep.y, ep.z);
    for (let i = 0; i < all.length; i++) { const m = all[i]; if (O.frustum && !this.fr.intersectsBox(m.box)) continue; if (O.occlusion && m.sc === 1 && !this.reach.has(m.cx, m.sec, m.cz)) { this.hidden++; continue; } if (this.otherLayer(m, ep)) continue; this.cand.push(m); }
    const q = this.seen?.eye, occ = O.occlusion && !this.under.deep && q && Math.hypot(ep.x - q[0], ep.y - q[1], ep.z - q[2]) < 24;   // moving too fast for the worker: draw it all
    for (const m of this.cand) {
      if (occ && !m.cave && !this.sees(m.n) && m.box.distanceToPoint(ep) > 64) { this.hidden++; continue; }
      if (!this.cullFaces(m, ep)) continue;
      m.dist = m.box.distanceToPoint(ep); (m.tr ? this.visTr : this.vis).push(m);
    }
    this.vis.sort((a, b) => a.dist - b.dist);     // front to back: early depth rejection
    this.visTr.sort((a, b) => b.dist - a.dist);   // back to front: blending
  }
  /** draw the creatures (scene.children with userData.being, their size) that can be seen, as f does; the others stand in a place that no way leads to */
  onlySeen(scene, f) {
    const away = []; if (this.O.occlusion) for (const o of scene.children) { const r = o.userData.being, p = o.position; if (r && o.visible && this.reach.hides(p.x - r, p.y - r / 2, p.z - r, p.x + r, p.y + r * 1.5, p.z + r)) { o.visible = false; away.push(o); } }
    this.unseen = away.length; f(); for (const o of away) o.visible = true;
  }
  drawOpaque(cam) { this.pass.drawOpaque(this.vis, cam); }
  drawTransparent(cam) { this.pass.drawTransparent(this.visTr, cam); }
  /** is the full-detail mesh around (x,z) ready? (spawn waits for it) */
  readyAt(x, z) { const N = this.O.chunk, n = this.nodes.get(Math.floor(x / N) * N + ',' + Math.floor(z / N) * N + ',1,' + this.epoch); return !!(n && n.ready); }
  stats() { const lv = {}; for (const n of this.shown) lv[n.sc] = (lv[n.sc] || 0) + 1; return { lv, queue: this.queue.length, inbox: this.inbox.length, drawn: this.vis.length + this.visTr.length, calls: this.pass.calls, quads: this.pass.quads, total: this.shown.reduce((a, n) => a + n.meshes.length, 0), hidden: this.hidden, occMs: this.occMs, bytes: [...this.nodes.values()].reduce((a, n) => a + (n.bytes || 0), 0), probeBytes: [...this.nodes.values()].reduce((a, n) => a + (n.probeBytes || 0), 0), dynMs: this.dyn.ms, dynJobs: this.dyn.jobs }; }
}
