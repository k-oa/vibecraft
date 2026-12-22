import { inWorld, makeLiq, LIQ_EIGHTH } from '../../shared/world/coords.js';

// Operator commands (server). Flight is an ability the server grants (abilities component, sent to the player's own
// client); the anticheat can then check movement against it (server/anticheat/Validator.js).
const debugCommands = {
  name: 'debugCommands', order: 4, deps: ['ecs', 'events', 'sessions', 'commands', 'world', 'registry', 'liquids', 'terrain', 'seed', 'system:players', 'system:matter', 'system:fire', 'system:shock'],
  create({ ecs, events, sessions, commands, world, registry, liquids, terrain, seed: worldSeed, 'system:players': players, 'system:matter': matter, 'system:fire': fire, 'system:shock': shock }) {
    const c = ecs.c;
    const ability = (name, other, label) => ({
      usage: '/' + name + ' [on|off]', help: label, op: true,
      run(s, a) {
        const ab = c.abilities.get(s.e), on = a[0] === 'on' ? true : a[0] === 'off' ? false : !ab[name];
        ab[name] = on; if (on && other) ab[other] = false; if (name === 'god' && on) events.emit('healed', s);
        return label.split(' (')[0] + ': ' + (on ? 'ON' : 'OFF');
      },
    });
    commands.register('fly', ability('fly', 'noclip', 'Flight with collision (double-tap jump: fly/walk; jump = up, ⤓ = down)'));
    commands.register('noclip', ability('noclip', 'fly', 'Noclip flight through blocks (double-tap jump: fly/walk)'));
    commands.register('god', ability('god', null, 'Invincible (nothing hurts, no heat, cold or drowning, stamina never ends)'));
    commands.register('tp', {
      usage: '/tp x y z', help: 'teleport (~ = relative, e.g. /tp ~ ~10 ~)', op: true,
      run(s, a) {
        if (a.length !== 3) throw new Error('usage: /tp x y z');
        const p = sessions.pos(s), cur = [p.x, p.y, p.z], v = a.map((t, i) => t.startsWith('~') ? cur[i] + (+t.slice(1) || 0) : +t);
        if (v.some(Number.isNaN)) throw new Error('not a number');
        if (!inWorld(v[0], v[1], v[2])) throw new Error('that is outside the world');
        players.teleport(s, v[0], v[1], v[2]);
        return `Teleported to ${v.map(n => n.toFixed(1)).join(' ')}`;
      },
    });
    commands.register('seed', { usage: '/seed', help: 'the number this world was made from (open the page with ?seed=N to get it again)', run: () => `Seed: ${worldSeed}` });
    // sightseeing: the nearest place of a biome, above or below the ground, or a way down
    commands.register('go', {
      usage: '/go name', help: 'to the nearest biome of that name (caves too), or: /go entrance. Without a name: the list', op: true,
      run(s, a) {
        const C = terrain.caves; if (!C) throw new Error('this world has no biomes'); const all = [...terrain.biomes, ...C.list]; if (!a[0]) return 'Above: ' + terrain.biomes.map(b => b.name).join(', ') + '\nBelow: ' + C.list.map(b => b.name).join(', ') + '\nAlso: entrance, volcano, river';
        const n = a.join('_').toLowerCase(), p = sessions.pos(s), at = (x, y, z, w) => { players.teleport(s, x + .5, y, z + .5); return `${w} at ${x} ${y} ${z}`; };
        if (n === 'entrance') { let best = null, bd = 1e9; const ci = Math.floor(p.x / C.entranceCell), cj = Math.floor(p.z / C.entranceCell); for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) { const e = C.entrance(ci + i, cj + j); if (!e) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; best = e; } } if (!best) throw new Error('none near'); const x = Math.round(best.shaft ? best.x + best.R + 3 : best.ex + best.dx * 6), z = Math.round(best.shaft ? best.z : best.ez + best.dz * 6); return at(x, terrain.height(x, z) + 1, z, best.shaft ? 'A shaft' : 'A stairway down'); }
        if (n === 'river') {   // the bank of the nearest one that runs well
          for (let r = 0; r < 6000; r += 12) for (let i = 0, m = Math.max(1, Math.round(r / 6)); i < m; i++) { const x = Math.round(p.x + Math.cos(i / m * 6.283) * r), z = Math.round(p.z + Math.sin(i / m * 6.283) * r), q = terrain.river(x, z); if (!q || q.k < .7 || terrain.height(x, z) > terrain.SEA - 3) continue; for (let s = 1; s < 30; s++) for (const d of [1, -1]) { const X = Math.round(x - q.z * s * d), Z = Math.round(z + q.x * s * d), h = terrain.height(X, Z); if (h >= terrain.SEA && h < terrain.SEA + 4) { let y = h + 1; while (y < h + 30 && registry.collision[terrain.gen(X, y, Z)]) y++; return at(X, y, Z, 'River'); } } }
          throw new Error('no river near');
        }
        const b = all.find(b => b.name === n) || all.find(b => b.name.includes(n) || b.label.toLowerCase().includes(a.join(' ').toLowerCase())); if (!b) throw new Error('no such place. /go shows the list');
        if (b.shape === 'volcano') for (let r = 600; r <= 9600; r *= 2) { const v = terrain.volcanoes(p.x, p.z, r).sort((q, w) => Math.hypot(q.x - p.x, q.z - p.z) - Math.hypot(w.x - p.x, w.z - p.z))[0]; if (v) return at(v.x + 128, Math.max(terrain.SEA, terrain.height(v.x + 128, v.z)) + 1, v.z, b.label); }
        for (let r = 0; r < 12000; r += 48) for (let i = 0, m = Math.max(1, Math.round(r / 12)); i < m; i++) {
          const x = Math.round(p.x + Math.cos(i / m * 6.283) * r), z = Math.round(p.z + Math.sin(i / m * 6.283) * r);
          if (b.cave) { const q = C.at(x, z); if (q && q.b === b && q.f >= C.waterLevel && !(b.lava && q.f <= C.waterLevel) && q.k - q.f > 9 && ![1, 2, 3].some(y => terrain.gen(x, q.f + y, z) && registry.collision[terrain.gen(x, q.f + y, z)])) return at(x, q.f + 1, z, b.label); }
          else { const h = terrain.height(x, z); if (terrain.biome(x, z) === b && h > terrain.SEA && [[40, 0], [-40, 0], [0, 40], [0, -40]].every(([i, j]) => terrain.biome(x + i, z + j) === b)) { let y = h + 1; while (y < h + 60 && registry.collision[terrain.gen(x, y, z)]) y++; return at(x, y, z, b.label); } }
        }
        throw new Error('none within 12000 blocks');
      },
    });
    // building test scenes: /fill and /water (coordinates may be relative: ~, ~3)
    const coords = (s, a) => { const p = sessions.pos(s), cur = [p.x, p.y, p.z]; const v = a.map((t, i) => Math.floor(t.startsWith('~') ? cur[i % 3] + (+t.slice(1) || 0) : +t)); if (v.some(Number.isNaN)) throw new Error('not a number'); return v; };
    commands.register('fill', {
      usage: '/fill x1 y1 z1 x2 y2 z2 block [state]', help: 'set every block of a box (block = name or air; max 32768 cells)', op: true,
      run(s, a) {
        if (a.length < 7) throw new Error('usage: /fill x1 y1 z1 x2 y2 z2 block [state]');
        const [x1, y1, z1, x2, y2, z2] = coords(s, a.slice(0, 6)), id = a[6] === 'air' ? 0 : registry.id(a[6]), st = +(a[7] || 0) | 0;
        const n = (Math.abs(x2 - x1) + 1) * (Math.abs(y2 - y1) + 1) * (Math.abs(z2 - z1) + 1); if (n > 32768) throw new Error('too big: ' + n + ' cells');
        let done = 0;
        for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) for (let z = Math.min(z1, z2); z <= Math.max(z1, z2); z++) if (world.set(x, y, z, id, st)) done++;
        return `${done} blocks changed`;
      },
    });
    commands.register('water', {
      usage: '/water x1 y1 z1 [x2 y2 z2] [eighths]', help: 'put water (default 8/8) into a cell or box', op: true,
      run(s, a) {
        if (a.length !== 3 && a.length !== 4 && a.length !== 6 && a.length !== 7) throw new Error('usage: /water x y z [x2 y2 z2] [eighths]');
        const box = a.length >= 6, [x1, y1, z1] = coords(s, a.slice(0, 3)), [x2, y2, z2] = box ? coords(s, a.slice(3, 6)) : [x1, y1, z1];
        const e = Math.max(1, Math.min(8, +(a[box ? 6 : 3] || 8))); let done = 0;
        for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) for (let z = Math.min(z1, z2); z <= Math.max(z1, z2); z++) if (world.setLiquid(x, y, z, makeLiq(liquids.WATER, e * LIQ_EIGHTH))) done++;
        return `${done} cells of water`;
      },
    });
    // trying out chemistry: does a new animal, block or thing burn, conduct, get wet?
    commands.register('chem', {
      usage: '/chem fire|wet|dry|shock [radius]', help: 'set fire to, soak, dry or shock every creature, thing and machine around you (not yourself). Says what took part', op: true,
      run(s, a) {
        const r = +(a[1] || 8), p = sessions.pos(s), done = []; if (!['fire', 'wet', 'dry', 'shock'].includes(a[0])) throw new Error('usage: /chem fire|wet|dry|shock [radius]');
        for (const [e] of [...c.matter]) { const q = c.pos.get(e); if (e === s.e || !q || Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > r) continue; const ok = a[0] === 'fire' ? fire.igniteBody(e) : a[0] === 'shock' ? shock.zap(e, { by: s }) : (matter.setWet(e, a[0] === 'wet' ? 100 : 0), true); if (ok) done.push(matter.props(e).material); }
        const seen = new Set(); matter.grids.near(p.x, p.y, p.z, r, b => { if (a[0] === 'fire' && fire.igniteBlock(b.e, b.k, 1)) done.push('block'); if (a[0] === 'shock' && !seen.has(b.e) && shock.shockBlock(b.e, b.k, s)) { seen.add(b.e); done.push('machine'); } });
        return `${a[0]}: ${done.length} (${[...new Set(done)].join(', ')})`;
      },
    });
    commands.register('who', { usage: '/who', help: 'players online', run: () => [...sessions].map(o => `${o.id} ${o.name}${o.op ? ' (op)' : ''}`).join('\n') });
    return { update() {} };
  },
};

export default { systems: [debugCommands] };
