// Rotation (client): water wheels and shafts, in the world and on machines, drawn turning (one draw for all wheels, one for all shafts); spray where paddles hit the water.
import { THREE } from '../../client/lib/three.js';
import { cellKey, cellId, cellState } from '../../shared/world/coords.js';
import { shaftGeometry, wheelGeometry, WHEEL_R } from '../../client/render/models/rotors.js';
import { kx, ky, kz, stateLayer } from '../physics/cells.js';
import { fromSpin } from './shared.js';

const rotorView = {
  name: 'rotorView', order: 61.5, deps: ['world', 'registry', 'renderer', 'lighting', 'cellStates', 'ecs', 'movement', 'splashes', 'sound', 'system:grids'],
  create({ world, registry, renderer, lighting, cellStates, ecs, movement, splashes, sound, 'system:grids': grids }) {
    const MAX = { wheel: 128, shaft: 512 }, spin = cellStates.layer('spin'), kind = id => registry.def(id)?.rotor, drawn = id => MAX[kind(id)] ? kind(id) : null, list = new Map(), onGrids = new Map(), mesh = {};
    for (const [n, geo] of [['wheel', wheelGeometry()], ['shaft', shaftGeometry()]]) {
      const m = mesh[n] = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }), MAX[n]); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX[n] * 3).fill(1), 3); m.count = 0; m.frustumCulled = false; m.userData.noTint = true; renderer.scene.add(m);
    }
    let dirty = true; const onCell = (x, y, z, v) => { const k = cellKey(x, y, z), t = drawn(cellId(v)); if (t) { const o = list.get(k); list.set(k, { x, y, z, t, ax: cellState(v) % 3, a: o ? o.a : 0, w: o ? o.w : 0 }); dirty = true; } else if (list.delete(k)) dirty = true; };
    world.onEdit(onCell); for (const [k, v] of world.edits) { const c = world.unkey(k); onCell(c[0], c[1], c[2], v); }
    ecs.onRemove('grid', e => { if (onGrids.delete(e)) dirty = true; });
    // the model's axle is +y: how it lies for an axis state
    const LIE = [new THREE.Quaternion(), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1))];
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), LC = new THREE.Color(), L2 = new THREE.Color(), n = {}; let relight = 0;
    function draw(o, m, wx, wy, wz) {
      const s = mesh[o.t], i = n[o.t]++; if (i >= MAX[o.t]) { n[o.t]--; return; } q.setFromAxisAngle(UP, o.a).premultiply(LIE[o.ax]); M.compose(P.set(o.x + .5, o.y + .5, o.z + .5), q, ONE); if (m) M.premultiply(m); s.setMatrixAt(i, M);
      lighting.lightColor(wx, wy, wz, LC); lighting.lightColor(wx, wy + 1, wz, L2); if (L2.r + L2.g + L2.b > LC.r + LC.g + LC.b) LC.copy(L2); s.setColorAt(i, LC);
    }
    const cam = renderer.cam.position;
    /** the lowest paddles hit the water: drops, and a creak now and then */
    function wet(o, x, y, z, dt) {
      const sp = Math.abs(o.w); if (sp < .25 || o.t !== 'wheel' || Math.hypot(x - cam.x, y - cam.y, z - cam.z) > 36) return;
      if (Math.random() < dt * sp * 5) { const Y = Math.floor(y) - 1, h = movement.waterHeight(Math.floor(x), Y, Math.floor(z)); if (h) { const s = Y + h, along = o.ax === 1 ? [0, 1] : [1, 0], side = Math.random() < .5 ? 1 : -1, d = Math.sqrt(Math.max(0, WHEEL_R ** 2 - (y - s) ** 2)) * side; splashes.drops(2, { x: x + along[0] * d, y: s + .05, z: z + along[1] * d, vy: 1 + sp, size: .06, life: .7, surface: s }, { p: .3, v: .5, vy: .6 }); } }
      if ((o.creak = (o.creak ?? Math.random() * 2) - dt * sp) < 0) { o.creak = 1.57; sound.play('waterwheel', { x, y, z, vol: .35, pitch: .85 + Math.random() * .3, gap: 120 }); }
    }
    return {
      list, onGrids,
      update(dt) {
        let moving = false; const ease = Math.min(1, dt * 3), turn = (o, v) => { o.w += (fromSpin(v) - o.w) * ease; if (Math.abs(o.w) < .01 && !v) o.w = 0; if (o.w) { o.a = (o.a + o.w * dt) % 6.283185; moving = true; } };
        for (const [k, o] of list) { turn(o, spin.get(o.x, o.y, o.z)); wet(o, o.x + .5, o.y + .5, o.z + .5, dt); }
        for (const [e, g] of grids.all) {
          let v = onGrids.get(e); if (!v || v.rev !== g.rev) { const old = v && v.shift === g.shift ? v.at : new Map(), at = new Map(); for (const [k, b] of g.cells || []) { const t = drawn(b.id); if (t) { const o = old.get(k); at.set(k, { x: kx(k), y: ky(k), z: kz(k), t, ax: b.state % 3, a: o ? o.a : 0, w: o ? o.w : 0 }); } } onGrids.set(e, v = { rev: g.rev, shift: g.shift, at }); dirty = true; }
          if (!v.at.size) continue; moving = true; const S = stateLayer(ecs.c.gridState.get(e), 'spin'); for (const [k, o] of v.at) { const i = S ? S.cells.indexOf(k) : -1; turn(o, i < 0 ? 0 : S.parts[i]); P.set(o.x + .5, o.y + .5, o.z + .5).applyMatrix4(g.m); wet(o, P.x, P.y, P.z, dt); }
        }
        if (!moving && !dirty && (!list.size || (relight += dt) < .5)) return; relight = 0; dirty = false; n.wheel = n.shaft = 0;
        for (const o of list.values()) draw(o, null, o.x + .5, o.y + .5, o.z + .5);
        for (const [e, v] of onGrids) { const g = grids.all.get(e); if (g && g.m) for (const o of v.at.values()) { P.set(o.x + .5, o.y + .5, o.z + .5).applyMatrix4(g.m); draw(o, g.m, P.x, P.y, P.z); } }
        for (const t in mesh) { mesh[t].count = n[t]; mesh[t].instanceMatrix.needsUpdate = mesh[t].instanceColor.needsUpdate = true; } renderer.bump();
      },
    };
  },
};
export default { systems: [rotorView] };
