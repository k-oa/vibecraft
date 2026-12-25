// Pictures and numbers of the far land, for tools/dev/lod.mjs (loaded by it, never by the game). The camera stands somewhere, everything is drawn at one level of detail (or as
// a preset has it), and what comes out is the picture, how far away every pixel is, and what it cost.
import { THREE } from '../lib/three.js';
const sleep = ms => new Promise(f => setTimeout(f, ms));

export function install(k) {
  const g = n => k.get(n), tr = g('terrainRenderer'), O = g('options'), ren = g('renderer'), T = g('terrain'), real = { lod: O.lodDistance.bind(O), visit: tr.visit.bind(tr) }; let wedge = null;
  const cam = ren.cam.clone(false);
  // only the land in front of the camera is built: a picture needs no more, and full detail for a mile takes long enough
  const beside = (x, z, s) => { if (!wedge) return false; for (const [nx, nz] of wedge.n) { let out = true; for (const [a, b] of [[0, 0], [s, 0], [0, s], [s, s]]) if ((x + a - wedge.x) * nx + (z + b - wedge.z) * nz > -60) { out = false; break; } if (out) return true; } return false; };
  const visit0 = Object.getPrototypeOf(tr).visit; tr.visit = function (x, z, sc, p) { return beside(x, z, this.O.chunk * sc) ? true : visit0.call(this, x, z, sc, p); };
  const B = {
    /** eye and what it looks at; size of the picture in CSS pixels and how many real ones each has */
    aim(eye, at, w = 900, h = 410, res = 1.5) {
      ren.R.setPixelRatio(res); ren.R.setSize(w, h); cam.fov = 70; cam.aspect = w / h; cam.near = .15; cam.far = 9000; cam.updateProjectionMatrix(); cam.position.set(...eye); cam.up.set(0, 1, 0); cam.lookAt(...at); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      const yaw = Math.atan2(at[0] - eye[0], at[2] - eye[2]), half = Math.atan(Math.tan(35 * Math.PI / 180) * w / h) + .03; wedge = { x: eye[0], z: eye[2], n: [[yaw + half, 1], [yaw - half, -1]].map(([a, s]) => [-Math.cos(a) * s, Math.sin(a) * s]) };
    },
    all() { wedge = null; },
    /** build what is wanted and wait for it. level: everything at this one scale; dist: {2: m, 4: m...} the usual rings; neither: as the options say. Returns how long the workers worked (ms) */
    async build({ level = 0, dist = null, radius = 1600, fresh = false } = {}) {
      O.values.radius = radius; O.lodDistance = level ? sc => sc > level ? 1e9 : 0 : dist ? sc => dist[sc] : real.lod; if (fresh) tr.reset(); tr.lodDirty = true; tr.workMs = 0; const t0 = performance.now(); let still = 0;
      while (still < 4) { tr.update(cam); if (tr.occBusy || tr.queue.length || tr.inbox.length || tr.idle.length < tr.pool.length || tr.lodDirty || tr.lodSoon) still = 0; else still++; await sleep(still ? 30 : 12); }
      tr.lodDirty = true; tr.update(cam); tr.settle(); return { work: tr.workMs, wall: performance.now() - t0 };
    },
    draw(depth) {
      const R = ren.R, gl = R.getContext(), P = tr.pass, sky = g('sky'); tr.cull(cam);
      if (depth) { const aa = O.values.antialias; P.debugView = 4; R.setRenderTarget(null); R.setClearColor(0, 1); R.clear(); P.drawOpaque(tr.vis, cam); P.drawTransparent(tr.visTr, cam); P.debugView = 0; O.values.antialias = aa; return; }
      R.setRenderTarget(null); ren.frame.begin(); R.clear(); P.drawOpaque(tr.vis, cam); R.autoClear = false; const hid = ren.scene.children.filter(o => o.visible && !o.isLight && !B.keep(o)); for (const o of hid) o.visible = false; R.render(ren.scene, cam); for (const o of hid) o.visible = true; P.drawTransparent(tr.visTr, cam); R.autoClear = true; ren.frame.end(); gl.finish();
    },
    /** the picture and the distance of every pixel, for differs() */
    pixels() {
      const R = ren.R, gl = R.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, read = () => { const a = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; }; B.draw(false); const c = read(); B.draw(true); const q = read(), d = new Float32Array(w * h);
      for (let i = 0; i < d.length; i++) d[i] = q[i * 4 + 2] < 8 ? 1e9 : (q[i * 4] * 256 + q[i * 4 + 1]) / 16; const lin = Float32Array.from({ length: 256 }, (_, v) => v <= 10 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4), L = new Float32Array(w * h * 3), K = [.263, .213, .112, .043]; let a = new Float32Array(w * h * 3); for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) a[i * 3 + k] = c[i * 4 + k] / 255;
      for (const [sx, sy] of [[1, 0], [0, 1]]) { const o = new Float32Array(a.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) { let s = 0; for (let j = -3; j <= 3; j++) { const X = Math.min(w - 1, Math.max(0, x + j * sx)), Y = Math.min(h - 1, Math.max(0, y + j * sy)); s += a[(X + Y * w) * 3 + k] * K[Math.abs(j)]; } o[(x + y * w) * 3 + k] = s / .999; } a = o; }
      const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; for (let i = 0; i < w * h; i++) { const [r, g, b] = [0, 1, 2].map(k => lin[Math.min(255, Math.round(a[i * 3 + k] * 255))]), X = f((.4124 * r + .3576 * g + .1805 * b) / .9505), Y = f(.2126 * r + .7152 * g + .0722 * b), Z = f((.0193 * r + .1192 * g + .9505 * b) / 1.089); L[i * 3] = 116 * Y - 16; L[i * 3 + 1] = 500 * (X - Y); L[i * 3 + 2] = 200 * (Y - Z); }
      return { d, L };
    },
    /** share of the land's pixels (32 .. far blocks away) whose colour is visibly another */
    differs(a, b, far) { let n = 0, off = 0; for (let i = 0; i < a.d.length; i++) { const D = a.d[i] < far ? a.d[i] : b.d[i]; if (D < 32 || D >= far) continue; n++; const j = i * 3; if (Math.hypot(a.L[j] - b.L[j], a.L[j + 1] - b.L[j + 1], a.L[j + 2] - b.L[j + 2]) > 6) off++; } return off / Math.max(1, n); },
    /** quads drawn, and how many of them belong to meshes of which at least one pixel is to be seen: what is left for a perfect culling */
    headroom() {
      const R = ren.R, gl = R.getContext(), P = tr.pass, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4), Q = m => m.ranges.reduce((a, v, i) => a + (i & 1 ? v : 0), 0); tr.cull(cam); P.debugView = 8; R.setRenderTarget(null); R.setClearColor(0, 1); R.clear(); P.drawOpaque(tr.vis, cam); P.debugView = 0; gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const ids = new Set(); for (let i = 0; i < px.length; i += 4) if (px[i + 2] === 255) ids.add(px[i] * 256 + px[i + 1]); let all = 0, seen = 0; for (const m of tr.vis) { const q = Q(m); all += q; if (ids.has(m.id2 & 65535)) seen += q; } return { all, seen, meshes: tr.vis.length, used: ids.size };
    },
    keep: o => !o.userData.being && o.type !== 'Sprite',   // no people and animals: they would stand elsewhere in the next picture
    shot(depth = false) { B.draw(depth); return ren.R.domElement.toDataURL('image/png'); },
    /** what the picture costs now, culling included: quads and calls drawn, quads and bytes kept, how many nodes of which scale */
    async cost({ occlusion = true } = {}) {
      O.values.occlusion = occlusion; if (occlusion) { if (tr.look) { tr.seen = null; do { tr.look(cam.position); await sleep(20); } while (tr.occBusy || !tr.seen || tr.seen.far < O.values.radius); } else for (let i = 0; i < 3; i++) { tr.occSig = ''; tr.cull(cam); while (tr.occBusy) await sleep(5); } } tr.cull(cam); B.draw(false); const s = tr.stats(), P = tr.pass, by = {}, all = {}; const Q = m => m.ranges.reduce((a, v, i) => a + (i & 1 ? v : 0), 0);
      for (const m of [...tr.vis, ...tr.visTr]) by[m.sc] = (by[m.sc] || 0) + Q(m); for (const n of tr.shown) for (const m of n.meshes) all[m.sc] = (all[m.sc] || 0) + m.total;
      return { quads: P.quads, calls: P.calls, nodes: s.lv, bytes: s.bytes, hidden: tr.hidden, by, all, occMs: tr.occMs, waiting: tr.queue.length };
    },
    /** median time to draw one picture, all of it, waiting for the graphics card (a processor playing one, here) */
    time(n = 5) { const gl = ren.R.getContext(), px = new Uint8Array(4), a = []; for (let i = 0; i < n; i++) { const t = performance.now(); B.draw(false); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t); } return a.sort((x, y) => x - y)[n >> 1]; },
    /** the same for the whole frame as the game draws it (sky, glare, decals, creatures, first-person arms) */
    frame(n = 7) { const c = ren.cam, gl = ren.R.getContext(), px = new Uint8Array(4), a = [], rs = g('system:render'); c.position.copy(cam.position); c.quaternion.copy(cam.quaternion); c.aspect = cam.aspect; c.fov = cam.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); for (let i = 0; i < n; i++) { ren.bump(); const t = performance.now(); rs.update(0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t); } const pic = (ren.bump(), rs.update(0), ren.R.domElement.toDataURL('image/png')); return { ms: a.sort((x, y) => x - y)[n >> 1], best: a[0], pic, calls: ren.R.info.render.calls, tris: ren.R.info.render.triangles }; },
    ground(x, z) { x = Math.floor(x); z = Math.floor(z); return Math.max(T.height(x, z), T.waterAt?.(x, z) || 0, T.canopyTop(x, z)); },
    /** the direction (of 16) with the most dry land in view up to r blocks */
    outlook(x, z, r = 1200) { let best = 0, most = -1; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; let n = 0; for (let d = 60; d < r; d += 60) for (const o of [-.5, -.25, 0, .25, .5]) { const X = Math.floor(x + Math.sin(a + o) * d), Z = Math.floor(z + Math.cos(a + o) * d); if (!(T.waterAt?.(X, Z) > T.height(X, Z))) n++; } if (n > most) { most = n; best = a; } } return best; },
    scene: () => ren.scene.children.map(o => [o.type, o.name, o.renderOrder, o.visible, o.userData && Object.keys(o.userData).join()].join(' | ')),
    cam, tr, O, T, g,
  };
  return globalThis.lodBench = B;
}
