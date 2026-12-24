import { places } from './places.js';
import { inWorld, makeLiq, LIQ_EIGHTH } from '../../shared/world/coords.js';

// Operator commands (server). Flight is an ability the server grants (abilities component, sent to the player's own
// client); the anticheat can then check movement against it (server/anticheat/Validator.js).
const debugCommands = {
  name: 'debugCommands', order: 4, deps: ['ecs', 'events', 'sessions', 'commands', 'world', 'registry', 'liquids', 'terrain', 'physics', 'seed', 'system:players', 'system:matter', 'system:fire', 'system:shock'],
  create({ ecs, events, sessions, commands, world, registry, liquids, terrain, physics, seed: worldSeed, 'system:players': players, 'system:matter': matter, 'system:fire': fire, 'system:shock': shock }) {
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
    // ---- where things are, and going there (server/services/Commands.js: how things and arguments work)
    commands.where = s => sessions.pos(s); const P = places(terrain, registry), away = (s, q) => { const p = sessions.pos(s); return Math.round(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)); }, whole = q => `${Math.floor(q.x)} ${Math.floor(q.y)} ${Math.floor(q.z)}`;
    if (P) { for (const name of Object.values(P.names).flat()) commands.thing(name, { kind: 'place', find(s) { const q = P.find(name, sessions.pos(s)); if (!q) throw new Error(`No ${name.replace(/_/g, ' ')} anywhere near`); return q; } }); for (const [a, b] of [['camp', 'goblin_camp'], ['cave', 'entrance']]) commands.thing(a, { ...commands.things.get(b), hidden: true }); }
    for (const n of ['me', 'here']) commands.thing(n, { kind: 'player', find: s => ({ ...sessions.pos(s), label: 'You' }) });
    commands.finder((name, s) => { const o = [...sessions].find(o => o !== s && o.name.toLowerCase() === name) || (s.name.toLowerCase() === name ? s : null); return o && { kind: 'player', name, label: o.name, find: () => ({ ...sessions.pos(o), label: o.name }) }; });
    const where = () => P ? `Above: ${P.names.above.join(', ')}\nBelow: ${P.names.below.join(', ')}\nStructures: ${P.names.structures.join(', ')}\nAlso: river, entrance (a way down), any mob, any player` : 'This world has no biomes: x y z, any mob, any player';
    /** beside a mob, not inside it */
    function beside(q) { if (q.beside) for (const dy of [0, 1, -1, 2]) for (let i = 0; i < 8; i++) { const x = q.x + Math.sin(i * .7854) * q.beside, z = q.z + Math.cos(i * .7854) * q.beside, y = Math.floor(q.y + dy + .01); if (!physics.overlaps(x - .3, y, z - .3, x + .3, y + 1.8, z + .3)) return { x, y, z }; } return q; }
    const go = name => ({ usage: `/${name} position`, help: name === 'go' ? 'the same as /tp. Alone: the names of all places' : 'go there: x y z (~ = from here), a place, a mob or a player. /tp river   /tp goblin   /tp ~ ~10 ~', op: true, args: ['position?'], run(s, [to]) {
      if (!to) return where(); const q = beside(to); if (!inWorld(q.x, q.y, q.z)) throw new Error('that is outside the world'); const d = away(s, q); players.teleport(s, q.x, q.y, q.z); return to.label ? `${to.label} at ${whole(to)}, ${d} blocks from where you were` : `Teleported to ${[q.x, q.y, q.z].map(v => v.toFixed(1)).join(' ')}`;
    } });
    commands.register('tp', go('tp')); commands.register('go', go('go'));
    commands.register('position', { usage: '/position thing', help: 'where the nearest one is. For places the name is enough: /river', op: true, args: ['position'], run: (s, [q]) => `${q.label ? q.label + ' at ' : ''}${whole(q)}, ${away(s, q)} blocks away` });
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
