// The debug view of the senses (client): draws what the server says creatures see, hear and think (messages senses_view, module.js). Commands /eyes /ears /mind, and the Debug menu (vanilla/debug/client/commands.js).
//   eyes   a fan at eye height, as far as it sees by day, cut off where a wall is; a line to everybody it looks for: green = seen, yellow = a part, red = a wall is in the way (it ends there), grey = not
//          seen for another reason, which stands beside it
//   ears   on the ground, how far off it hears a person walk (small circle) and run (large one). A noise is a ring that grows to where it can be heard in the open; a line to whoever heard it
//   mind   over the head: state, what it does, why, and how sure it is that somebody is there. A cross on the ground: where it thinks he is
import { THREE } from '../../client/lib/three.js';
const RAYS = 28, COL = { sees: 0x5dff7a, 'sees a part': 0xffe34d, touches: 0x5dff7a, wall: 0xff4b4b, no: 0x9aa4b2 }, STEP = 7;

const view = {
  name: 'sensesView', order: 89.2, deps: ['ecs', 'net', 'renderer', 'physics', 'replica', 'registry'],
  create({ ecs, net, renderer, physics, replica, registry }) {
    const c = ecs.c, scene = renderer.scene, cones = [], tags = [], rings = []; let on = 0, list = [], age = 0;
    const hides = id => { const d = registry.def(id); return !!d && d.collision !== false && registry.lightOpacity[id] > 0; };   // the same as on the server: glass and plants do not hide anybody
    // ---- all lines are one mesh, rebuilt every frame
    const MAX = 6000, pos = new Float32Array(MAX * 6), col = new Float32Array(MAX * 6), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: .95 })); lines.renderOrder = 60; lines.frustumCulled = false; lines.visible = false; lines.userData.noTint = true; scene.add(lines); let n = 0; const K = new THREE.Color();
    const line = (x, y, z, X, Y, Z, hex, k = 1) => { if (n >= MAX) return; K.setHex(hex).multiplyScalar(k); pos.set([x, y, z, X, Y, Z], n * 6); col.set([K.r, K.g, K.b, K.r, K.g, K.b], n * 6); n++; };
    const circle = (x, y, z, r, hex, k = 1) => { const N = Math.max(16, Math.min(64, Math.round(r * 5))); for (let i = 0; i < N; i++) { const a = i / N * 6.2832, b = (i + 1) / N * 6.2832; line(x + Math.sin(a) * r, y, z + Math.cos(a) * r, x + Math.sin(b) * r, y, z + Math.cos(b) * r, hex, k); } };
    // ---- the fan of the eyes
    function fan(i) { let f = cones[i]; if (f) return f; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RAYS + 2) * 3), 3)); const ix = []; for (let k = 0; k < RAYS; k++) ix.push(0, k + 1, k + 2); g.setIndex(ix); f = cones[i] = { m: new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffe34d, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false })), e: 0, t: 0, d: new Float32Array(RAYS + 1) }; f.m.renderOrder = 59; f.m.frustumCulled = false; f.m.userData.noTint = true; scene.add(f.m); return f; }
    function eyes(E, r, yaw, i, dt) {
      const f = fan(i), far = E.eye.far, half = E.eye.wide / 2 * Math.PI / 180, y = r.y + E.eye.y, P = f.m.geometry.attributes.position; if (f.e !== E.id) { f.e = E.id; f.t = 0; } if ((f.t -= dt) <= 0) f.t = .1 + i * .01;
      const fresh = f.t >= .1; f.m.visible = far > 0; if (far <= 0) return; P.setXYZ(0, r.x, y, r.z); f.m.material.color.setHex(E.know?.n >= 1 ? 0xff4b4b : E.know?.n >= .3 ? 0xffa53d : 0xffe34d);
      for (let k = 0; k <= RAYS; k++) { const a = yaw - half + k / RAYS * half * 2, dx = Math.sin(a), dz = Math.cos(a); if (fresh || !f.d[k]) { const h = physics.raycast(r.x, y, r.z, dx, 0, dz, far, hides); f.d[k] = h ? h.t : far; } P.setXYZ(k + 1, r.x + dx * f.d[k], y, r.z + dz * f.d[k]); if (k) line(P.getX(k), y, P.getZ(k), P.getX(k + 1), y, P.getZ(k + 1), 0xffe34d, .8); if (!k || k === RAYS) line(r.x, y, r.z, P.getX(k + 1), y, P.getZ(k + 1), 0xffe34d, .8); }
      P.needsUpdate = true;
      for (const [got, x, Y, z, wall] of E.looks || []) { const hex = wall ? COL.wall : COL[got] ?? COL.no; line(r.x, y, r.z, x, Y, z, hex); if (wall) for (const [a, b] of [[.15, .15], [.15, -.15]]) { line(x - a, Y - b, z, x + a, Y + b, z, hex); line(x, Y - b, z - a, x, Y + b, z + a, hex); } }
    }
    // ---- the words over the heads
    function tag(i) { let t = tags[i]; if (t) return t; const cv = document.createElement('canvas'); cv.width = 360; cv.height = 150; const tex = new THREE.CanvasTexture(cv); tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })); s.center.set(.5, 0); s.renderOrder = 61; s.userData.noTint = true; scene.add(s); return tags[i] = { s, cv, g: cv.getContext('2d'), tex, was: '' }; }
    function words(t, rows, bar) {
      const key = rows.map(r => r.join()).join('|') + bar; if (key === t.was) return; t.was = key; const g = t.g, W = t.cv.width, H = t.cv.height, high = rows.reduce((h, r) => h + r[1] + 9, 0) + (bar === null ? 0 : 14); g.clearRect(0, 0, W, H); let w = 60; for (const [text, size, , bold] of rows) { g.font = `${bold ? 700 : 500} ${size}px sans-serif`; w = Math.max(w, g.measureText(text).width); }
      w = Math.min(W, w + 24); let y = H - high - 8; g.fillStyle = 'rgba(18,20,28,.8)'; g.fillRect((W - w) / 2, y, w, high + 8); g.textAlign = 'center'; g.textBaseline = 'top'; y += 7; for (const [text, size, color, bold] of rows) { g.font = `${bold ? 700 : 500} ${size}px sans-serif`; g.fillStyle = color; g.fillText(text, W / 2, y, W - 16); y += size + 9; }
      if (bar !== null) { g.fillStyle = '#3a3f4d'; g.fillRect((W - w) / 2 + 10, y, w - 20, 7); g.fillStyle = bar >= 1 ? '#ff4b4b' : bar >= .3 ? '#ffa53d' : '#ffe34d'; g.fillRect((W - w) / 2 + 10, y, (w - 20) * Math.min(1, bar), 7); } t.tex.needsUpdate = true;
    }
    function mind(E, r, i, cam) {
      const t = tag(i), k = E.know, rows = []; if (on & 4) { rows.push([(E.state || '?').toUpperCase(), 27, '#ffffff', true]); if (E.doing) rows.push([E.doing, 21, '#cfd6e4']); if (E.why) rows.push([E.why, 19, '#9fb0c8']); if (k) rows.push([`${k.why}${k.ago > .5 ? `, ${k.ago.toFixed(0)} s ago` : ''}`, 19, k.n >= .3 ? '#ffc37a' : '#ffe98a']); }
      else { const L = (E.looks || []).find(q => q[0]); if (!L) { t.s.visible = false; return; } rows.push([L[0], 21, L[4] ? '#ff9a9a' : L[0].startsWith('sees') || L[0] === 'touches' ? '#8dffa2' : '#cfd6e4']); }
      words(t, rows, k ? Math.round(k.n * 50) / 50 : null); const d = Math.hypot(cam.position.x - r.x, cam.position.y - r.y, cam.position.z - r.z), s = Math.max(1.1, Math.min(5, d * .2)); t.s.visible = true; t.s.scale.set(2.4 * s, 1 * s, 1); t.s.position.set(r.x, r.y + E.h + .75, r.z);
      if (k && k.n >= .3 && on & 4) { const [x, y, z] = k.at; for (const [a, b] of [[.35, .35], [.35, -.35]]) line(x - a, y + .08, z - b, x + a, y + .08, z + b, 0xffa53d); }
    }
    net.on('senses_view', m => { on = m.on; list = m.list || []; age = 0; for (const [what, x, y, z, r, ears] of m.noises || []) if (rings.length < 60) rings.push({ what, x, y, z, r, ears, t: 0 }); if (!on) rings.length = 0; });
    return {
      get on() { return on; },
      update(dt) {
        n = 0; let f = 0, w = 0; if (!on && !lines.visible) return; if (on && (age += dt) > 2) list = [];
        if (on) for (const E of list) {
          const e = replica.toLocal.get(E.id), r = e !== undefined && c.rpos.get(e), cr = r && c.critter.get(e); if (!cr) continue;
          if (on & 1 && E.eye && f < 24) eyes(E, r, cr.yaw, f++, dt); if (on & 2 && E.ear) { circle(r.x, r.y + .06, r.z, E.ear[0], 0x4fd8ff); circle(r.x, r.y + .06, r.z, E.ear[1], 0x4fd8ff, .55); } if ((on & 4 || on & 1 && E.eye) && w < 40) mind(E, r, w++, renderer.cam);
        }
        for (let i = rings.length; i--;) { const q = rings[i], u = (q.t += dt) / .8; if (u > 1.3) { rings.splice(i, 1); continue; } const k = 1 - Math.max(0, u - 1); circle(q.x, q.y, q.z, Math.max(.2, Math.min(1, u) * q.r), 0xff8ae2, k); for (const [id, yes] of q.ears) { const e = replica.toLocal.get(id), r = e !== undefined && c.rpos.get(e); if (r) for (let i = 0; i < STEP; i++) { const a = i / STEP, b = (i + .55) / STEP, y = r.y + 1.1; line(q.x + (r.x - q.x) * a, q.y + (y - q.y) * a, q.z + (r.z - q.z) * a, q.x + (r.x - q.x) * b, q.y + (y - q.y) * b, q.z + (r.z - q.z) * b, yes ? 0xff8ae2 : 0x9aa4b2, k); } } }
        for (let i = f; i < cones.length; i++) cones[i].m.visible = false; for (let i = w; i < tags.length; i++) tags[i].s.visible = false;
        lines.visible = n > 0; geo.setDrawRange(0, n * 2); geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true; if (on || n) renderer.bump();
      },
    };
  },
};
export default { systems: [view] };
