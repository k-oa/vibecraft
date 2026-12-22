// Weather (client): mirrors the server's state into the sky (client/render/sky) and the wind service, draws lightning,
// and tells the body it is wet or stunned. What the weather looks and sounds like around you: game/ambience.
import { THREE } from '../../client/lib/three.js';
import { WeatherState } from './state.js';
import { airflow } from './airflow.js';

const weather = {
  name: 'weather', order: 3, deps: ['net', 'sky', 'wind', 'resources', 'console', 'terrain', 'ecs', 'player', 'ui', 'events'],
  create({ net, sky, wind, resources, console: con, terrain, ecs, player, ui, events }) {
    const st = new WeatherState(resources.weather, 0, terrain), c = ecs.c; st.here = { ...st.v }; sky.weather = st.here; let local = 0; wind.addSource(st.source()); let shown = -1;
    net.on('weather', m => st.load(m));
    net.on('jolt', m => { const b = c.body.get(player); if (b) b.stun = Math.max(b.stun || 0, m.t); events.emit('jolt', player); events.emit('flash', [.8, .9, 1], .5, 5); events.emit('shake', .8); });
    con.register('sky', { usage: '/sky [profile]', help: 'show a biome sky here (sky.json profiles; no name = back to normal)', run(a) { sky.force(a[0] || null); return a[0] ? `Sky: ${a[0]}` : 'Sky: by biome. Profiles: ' + Object.keys(sky.palette.profiles).join(', '); } });
    return {
      state: st,
      update(dt) {
        st.update(dt); const tp = c.transform.get(player)?.pos, bi = tp && terrain.biome ? terrain.biome(Math.floor(tp.x), Math.floor(tp.z)) : null; local += ((bi && bi.always ? 1 : 0) - local) * Math.min(1, dt * .5); Object.assign(st.here, st.v); if (local > .01) { const H = st.here; H.cover = Math.max(H.cover, .3 + .7 * local); H.gloom = Math.max(H.gloom, .9 * local); H.fall = Math.max(H.fall, .85 * Math.max(0, local * 2 - 1)); }   // the sky over a place that is always stormy
        for (const [e, w] of c.wet) { const b = c.body.get(e), m = c.model.get(e), v = w.v / 100; if (b) b.wetness = v; if (m) m.wetness = v; }
        const mine = Math.round((c.wet.get(player)?.v || 0) / 4); if (mine !== shown) { shown = mine; ui.set('wet', mine < 4 ? null : mine / 25); }
      },
    };
  },
};

// a bolt: a pixel-art line of upright and sideways bars (white core, cyan and violet edge) with a few branches, seen for a
// third of a second, with a flash and thunder that arrives later the further away it was
const lightning = {
  name: 'lightning', order: 63, deps: ['net', 'renderer', 'events', 'particles', 'sound'],
  create({ net, renderer, events, particles, sound }) {
    const cam = renderer.cam, bolts = [], late = [], mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexColors: true }), CORE = [1, 1, 1], EDGE = [.56, .97, .89], RIM = [.41, .31, .84];
    net.on('lightning', P => {
      const d = Math.hypot(P.x - cam.position.x, P.z - cam.position.z), px = Math.max(.25, Math.round(d / 60 * 4) / 4) * 1.1, V = [], C = [], I = [], sx = d ? (cam.position.z - P.z) / d : 1, sz = d ? (P.x - cam.position.x) / d : 0, R = (a, b) => a + Math.random() * (b - a), bars = [];
      const quad = (u0, v0, u1, v1, col) => { const n = V.length / 3; for (const [u, v] of [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]) { V.push(P.x + sx * u * px, P.y + v * px, P.z + sz * u * px); C.push(...col); } I.push(n, n + 1, n + 2, n, n + 2, n + 3); };
      // in pixels: u sideways, v up. path() climbs from (u, v) to v1 in straight bars, wandering sideways
      const path = (u, v, v1, w, wander, out) => { while (v < v1) { const h = Math.round(R(5, 13)), e = Math.min(v1, v + h), s = Math.round(R(1, wander)) * (Math.random() < .5 ? -1 : 1); bars.push([u, v, u + w, e, w]); bars.push([Math.min(u, u + s), e - w, Math.max(u, u + s) + w, e, w]); if (out) out.push([u, v]); u += s; v = e - w; if (v >= v1 - w) break; } };
      const joints = [], H = Math.round((Math.max(P.y + 90, 200) - P.y) / px); path(0, 0, H, 2, 7, joints);
      for (let k = 0; k < 6; k++) { let [u, v] = joints[Math.floor(R(.25, .95) * joints.length)]; const s = Math.random() < .5 ? -1 : 1; for (let i = 0, n = R(3, 7); i < n; i++) { const a = Math.round(R(4, 9)), h = Math.round(R(4, 9)); bars.push([Math.min(u, u + a * s), v - 1, Math.max(u, u + a * s) + 1, v, 1]); u += a * s; bars.push([u, v - h, u + 1, v, 1]); v -= h; if (v < 3) break; } }
      for (const [w, col] of [[2, RIM], [1, EDGE], [0, CORE]]) for (const [a, b, c, e, t] of bars) if (w < 2 || t > 1) quad(a - w, b - w, c + w, e + w, col);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
      const m = new THREE.Mesh(g, mat.clone()); m.material.depthFunc = THREE.LessEqualDepth; m.frustumCulled = false; m.renderOrder = 60; m.userData.noTint = true; renderer.scene.add(m); bolts.push({ m, t: 0 });
      events.emit('flash', [.86, .88, 1], Math.max(.1, .5 - d / 260), 4.5); if (d < 40) events.emit('shake', 1 - d / 45);
      particles.burst(26, { x: P.x, y: P.y, z: P.z, color: [0xffffff, 0xcfd3ff, 0xffe9a0], size: .16, size2: .03, life: .7, g: 12, vy: 5, kind: 1, floor: true, bounce: .5 }, { v: 6, vy: 4 });
      late.push({ t: d / 170, d });
    });
    return { update(dt) {
      for (let i = bolts.length; i--;) { const b = bolts[i]; b.t += dt; b.m.material.opacity = (b.t < .2 ? 1 : b.t < .3 ? .6 : .3) * (Math.sin(b.t * 70) > -.5 ? 1 : .35); if (b.t > .38) { renderer.scene.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); bolts.splice(i, 1); } renderer.bump(); }
      for (let i = late.length; i--;) if ((late[i].t -= dt) <= 0) { const { d } = late.splice(i, 1)[0]; if (d < 60) sound.play('crack', { vol: 1 - d / 70, gap: 0 }); sound.play('thunder', { vol: Math.max(.25, 1 - d / 160), pitch: 1, verb: true, gap: 0 }); if (d < 60) events.emit('shake', .3); }
    } };
  },
};
export default { systems: [weather, lightning, airflow] };
