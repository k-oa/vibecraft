// Rotation (client): water wheels, shafts, cogs and gearboxes, in the world and on machines, drawn turning (one draw for each kind); spray where paddles hit the water.
// What turns together is worked out here as on the server (shared/world/rotors.js) and has one angle: so teeth stay in their gaps, whatever the speeds that are sent are rounded to.
import { THREE } from '../../client/lib/three.js';
import { cellKey, cellId, cellState } from '../../shared/world/coords.js';
import { rotorGeometry, rotorMaterial, BOXES, WHEEL_R, ROTOR_R } from '../../client/render/models/rotors.js';
import { key, kx, ky, kz, stateLayer } from '../physics/cells.js';
import { network } from '../../shared/world/rotors.js';
import { fromSpin } from './shared.js';

const rotorView = {
  name: 'rotorView', order: 61.5, deps: ['world', 'registry', 'atlas', 'renderer', 'lighting', 'cellStates', 'ecs', 'movement', 'splashes', 'sound', 'system:grids', 'system:outline'],
  create({ world, registry, atlas, renderer, lighting, cellStates, ecs, movement, splashes, sound, 'system:grids': grids, 'system:outline': outline }) {
    const MAX = { wheel: 128, shaft: 512, cog: 512, large_cog: 256, gearbox: 256, gear: 512, stub: 512 }, spin = cellStates.layer('spin'), kind = id => registry.def(id)?.rotor, drawn = id => MAX[kind(id)] ? kind(id) : null, list = new Map(), onGrids = new Map(), mesh = {};
    for (const n in MAX) {
      const m = mesh[n] = new THREE.InstancedMesh(rotorGeometry(n, atlas), rotorMaterial(atlas), MAX[n]); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX[n] * 3).fill(1), 3); m.count = 0; m.frustumCulled = false; m.userData.noTint = true; renderer.scene.add(m);
    }
    let dirty = true, regroup = true; const onCell = (x, y, z, v) => { const k = cellKey(x, y, z), t = drawn(cellId(v)); if (t) { const o = list.get(k); list.set(k, { x, y, z, t, kind: t, axis: cellState(v) % 3, state: cellState(v) % 12, a: o ? o.a : 0, w: o ? o.w : 0 }); dirty = regroup = true; } else if (list.delete(k)) dirty = regroup = true; };
    /** what turns together: [{list, th: the angle of its first, w: its speed}]; those that were turning go on where they are */
    function groups(all, at) { const out = [], done = new Set(); for (const o of all) { if (done.has(o)) continue; const g = network(o, at), was = g.list.find(q => q.w) || o; for (const q of g.list) done.add(q); out.push({ list: g.list, th: (was.a - was.f) / was.r, w: was.w / was.r }); } return out; }
    let nets = [];
    world.onEdit(onCell); for (const [k, v] of world.edits) { const c = world.unkey(k); onCell(c[0], c[1], c[2], v); }
    ecs.onRemove('grid', e => { if (onGrids.delete(e)) dirty = true; });
    // the model's axle is +y: how it lies for an axis state
    const LIE = [new THREE.Quaternion(), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1))];
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), LC = new THREE.Color(), L2 = new THREE.Color(), n = {}; let relight = 0;
    function draw(o, m, wx, wy, wz) {
      lighting.lightColor(wx, wy, wz, LC); lighting.lightColor(wx, wy + 1, wz, L2); if (L2.r + L2.g + L2.b > LC.r + LC.g + LC.b) LC.copy(L2);
      const one = (t, q) => { const s = mesh[t], i = n[t]; if (i >= MAX[t]) return; n[t]++; M.compose(P.set(o.x + .5, o.y + .5, o.z + .5), q, ONE); if (m) M.premultiply(m); s.setMatrixAt(i, M); s.setColorAt(i, LC); };
      if (o.t !== 'gearbox') return one(o.t, q.setFromAxisAngle(UP, o.a).premultiply(LIE[o.axis]));
      const B = BOXES[o.state]; one(o.t, B.q); for (const g of B.parts) one(g.kind, q.setFromAxisAngle(UP, g.s * o.a + g.f).premultiply(g.q));   // the box stands, its cogs and axles turn
    }
    const cam = renderer.cam.position;
    // the whole disc of a wheel or cog can be tapped with a slimeball (its solid part is only the axle)
    const O = new THREE.Vector3(), D = new THREE.Vector3(), THICK = { wheel: .42, cog: .25, large_cog: .25 };
    /** ray against the disc of rotor o, in its own lattice -> how far, or -1 */
    function disc(q, o, d) {
      const h = THICK[q.t]; if (!h) return -1; const A = q.axis === 0 ? 'y' : q.axis === 1 ? 'x' : 'z', [U, W] = ['x', 'y', 'z'].filter(v => v !== A), c = { x: q.x + .5, y: q.y + .5, z: q.z + .5 }, r = ROTOR_R[q.t] + .1;
      const a = o[A] - c[A], u = o[U] - c[U], w = o[W] - c[W]; let t0 = 0, t1 = Infinity;
      if (Math.abs(d[A]) < 1e-6) { if (Math.abs(a) > h) return -1; } else { const x = (-h - a) / d[A], y = (h - a) / d[A]; t0 = Math.max(t0, Math.min(x, y)); t1 = Math.min(t1, Math.max(x, y)); }
      const k = d[U] * d[U] + d[W] * d[W], b = u * d[U] + w * d[W], e = u * u + w * w - r * r; if (k < 1e-9) { if (e > 0) return -1; } else { const s = b * b - k * e; if (s < 0) return -1; const v = Math.sqrt(s); t0 = Math.max(t0, (-b - v) / k); t1 = Math.min(t1, (-b + v) / k); }
      return t0 <= t1 ? t0 : -1;
    }
    const faceTo = (q, d) => { const i = [1, 0, 2][q.axis]; return i * 2 + ((i === 0 ? d.x : i === 1 ? d.y : d.z) > 0 ? 1 : 0); };   // the end of its axle one looks at
    outline.addWide((o, d, max) => {
      let best = null, t = max;
      for (const q of list.values()) { if (Math.abs(q.x - o.x) + Math.abs(q.z - o.z) > 40) continue; const h = disc(q, o, d); if (h < 0 || h >= t) continue; t = h; const f = faceTo(q, d), n = [0, 0, 0]; n[f >> 1] = f & 1 ? -1 : 1; best = { x: q.x, y: q.y, z: q.z, face: f, t: h, id: world.id(q.x, q.y, q.z), px: o.x + d.x * h, py: o.y + d.y * h, pz: o.z + d.z * h, prev: [q.x + n[0], q.y + n[1], q.z + n[2]], sub: 0, c: [q.x, q.y, q.z] }; }
      for (const [e, v] of onGrids) { const g = grids.all.get(e); if (!g || !v.at.size) continue; O.copy(o).applyMatrix4(g.inv); D.copy(d).transformDirection(g.inv); for (const q of v.at.values()) { const h = disc(q, O, D), b = g.cells.get(q.k); if (h < 0 || h >= t || !b) continue; t = h; best = grids.hitAt(g, q.x, q.y, q.z, b, faceTo(q, D), h, O, D); } }
      return best;
    });
    /** the lowest paddles hit the water: drops, and a creak now and then */
    function wet(o, x, y, z, dt) {
      const sp = Math.abs(o.w); if (sp < .25 || o.t !== 'wheel' || Math.hypot(x - cam.x, y - cam.y, z - cam.z) > 36) return;
      if (Math.random() < dt * sp * 5) { const Y = Math.floor(y) - 1, h = movement.waterHeight(Math.floor(x), Y, Math.floor(z)); if (h) { const s = Y + h, along = o.axis === 1 ? [0, 1] : [1, 0], side = Math.random() < .5 ? 1 : -1, d = Math.sqrt(Math.max(0, WHEEL_R ** 2 - (y - s) ** 2)) * side; splashes.drops(2, { x: x + along[0] * d, y: s + .05, z: z + along[1] * d, vy: 1 + sp, size: .06, life: .7, surface: s }, { p: .3, v: .5, vy: .6 }); } }
      if ((o.creak = (o.creak ?? Math.random() * 2) - dt * sp) < 0) { o.creak = 1.57; sound.play('waterwheel', { x, y, z, vol: .35, pitch: .85 + Math.random() * .3, gap: 120 }); }
    }
    return {
      list, onGrids, get nets() { return nets; },
      update(dt) {
        let moving = false; const ease = Math.min(1, dt * 3);
        const turn = (g, spinOf) => {   // the fastest whose speed is still sent as it is says how fast all of them are
          let v = 0, r = 1; for (const o of g.list) { const s = fromSpin(spinOf(o)); if (Math.abs(s) > Math.abs(v) && (Math.abs(s) < 12.6 || !v)) { v = s; r = o.r; } } const to = v / r;
          g.w += (to - g.w) * ease; if (Math.abs(g.w) < .01 && !v) g.w = 0; if (g.w) { g.th = (g.th + g.w * dt) % 6433.98; moving = true; for (const o of g.list) { o.w = g.w * o.r; o.a = g.th * o.r + o.f; } } else for (const o of g.list) { o.w = 0; o.a = g.th * o.r + o.f; }
        };
        if (regroup) { regroup = false; nets = groups(list.values(), (n, d) => list.get(cellKey(n.x + d[0], n.y + d[1], n.z + d[2]))); }
        for (const g of nets) turn(g, o => spin.get(o.x, o.y, o.z)); for (const o of list.values()) wet(o, o.x + .5, o.y + .5, o.z + .5, dt);
        for (const [e, g] of grids.all) {
          let v = onGrids.get(e); if (!v || v.rev !== g.rev) {
            const old = v && v.shift === g.shift ? v.at : new Map(), at = new Map(); for (const [k, b] of g.cells || []) { const t = drawn(b.id); if (t) { const o = old.get(k); at.set(k, { k, x: kx(k), y: ky(k), z: kz(k), t, kind: t, axis: b.state % 3, state: b.state % 12, a: o ? o.a : 0, w: o ? o.w : 0 }); } }
            onGrids.set(e, v = { rev: g.rev, shift: g.shift, at, nets: groups(at.values(), (n, d) => { const x = n.x + d[0], y = n.y + d[1], z = n.z + d[2]; return x < 0 || y < 0 || z < 0 ? null : at.get(key(x, y, z)); }) }); dirty = true;
          }
          if (!v.at.size) continue; moving = true; const S = stateLayer(ecs.c.gridState.get(e), 'spin'), sent = new Map(); if (S) S.cells.forEach((k, i) => sent.set(k, S.parts[i])); for (const q of v.nets) turn(q, o => sent.get(o.k) || 0);
          for (const o of v.at.values()) { P.set(o.x + .5, o.y + .5, o.z + .5).applyMatrix4(g.m); wet(o, P.x, P.y, P.z, dt); }
        }
        if (!moving && !dirty && (!list.size || (relight += dt) < .5)) return; relight = 0; dirty = false; for (const t in mesh) n[t] = 0;
        for (const o of list.values()) draw(o, null, o.x + .5, o.y + .5, o.z + .5);
        for (const [e, v] of onGrids) { const g = grids.all.get(e); if (g && g.m) for (const o of v.at.values()) { P.set(o.x + .5, o.y + .5, o.z + .5).applyMatrix4(g.m); draw(o, g.m, P.x, P.y, P.z); } }
        for (const t in mesh) { mesh[t].count = n[t]; mesh[t].instanceMatrix.needsUpdate = mesh[t].instanceColor.needsUpdate = true; } renderer.bump();
      },
    };
  },
};
export default { systems: [rotorView] };
