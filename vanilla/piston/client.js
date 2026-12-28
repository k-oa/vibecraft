// Pistons (client): the head and the blocks it moves slide from their old cells to the new ones, solid all the way, and push the own player along (who moves by
// prediction, so the server cannot do it).
import { THREE } from '../../client/lib/three.js';
import { cellKey, cellId, cellState } from '../../shared/world/coords.js';
import { tintObject } from '../../client/render/lighting/Lighting.js';
import { DIR, boxesOf, shove } from './shared.js';

const pistonView = {
  name: 'pistonView', order: 20.5, deps: ['net', 'world', 'registry', 'shapes', 'atlas', 'renderer', 'lighting', 'particles', 'sound', 'physics', 'ecs', 'player', 'rules', 'flight', 'system:grids', 'system:movement'],
  create({ net, world, registry, shapes, atlas, renderer, lighting, particles: P, sound, physics, ecs, player, rules, flight, 'system:grids': grids }) {
    const c = ecs.c, HEAD = registry.id('piston_head'), MOVING = registry.id('moving_block'), all = new Set(), LC = new THREE.Color(), L1 = new THREE.Color(), PL = rules.player, min = [0, 0, 0], max = [0, 0, 0], AX = ['x', 'y', 'z'];
    /** the brightest light beside a block: inside solid cells, which are its neighbours here, it is dark */
    const lightAround = (x, y, z) => { LC.setRGB(0, 0, 0); for (const n of DIR) { lighting.lightColor(x + n[0], y + n[1], z + n[2], L1); LC.setRGB(Math.max(LC.r, L1.r), Math.max(LC.g, L1.g), Math.max(LC.b, L1.b)); } return LC; };
    const free = m => { renderer.scene.remove(m); m.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); };
    net.on('piston', m => {
      const face = DIR[m.f], d = m.out ? face : face.map(v => -v), head = [m.x + face[0], m.y + face[1], m.z + face[2]], from = m.out ? [m.x, m.y, m.z] : head, blocks = [[...from, HEAD, m.f | (m.sticky ? 8 : 0)]];
      for (let i = 0; i < m.cells.length; i++) blocks.push([m.xyz[i * 3], m.xyz[i * 3 + 1], m.xyz[i * 3 + 2], cellId(m.cells[i]), cellState(m.cells[i])]);
      const cells = [[m.x, m.y, m.z], head]; for (const b of blocks) cells.push([b[0], b[1], b[2]], [b[0] + d[0], b[1] + d[1], b[2] + d[2]]); for (const q of cells) world.quiet.set(cellKey(...q), 1);
      for (let i = 0; i < m.broke.length; i += 3) { const id = world.id(m.broke[i], m.broke[i + 1], m.broke[i + 2]); if (id) P.burst(9, { x: m.broke[i] + .5, y: m.broke[i + 1] + .4, z: m.broke[i + 2] + .5, color: atlas.palette(id), size: .12, size2: .06, life: .9, vy: 1.6, g: 9, floor: true, lit: true }, { p: .3, v: 1.8 }); }
      const g = new THREE.Group(), near = Math.hypot(m.x - renderer.cam.position.x, m.y - renderer.cam.position.y, m.z - renderer.cam.position.z) < 70; if (near) for (const b of blocks) { const o = atlas.blockModel(b[3], 1.002, b[4]); o.position.set(b[0] + .5, b[1] + .5, b[2] + .5); g.add(o); } renderer.scene.add(g);
      all.add({ g, d, T: m.t, t: 0, boxes: boxesOf(blocks, registry, shapes), ends: blocks.map(b => [b[0] + d[0], b[1] + d[1], b[2] + d[2]]), done: 0, flung: false }); sound.play(m.out ? 'piston' : 'pistonback', { x: m.x + .5, y: m.y + .5, z: m.z + .5, gap: 20 });
    });
    // solid while they move
    const others = physics.extraBoxes; physics.extraBoxes = (lo, hi) => { const l = others ? others(lo, hi) : []; for (const m of all) { if (m.done) continue; const k = Math.min(1, m.t / m.T), d = m.d; for (const b of m.boxes) { const q = [b[0] + d[0] * k, b[1] + d[1] * k, b[2] + d[2] * k, b[3] + d[0] * k, b[4] + d[1] * k, b[5] + d[2] * k]; if (q[0] < hi[0] && q[3] > lo[0] && q[1] < hi[1] && q[4] > lo[1] && q[2] < hi[2] && q[5] > lo[2]) l.push(q); } } return l; };
    function pushPlayer(m, k) {
      const t = c.transform.get(player), b = c.body.get(player), p = t?.pos; if (!p || !b || flight.noclip) return; const a = m.d[0] ? 0 : m.d[1] ? 1 : 2, vk = ['vx', 'vy', 'vz'][a];
      min[0] = p.x - PL.halfWidth; min[1] = p.y; min[2] = p.z - PL.halfWidth; max[0] = p.x + PL.halfWidth; max[1] = p.y + PL.height; max[2] = p.z + PL.halfWidth;
      const s = shove(m.boxes, m.d, k, min, max); if (!s.by) return; c.climb.delete(player); p[AX[a]] += physics.sweep(min, max, a, m.d[a] * (s.by + .001));
      if (a === 1 && m.d[1] > 0) { b.vy = Math.max(0, b.vy); b.ground = true; } else if (b[vk] * m.d[a] < rules.piston.carry) b[vk] = m.d[a] * rules.piston.carry;
      if (s.fling) m.flung = true;
    }
    // pistons of machines: vanilla/physics moves and draws their blocks (gridMoves); here they make their noise and push the player
    const heard = new Set(), W = new THREE.Vector3();
    function machines() {
      const ids = new Set();
      for (const g of grids.all.values()) for (const s of g.slides) {
        ids.add(s.id); const D = W.set(...DIR[s.dir]).applyQuaternion(g.q).toArray(), i = D.map(Math.abs).indexOf(Math.max(...D.map(Math.abs))), d = [0, 0, 0]; d[i] = Math.sign(D[i]);
        if (!heard.has(s.id)) { heard.add(s.id); W.copy(g.center).applyMatrix4(g.m); sound.play(s.out ? 'piston' : 'pistonback', { x: W.x, y: W.y, z: W.z, gap: 20 }); }
        const p = c.transform.get(player)?.pos; if (!p || !s.keys.size) continue;
        const near = physics.extraBoxes([p.x - .5, p.y - .3, p.z - .5], [p.x + .5, p.y + PL.height + .3, p.z + .5]).filter(b => b[7] === s).map(b => [...b.slice(0, 6), s.fling ? 1 : 0]); if (!near.length) continue;
        const m = { d, boxes: near, flung: false }; pushPlayer(m, 0); if (m.flung) { const b = c.body.get(player); b[['vx', 'vy', 'vz'][i]] = d[i] * rules.piston.fling; b.ground = false; sound.play('bounce', { gap: 300 }); }
      }
      for (const id of heard) if (!ids.has(id)) heard.delete(id);
    }
    return {
      update(dt) {
        machines();
        for (const [k, t] of world.quiet) if (t <= dt) world.quiet.delete(k); else world.quiet.set(k, t - dt);
        for (const m of all) {
          m.t += dt; const u = Math.min(1, m.t / m.T); m.g.position.set(m.d[0] * u, m.d[1] * u, m.d[2] * u);
          if (!m.done) { pushPlayer(m, u); if (u >= 1 && (m.t > m.T + .8 || m.ends.every(q => world.id(...q) !== MOVING))) m.done = m.t; if (m.flung && u >= 1) { m.flung = false; const b = c.body.get(player), a = m.d[0] ? 'vx' : m.d[1] ? 'vy' : 'vz'; b[a] = (m.d[0] + m.d[1] + m.d[2]) * rules.piston.fling; b.ground = false; sound.play('bounce', { gap: 0 }); } }
          for (const o of m.g.children) tintObject(o, lightAround(o.position.x + m.d[0] * u, o.position.y + m.d[1] * u, o.position.z + m.d[2] * u));
          if (m.done && m.t > m.done + .2) { all.delete(m); free(m.g); }   // the terrain is drawn again by now
          renderer.bump();
        }
      },
    };
  },
};
export default { systems: [pistonView] };
