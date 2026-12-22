// The sound bed: wind by height and weather, rain (dull under a roof), surf near water, fire crackle, crickets at night, and a
// very sparse generated tune whose scale follows the hour and the biome.
const SCALES = { day: [0, 2, 4, 7, 9], night: [0, 3, 5, 7, 10], cold: [0, 2, 3, 7, 8], weird: [0, 2, 4, 6, 8, 10], elf: [0, 2, 4, 6, 7, 9, 11], cute: [0, 4, 5, 7, 11] };
const MOOD = { candy_land: 'cute', toy_box: 'cute', cotton_hills: 'cute', glitchlands: 'weird', dry_reef: 'weird', chess_fields: 'weird', elven_vale: 'elf', lumen_depths: 'elf', crystal_caverns: 'elf', lush_caves: 'elf', mushroom_hollow: 'cute', slime_caverns: 'cute', magnetic_caves: 'weird', spider_nest: 'cold', dripstone_halls: 'night', lost_city: 'night', magma_depths: 'night', primordial: 'weird', sunken_grotto: 'cold', cherry_grove: 'elf', star_plains: 'elf', sky_isles: 'elf' };
export default {
  name: 'sounds', order: 89, deps: ['sound', 'renderer', 'system:air', 'system:weather', 'wind', 'lighting', 'movement', 'cellStates', 'events', 'ecs', 'player'],
  create({ sound, renderer, 'system:air': air, 'system:weather': weather, wind, lighting, movement, cellStates, events, ecs, player }) {
    const cam = renderer.cam, W = { x: 0, y: 0, z: 0 }, fire = cellStates.layer('fire'); let t = 0, near = 0, burn = 0, cr = 0; events.on('tool', () => sound.play('ui', { vol: .5 }));
    return { update(dt) {
      const p = cam.position, s = air.state, v = weather.state.here || weather.state.v, open = s.cave ? .12 : 1 - s.sheltered * .75; wind.at(p.x, p.y, p.z, W); const w = Math.hypot(W.x, W.y, W.z), b = ecs.c.body.get(player), own = b ? Math.hypot(b.vx, b.vy, b.vz) : 0;
      if ((t -= dt) < 0) { t = .5; near = 0; for (let i = 0; i < 24 && near < 1; i++) { const a = i * 2.4, r = 2 + i * .7, X = Math.floor(p.x + Math.cos(a) * r), Z = Math.floor(p.z + Math.sin(a) * r); for (let y = -4; y <= 0; y++) if (movement.waterHeight(X, Math.floor(p.y) + y, Z)) { near = Math.max(near, 1 - r / 20); break; } }
        burn = 0; if (fire.size) for (let i = -5; i <= 5; i += 1) for (let j = -5; j <= 5; j += 1) for (let k = -2; k <= 3; k++) if (fire.get(Math.floor(p.x) + i, Math.floor(p.y) + k, Math.floor(p.z) + j)) burn = Math.max(burn, 1 - Math.hypot(i, j, k) / 7); }
      const U = s.under ? 1 : 0; sound.under(U); sound.loop('wind', U ? .1 : Math.min(1, w * .055 + (b && b.glide ? own * .05 : Math.max(0, own - 9) * .05)) * open); sound.loop('gust', U ? 0 : Math.max(0, Math.min(1, w * .06 - .28)) * open);
      sound.loop('rain', s.fall === 'rain' ? v.fall * (U ? .3 : open) : 0); sound.loop('sand', s.sand * open); sound.loop('water', U ? .75 : near * .35); sound.loop('fire', burn);
      const day = lighting.dayLight, night = day < .45; if (night && !U && !s.cave && s.snowy < .5 && v.fall < .1 && (cr -= dt) < 0) { cr = .5 + Math.random() * 1.8; const a = Math.random() * 6.28; sound.play('cricket', { x: p.x + Math.cos(a) * 9, y: p.y - 1, z: p.z + Math.sin(a) * 9, vol: .8 }); }
      if (s.cave && !U && (cr -= dt) < 0) { cr = 1.2 + Math.random() * 4; const a = Math.random() * 6.28; sound.play('drip', { x: p.x + Math.cos(a) * 8, y: p.y, z: p.z + Math.sin(a) * 8, vol: .7, pitch: .7 + Math.random() * .7, verb: true }); }
      sound.music(dt, SCALES[s.snowy > .5 ? 'cold' : s.cave && s.cave.scale || MOOD[s.biome?.name] || (night ? 'night' : 'day')], night ? 196 : 220); sound.update(dt);
    } };
  },
};
