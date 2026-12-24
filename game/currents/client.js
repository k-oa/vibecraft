// The river on the client: the same current (the own player is moved by prediction), and streaks of foam that drift on it, so that one sees which way it runs.
import { THREE } from '../../client/lib/three.js';
import { cellLiquid, liqType } from '../../shared/world/coords.js';
import { riverSource } from './river.js';
import { FlowMap } from '../../client/render/terrain/FlowMap.js';
import { FoamMap } from '../../client/render/terrain/FoamMap.js';
const MAX = 80, FAR = 30, PX = 1 / 16;

const currents = {
  name: 'currents', order: 17, deps: ['world', 'terrain', 'registry', 'liquids', 'rules', 'current', 'movement', 'courses', 'net', 'particles', 'renderer', 'lighting', 'decals', 'options', 'terrainRenderer'],
  create(d) {
    if (d.terrain.course) { d.courses.gen = d.terrain.course; d.courses.genFalls = d.terrain.courseFalls; }   // the generator's rivers
    const { courses, net, particles: PT, world, terrain, current, movement, renderer, lighting, decals, options, rules, liquids } = d, river = riverSource(d), cam = renderer.cam, SEA = terrain.SEA; current.addSource(river.at);
    // the same current for the pattern on the water
    const sp = rules.current.speed, map = new FlowMap((x, z) => { const r = courses.at(x, z) || terrain.river && terrain.river(x, z); return r && { x: r.x * r.k * sp, z: r.z * r.k * sp }; }); d.terrainRenderer.pass.flow = map; const falls = []; net.on('river_course', m => { const r = courses.add({ x: m.x, y: m.y, z: m.z, dir: m.dir }); for (const c of r.cells) if (c.fall) falls.push(c); map.X.fill(0x7fffffff); });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .42, depthWrite: false }), MAX);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); mesh.count = 0; mesh.frustumCulled = false; mesh.userData.noTint = true; decals.afterWater(mesh);
    const list = [], M = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), LC = new THREE.Color(), v = { x: 0, y: 0, z: 0 };
    const level = (X, Z) => { const c = courses.at(X, Z); return c ? Math.ceil(c.top) - 1 : SEA; }, surface = (x, z) => { const X = Math.floor(x), Z = Math.floor(z), Y = level(X, Z); if (cellLiquid(world.cell(X, Y + 1, Z))) return 0; const h = movement.waterHeight(X, Y, Z); return h ? Y + Math.round(h * 8) / 8 : 0; }, run = (x, z) => current.at(x, level(Math.floor(x), Math.floor(z)) + .1, z, v);
    let mist = 0, seen = 0, drawn = 0, still = false; const feet = new Map(), foam = d.terrainRenderer.pass.foam = new FoamMap();   // feet: where falling water comes down near the camera ("x,z" -> {X, Y, Z}), found by looking at some columns every frame
    const isFall = (X, Y, Z) => liqType(cellLiquid(world.cell(X, Y, Z))) === liquids.FALLING;
    function found(X, Y, Z) { const k = X + ',' + Z, f = feet.get(k); if (f) { if (f.Y !== Y) { f.Y = Y; f.grow *= .4; } return; } feet.set(k, { X, Y, Z, y: Y + 1, high: 1, grow: 0, gone: false }); still = false; }
    function lookForFeet(p) {
      for (let n = 0; n < 24; n++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 26, X = Math.floor(p.x + Math.cos(a) * r), Z = Math.floor(p.z + Math.sin(a) * r); if (courses.at(X, Z)?.fall) continue; for (let Y = Math.floor(p.y) + 5, was = false; Y > p.y - 14; Y--) { const now = isFall(X, Y, Z); if (was && !now) { found(X, Y, Z); break; } was = now; } }
    }
// drops that jump out of the white water, and mist that rises from it: more of both the higher the fall
    function spray(f) {
      const k = Math.min(1.6, .35 + f.high / 5), a = Math.random() * 6.283, o = { x: f.X + .5 + Math.cos(a) * .45, y: f.y + .08, z: f.Z + .5 + Math.sin(a) * .45 };
      PT.burst(2, { ...o, vx: Math.cos(a) * k, vz: Math.sin(a) * k, vy: 1.6 * k + .5, color: [0xffffff, 0xeaf6ff, 0xc8e9ff], size: .12, size2: .04, life: .6, g: 7, lit: true }, { p: .2, py: .05, v: .5, vy: .9 * k });
      if (f.high > 1.5 && Math.random() < .3) PT.burst(1, { ...o, y: f.y + .15, vx: Math.cos(a) * .5, vz: Math.sin(a) * .5, vy: .45 * k, color: 0xf2faff, size: .3, size2: 1 * k, life: 1.4, drag: .9, a: .4, kind: 2, wind: .5, lit: true }, { p: .15, v: .15, vy: .15 });
    }
    /** feet that began or ended, how high the water stands there now; the picture is only drawn again when something changed */
    function lookAfterFeet(p, dt) {
      let moved = false; for (const [k, f] of feet) {
        let q = 0; if (isFall(f.X, f.Y, f.Z)) while (q < 12 && isFall(f.X, f.Y, f.Z)) { f.Y--; q++; } else if (!isFall(f.X, f.Y + 1, f.Z) && isFall(f.X, f.Y + 2, f.Z)) { f.Y++; q = 1; }   // the water below rose, or it falls deeper now
        const far = Math.hypot(f.X - p.x, f.Z - p.z) > 30; f.gone = far || !isFall(f.X, f.Y + 1, f.Z) || isFall(f.X, f.Y, f.Z); const y = f.Y + (Math.round((movement.waterHeight(f.X, f.Y, f.Z) || 1) * 16) / 16);
        if (f.gone) { f.grow -= dt / .8; if (f.grow <= 0 || far) feet.delete(k); moved = true; continue; }
        let h = 1; while (h < 40 && isFall(f.X, f.Y + 1 + h, f.Z)) h++; const v = world.cell(f.X, f.Y + h, f.Z), high = f.Y + h + (cellLiquid(v) & 255) / 240 - y; if (y !== f.y || Math.abs(high - f.high) > .1) { f.y = y; f.high = high; moved = true; }
        if (f.grow < 1) { f.grow = Math.min(1, f.grow + dt / .7); moved = true; }
      }
      if (moved || !still && !feet.size) { foam.draw(feet.values()); still = !feet.size; }
    }
    return {
      river, streaks: list,
      update(dt) {
        river.tick(dt); const p = cam.position; map.update(p.x, p.z); // spray where a fall comes down
        lookForFeet(p);
        if ((seen -= dt) < 0) { seen = .25; for (const c of falls) { const Y = Math.ceil(c.top); if (Math.hypot(c.X - p.x, c.Z - p.z) < 30 && isFall(c.X, Y, c.Z)) found(c.X, Y - 1, c.Z); } }
        if ((drawn += dt) > .05) { lookAfterFeet(p, drawn); drawn = 0; }
        if ((mist -= dt) < 0 && feet.size) { mist = .05; const all = [...feet.values()]; for (let n = Math.min(4, Math.ceil(all.length * .5)); n > 0; n--) { const f = all[Math.random() * all.length | 0]; if (f.grow > .5) spray(f); } }
        const want = courses.size || Math.abs(p.y - SEA) < 45 ? Math.round(MAX * (.35 + .65 * options.values.particles)) : 0;
        for (let n = Math.min(12, want - list.length); n > 0; n--) {
          const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * FAR, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (!river.river(Math.floor(x), Math.floor(z))) continue;
          const y = surface(x, z); if (!y) continue; run(x, z); if (Math.hypot(v.x, v.z) < .25) continue; list.push({ x, y, z, t: 0, life: 1.6 + Math.random() * 1.8, len: .3 + Math.random() * .8, w: (1 + (Math.random() * 2 | 0)) * PX });
        }
        for (let i = list.length; i--;) {
          const s = list[i]; s.t += dt; run(s.x, s.z); s.vx = v.x; s.vz = v.z; s.x += v.x * dt; s.z += v.z * dt;
          if (s.t > s.life || Math.hypot(s.x - p.x, s.z - p.z) > FAR + 6 || !v.x && !v.z || !(s.y = surface(s.x, s.z))) { list[i] = list[list.length - 1]; list.pop(); }
        }
        for (let i = 0; i < list.length; i++) {
          const s = list[i], k = Math.sin(Math.PI * Math.min(1, s.t / s.life)), sp = Math.hypot(s.vx, s.vz); q.setFromAxisAngle(UP, Math.atan2(s.vx, s.vz));
          mesh.setMatrixAt(i, M.compose(P.set(s.x, s.y + .014, s.z), q, S.set(s.w, 1, Math.round(s.len * k * (.5 + sp * .5) / PX) * PX + .001))); mesh.setColorAt(i, lighting.lightColor(s.x, s.y + .5, s.z, LC));
        }
        mesh.count = list.length; mesh.visible = list.length > 0; if (list.length) { mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; renderer.bump(); }
      },
    };
  },
};
export default { systems: [currents] };
