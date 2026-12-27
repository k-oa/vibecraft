// The air around the camera: fog (rain, blizzard, sandstorm, under water), what falls from the sky, wet ground, aurora,
// rainbow, screen effects (under water, drops on the lens, dust, flashes), light shafts under water, shooting stars.
// Events for other modules: 'flash' ([r, g, b], amount, fade per second).
import { THREE } from '../../../client/lib/three.js';

export default {
  name: 'air', order: 86, deps: ['terrainRenderer', 'renderer', 'sky', 'lighting', 'terrain', 'world', 'movement', 'wind', 'fall', 'particles', 'decals', 'events', 'options', 'system:weather', 'ecs', 'player', 'registry'],
  create({ terrainRenderer: TR, renderer, sky, lighting, terrain, world, movement, wind, fall, particles: P, decals, events, options, 'system:weather': weather, ecs, player, registry }) {
    const cam = renderer.cam, fx = renderer.frame.fx, A = sky.air, st = weather.state, W = { x: 0, y: 0, z: 0 }, col = new THREE.Color(), f = [1, 1, 1, 0], state = { under: false, surface: 0, depth: 0, sand: 0, fall: null, snowy: 0, biome: null, sheltered: 0, cave: null }, CV = A.cave, NOCAVE = [0, 0, 0];
    let flash = 0, fade = 4, wetGround = 0, star = null, starT = 12; events.on('flash', (c, a, k = 4) => { if (a > flash) { flash = a; fade = k; fx.flash[0] = c[0]; fx.flash[1] = c[1]; fx.flash[2] = c[2]; } });
    // light shafts: tall soft quads that hang from the surface along the sun's direction, wrapped around the camera
    const N = 44, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const h = new Float32Array(N * 4); for (let i = 0; i < h.length; i++) h[i] = Math.random(); g.setAttribute('h', new THREE.InstancedBufferAttribute(h, 4)); g.instanceCount = N;
    const rays = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { top: { value: 0 }, dir: { value: new THREE.Vector3(0, -1, 0) }, a: { value: 0 }, time: { value: 0 }, col: { value: new THREE.Color() } },
      vertexShader: `attribute vec4 h; uniform float top, time; uniform vec3 dir; varying vec2 u; varying float k; varying vec2 px;
void main(){ vec2 b = mod(h.xy * 34. - cameraPosition.xz + 17., 34.) - 17. + cameraPosition.xz; float len = 9. + h.z * 12., w = .5 + floor(h.w * 6.) * .5; vec3 p = vec3(b.x, top, b.y), to = normalize(vec3(cameraPosition.x - b.x, 0., cameraPosition.z - b.y)), s = normalize(cross(dir, to));
  u = position.xy; k = (.35 + .65 * pow(.5 + .5 * sin(time * (.4 + h.z * .7) + h.w * 40.), 2.)) * (1. - smoothstep(11., 17., length(b - cameraPosition.xz))) * smoothstep(.8, 3.5, length(b - cameraPosition.xz)); vec3 q = p + dir * len * position.y + s * position.x * w * (1. + position.y * .5); px = vec2(w, len); gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
      fragmentShader: `precision highp float; varying vec2 u, px; varying float k; uniform float a; uniform vec3 col;
void main(){ vec2 n = max(vec2(4.), floor(px * vec2(6., 4.))), q = (floor((u + vec2(.5, 0.)) * n) + .5) / n - vec2(.5, 0.); float e = abs(q.x) < .2 ? 1. : abs(q.x) < .36 ? .55 : .22, f = 1. - q.y, chk = mod(floor(u.y * n.y) + floor((u.x + .5) * n.x), 2.); f = floor(f * 5. + chk * .5) / 5.; float v = e * f * k * a; if (v < .012) discard; gl_FragColor = vec4(col * v, v); }` }));
    rays.frustumCulled = false; rays.renderOrder = 66; rays.userData.noTint = true; decals.afterWater(rays);   // after the water: seen from below, its surface would cover them

    /** height of the water surface over a point that is in water (the top of the liquid column) */
    function surfaceAt(x, y, z) { const X = Math.floor(x), Z = Math.floor(z); let Y = Math.floor(y); for (let i = 0; i < 90; i++, Y++) { const w = movement.waterHeight(X, Y, Z); if (w < 1) return Y + w; } return Y; }
    const LV = [0, 0, 0, 0], mire = (x, y, z) => { const id = world.id(x, y, z); return id && registry.mire[id]; }, edge = () => air.edge && air.edge(), air = { edge: null };
    return {
      state, surfaceAt, air,
      update(dt) {
        const p = cam.position, X = Math.floor(p.x), Y = Math.floor(p.y), Z = Math.floor(p.z), wh = movement.waterHeight(X, Y, Z), under = wh > 0 && p.y - Y < wh, cave = state.cave = terrain.under ? terrain.under(p.x, p.y, p.z) : null, day = cave ? .3 : lighting.dayLight, v = st.here || st.v; state.under = under;
        state.surface = under ? surfaceAt(p.x, p.y, p.z) : 0; state.depth = under ? state.surface - p.y : 0; const b = state.biome = cave || (terrain.biome ? terrain.biome(X, Z) : null); let snow = cave && cave.temp < -5 ? 1 : 0; if (terrain.biomeAt && !cave) for (const [n, w] of terrain.biomeAt(X, Z)) if (SNOWY(terrain, n)) snow += w; state.snowy = snow;
        const kind = p.y < 205 && !cave ? st.local(p.x, p.y, p.z) : null; lighting.levels(p.x, p.y, p.z, LV); state.sheltered += ((LV[3] >= 13 ? 0 : LV[3] >= 6 ? .5 : 1) - state.sheltered) * Math.min(1, dt * 2); const open = 1 - state.sheltered;
        // under the ground: the biome's own faint light and coloured distance, no sky unless daylight reaches the eye
        { const g = cave ? cave.glow : NOCAVE, q = Math.min(1, dt * 1.6); for (let i = 0; i < 3; i++) if (cave) CV[i] += (g[i] - CV[i]) * (CV[3] < .05 ? 1 : q); CV[3] += ((cave ? 1 : 0) - CV[3]) * Math.min(1, dt * 2.5); if (CV[3] < .01) CV[3] = 0; const U = TR.under, was = U.deep, wo = U.open; U.deep = !!cave; if (cave && (!was || (state.mt = (state.mt || 0) - dt) < 0)) { state.mt = .3; U.open = LV[3] > 0 || TR.mouthNear(p.x, p.z, 30); } state.dark = cave && LV[3] < 1 ? (state.dark || 0) + dt : 0; sky.hidden = state.dark > .15; if (was !== U.deep || wo !== U.open) renderer.bump(); }
        state.fall = v.fall > .03 ? kind : null; state.sand = kind === 'sand' ? v.fall : 0;
        wind.at(p.x, p.y, p.z, W); fall.update(dt, p, kind === 'sand' && v.fall > .05 ? 'sand' : kind, under ? 0 : v.fall, W, day);
        // fog: target colour and density, eased (leaving the water is at once)
        const H = sky.palette.now.horizon; let r = H[0], gg = H[1], bb = H[2], d = 0;
        if (under) { const l = (.14 + .86 * day) * Math.exp(-state.depth * .028); const T = b?.wet ? [.24, .46, .28] : snow > .5 ? [.2, .5, .66] : [.1, .55, .76]; r = T[0] * l; gg = T[1] * l; bb = T[2] * l; d = b?.wet ? .06 : .027; }
        else if (cave) { r = cave.fog[0]; gg = cave.fog[1]; bb = cave.fog[2]; d = .0175 * (1 - .8 * Math.min(1, LV[3] / 11)); }
        else if (state.sand > 0) { const l = .3 + .7 * day, red = b && b.top === 'red_sand'; r = (red ? .82 : .87) * l; gg = (red ? .5 : .68) * l; bb = (red ? .33 : .42) * l; d = .034 * state.sand * (.25 + .75 * open); }
        else if (kind === 'snow') d = .017 * v.fall * (.3 + .7 * open); else if (kind === 'ash') { d = .011 * v.fall; r *= .6; gg *= .55; bb *= .6; } else if (kind) d = .0042 * v.fall;
        if (!under && !kind && p.y > 205) d = 0;
        if (mire(X, Y, Z)) { r = .12; gg = .08; bb = .06; d = 1.6; f[3] = Math.max(f[3], .8); }   // the eye is in quicksand
        const k = under !== A.wasUnder ? 1 : Math.min(1, dt * (cave ? 3 : 1.5)); A.wasUnder = under; f[0] += (r - f[0]) * k; f[1] += (gg - f[1]) * k; f[2] += (bb - f[2]) * k; f[3] += (d - f[3]) * k; if (f[3] < 1e-5) f[3] = 0; for (let i = 0; i < 4; i++) A.fog[i] = f[i];
        A.under = under ? 1 : 0; wetGround += ((kind === 'rain' ? Math.min(1, v.fall * 1.6) : 0) - wetGround) * Math.min(1, dt * (kind === 'rain' && v.fall > .1 ? .15 : .03)); A.wet = wetGround < .01 ? 0 : wetGround;
        A.aurora = snow * (1 - v.fall); const sunUp = Math.max(0, Math.min(1, sky.sun[1] * 6)); A.rainbow = v.rainbow * sunUp * (kind === 'rain' || !kind ? 1 : 0) * Math.max(0, 1 - v.fall * 1.6) * (1 - .4 * v.gloom);
        { const w = Math.hypot(W.x, W.z) || 1; A.breeze = under || cave ? .25 : Math.min(2.6, w * .17); A.bx = W.x / w; A.bz = W.z / w; } A.feet = ecs.c.transform.get(player).pos;
        // screen
        fx.time += dt; fx.under += ((under ? 1 : 0) - fx.under) * Math.min(1, dt * (under ? 14 : 9)); fx.tint[0] = .28 + r * .5; fx.tint[1] = .5 + gg * .4; fx.tint[2] = .62 + bb * .4;
        const lens = !under && kind === 'rain' && open > .6 ? v.fall * (cam.rotation.x > -.4 ? 1 : .4) * .75 : 0; if (under) state.left = 1; else state.left = Math.max(0, (state.left || 0) - dt * .45); const lw = under ? 0 : Math.max(lens, state.left * .9); fx.wet += (lw - fx.wet) * Math.min(1, dt * 3); if (fx.wet < .02) fx.wet = 0;
        const dust = state.sand * .62 * (.4 + .6 * open); fx.dust[0] = f[0]; fx.dust[1] = f[1]; fx.dust[2] = f[2]; const fr = kind === 'snow' ? v.fall * .3 * open : 0; if (fr > dust) { fx.dust[0] = .9; fx.dust[1] = .96; fx.dust[2] = 1; } const ED = edge(); if (ED && ED[3] > Math.max(dust, fr)) { fx.dust[0] = ED[0]; fx.dust[1] = ED[1]; fx.dust[2] = ED[2]; } fx.dust[3] += (Math.max(dust, fr, ED ? ED[3] : 0) - fx.dust[3]) * Math.min(1, dt * 2);
        flash = Math.max(0, flash - dt * fade * Math.max(.12, flash)); fx.flash[3] = flash < .004 ? 0 : flash;
        // shafts of light
        const u = rays.material.uniforms, S = lighting.lightDir, str = under && !cave && options.values.particles > 0 ? Math.max(0, S.y) * day * (1 - .7 * v.gloom) * Math.min(1, state.depth * .7 + .3) : 0; u.a.value += (str * .9 - u.a.value) * Math.min(1, dt * 3); rays.visible = u.a.value > .01 && under;
        if (rays.visible) { u.top.value = state.surface; u.time.value += dt; u.dir.value.set(-S.x * .7, -Math.max(.4, S.y), -S.z * .7).normalize(); u.col.value.setRGB(.56, .97, .89); }
        // a shooting star now and then on clear nights
        if (star) { star.t += dt; for (let i = 0; i < 3; i++) { star.x += star.vx * dt / 3; star.y += star.vy * dt / 3; star.z += star.vz * dt / 3; P.add({ x: star.x, y: star.y, z: star.z, color: i ? 0xbfd8ff : 0xffffff, size: 3.6 * star.s, size2: .4, life: .55, kind: 1, a: .95, fade: .9 }); } if (star.t > .75) star = null; }
        else if (sky.palette.now.stars > .5 && v.cover < .75 && !under && !cave && (starT -= dt * (b?.ambient === 'stars' ? 5 : 1)) < 0) { starT = 9 + Math.random() * 22; const a = cam.rotation.y + (Math.random() - .5) * 2.2, D = 330, e = 150 + Math.random() * 120, q = Math.random() < .5 ? 1 : -1; star = { x: p.x - Math.sin(a) * D, y: p.y + e, z: p.z - Math.cos(a) * D, vx: Math.cos(a) * 230 * q, vy: -90, vz: -Math.sin(a) * 230 * q, t: 0, s: .8 + Math.random() * .7 }; }
        if (under || v.fall > .02 || fx.wet || flash) renderer.bump();
        P.update(dt, p); lighting.lightColor(ecs.c.transform.get(player).pos.x, ecs.c.transform.get(player).pos.y + 1, ecs.c.transform.get(player).pos.z, col); decals.update(dt, Math.max(col.r, col.g, col.b));
      },
    };
  },
};
const snowy = new Map(), SNOWY = (T, n) => { if (!snowy.size) for (const b of T.biomes) snowy.set(b.name, !!b.snow); return snowy.get(n); };
