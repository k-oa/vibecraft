// Airflow strings: thin ribbons that ride the wind, so you can see where the air goes and how fast (after The Wind Waker
// and Breath of the Wild). They sample the same Wind service that carries gliders and balloons, so a string rising
// over a fire is a real updraft. The faster the air, the more strings, and the faster and longer they are; hot
// rising air is warm coloured. Natural wind only shows in the open (sky light), so caves and houses stay still.
// One mesh, one draw call: every string is a strip of SEG quads turned towards the camera.
import { THREE } from '../../client/lib/three.js';
import { cellFromKey } from '../../shared/world/coords.js';

const MAX = 58, SEG = 18, R = 26;            // strings, quads per string, radius around the camera (blocks)
const HOT = 1.2;                             // rising faster than this counts as an updraft
const TAPER = Float32Array.from({ length: SEG + 1 }, (_, i) => Math.sin(Math.min(1, i / SEG * 1.15 + .08) * Math.PI));   // how wide a string is along its length
const ASK = .1;                              // seconds between two looks at the wind, per string: a look goes down to the fire below, block by block
const COOL = [1, 1, 1], COOL2 = [.56, .97, .89], WARM = [1, .86, .55], WARM2 = [1, .55, .36];

export const airflow = {
  name: 'airflow', order: 82, deps: ['wind', 'renderer', 'options', 'lighting', 'physics', 'cellStates', 'system:camera'],
  create({ wind, renderer, options, lighting, physics, cellStates }) {
    const verts = MAX * (SEG + 1) * 2, pos = new Float32Array(verts * 3), col = new Float32Array(verts * 4), idx = [];
    for (let s = 0; s < MAX; s++) for (let i = 0; i < SEG; i++) { const a = (s * (SEG + 1) + i) * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const geo = new THREE.BufferGeometry(); geo.setIndex(idx);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })); mesh.frustumCulled = false; mesh.renderOrder = 60; mesh.userData.noTint = true;
    renderer.scene.add(mesh);
    const strings = Array.from({ length: MAX }, () => ({ on: false, pts: new Float32Array((SEG + 1) * 3), v: { x: 0, y: 0, z: 0 } })), air = { x: 0, y: 0, z: 0 }, cam = renderer.cam.position, fire = cellStates.layer('fire');
    const open = (x, y, z) => lighting.levels(x, y, z)[3] >= 13, solid = (x, y, z) => physics.solidCell(Math.floor(x), Math.floor(y), Math.floor(z));
    const known = [];                          // hot air found by a probe (a lit burner in the world is in no list): try there again
    let live = 0, budgetCool = 0, budgetHot = 0, clock = 0;
    function spawn(x, y, z, hot, speed) {
      const s = strings.find(q => !q.on); if (!s || solid(x, y, z)) return false;
      s.on = true; s.hot = hot; s.t = 0; s.life = (hot ? 1.5 : 2.2) + Math.random() * 1.2; s.x = x; s.y = y; s.z = z; s.ph = Math.random() * 6.28; s.w = (hot ? .045 : .03) + .012 * Math.min(1.5, speed / 5);
      s.curl = !hot && Math.random() < .3 ? .35 + Math.random() * .35 : 0; s.spin = Math.random() < .5 ? 1 : -1; s.step = 0; s.speed = speed; s.ask = 0;   // some strings make one loop, like a drawn gust
      for (let i = 0; i <= SEG; i++) { s.pts[i * 3] = x; s.pts[i * 3 + 1] = y; s.pts[i * 3 + 2] = z; }
      live++; return true;
    }
    function advance(s, dt) {
      s.t += dt; if ((s.ask -= dt) <= 0) { s.ask = ASK; wind.at(s.x, s.y, s.z, s.v); } let vx = s.v.x, vy = s.v.y, vz = s.v.z; const h = Math.hypot(vx, vy, vz); s.speed += (h - s.speed) * Math.min(1, dt * 4);
      if (h < .15) s.t = Math.max(s.t, s.life - .5);
      const k = 1.7, sway = Math.sin(s.t * 3.1 + s.ph) * .45, sway2 = Math.cos(s.t * 2.3 + s.ph * 2) * .4;
      if (s.hot) { vx = vx * k + sway * 1.6; vz = vz * k + sway2 * 1.6; vy *= 1.15; }
      else {
        vx *= k; vz *= k; vy = vy * k + sway * .6;
        const p = (s.t / s.life - s.curl) / .28;                             // the loop: the direction turns once around in the vertical plane
        if (s.curl && p > 0 && p < 1) { const a = p * 6.283 * s.spin, H = Math.hypot(vx, vz) || 1, q = Math.max(H, 3.2); vy = Math.sin(a) * q; const f = Math.cos(a) * q / H; vx *= f; vz *= f; }
      }
      const nx = s.x + vx * dt, ny = s.y + vy * dt, nz = s.z + vz * dt;
      if (solid(nx, ny, nz)) { if (!solid(nx, s.y + 1.2, nz)) s.y += 3 * dt; else s.t = Math.max(s.t, s.life - .4); } else { s.x = nx; s.y = ny; s.z = nz; }
      const P = s.pts; s.step += dt; const every = .05;                      // shift the trail at a fixed rate, the head moves every frame
      while (s.step > every) { s.step -= every; P.copyWithin(3, 0, SEG * 3); }
      P[0] = s.x; P[1] = s.y; P[2] = s.z;
    }
    function write(n, s) {
      const P = s.pts, fade = Math.min(1, s.t / .35, (s.life - s.t) / .5), alpha = Math.max(0, fade) * (s.hot ? .75 : Math.min(.62, .24 + s.speed * .07)), A = s.hot ? WARM : COOL, B = s.hot ? WARM2 : COOL2;
      const lum = Math.min(1, .45 + lighting.amb[1] + lighting.lit[1] * .3), bright = s.hot ? 1 : lum;
      let o = n * (SEG + 1) * 2;
      for (let i = 0; i <= SEG; i++, o += 2) {
        const a = Math.max(0, i - 1) * 3, b = Math.min(SEG, i + 1) * 3, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        const tx = P[a] - P[b], ty = P[a + 1] - P[b + 1], tz = P[a + 2] - P[b + 2], ex = cam.x - x, ey = cam.y - y, ez = cam.z - z;
        let sx = ty * ez - tz * ey, sy = tz * ex - tx * ez, sz = tx * ey - ty * ex; const f = i / SEG, taper = TAPER[i], away = Math.sqrt(ex * ex + ey * ey + ez * ez), l = s.w * taper * (1 + away * .035) / (Math.sqrt(sx * sx + sy * sy + sz * sz) || 1); sx *= l; sy *= l; sz *= l;
        const p = o * 3; pos[p] = x + sx; pos[p + 1] = y + sy; pos[p + 2] = z + sz; pos[p + 3] = x - sx; pos[p + 4] = y - sy; pos[p + 5] = z - sz;
        const c = o * 4; col[c] = col[c + 4] = (A[0] + (B[0] - A[0]) * f) * bright; col[c + 1] = col[c + 5] = (A[1] + (B[1] - A[1]) * f) * bright; col[c + 2] = col[c + 6] = (A[2] + (B[2] - A[2]) * f) * bright;
        col[c + 3] = col[c + 7] = alpha * (1 - f) * Math.min(1, Math.max(0, (away - .8) / 1.5)) * Math.min(1, taper * 2);
      }
    }
    return {
      get live() { return live; },
      update(dt) {
        if (!options.values.airflow || renderer.stage) { if (live) { for (const s of strings) s.on = false; live = 0; } mesh.visible = false; return; }
        clock += dt;
        // natural wind: strings per second grow with the wind's speed
        wind.at(cam.x, cam.y, cam.z, air); const v = Math.hypot(air.x, air.z);
        budgetCool = Math.min(3, budgetCool + dt * Math.max(0, v - .4) * 1.2);
        while (budgetCool >= 1) { budgetCool--; const a = Math.random() * 6.283, r = 4 + Math.random() * (R - 4), x = cam.x + Math.cos(a) * r - air.x * 1.5, z = cam.z + Math.sin(a) * r - air.z * 1.5, y = cam.y + (Math.random() - .3) * 10; if (open(x, y, z)) spawn(x, y, z, false, v); }
        // updrafts: above burning cells and hot spots (lit burners, on the ground or aboard), plus random probes
        budgetHot = Math.min(4, budgetHot + dt * (wind.hot.size || fire.size || known.length ? 34 : 14));
        while (budgetHot >= 1) {
          budgetHot--; let x, y, z; const roll = Math.random();
          const h = roll < .45 && wind.hot.size ? [...wind.hot.values()][Math.random() * wind.hot.size | 0] : null, cell = !h && roll < .65 && fire.size ? pickCell(fire) : null, k = !h && !cell && known.length && roll < .85 ? known[Math.random() * known.length | 0] : null;
          if (h || cell) { const p = h || cell; x = p.x + (Math.random() - .5) * 3.6; y = p.y + 1 + Math.random() * 7; z = p.z + (Math.random() - .5) * 3.6; if (Math.hypot(x - cam.x, z - cam.z) > 60) continue; }
          else if (k) { x = k.x + (Math.random() - .5) * 4; y = k.y + (Math.random() - .6) * 7; z = k.z + (Math.random() - .5) * 4; }
          else { x = cam.x + (Math.random() - .5) * R * 2; z = cam.z + (Math.random() - .5) * R * 2; y = cam.y + (Math.random() - .5) * 16; }
          wind.at(x, y, z, air);
          if (air.y > HOT) { if (!h && !cell && !k) { if (known.length > 11) known.shift(); known.push({ x, y, z, miss: 0 }); } else if (k) k.miss = 0; if (Math.random() < .8 * Math.min(1, air.y / 8)) spawn(x, y, z, true, air.y); }
          else if (k && ++k.miss > 12) known.splice(known.indexOf(k), 1);
        }
        let n = 0;
        for (const s of strings) { if (!s.on) continue; advance(s, dt); if (s.t >= s.life) { s.on = false; live--; continue; } write(n++, s); }
        geo.setDrawRange(0, n * SEG * 6); mesh.visible = n > 0; geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
        if (n) renderer.bump();
      },
    };
    function pickCell(layer) { let i = Math.random() * Math.min(layer.size, 200) | 0; for (const k of layer.cells.keys()) if (i-- === 0) { const c = cellFromKey(k, [0, 0, 0]) || k; return { x: c[0] + .5, y: c[1], z: c[2] + .5 }; } return null; }
  },
};
