import { places } from './places.js';
import { inWorld, makeLiq, LIQ_EIGHTH } from '../../shared/world/coords.js';

// Operator commands (server). Flight is an ability the server grants (abilities component, sent to the player's own
// client); the anticheat can then check movement against it (server/anticheat/Validator.js).
const debugCommands = {
  name: 'debugCommands', order: 4, deps: ['ecs', 'events', 'sessions', 'commands', 'world', 'registry', 'liquids', 'terrain', 'physics', 'seed', 'system:chunkLoader', 'system:critters', 'system:players', 'system:matter', 'system:fire', 'system:shock'],
  create({ ecs, events, sessions, commands, world, registry, liquids, terrain, physics, seed: worldSeed, 'system:chunkLoader': loader, 'system:critters': crit, 'system:players': players, 'system:matter': matter, 'system:fire': fire, 'system:shock': shock }) {
    const c = ecs.c;
    const ability = (name, other, label) => ({
      usage: '/' + name + ' [on|off]', help: label, op: true,
      run(s, a) {
        const ab = c.abilities.get(s.e), on = a[0] === 'on' ? true : a[0] === 'off' ? false : !ab[name];
        ab[name] = on; if (on && other) ab[other] = false; if (name === 'god' && on) events.emit('healed', s);
        return label.split(' (')[0] + ': ' + (on ? 'ON' : 'OFF');
      },
    });
    sessions.on('creative', (s, m) => {
      if (!s.op) return m.on && s.say('Only an operator can play in creative mode');
      c.abilities.get(s.e).creative = m.on;
    });
    commands.register('fly', ability('fly', 'noclip', 'Flight with collision (double-tap jump: fly/walk; jump = up, ⤓ = down)'));
    commands.register('noclip', ability('noclip', 'fly', 'Noclip flight through blocks (double-tap jump: fly/walk)'));
    commands.register('god', ability('god', null, 'Invincible (nothing hurts, no heat, cold or drowning, stamina never ends)'));
    // ---- where things are, and going there (server/services/Commands.js: how things and arguments work)
    commands.where = s => sessions.pos(s); const P = places(terrain, registry), away = (s, q) => { const p = sessions.pos(s); return Math.round(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)); }, whole = q => `${Math.floor(q.x)} ${Math.floor(q.y)} ${Math.floor(q.z)}`;
    if (P) { for (const name of Object.values(P.names).flat()) commands.thing(name, { kind: 'place', find(s) { const q = P.find(name, sessions.pos(s)); if (!q) throw new Error(`No ${name.replace(/_/g, ' ')} anywhere near`); return q; } }); for (const [a, b] of [['camp', 'goblin_camp'], ['goblins', 'goblin_camp']]) commands.thing(a, { ...commands.things.get(b), hidden: true }); }
    const who = (o, s) => { const p = sessions.pos(o), q = sessions.pos(s); return { e: o.e, player: o, x: p.x, y: p.y, z: p.z, d: Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z), label: o === s ? 'You' : o.name, w: .3, h: 1.8 }; };
    for (const n of ['me', 'here']) commands.thing(n, { kind: 'player', find: s => who(s, s) });
    commands.finder((name, s) => { const o = [...sessions].find(o => o !== s && o.name.toLowerCase() === name) || (s.name.toLowerCase() === name ? s : null); return o && { kind: 'player', name, label: o.name, find: s => who(o, s) }; });
    const where = () => P ? `Above: ${P.names.above.join(', ')}\nBelow: ${P.names.below.join(', ')}\nStructures: ${P.names.structures.join(', ')}\nAlso: entrance (a way down), any mob, any player` : 'This world has no biomes: x y z, any mob, any player';
    /** beside a mob, not inside it */
    function beside(q) { if (q.beside) for (const dy of [0, 1, -1, 2]) for (let i = 0; i < 8; i++) { const x = q.x + Math.sin(i * .7854) * q.beside, z = q.z + Math.cos(i * .7854) * q.beside, y = Math.floor(q.y + dy + .01); if (!physics.overlaps(x - .3, y, z - .3, x + .3, y + 1.8, z + .3)) return { x, y, z }; } return q; }
    /** everybody of a list to one place: each gets a spot of its own around it, on the ground where there is some, fish in water */
    function flock(s, to, list) {
      list = [...list].sort((a, b) => !!b.player - !!a.player || a.w - b.w); const near = q => Math.hypot(q.x - to.x, q.z - to.z) < 55, staying = [...sessions].some(o => !list.some(q => q.player === o) && near(sessions.pos(o)));
      if (!staying && !list.some(q => q.player)) throw new Error('Nobody would be there: mobs only live near players. Take yourself along: + me'); loader.loadAround(to.x, to.z, 3); const taken = [], solid = (x, y, z) => physics.solidCell(Math.floor(x), Math.floor(y), Math.floor(z));
      const spot = q => {
        const w = q.w + .05, fits = (x, y, z) => !physics.overlaps(x - w, y + .01, z - w, x + w, y + q.h, z + w) && !taken.some(t => Math.abs(t.x - x) < t.w + w && Math.abs(t.z - z) < t.w + w && y < t.y + t.h && t.y < y + q.h), stands = (x, y, z) => q.swims ? !!world.liquid(Math.floor(x), Math.floor(y), Math.floor(z)) : solid(x, y - .1, z);
        for (const sure of [true, false]) for (let r = to.beside || 0; r < 16; r += Math.max(.7, w)) for (let i = 0, n = Math.max(1, Math.round(r * 6.283 / Math.max(.8, w * 2))); i < n; i++) {
          const x = to.x + Math.sin(i / n * 6.283) * r, z = to.z + Math.cos(i / n * 6.283) * r; if (!sure) { if (fits(x, to.y, z)) return { x, y: to.y, z }; continue; }
          for (const dy of [0, 1, -1, 2, -2, 3, -3]) { const y = dy ? Math.floor(to.y) + dy : to.y; if (stands(x, y, z) && fits(x, y, z)) return { x, y, z }; }
        }
        return { x: to.x, y: to.y, z: to.z };
      };
      for (const q of list) { const p = spot(q); taken.push({ ...p, w: q.w, h: q.h }); if (q.player) players.teleport(q.player, p.x, p.y, p.z); else crit.place(q.e, p.x, p.y, p.z); }
    }
    const go = name => ({ usage: `/${name} position`, help: name === 'go' ? 'the same as /tp. Alone: the names of all places' : 'go there: /tp river   /tp goblin (the nearest)   /tp me+0,20,0   /tp ~ ~10 ~. Others too: /troll.1 + me /tp river   /list goblin /tp me', op: true, subject: true, args: ['position?'], run(s, [to], list) {
      if (!to) return where(); if (!inWorld(to.x, to.y, to.z)) throw new Error('that is outside the world'); const name = to.label ? `${to.label} at ${whole(to)}` : whole(to);
      if (list) { flock(s, to, list); return { text: `${commands.count(list)}: now ${to.player ? 'with ' + to.label.toLowerCase() : 'at ' + name}`, list }; }
      const q = beside(to), d = away(s, q); players.teleport(s, q.x, q.y, q.z); return `${to.label ? '' : 'Teleported to '}${name}, ${d} blocks from where you were`;
    } });
    commands.register('tp', go('tp')); commands.register('go', go('go'));
    commands.register('position', { usage: '/position thing', help: 'where the nearest one is. For places the name is enough: /river', op: true, args: ['position'], run: (s, [q]) => `${q.label ? q.label + ' at ' : ''}${whole(q)}, ${away(s, q)} blocks away` });
    commands.register('biome', {
      usage: '/biome', help: 'the biome you stand in, what kind of land it is and the numbers that chose it',
      run(s) {
        if (!terrain.fieldsAt) throw new Error('this world has no biomes'); const p = sessions.pos(s), x = Math.floor(p.x), z = Math.floor(p.z), q = terrain.fieldsAt(x, z), b = terrain.biomes[q.biome], cave = terrain.under?.(p.x, p.y, p.z);
        return `${b.label} (${b.name})${cave ? ', under it: ' + cave.label : ''}\nLand: ${q.cls}, ${q.h - terrain.SEA} blocks above the sea${q.water ? ', water at ' + q.water : ''}\nTemperature ${q.t.toFixed(2)}, humidity ${q.m.toFixed(2)}, continentalness ${q.c.toFixed(2)}, erosion ${q.e.toFixed(2)}, weirdness ${q.w.toFixed(2)}`;
      },
    });
    commands.register('seed', { usage: '/seed', help: 'the number this world was made from (open the page with ?seed=N to get it again)', run: () => `Seed: ${worldSeed}` });
    // building test scenes
    const cell = q => [Math.floor(q.x), Math.floor(q.y), Math.floor(q.z)];
    commands.register('fill', {
      usage: '/fill position position block [state]', help: 'set every block of a box (block = name or air; max 32768 cells)', op: true, args: ['position', 'position', 'word', 'number?'],
      run(s, [a, b, block, state = 0]) {
        const [x1, y1, z1] = cell(a), [x2, y2, z2] = cell(b), id = block === 'air' ? 0 : registry.id(block), st = state | 0;
        const n = (Math.abs(x2 - x1) + 1) * (Math.abs(y2 - y1) + 1) * (Math.abs(z2 - z1) + 1); if (n > 32768) throw new Error('too big: ' + n + ' cells');
        let done = 0;
        for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) for (let z = Math.min(z1, z2); z <= Math.max(z1, z2); z++) if (world.set(x, y, z, id, st)) done++;
        return `${done} blocks changed`;
      },
    });
    commands.register('water', {
      usage: '/water position [position] [eighths]', help: 'put water (default 8/8) into a cell or box', op: true, args: ['position', 'position?', 'number?'],
      run(s, [a, b = a, n = 8]) {
        const [x1, y1, z1] = cell(a), [x2, y2, z2] = cell(b), e = Math.max(1, Math.min(8, n)); let done = 0;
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
