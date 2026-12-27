// What drifts through the air of each biome (biomes.json "ambient"): pollen, falling leaves and petals, spores, snow glitter,
// fireflies, wisps, embers, sprinkles... They appear around the camera, only where the sky or the trees are open.
const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
// rate = per second at full setting; day / night = share by time; near = spawn radius; y = [low, high] around the camera; make(p) = particle
const KINDS = {
  pollen: { rate: 9, day: 1, night: .15, make: () => ({ color: pick([0xfff6c9, 0xffffff, 0xffe9a0]), size: .05, life: R(4, 7), vy: .05, sway: .3, wind: .25, a: .85, fade: .4 }) },
  leaves: { rate: 3.5, day: 1, night: .7, high: true, make: () => ({ color: pick([0x91db69, 0x5fb85a, 0xc7d95a]), size: .14, life: R(5, 8), vy: -.9, sway: .8, wind: .5, kind: 3, spin: R(-2, 2), floor: true, lit: true }) },
  autumn: { rate: 11, day: 1, night: .8, high: true, make: () => ({ color: pick([0xf79617, 0xfb6b1d, 0xe83b3b, 0xf9c22b, 0xcd683d]), size: .17, life: R(6, 9), vy: -.9, sway: .9, wind: .5, kind: 3, spin: R(-2, 2), floor: true, lit: true }) },
  petals: { rate: 17, day: 1, night: .8, high: true, make: () => ({ color: pick([0xfca7d1, 0xfdcbe0, 0xf68db8, 0xffffff]), size: .12, life: R(6, 9), vy: -.7, sway: .9, wind: .6, kind: 3, spin: R(-2, 2), floor: true, lit: true }) },
  spores: { rate: 9, day: .6, night: 1, make: () => ({ color: pick([0xbfe8c0, 0xd9c7f2, 0x9ff0d0]), size: .09, life: R(4, 7), vy: .22, sway: .25, wind: .15, kind: 1, a: .8, fade: .5 }) },
  snow: { rate: 14, day: 1, night: 1, high: true, make: () => ({ color: 0xffffff, size: .06, life: R(5, 8), vy: -.8, sway: .5, wind: .5, floor: true, a: .9 }) },
  sparkle: { rate: 10, day: 1, night: 1, make: () => ({ color: pick([0xffffff, 0xbfe9ff, 0xe3c7ff]), size: .16, size2: .02, life: R(.6, 1.4), kind: 1, a: 1, fade: .5 }) },
  dust: { rate: 6, day: 1, night: .5, low: true, make: () => ({ color: pick([0xf0d9a8, 0xe6c088]), size: .06, life: R(2, 4), vy: .1, wind: .8, a: .6, fade: .5 }) },
  fireflies: { rate: 7, day: .12, night: 1.3, low: true, make: () => ({ color: pick([0xe8ff7a, 0xc8ff5a, 0xfff08a]), size: .17, life: R(3, 6), vy: R(-.05, .12), sway: .7, kind: 1, a: 1, fade: .45 }) },
  wisps: { rate: 7, day: .7, night: 1.2, make: () => ({ color: pick([0x8ff8e2, 0x8fd3ff, 0xc8a8ff, 0xff9ee0]), size: .22, size2: .05, life: R(3, 6), vy: .25, sway: .6, kind: 1, a: .9, fade: .5 }) },
  gold: { rate: 10, day: 1, night: 1, make: () => ({ color: pick([0xffe08a, 0xfff3c0, 0xf9c22b]), size: .13, size2: .03, life: R(3, 6), vy: .12, sway: .3, wind: .2, kind: 1, a: .95, fade: .5 }) },
  stars: { rate: 10, day: .7, night: 1.2, make: () => ({ color: pick([0xffffff, 0xcfd3ff, 0xffd6f5]), size: .18, size2: .03, life: R(2, 4), vy: .3, kind: 1, a: 1, fade: .5 }) },
  embers: { rate: 12, day: 1, night: 1, low: true, make: () => ({ color: pick([0xff9d4d, 0xffd166, 0xff6b3d]), size: .12, size2: .03, life: R(2, 4), vy: R(.7, 1.5), sway: .6, wind: .4, kind: 1, a: 1, fade: .5 }) },
  sprinkles: { rate: 9, day: 1, night: 1, high: true, make: () => ({ color: pick([0xff6fa8, 0x6fd3ff, 0xffe066, 0x9be86a, 0xc79bff]), size: .09, life: R(5, 8), vy: -.9, sway: .4, wind: .3, spin: 2, rot: R(0, 6), floor: true, lit: true }) },
  fluff: { rate: 9, day: 1, night: .7, make: () => ({ color: pick([0xffffff, 0xf4e8ff, 0xffeaf3]), size: .14, life: R(5, 8), vy: -.12, sway: .5, wind: .5, kind: 2, a: .8, fade: .4 }) },
  bubbles: { rate: 6, day: 1, night: 1, low: true, make: () => ({ color: pick([0xc0ffd8, 0xbfe9ff, 0xffd6f5]), size: .1, size2: .22, life: R(3, 6), vy: .5, sway: .4, wind: .25, kind: 2, a: .4, fade: .1 }) },
  glitch: { rate: 12, day: 1, night: 1, make: () => ({ color: pick([0xff2bd6, 0x2bffea, 0xfff22b, 0x111111]), size: R(.08, .3), life: R(.1, .5), a: .9, fade: .05 }) },
  sparks: { rate: 5, day: 1, night: 1, make: () => ({ color: pick([0x8ff8e2, 0xffffff, 0xc8a8ff]), size: .12, size2: .02, life: R(.15, .5), vx: R(-3, 3), vy: R(-2, 3), vz: R(-3, 3), kind: 1, a: 1, fade: .3 }) },
  drips: { rate: 6, day: 1, night: 1, high: true, make: () => ({ color: pick([0x8fd3ff, 0xbfe9ff]), size: .07, life: 2.4, g: 12, floor: true, a: .8, lit: true }) },
  steam: { rate: 9, day: 1, night: 1, low: true, make: () => ({ color: 0xf4f6ff, size: .4, size2: 1.5, life: R(2.5, 4.5), vy: .55, wind: .3, kind: 2, a: .16, fade: .6 }) },
};
export default {
  name: 'drifting', order: 85.7, deps: ['renderer', 'terrain', 'particles', 'options', 'lighting', 'system:air', 'fall', 'physics', 'wind', 'world', 'registry', 'atlas', 'ecs', 'player'],
  create({ renderer, terrain, particles: P, options, lighting, 'system:air': air, physics, wind, world, registry, atlas, ecs, player }) {
    const cam = renderer.cam, LV = [0, 0, 0, 0]; let acc = 0, storm = 0, torn = 0; const leaf = new Set(registry.defs.filter(d => d && registry.isCutoutCube(d.id) && d.material === 'foliage').map(d => d.id)); const W = { x: 0, y: 0, z: 0 };
    return { update(dt) {
      if (air.state.sand > .1 && !renderer.stage) { storm += dt * 13 * air.state.sand * options.values.particles; const p = cam.position; wind.at(p.x, p.y, p.z, W); const w = Math.hypot(W.x, W.z) || 1; while (storm >= 1) { storm--; const o = R(-16, 16), back = R(6, 15); P.add({ x: p.x - W.x / w * back - W.z / w * o, y: p.y + R(-2, 7), z: p.z - W.z / w * back + W.x / w * o, vx: W.x * .8, vz: W.z * .8, color: pick([0xf2cf96, 0xd9a866, 0xe6bb7c]), size: R(1.5, 3), size2: R(3, 5), life: 1.6, wind: .9, kind: 2, a: .1, fade: .7, lit: true }); } }
      // a strong wind tears leaves off the trees around you: each flies from a real leaf block, in its colours
      if (!air.state.under && !air.state.cave && !renderer.stage) {
        const p = cam.position; wind.at(p.x, p.y, p.z, W); const w = Math.hypot(W.x, W.z); torn += dt * Math.max(0, Math.min(1, (w - 4.2) / 7)) * 260 * options.values.particles;
        for (let n = 0; torn >= 1 && n < 12; n++) { torn--; const x = Math.floor(p.x + R(-22, 22)), y = Math.floor(p.y + R(-3, 13)), z = Math.floor(p.z + R(-22, 22)), id = world.id(x, y, z); if (!leaf.has(id) || P.n > 1000) continue; const c = atlas.palette(id); P.add({ x: x + R(0, 1), y: y + R(-.1, 1), z: z + R(0, 1), vx: W.x * .4, vy: R(-.3, .8), vz: W.z * .4, color: pick(c), size: R(.13, .2), life: R(2.5, 4.5), g: .7, sway: 1.1, wind: .95, drag: 1.4, kind: 3, spin: R(-6, 6), floor: true, lit: true }); }
        torn = Math.min(torn, 24);
      }
      const b = air.state.biome, k = b && KINDS[b.ambient]; if (!k || air.state.under || renderer.stage || air.state.sand > .3) { acc = 0; return; }
      const day = Math.min(1, lighting.dayLight * 1.3), p = cam.position; acc += dt * k.rate * (1 + (ecs.c.view.get(player)?.calm || 0)) * options.values.particles * (k.night + (k.day - k.night) * day) * (1 + (P.n > 900 ? -1 : 0));
      while (acc >= 1) {
        acc--; const a = Math.random() * 6.283, r = 2 + Math.sqrt(Math.random()) * 15, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; const cave = air.state.cave; if ((terrain.zone ? terrain.zone(x, p.y, z) : b).ambient !== b.ambient) continue;
        const hall = cave && terrain.caves.at(Math.floor(x), Math.floor(z)); if (cave && !hall) continue; const g = hall ? hall.f + 1 : terrain.height(Math.floor(x), Math.floor(z)) + 1, y = k.low ? Math.max(g, cave ? terrain.caves.waterLevel + 1 : terrain.SEA) + Math.random() * 2.2 : p.y + (k.high ? R(1, 8) : R(-3, 4)); if (Math.abs(y - p.y) > 14 || physics.pointSolid(x, y, z) || !cave && lighting.levels(x, y, z, LV)[3] < 4) continue;
        P.add({ x, y, z, ...k.make() });
      }
    } };
  },
};
