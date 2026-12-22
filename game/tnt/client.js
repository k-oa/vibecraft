// TNT (client): the lit block (it swells, blinks and hisses faster and faster) and the explosion: flash, light, a shock
// ring over the ground, a boiling fireball that turns into smoke, sparks with trails, chips of the blocks that were there,
// scorched ground, camera shake and sound. Under water: a dome of bubbles and a column of water.
import { THREE } from '../../client/lib/three.js';
import { tintObject } from '../../client/render/lighting/Lighting.js';
const FIRE = [0xffffff, 0xfff1b8, 0xffd166, 0xff9d4d, 0xff6b3d], SMOKE = [0x3e3546, 0x625565, 0x7f708a, 0x9babb2];

const tntView = {
  name: 'tntView', order: 62, deps: ['ecs', 'net', 'renderer', 'atlas', 'registry', 'lighting', 'particles', 'splashes', 'decals', 'sound', 'events', 'movement', 'physics', 'system:lighting'],
  create({ ecs, net, renderer, atlas, registry, lighting, particles: P, splashes, decals, sound, events, movement, physics, 'system:lighting': light }) {
    const c = ecs.c, lit = new Map(), col = new THREE.Color(), blasts = [], ID = registry.id('tnt'), cam = renderer.cam;
    ecs.onRemove('primed', e => { const m = lit.get(e); if (m) { renderer.scene.remove(m.g); m.g.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); lit.delete(e); } });
    const ringMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { a: { value: 1 }, col: { value: new THREE.Color(1, .85, .6) } }, vertexShader: 'varying vec2 u; void main(){ u = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform float a; uniform vec3 col; void main(){ float n = 5. + (1. - a) * 22., r = length((floor(u * n) + .5) / n), k = r > .97 ? 0. : r > .86 ? 1. : r > .74 ? .5 : 0.; k *= floor(a * 5. + .9) / 5.; gl_FragColor = vec4((r > .86 ? vec3(1., .95, .72) : vec3(.98, .47, .12)) * k, k); }' });
    const ringGeo = new THREE.PlaneGeometry(2, 2); ringGeo.rotateX(-Math.PI / 2);
    const ballMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { a: { value: 1 } }, vertexShader: 'varying vec3 n, v; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = p.xyz; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec3 n, v; uniform float a; void main(){ float r = 1. - abs(dot(normalize(floor(normalize(n) * 9. + .5)), normalize(v))), k = (r > .72 ? .8 : r > .5 ? .34 : r > .3 ? .12 : 0.) * a; gl_FragColor = vec4(vec3(1., .82, .5) * k, k); }' }), ballGeo = new THREE.SphereGeometry(1, 24, 16);
    net.on('explosion', m => {
      const { x, y, z, power: p, wet } = m, d = cam.position.distanceTo(col.v = new THREE.Vector3(x, y, z)), at = { x, y, z };
      events.emit('shake', Math.max(0, 1.15 - d / 42)); events.emit('flash', [1, .95, .8], Math.max(0, .55 - d / 60), 5); sound.play('boom', { ...at, far: 160, vol: wet ? .7 : 1.2, pitch: wet ? .7 : 1, verb: true, gap: 60 });
      if (wet) {
        P.burst(60, { ...at, color: [0xffffff, 0xc7f0ff, 0x8fd3ff], size: .22, size2: .08, life: 1.1, vy: 5, drag: 1.6, a: .8 }, { p: .8, v: 6 });
        let sy = y; while (sy < y + 40 && movement.waterHeight(Math.floor(x), Math.floor(sy), Math.floor(z)) === 1) sy++; sy = Math.floor(sy) + .9;
        if (sy - y < 14) { splashes.crown(x, sy, z, 1, 3.4, 5.5, 1.1); splashes.crown(x, sy, z, 1.4, 5.5, 2.4, 1.3, .1); splashes.crown(x, sy, z, .7, .5, 7.5, 1, .22); splashes.drops(90, { x, y: sy, z, vy: 9, size: .22 }, { p: .9, v: 3.4, vy: 5 }); for (let i = 0; i < 3; i++) decals.add({ x, y: sy + .02, z, size: 1, size2: 9 + i * 6, life: 1.6 + i * .5, a: .8, kind: 1 }); decals.add({ x, y: sy + .02, z, size: 2, size2: 9, life: 2.2, a: .7, kind: 4 }); sound.play('splash', { x, y: sy, z, far: 60 }); }
        return;
      }
      const ring = new THREE.Mesh(ringGeo, ringMat.clone()), ball = new THREE.Mesh(ballGeo, ballMat.clone()); for (const o of [ring, ball]) { o.position.set(x, y + (o === ring ? -.2 : 0), z); o.renderOrder = 68; o.frustumCulled = false; o.userData.noTint = true; renderer.scene.add(o); }
      blasts.push({ x, y, z, p, t: 0, ring, ball });
      P.add({ ...at, color: 0xffe0a0, size: p * 4, size2: p * 6, life: .28, kind: 1, a: .9, fade: .9 });
      P.burst(46, { ...at, color: FIRE, size: p * .28, size2: p * .5, life: .55, drag: 4.5, vy: 1.5, kind: 2, a: .95, fade: .7 }, { p: p * .25, v: p * 4.6 });
      P.burst(38, { ...at, color: FIRE.slice(2), size: p * .5, size2: p * .9, life: .5, drag: 4, kind: 1, a: .7, fade: .8 }, { p: p * .3, v: p * 3 });
      P.burst(40, { ...at, color: SMOKE, size: p * .3, size2: p * .75, life: 2.6, drag: 2.1, vy: 2.4, g: -.5, wind: .5, kind: 2, a: .62, fade: .75 }, { p: p * .4, v: p * 1.7, life: .5 });
      P.burst(44, { ...at, color: [0xffffff, 0xffe9a0, 0xffb347], size: .15, size2: .03, life: 1.2, vy: 6, g: 13, kind: 1, floor: true, bounce: .45 }, { v: 13, vy: 8, life: .5 });
      for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, s = p * 2.6; P.add({ x: x + Math.cos(a), y: y - .3, z: z + Math.sin(a), vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: .5, color: 0xc9b9a8, size: .5, size2: 1.5, life: 1 + Math.random() * .5, drag: 2.6, kind: 2, a: .45, fade: .8, lit: true }); }
      for (const id of m.ids) P.burst(3, { ...at, color: atlas.palette(id), size: .2, size2: .12, life: 2.6, vy: 8, g: 20, floor: true, bounce: .35, spin: 6, lit: true }, { p: p * .5, v: 8, vy: 5, rot: true });
    });
    const ground = (x, y, z) => { for (let h = Math.floor(y); h > y - 9; h--) if (physics.solidCell(Math.floor(x), h, Math.floor(z))) return h + 1; return null; };
    return { update(dt) {
      for (const [e, p, r] of ecs.query('primed', 'rpos')) {
        let m = lit.get(e); if (!m) { const g = new THREE.Group(), b = atlas.blockModel(ID, .98, 0), w = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })); w.userData.noTint = true; g.add(b, w); renderer.scene.add(g); m = { g, w, b, left: p.fuse, hiss: 0 }; lit.set(e, m); }
        m.left -= dt; const near = Math.max(0, Math.min(1, 1 - m.left / .45)), k = Math.sin(m.left * m.left * 5) * .5 + .5; m.g.position.set(r.x, r.y, r.z); m.g.scale.setScalar(1 + near * near * .28 + .03 * k); m.w.material.opacity = Math.max(k > .6 ? .55 : 0, near * .9); tintObject(m.b, lighting.lightColor(r.x, r.y, r.z, col));
        light.addSource(r.x, r.y + .6, r.z, [12, 8, 3]); if (Math.random() < dt * 60) P.add({ x: r.x, y: r.y + .55, z: r.z, vx: (Math.random() - .5) * 2.4, vy: 1.5 + Math.random() * 2.2, vz: (Math.random() - .5) * 2.4, color: Math.random() < .5 ? 0xfff1b8 : 0xffa94d, size: .1, size2: .02, life: .4, g: 7, kind: 1 });
        if (Math.random() < dt * 9) P.add({ x: r.x, y: r.y + .6, z: r.z, vy: 1, color: 0x9babb2, size: .12, size2: .4, life: .9, kind: 2, a: .4, wind: .5 }); if ((m.hiss -= dt) <= 0) { m.hiss = .09; sound.play('fuse', { x: r.x, y: r.y, z: r.z }); }
        renderer.bump();
      }
      for (let i = blasts.length; i--;) { const b = blasts[i], T = .5; b.t += dt; if (!b.mark && b.t > .3) { b.mark = true; const gy = ground(b.x, b.y, b.z); if (gy !== null) decals.add({ x: b.x, y: gy + .02, z: b.z, size: b.p * 1.6, life: 60, a: .6, color: 0x1c1420, kind: 3 }); } const k = Math.min(1, b.t / T), e = 1 - (1 - k) ** 3; b.ring.scale.setScalar(.5 + e * b.p * 3.6); b.ring.material.uniforms.a.value = (1 - k) * 1.1; b.ball.scale.setScalar(.4 + e * b.p * 1.9); b.ball.material.uniforms.a.value = (1 - k) ** 1.5; const l = Math.round(15 * (1 - k)); if (l > 0) light.addSource(b.x, b.y + 1, b.z, [l, Math.round(l * .8), Math.round(l * .4)]); if (k >= 1) { for (const o of [b.ring, b.ball]) { renderer.scene.remove(o); o.material.dispose(); } blasts.splice(i, 1); } renderer.bump(); }
    } };
  },
};
export default { systems: [tntView] };
