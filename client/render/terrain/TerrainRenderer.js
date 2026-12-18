// Terrain renderer (Project 1's chunks.js + culling.js + occlusion.js): worker pool, LOD quadtree, mesh upload under a
// byte budget, frustum + occlusion + per-direction face culling. Each chunk mesh can have an opaque and a transparent part.
// World edits come from ClientWorld (server updates); a chunk is re-meshed when an edit touches it or its border.
import { THREE } from '../../lib/three.js';
import { createTerrainMaterials } from './TerrainMaterial.js';
import { cellKey, cellFromKey } from '../../../shared/world/coords.js';

const UPLOAD_BUDGET = 768 * 1024, EMPTY = [];
const MESHER_URL = new URL('../workers/mesher.worker.js', import.meta.url), OCC_URL = new URL('../workers/occlusion.worker.js', import.meta.url);

export class TerrainRenderer {
  constructor({ renderer, options, atlas, resources, seed, clientWorld }) {
    this.r = renderer; this.O = options.values; this.options = options; this.world = clientWorld;
    this.init = { type: 'init', blocks: resources.blocks, liquids: resources.liquids, worldgen: resources.worldgen, seed };
    this.mats = createTerrainMaterials(atlas.arrayTex);
    atlas.setAnisotropy(Math.min(4, renderer.R.capabilities.getMaxAnisotropy()));
    this.nodes = new Map(); this.chunkEdits = new Map(); this.queue = []; this.idle = []; this.pool = []; this.epoch = 0; this.workMs = 0;
    this.inbox = []; this.fresh = []; this.queueDirty = true; this.meshId = 0; this.allList = null;
    this.lodDirty = true; this.last = [1e9, 1e9, 1e9]; this.tick = 0;
    this.want = new Set(); this.shown = []; this.vis = []; this.cand = []; this.hidden = 0; this.primed = 0;
    this.group = new THREE.Group(); renderer.scene.add(this.group);
    this.IX16 = null; this.IX32 = null;
    this.fr = new THREE.Frustum(); this.M = new THREE.Matrix4();
    this.spawnWorkers();
    // occlusion worker: only when the eye moves or the candidate list changes
    this.occ = new Worker(OCC_URL, { type: 'module' }); this.occ.postMessage(this.init);
    this.occBusy = false; this.occMs = 0; this.occSig = ''; this.hiddenSet = new Set();
    this.occ.onmessage = ({ data }) => { this.occBusy = false; this.occMs = data.ms; this.hiddenSet.clear(); for (const id of data.hidden) this.hiddenSet.add(id); this.r.bump(); };
    clientWorld.onEdit((x, y, z, v) => this.edit(x, y, z, v));
    this.applyOptions();
  }
  applyOptions() {
    const O = this.O;
    this.mats.opaque.side = O.backface ? THREE.FrontSide : THREE.DoubleSide;
    this.mats.opaque.uniforms.k.value = this.mats.transparent.uniforms.k.value = O.smooth ? 1 : 0;
    this.lodDirty = true; this.r.bump();
  }
  spawnWorkers() {
    this.pool.forEach(w => w.terminate()); this.pool = [];
    for (let i = 0; i < this.O.workers; i++) {
      const w = new Worker(MESHER_URL, { type: 'module' }); w.postMessage(this.init);
      w.onmessage = e => { this.idle.push(w); this.workMs += e.data.ms; this.inbox.push(e.data); this.pump(); };
      w.onerror = e => { console.error('mesher worker', e.message); };
      this.pool.push(w);
    }
    this.idle = [...this.pool];
  }
  // ---- edits
  // per render chunk: Map<cellKey, packed cell> (constant time per edit, even during big automaton cascades)
  indexEdit(x, y, z, v) {
    const N = this.O.chunk, ck = Math.floor(x / N) + ',' + Math.floor(z / N); let m = this.chunkEdits.get(ck);
    if (!m) { m = new Map(); this.chunkEdits.set(ck, m); }
    m.set(cellKey(x, y, z), v);
  }
  collectEdits(x0, z0) {
    const N = this.O.chunk, out = [];
    if (!this.chunkEdits.size) return new Int32Array(0);
    for (let cz = Math.floor((z0 - 1) / N); cz <= Math.floor((z0 + N) / N); cz++) for (let cx = Math.floor((x0 - 1) / N); cx <= Math.floor((x0 + N) / N); cx++) {
      const m = this.chunkEdits.get(cx + ',' + cz); if (!m) continue;
      const c = [0, 0, 0];
      for (const [key, v] of m) { cellFromKey(key, c); if (c[0] >= x0 - 1 && c[0] <= x0 + N && c[2] >= z0 - 1 && c[2] <= z0 + N) out.push(c[0], c[1], c[2], v); }
    }
    return new Int32Array(out);
  }
  edit(x, y, z, v) {
    this.indexEdit(x, y, z, v);
    // the full-detail chunks whose mesh includes this cell (its own + a neighbour when it is on a border)
    const N = this.O.chunk, cx = Math.floor(x / N), cz = Math.floor(z / N);
    for (let a = Math.floor((x - 1) / N); a <= Math.floor((x + 1) / N); a++) for (let b = Math.floor((z - 1) / N); b <= Math.floor((z + 1) / N); b++) {
      const n = this.nodes.get(a * N + ',' + b * N + ',1,' + this.epoch); if (!n) continue;
      if (a !== cx && b !== cz) continue;   // diagonal neighbour: meshing never reads corner cells
      n.pri = -1e9; if (n.busy) n.dirty = true; else this.enqueue(n);
    }
    this.pumpSoon();
  }
  // many edits arrive together: start the jobs once per frame instead of after every cell
  pumpSoon() { if (!this.pumpPending) { this.pumpPending = true; queueMicrotask(() => { this.pumpPending = false; this.pump(); }); } }
  // ---- jobs
  enqueue(n) { if (!n.queued) { n.queued = true; this.queue.push(n); } this.queueDirty = true; }
  // queue sorted by descending priority value, taking the most urgent job is a pop()
  pump() {
    const q = this.queue; if (!this.idle.length || !q.length) return;
    if (this.queueDirty) { q.sort((a, b) => b.pri - a.pri); this.queueDirty = false; }
    while (this.idle.length && q.length) {
      const n = q.pop(); n.queued = false; if (n.dead) continue; n.dirty = false; n.busy = true;
      const edits = n.sc === 1 ? this.collectEdits(n.x, n.z) : new Int32Array(0);
      this.idle.pop().postMessage({ key: n.key, x0: n.x, z0: n.z, sc: n.sc, edits, N: this.O.chunk, merge: this.O.greedy }, [edits.buffer]);
    }
  }
  // every quad uses the same 6 indices, so all meshes share one static index buffer
  quadIndex(nq) {
    const make = (n, T) => { const a = new T(n * 6); for (let q = 0, v = 0; q < n; q++, v += 4) { const i = q * 6; a[i] = v; a[i + 1] = v + 1; a[i + 2] = v + 2; a[i + 3] = v; a[i + 4] = v + 2; a[i + 5] = v + 3; } return new THREE.BufferAttribute(a, 1); };
    if (nq <= 16384) return this.IX16 || (this.IX16 = make(16384, Uint16Array));
    if (!this.IX32 || this.IX32.count < nq * 6) this.IX32 = make(1 << Math.ceil(Math.log2(nq)), Uint32Array);
    return this.IX32;
  }
  // detach the shared index first: geometry.dispose() would otherwise delete its GPU buffer
  drop(n) { for (const m of n.meshes) { this.group.remove(m); m.geometry.index = null; m.geometry.dispose(); } if (n.meshes.length) this.r.bump(); n.meshes = []; }
  done({ key, out }) {
    const n = this.nodes.get(key); if (!n) return; n.busy = false; this.drop(n); n.bytes = 0;
    const freeArr = function () { this.array = null; };
    for (const d of out) {
      const g = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(d.p, 4), nq = d.p.length / 16, gr = d.gr;
      at.onUploadCallback = freeArr; g.setAttribute('pk', at); g.setIndex(this.quadIndex(nq)); n.bytes += d.p.byteLength;
      const m = new THREE.Mesh(g, d.tr ? this.mats.transparent : this.mats.opaque);
      m.position.set(n.x, 0, n.z); m.frustumCulled = false; m.visible = false; m.updateMatrix(); m.matrixAutoUpdate = false; m.updateMatrixWorld(true);
      const lo = new THREE.Vector3(d.bb[0], d.bb[1], d.bb[2]), hi = new THREE.Vector3(d.bb[3], d.bb[4], d.bb[5]);
      g.boundingBox = new THREE.Box3(lo, hi); g.boundingSphere = new THREE.Sphere(lo.clone().add(hi).multiplyScalar(.5), lo.distanceTo(hi) / 2);
      m.gr = gr; m.total = nq * 6; m.tr = d.tr; m.all = [{ start: 0, count: nq * 6, materialIndex: 0 }];
      const o = [0, 1, 2, 3, 4, 5].map(() => ({ start: 0, count: 0, materialIndex: 0 })); m.gsets = o.map((_, i) => o.slice(0, i + 1));
      m.material = [m.material]; g.groups = m.all;
      m.id2 = ++this.meshId; m.box = new THREE.Box3(lo.clone(), hi.clone()).translate(m.position);
      if (d.tr) m.renderOrder = 1;
      n.meshes.push(m); this.group.add(m); this.fresh.push(m);
    }
    this.allList = null; this.lodDirty = true; n.ready = true; this.r.bump(); if (n.dirty) this.enqueue(n);
  }
  integrate() { let bytes = 0, k = 0; const ib = this.inbox; while (k < ib.length && (k === 0 || bytes < UPLOAD_BUDGET)) { const d = ib[k++]; for (const o of d.out) bytes += o.p.byteLength; this.done(d); } if (k) ib.splice(0, k); }
  // ---- LOD quadtree: scale 1,2,4..64
  node(x, z, sc) { const key = x + ',' + z + ',' + sc + ',' + this.epoch; let n = this.nodes.get(key); if (!n) { n = { key, x, z, sc, meshes: [] }; this.nodes.set(key, n); this.enqueue(n); } return n; }
  visit(x, z, sc, p) {
    const O = this.O, size = O.chunk * sc, d = Math.hypot(Math.max(x - p.x, 0, p.x - x - size), Math.max(z - p.z, 0, p.z - z - size)); if (d > O.radius) return true;
    const n = this.node(x, z, sc); this.want.add(n); n.pri = d / sc - sc * .01;
    if (sc > 1 && d < O['d' + sc]) {
      const mark = this.shown.length, h = size / 2; let ok = true;
      for (const [a, b] of [[0, 0], [h, 0], [0, h], [h, h]]) ok = this.visit(x + a, z + b, sc / 2, p) && ok;
      if (ok) return true; if (n.ready) { this.shown.length = mark; this.shown.push(n); return true; } return false;
    }
    if (n.ready) this.shown.push(n); return !!n.ready;
  }
  lod(p) {
    const O = this.O; this.want = new Set(); this.shown = [];
    const sc = O.lod ? 64 : 1, T = O.chunk * sc, r = O.lod ? O.radius : Math.min(O.radius, 480);
    this.last = [p.x, p.y, p.z]; this.lodDirty = false;
    for (let x = Math.floor((p.x - r) / T); x <= (p.x + r) / T; x++) for (let z = Math.floor((p.z - r) / T); z <= (p.z + r) / T; z++) this.visit(x * T, z * T, sc, p);
    for (const [k, n] of this.nodes) if (!this.want.has(n)) { n.dead = true; this.drop(n); this.nodes.delete(k); }
    let j = 0; const q = this.queue; for (let i = 0; i < q.length; i++) { const n = q[i]; if (n.dead) n.queued = false; else q[j++] = n; } q.length = j;
    this.queueDirty = true; this.allList = null; this.r.bump(); this.pump();
  }
  reset() {
    this.epoch++; for (const n of this.nodes.values()) { n.dead = true; this.drop(n); } this.nodes.clear(); this.chunkEdits.clear();
    for (const [k, v] of this.world.edits) { const c = this.world.unkey(k); this.indexEdit(c[0], c[1], c[2], v); }
    for (const n of this.queue) n.queued = false; this.queue.length = 0; this.inbox.length = 0; this.fresh.length = 0; this.shown = []; this.vis = []; this.allList = null; this.lodDirty = true; this.last = [1e9, 1e9, 1e9]; this.tick = 0; this.r.bump();
  }
  // ---- culling
  // exact per-direction backface culling: a group of faces is skipped when the eye is behind all of its planes.
  // Transparent meshes are double sided (seen from under water), so they only get frustum + occlusion culling.
  cullFaces(m, e) {
    const g = m.geometry, gr = m.gr, total = m.total;
    if (!total) return false;
    if (m.tr || !this.O.faceCull || total < 3000) { g.groups = m.all; return true; }
    const ex = e.x - m.position.x, ey = e.y, ez = e.z - m.position.z, gs = m.gsets[5]; let vis = 0, nr = 0;
    for (let k = 0; k < 6; k++) {
      const c = gr[k * 3 + 1]; if (!c) continue; const P = gr[k * 3 + 2], v = k < 2 ? ex : k < 4 ? ey : ez;
      if (!((k & 1) ? v < P : v > P)) continue; vis += c; const st = gr[k * 3];
      if (nr && gs[nr - 1].start + gs[nr - 1].count === st) gs[nr - 1].count += c; else { const o = gs[nr++]; o.start = st; o.count = c; }
    }
    if (!vis) return false;
    if (vis > total * .85) { g.groups = m.all; return true; }
    g.groups = m.gsets[nr - 1]; return true;
  }
  occlude(cand, p) {
    const len = cand.length, sig = (p.x >> 2) * 73856093 ^ (p.y >> 2) * 19349663 ^ (p.z >> 2) * 83492791 ^ len * 31 ^ (len ? cand[len - 1].id2 : 0);
    if (this.occBusy || sig === this.occSig) return;
    this.occSig = sig; this.occBusy = true;
    const out = new Float32Array(len * 7);
    for (let i = 0; i < len; i++) { const m = cand[i], b = i * 7, mn = m.box.min, mx = m.box.max; out[b] = m.id2; out[b + 1] = mn.x; out[b + 2] = mn.y; out[b + 3] = mn.z; out[b + 4] = mx.x; out[b + 5] = mx.y; out[b + 6] = mx.z; }
    this.occ.postMessage({ eye: [p.x, p.y, p.z], boxes: out, count: len }, [out.buffer]);
  }
  /** /freeze: keep LOD and culling at a copy of this camera (null = follow the real camera again) */
  freeze(cam) { if (cam) { this.frozen = cam.clone(); this.frozen.updateMatrixWorld(); } else this.frozen = null; this.lodDirty = true; this.r.bump(); }
  /** once per frame: uploads, LOD and job queue. eye = camera used for LOD and culling */
  update(eye) {
    if (this.frozen) eye = this.frozen;
    this.integrate();
    const p = eye.position, O = this.O, mv = Math.abs(p.x - this.last[0]) + Math.abs(p.y - this.last[1]) + Math.abs(p.z - this.last[2]);
    if (this.lodDirty || mv > O.chunk * .25 || (this.tick % 30 === 0 && this.queue.length)) this.lod(p);
    this.tick++;
  }
  /** right before rendering: choose visible meshes */
  cull(eye) {
    if (this.frozen) eye = this.frozen;
    const O = this.O, ep = eye.position;
    this.fr.setFromProjectionMatrix(this.M.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
    for (const m of this.vis) m.visible = false; this.vis.length = 0; this.cand.length = 0; this.hidden = 0; this.primed = 0;
    const all = this.allList || (this.allList = this.shown.flatMap(n => n.meshes));
    // frustum cull BEFORE occlusion so the occlusion worker never traces meshes behind the camera
    for (let i = 0; i < all.length; i++) { const m = all[i]; if (O.frustum && !this.fr.intersectsBox(m.box)) continue; this.cand.push(m); }
    if (O.occlusion) this.occlude(this.cand, ep);
    for (const m of this.cand) { if (O.occlusion && this.hiddenSet.has(m.id2)) { this.hidden++; continue; } if (!this.cullFaces(m, ep)) continue; m.visible = true; this.vis.push(m); }
    // meshes created this frame but not drawn: render them with no draw ranges, which makes three.js upload their vertex
    // buffer now (inside the upload budget) instead of all at once when the camera turns towards them
    for (const m of this.fresh) if (!m.visible && m.parent) { m.geometry.groups = EMPTY; m.visible = true; this.vis.push(m); this.primed++; }
    this.fresh.length = 0;
  }
  /** is the full-detail mesh around (x,z) ready? (spawn waits for it) */
  readyAt(x, z) { const N = this.O.chunk, n = this.nodes.get(Math.floor(x / N) * N + ',' + Math.floor(z / N) * N + ',1,' + this.epoch); return !!(n && n.ready); }
  stats() { const lv = {}; for (const n of this.shown) lv[n.sc] = (lv[n.sc] || 0) + 1; return { lv, queue: this.queue.length, inbox: this.inbox.length, drawn: this.vis.length - this.primed, total: this.shown.reduce((a, n) => a + n.meshes.length, 0), hidden: this.hidden, occMs: this.occMs, bytes: [...this.nodes.values()].reduce((a, n) => a + (n.bytes || 0), 0) }; }
}
