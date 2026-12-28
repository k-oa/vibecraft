// Volcanoes: a smoke column over the crater that you can see from far away, sparks, and an eruption every few minutes
// (everybody sees the same one: it follows the weather clock). Rumble and thrown embers; the danger itself is the heat.
const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0], EVERY = 260, LAST = 26;
export default {
  name: 'volcano', order: 85.8, deps: ['renderer', 'terrain', 'particles', 'options', 'sound', 'events', 'system:weather', 'system:air', 'system:lighting'],
  create({ renderer, terrain, particles: P, options, sound, events, 'system:weather': weather, 'system:air': air, 'system:lighting': light }) {
    const cam = renderer.cam; let scan = 0, list = [], smoke = 0, bombs = 0, rumble = 0;
    return { update(dt) {
      if (!terrain.volcanoes || renderer.stage) return; const p = cam.position; if ((scan -= dt) < 0) { scan = 3; list = terrain.volcanoes(p.x, p.z, 620); }
      if (!list.length || air.state.cave) return; const t = weather.state.v.t, k = options.values.particles;
      for (const v of list) {
        const d = Math.hypot(v.x - p.x, v.z - p.z), erupts = (t + v.x * 7 % EVERY + EVERY) % EVERY < LAST;
        smoke += dt * k * (erupts ? 11 : 3.2); while (smoke >= 1) { smoke--; const s = R(5, 9) * (erupts ? 1.4 : 1); P.add({ x: v.x + R(-7, 7), y: v.y + 3, z: v.z + R(-7, 7), vy: R(4, 6.5) * (erupts ? 1.7 : 1), color: pick(erupts ? [0x3e3546, 0x4a3f52, 0xfb6b1d, 0x5a4e5e] : [0x5a4e5e, 0x7f708a, 0x4a3f52]), size: s, size2: s * 3.2, life: R(9, 13), wind: .8, drag: .12, kind: 2, a: .62, fade: .7 }); }
        if (d < 260) { bombs += dt * k * (erupts ? 60 : 3); while (bombs >= 1) { bombs--; P.add({ x: v.x + R(-9, 9), y: v.y + 1, z: v.z + R(-9, 9), vx: R(-13, 13) * (erupts ? 1 : .3), vy: erupts ? R(16, 34) : R(4, 9), vz: R(-13, 13) * (erupts ? 1 : .3), color: pick([0xfb6b1d, 0xf9c22b, 0xe83b3b, 0xffd08a]), size: erupts ? R(.35, 1.1) : .3, size2: .1, life: erupts ? R(3, 5) : 1.6, g: 13, kind: 0, floor: d < 60, fade: .3 }); } }
        if (erupts && d < 420 && (rumble -= dt) < 0) { rumble = R(.8, 2.4); sound.play('thunder', { vol: Math.max(.15, 1 - d / 420) * .7, pitch: .55, verb: true, gap: 0 }); if (d < 140) events.emit('shake', .25 * (1 - d / 140)); }
        if (d < 40) light.addSource(v.x, v.y + 2, v.z, [15, 7, 2]);
      }
    } };
  },
};
