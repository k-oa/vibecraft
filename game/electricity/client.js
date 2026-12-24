// What electricity looks like. Charged cells (replicated `charge` layer, set one after the other as the wave runs) are not painted over: arcs
// crawl along their open faces and leap to the next live cell, sparks spit from edges, water boils with light and rings. The wave
// front is brighter than what follows. A discharge ('zap') is a forked bolt from the hand through everything it leaps to.
import { cellKey, cellId, cellLiquid } from '../../shared/world/coords.js';
import { SHAPE } from '../../shared/registry/BlockRegistry.js';
import { maskOf, pieceBox, piecesOf } from '../../shared/world/pieces.js';
import { cellState } from '../../shared/world/coords.js';
const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], CY = 0x8ff8e2, BL = 0x6fb8ff, YE = 0xfbff86, RED = [0xff2a1e, 0xff2a1e, 0xe8201c, 0xff5a3c], R = (a, b) => a + Math.random() * (b - a);

const chargeView = {
  name: 'chargeView', order: 50, deps: ['cellStates', 'renderer', 'physics', 'world', 'registry', 'arcs', 'particles', 'decals', 'sound', 'events', 'net', 'replica', 'ecs', 'player', 'system:lighting'],
  create({ cellStates, renderer, physics, world, registry, arcs, particles: P, decals, sound, events, net, replica, ecs, player, 'system:lighting': light }) {
    const c = ecs.c, cam = renderer.cam, live = new Map(), front = [], flashes = []; let hum = 0;
    const open = (x, y, z) => !registry.isOpaqueCube(cellId(world.cell(x, y, z))), wetAt = (x, y, z) => !!cellLiquid(world.cell(x, y, z));
    // two strengths in the same metal: what has no strong current but the weak one of a lever (game/switches) is drawn red
    const strong = cellStates.layer('charge'), weak = cellStates.layer('weak'), reds = new Map(); for (const l of [strong, weak]) l.onChange((x, y, z, v, old) => {
      const k = cellKey(x, y, z); if (v && old && !(v >> 8) && !(old >> 8)) return; const s = strong.get(x, y, z), red = !s; v = s || weak.get(x, y, z); if (!v) { live.delete(k); reds.delete(k); return; } const before = live.has(k) || red && reds.has(k); live.delete(k); reds.delete(k);
      const cell = world.cell(x, y, z), some = !wetAt(x, y, z) && registry.shape[cellId(cell)] === SHAPE.CHUNKS ? piecesOf(v >> 8 || maskOf(cellState(cell))) : null;   // small blocks: arcs on the live pieces
      const water = wetAt(x, y, z), info = physics.infoAt(x, y, z), top = water ? physics.liquidHeight(x, y, z) || 1 : info ? info.top : 1, faces = [];
      N.forEach((n, f) => { if (water ? f === 2 && !wetAt(x, y + 1, z) && open(x, y + 1, z) : open(x + n[0], y + n[1], z + n[2])) faces.push(f); }); if (registry.shape[cellId(cell)] === SHAPE.SWITCH) faces.length = 0;   // nothing around a lever
      const q = { x, y, z, water, top, faces, some, red }; (red ? reds : live).set(k, q); if (faces.length && !before) front.push(q);
    });
    /** a random point on face f of a cell, a little outside of it */
    function on(q, f, out = .03) { if (q.some) { const b = pieceBox(q.some[Math.random() * q.some.length | 0]), p = [0, 1, 2].map(i => [q.x, q.y, q.z][i] + b[i] + Math.random() * .5), a = f >> 1; p[a] = [q.x, q.y, q.z][a] + (f & 1 ? b[a] - out : b[a + 3] + out); return p; } const p = [q.x + Math.random(), q.y + Math.random() * q.top, q.z + Math.random()], a = f >> 1; p[a] = [q.x, q.y, q.z][a] + (f & 1 ? -out : (a === 1 ? q.top : 1) + out); return p; }
    function crawl(q, bright) {   // along one face, or over the edge to a live neighbour
      if (!q.faces.length) return; const f = q.faces[Math.random() * q.faces.length | 0], a = on(q, f); let b = on(q, f);
      if (Math.random() < .55) { const d = N[Math.random() * 6 | 0], o = (q.red ? reds : live).get(cellKey(q.x + d[0], q.y + d[1], q.z + d[2])); if (o && o.faces.includes(f)) b = on(o, f); }
      if (q.red) { const color = RED[Math.random() * 4 | 0]; arcs.add({ a, b, w: bright ? .045 : .034, life: R(.14, .3), jag: .13, color, hot: .12, fork: 0 }); if (Math.random() < .35) P.add({ x: b[0], y: b[1], z: b[2], vx: R(-.6, .6), vy: R(.4, 1.4), vz: R(-.6, .6), color, size: .06, size2: .02, life: R(.25, .5), g: 3 }); return; }
      arcs.add({ a, b, w: bright ? .045 : q.water ? .024 : .03, life: R(.07, .16), jag: .2, color: q.water ? BL : Math.random() < .3 ? YE : CY, fork: Math.random() < (bright ? .8 : .25) ? 1 : 0, flat: q.water && f === 2 ? .12 : 0 });
      if (Math.random() < .3) P.add({ x: b[0], y: b[1], z: b[2], vx: R(-2, 2), vy: R(1, 4), vz: R(-2, 2), color: Math.random() < .5 ? 0xffffff : q.water ? BL : YE, size: .07, size2: .02, life: R(.25, .55), g: 12, floor: true, bounce: .5 });
    }
    /** a flash at a point: light, sparks, a star */
    function burst(x, y, z, k = 1) { flashes.push({ x, y, z, t: .22, k }); P.add({ x, y, z, color: 0xffffff, size: .8 * k, size2: .15, life: .1, kind: 1, a: 1 }); P.add({ x, y, z, color: CY, size: 1.5 * k, size2: .3, life: .14, kind: 1, a: .55 }); P.burst(Math.round(16 * k), { x, y, z, color: [0xffffff, YE, CY], size: .1, size2: .02, life: .5, g: 13, vy: 2, floor: true, bounce: .5 }, { p: .06, v: 5 }); }
    function hand(e) {
      const m = c.model.get(e), t = c.transform.get(e), p = cam.position.clone(); if (e === player && c.view.get(player).cur < .8) { const d = cam.getWorldDirection(p.clone()); return [p.x + d.x * .5 - d.z * .24, p.y - .26 + d.y * .5, p.z + d.z * .5 + d.x * .24]; }
      if (m) { m.root.updateMatrixWorld(true); m.hand.getWorldPosition(p); if (Number.isFinite(p.x + p.y + p.z)) return [p.x, p.y, p.z]; } return t ? [t.pos.x, t.pos.y + 1.2, t.pos.z] : null;
    }
    net.on('zap', m => {
      const e = m.entity ? replica.local(m.entity) : undefined, p = m.pts; if (Math.hypot(p[0] - cam.position.x, p[1] - cam.position.y, p[2] - cam.position.z) > 90) return; let a = e !== undefined ? hand(e) : m.from.length === 3 ? [...m.from] : null; const jump = [];
      for (let i = 0; i < p.length; i += 3) { const b = [p[i], p[i + 1], p[i + 2]]; if (a) jump.push([a, b, i === 0]); a = b; }
      jump.forEach(([q, b, first], n) => { const go = () => { for (let k = 0; k < (first ? 3 : 2); k++) arcs.add({ a: q, b, w: k ? .03 : first ? .085 : .06, life: R(.2, .34), jag: first ? .11 : .16, color: k === 1 ? BL : CY, fork: first && !k ? 4 : 1 }); burst(...b, first ? 1 : .8); }; if (n) setTimeout(go, n * 70); else go(); });
      if (m.kind === 1 || !jump.length) burst(p[0], p[1], p[2], 1.4); if (m.kind === 1) for (let i = 0; i < 9; i++) { const g = i / 9 * 6.283 + R(-.3, .3), r = R(1.6, 4); arcs.add({ a: [p[0], p[1] + .1, p[2]], b: [p[0] + Math.cos(g) * r, p[1] + .06, p[2] + Math.sin(g) * r], flat: .25, w: .05, life: R(.25, .6), jag: .12, color: i & 1 ? BL : CY, fork: 1 }); }
      decals.add({ x: p[0], y: p[1] + .03, z: p[2], size: .2, size2: 1.8, life: .3, a: .8, color: CY, kind: 1 }); sound.play('zap', { x: p[0], y: p[1], z: p[2], gap: 0, vol: 1.2 }); if (e === player) events.emit('use'); if (Math.hypot(p[0] - cam.position.x, p[2] - cam.position.z) < 14) events.emit('flash', [.7, .95, 1], .16, 7);
    });
    /** the weak current: calm red threads on what is near, a dim red light, no noise */
    let near = [], look = 0;
    function glowRed(dt) {
      if (!reds.size) { near = []; return; } if ((look -= dt) < 0) { look = .4; near = [...reds.values()].filter(q => q.faces.length && Math.hypot(q.x - cam.position.x, q.y - cam.position.y, q.z - cam.position.z) < 36); }
      for (let i = Math.min(20, 2 + near.length * .8) * dt * 6; i > 0 && near.length; i--) { if (Math.random() > i) break; const q = near[Math.random() * near.length | 0]; if (reds.has(cellKey(q.x, q.y, q.z))) crawl(q, false); }
      for (let i = 0, n = 0; i < near.length && n < 4; i += Math.max(1, Math.ceil(near.length / 4)), n++) { const q = near[i]; light.addSource(q.x + .5, q.y + q.top + .2, q.z + .5, [6, 1, 1]); }
    }
    // metal about to be struck: threads of light climb off it into the air, faster and faster
    const omens = []; net.on('crackle', m => { omens.push({ ...m, T: m.t }); });
    return {
      hand, burst,
      update(dt) {
        for (let i = omens.length; i--;) {
          const o = omens[i]; if ((o.t -= dt) <= 0) { omens.splice(i, 1); continue; } if (Math.hypot(o.x - cam.position.x, o.z - cam.position.z) > 90) continue; const k = 1 - o.t / o.T;
          if (Math.random() < dt * (10 + 40 * k)) { const x = o.x + R(-.6, .6), z = o.z + R(-.6, .6); arcs.add({ a: [x, o.y, z], b: [x + R(-.5, .5), o.y + R(.5, 1 + 2.2 * k), z + R(-.5, .5)], w: .03 + .02 * k, life: R(.08, .2), jag: .25, color: Math.random() < .4 ? YE : CY, fork: Math.random() < k ? 1 : 0 }); P.add({ x, y: o.y, z, vx: R(-1, 1), vy: R(1, 4), vz: R(-1, 1), color: YE, size: .09, size2: .02, life: .4, kind: 1 }); }
          light.addSource(o.x, o.y + .4, o.z, [5 + 6 * k, 8 + 6 * k, 9 + 6 * k]); if (Math.random() < dt * 9) sound.play('zap', { x: o.x, y: o.y, z: o.z, vol: .3 + .5 * k, pitch: 1 + k, far: 40, gap: 70 });
        }
        for (let i = flashes.length; i--;) { const f = flashes[i]; f.t -= dt; if (f.t <= 0) { flashes.splice(i, 1); continue; } const k = f.t / .22 * f.k; light.addSource(f.x, f.y + .2, f.z, [9 * k, 14 * k, 15 * k]); }
        glowRed(dt); if (!live.size && !front.length) return; let n = 0, lit = 0;
        for (const q of front.splice(0)) { if (n++ > 26) break; if (Math.hypot(q.x - cam.position.x, q.z - cam.position.z) > 60) continue; crawl(q, true); if (q.red) continue; if (Math.random() < .5) crawl(q, true); if (q.water && Math.random() < .3) decals.add({ x: q.x + .5, y: q.y + q.top + .015, z: q.z + .5, size: .2, size2: 1.3, life: .45, a: .7, color: BL, kind: 1 }); if (n < 4) flashes.push({ x: q.x + .5, y: q.y + q.top, z: q.z + .5, t: .16, k: .6 }); }
        if (!live.size) return;
        // what is live keeps crawling: about the same number of arcs however large the area is
        const all = [...live.values()], want = Math.min(26, 5 + all.length * .35) * dt * 9; for (let i = want; i > 0; i--) { if (Math.random() > i) break; const q = all[Math.random() * all.length | 0]; if (Math.hypot(q.x - cam.position.x, q.z - cam.position.z) < 48) crawl(q, false); }
        for (let i = 0; i < all.length && lit < 5; i += Math.max(1, Math.ceil(all.length / 5))) { const q = all[i], k = .5 + Math.random() * .5; lit++; light.addSource(q.x + .5, q.y + q.top + .3, q.z + .5, [5 * k, 9 * k, 11 * k]); }
        if ((hum -= dt) < 0) { hum = R(.09, .22); const q = all[Math.random() * all.length | 0]; sound.play('zap', { x: q.x, y: q.y, z: q.z, vol: .3, pitch: R(.8, 1.5), gap: 60 }); }
      },
    };
  },
};
// moves the arcs on, after everybody has added theirs
const arcsSystem = { name: 'arcs', order: 90, deps: ['arcs'], create: ({ arcs }) => ({ update(dt) { arcs.update(dt); } }) };
export default { systems: [chargeView, arcsSystem] };
