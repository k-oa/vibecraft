// Rotation (client): water wheels, shafts, cogs, gearboxes, belts and hand cranks, in the world and on machines, drawn turning (one draw for each kind); spray where paddles hit the water.
// What turns together is worked out here as on the server (shared/world/rotors.js) and has one angle: so teeth stay in their gaps, whatever the speeds that are sent are rounded to.
import { THREE } from '../../client/lib/three.js';
import { cellKey, cellId, cellState } from '../../shared/world/coords.js';
import { rotorGeometry, rotorMaterial, BOXES, BELTS, CRANKS, RIBS, WHEEL_R, ROTOR_R, TILT, LEVER, switchPose } from '../../client/render/models/rotors.js';
import { key, kx, ky, kz, stateLayer } from '../physics/cells.js';
import { network } from '../../shared/world/rotors.js';
import { fromSpin } from './shared.js';
import { PART } from '../../shared/world/belts.js';

const rotorView = {
  name: 'rotorView', order: 61.5, deps: ['world', 'registry', 'atlas', 'renderer', 'lighting', 'cellStates', 'ecs', 'movement', 'splashes', 'sound', 'system:grids', 'system:outline', 'rules'],
  create({ world, registry, atlas, renderer, lighting, cellStates, ecs, movement, splashes, sound, 'system:grids': grids, 'system:outline': outline, rules }) {
    const MAX = { wheel: 128, shaft: 512, cog: 512, large_cog: 256, gearbox: 256, gear: 512, stub: 512, strip: 1024, strip_end: 256, slope: 512, slope_end: 128, ribs4: 2048, ribs2: 512, ribs6: 1024, ribs3: 256, ribs_round: 384, drum: 512, foot: 64, crank: 64, windmill: 64, sails: 64, lever: 256, arm: 256, plate: 256, cap: 256 }, OURS = new Set(['wheel', 'shaft', 'cog', 'large_cog', 'gearbox', 'belt', 'crank', 'windmill', 'sails']), spin = cellStates.layer('spin'), kind = id => registry.def(id)?.rotor, drawn = id => OURS.has(kind(id)) ? kind(id) : registry.def(id)?.model || null, list = new Map(), onGrids = new Map(), mesh = {};
    for (const n in MAX) {
      const m = mesh[n] = new THREE.InstancedMesh(rotorGeometry(n, atlas), rotorMaterial(atlas), MAX[n]); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX[n] * 3).fill(1), 3); m.count = 0; m.frustumCulled = false; m.userData.noTint = true; renderer.scene.add(m);
    }
    // levers and buttons (game/switches) are drawn here too: they turn, in the world and on machines
    const isSwitch = t => t === 'lever' || t === 'button', click = (t, on, x, y, z) => sound.play('place', { x, y, z, mat: 'wood', vol: .55, pitch: (t === 'lever' ? 1.25 : 1.7) * (on ? 1.15 : .9), gap: 30 });
    let dirty = true, regroup = true; const onCell = (x, y, z, v) => { const k = cellKey(x, y, z), t = drawn(cellId(v)); if (t) { const o = list.get(k); if (o && o.t === t && isSwitch(t) && (o.state ^ cellState(v)) & 8) click(t, cellState(v) & 8, x + .5, y + .5, z + .5); list.set(k, { sw: o?.sw, x, y, z, t, kind: isSwitch(t) ? null : t, axis: cellState(v), state: cellState(v), a: o ? o.a : 0, w: o ? o.w : 0, tilt: o?.tilt }); dirty = regroup = true; } else if (list.delete(k)) dirty = regroup = true; };
    /** what turns together: [{list, th: the angle of its first, w: its speed}]; those that were turning go on where they are */
    function groups(all, at) { const out = [], done = new Set(); for (const o of all) { if (!o.kind || done.has(o)) continue; const g = network(o, at), was = g.list.find(q => q.w) || o; for (const q of g.list) done.add(q); out.push({ list: g.list, th: (was.a - was.f) / was.r, w: was.w / was.r }); } return out; }
    let nets = [];
    world.onEdit(onCell); for (const [k, v] of world.edits) { const c = world.unkey(k); onCell(c[0], c[1], c[2], v); }
    ecs.onRemove('grid', e => { if (onGrids.delete(e)) dirty = true; });
    // the model's axle is +y: how it lies for an axis state
    const LIE = [new THREE.Quaternion(), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1))];
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), LC = new THREE.Color(), L2 = new THREE.Color(), n = {}; let relight = 0;
    const UPS = new THREE.Vector3(), SIDE = new THREE.Vector3(0, 0, 1);
    function part(o, m, t, q, along = 0) { const s = mesh[t], i = n[t]; if (i >= MAX[t]) return; n[t]++; P.set(along, 0, 0).applyQuaternion(q); M.compose(P.set(o.x + .5 + P.x, o.y + .5 + P.y, o.z + .5 + P.z), q, ONE); if (m) M.premultiply(m); s.setMatrixAt(i, M); s.setColorAt(i, LC); }
    /** the handle goes over in a moment */
    function swing(o, dt) { const to = o.state & 8 ? 1 : 0; if (o.sw === undefined) o.sw = to; if (o.sw !== to) { o.sw += Math.max(-dt * 9, Math.min(dt * 9, to - o.sw)); dirty = true; } }
    function draw(o, m, wx, wy, wz) {
      lighting.lightColor(wx, wy, wz, LC); lighting.lightColor(wx, wy + 1, wz, L2); if (L2.r + L2.g + L2.b > LC.r + LC.g + LC.b) LC.copy(L2);
      const one = (t, q, along = 0) => part(o, m, t, q, along);
      if (isSwitch(o.t)) {
        const Q = switchPose(o.state), s = o.sw ?? (o.state & 8 ? 1 : 0); one(o.t === 'lever' ? 'lever' : 'plate', Q); UPS.set(0, o.t === 'lever' ? LEVER.joint : -s * LEVER.press, 0).applyQuaternion(Q);
        const at = { ...o, x: o.x + UPS.x, y: o.y + UPS.y, z: o.z + UPS.z }; return part(at, m, o.t === 'lever' ? 'arm' : 'cap', o.t === 'lever' ? q.setFromAxisAngle(SIDE, (s * 2 - 1) * LEVER.tilt).premultiply(Q) : Q);   // up = off, down = on
      }
      if (o.t === 'belt') return strap(o, one);
      if (o.t === 'crank') { const C = CRANKS[o.state % 6]; one('foot', C.q); return one('crank', q.setFromAxisAngle(UP, C.s * o.a).premultiply(C.q)); }
      if (o.t === 'windmill') { one('windmill', LIE[o.axis % 3]); one('shaft', q.setFromAxisAngle(UP, o.a).premultiply(LIE[o.axis % 3])); if (!running(wx, wy, wz)) one('sails', q.setFromAxisAngle(UP, o.tilt ?? TILT).premultiply(LIE[o.axis % 3])); return; }
      if (o.t === 'sails') return one('sails', LIE[o.axis % 3]);   // the machine they belong to turns
      if (o.t !== 'gearbox') return one(o.t, q.setFromAxisAngle(UP, o.a).premultiply(LIE[o.axis % 3]));
      const B = BOXES[o.state]; one(o.t, B.q); for (const g of B.parts) one(g.kind, q.setFromAxisAngle(UP, g.s * o.a + g.f).premultiply(g.q));   // the box stands, its cogs and axles turn
    }
    // windmills: where sails turn (the middle of their hub); the four sides of one without blocks stand askew, and turn straight as soon as one is attached
    const hubs = [], running = (x, y, z) => hubs.some(h => Math.abs(h.x - x) + Math.abs(h.y - y) + Math.abs(h.z - z) < .7), holdsOn = (id, me) => !!id && registry.collision[id] && id !== me;
    function straighten(o, at, dt) { if (o.t !== 'windmill') return; let any = false; for (const d of SIX) if (!d[[1, 0, 2][o.axis % 3]] && holdsOn(at(o.x + d[0], o.y + d[1], o.z + d[2]))) any = true; const to = any ? 0 : TILT, was = o.tilt ?? to; o.tilt = was + Math.max(-dt * 1.6, Math.min(dt * 1.6, to - was)); if (o.tilt !== was) dirty = true; }
    const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    /** wood creaks once every half turn */
    function creak(o, x, y, z, dt) { if (o.t !== 'windmill' || Math.abs(o.w) < .1 || Math.hypot(x - cam.x, y - cam.y, z - cam.z) > 30) return; if ((o.creak = (o.creak ?? 2) - dt * Math.abs(o.w)) < 0) { o.creak = Math.PI; sound.play('waterwheel', { x, y, z, vol: .3, pitch: .6 + Math.random() * .15, gap: 200 }); } }
    const HALF = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI), qb = new THREE.Quaternion(), qc = new THREE.Quaternion();
    /** a cell of a belt: its strips stand, its ribs run (on the lower side the other way: the same model turned round), the axles with their drums turn */
    function strap(o, one) {
      const B = BELTS[o.state % 48], [gap, count] = B.slope ? RIBS.slope : RIBS.flat, L = gap * count, u = (((o.a * rules.belts.radius) / gap) % 1 + 1) % 1, s = u * gap, end = B.part === PART.START || B.part === PART.END;
      if (B.part !== PART.MIDDLE) one('drum', q.setFromAxisAngle(UP, o.a).premultiply(LIE[o.axis % 3]));
      qb.copy(B.q); if (B.part === PART.START) qb.multiply(HALF);   // seen from the other end
      qc.copy(qb).multiply(HALF); if (!end) { one(B.slope ? 'slope' : 'strip', qb); const r = B.slope ? 'ribs6' : 'ribs4'; one(r, qb, s - L / 2); one(r, qc, s - L / 2); return; }
      const r = B.slope ? 'ribs3' : 'ribs2'; one(B.slope ? 'slope_end' : 'strip_end', qb); one(r, qb, s - L / 2); one(r, qc, s); one('ribs_round', q.setFromAxisAngle(UP, u * Math.PI / 4).premultiply(qb));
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
        for (const g of nets) turn(g, o => spin.get(o.x, o.y, o.z)); for (const o of list.values()) { if (!o.kind) { swing(o, dt); continue; } wet(o, o.x + .5, o.y + .5, o.z + .5, dt); creak(o, o.x + .5, o.y + .5, o.z + .5, dt); straighten(o, (x, y, z) => world.id(x, y, z), dt); } hubs.length = 0;
        for (const [e, g] of grids.all) {
          let v = onGrids.get(e); if (!v || v.rev !== g.rev) {
            const old = v && v.shift === g.shift ? v.at : new Map(), at = new Map(); for (const [k, b] of g.cells || []) { const t = drawn(b.id); if (t) { const o = old.get(k); if (o && isSwitch(t) && (o.state ^ b.state) & 8 && g.m) { P.set(kx(k) + .5, ky(k) + .5, kz(k) + .5).applyMatrix4(g.m); click(t, b.state & 8, P.x, P.y, P.z); } at.set(k, { sw: o?.sw, k, x: kx(k), y: ky(k), z: kz(k), t, kind: isSwitch(t) ? null : t, axis: b.state, state: b.state, a: o ? o.a : 0, w: o ? o.w : 0, tilt: o?.tilt }); } }
            onGrids.set(e, v = { rev: g.rev, shift: g.shift, at, nets: groups(at.values(), (n, d) => { const x = n.x + d[0], y = n.y + d[1], z = n.z + d[2]; return x < 0 || y < 0 || z < 0 ? null : at.get(key(x, y, z)); }) }); dirty = true;
          }
          if (!v.at.size) continue; moving = true; const S = stateLayer(ecs.c.gridState.get(e), 'spin'), sent = new Map(); if (S) S.cells.forEach((k, i) => sent.set(k, S.parts[i])); for (const q of v.nets) turn(q, o => sent.get(o.k) || 0);
          for (const o of v.at.values()) { if (!o.kind) { swing(o, dt); continue; } P.set(o.x + .5, o.y + .5, o.z + .5).applyMatrix4(g.m); wet(o, P.x, P.y, P.z, dt); creak(o, P.x, P.y, P.z, dt); straighten(o, (x, y, z) => x < 0 || y < 0 || z < 0 ? 0 : g.cells.get(key(x, y, z))?.id, dt); if (o.t === 'sails') hubs.push(P.clone()); }
        }
        if (!moving && !dirty && (!list.size || (relight += dt) < .5)) return; relight = 0; dirty = false; for (const t in mesh) n[t] = 0;
        for (const o of list.values()) draw(o, null, o.x + .5, o.y + .5, o.z + .5);
        for (const [e, v] of onGrids) { const g = grids.all.get(e); if (g && g.m) for (const o of v.at.values()) { P.set(o.x + .5, o.y + .5, o.z + .5).applyMatrix4(g.m); draw(o, g.m, P.x, P.y, P.z); } }
        for (const t in mesh) { mesh[t].count = n[t]; mesh[t].instanceMatrix.needsUpdate = mesh[t].instanceColor.needsUpdate = true; } renderer.bump();
      },
    };
  },
};
// The hand on a crank: tap one to take hold, tap it again (or do something else, or walk away) to let go. Crouching turns it the other way round.
const crankHand = {
  name: 'crankHand', order: 64.5, deps: ['net', 'events', 'ui', 'ecs', 'player', 'system:rotorView', 'system:grids', 'world', 'registry', 'sound'],
  create({ net, events, ui, ecs, player, 'system:rotorView': view, 'system:grids': grids, world, registry, sound }) {
    let mine = null, t = 0, told = false; const c = ecs.c;
    const send = on => net.send('crank', { on, back: mine?.back || false, e: mine?.e || 0, x: mine?.x || 0, y: mine?.y || 0, z: mine?.z || 0 });
    const off = tell => { if (!mine) return; if (tell) send(false); mine = null; ui.say('You let go of the crank'); };
    events.on('crank', h => {
      const e = h.grid !== undefined ? c.net.get(h.grid)?.id || 0 : 0; if (mine && mine.e === e && mine.x === h.x && mine.y === h.y && mine.z === h.z) return off(true);
      mine = { e, grid: h.grid, x: h.x, y: h.y, z: h.z, back: !!c.body.get(player).crouch }; t = 0; send(true); ui.say(told ? 'You turn the crank' : 'You turn the crank. Tap it again to let go; crouch to turn it the other way'); told = true;
    });
    net.on('crank_off', () => off(false)); events.on('attack', () => off(true));
    return {
      get mine() { return mine; },
      update(dt) {
        if (!mine) return; const back = !!c.body.get(player).crouch; if (back !== mine.back) { mine.back = back; send(true); }
        if ((t -= dt) < 0) { t = .55; events.emit('use'); const p = c.transform.get(player).pos; sound.play('waterwheel', { x: p.x, y: p.y + 1, z: p.z, vol: .25, pitch: 1.5 + Math.random() * .2, gap: 200 }); }
        if (mine.grid === undefined && registry.def(world.id(mine.x, mine.y, mine.z))?.rotor !== 'crank') off(true);
      },
    };
  },
};
export default { systems: [rotorView, crankHand] };
