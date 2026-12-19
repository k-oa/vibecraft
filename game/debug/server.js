import { inWorld, makeLiq, LIQ_EIGHTH } from '../../shared/world/coords.js';

// Operator commands (server). Flight is an ability the server grants (abilities component, sent to the player's own
// client); the anticheat can then check movement against it (server/anticheat/Validator.js).
const debugCommands = {
  name: 'debugCommands', order: 4, deps: ['ecs', 'events', 'sessions', 'commands', 'world', 'registry', 'liquids', 'system:players'],
  create({ ecs, events, sessions, commands, world, registry, liquids, 'system:players': players }) {
    const c = ecs.c;
    const ability = (name, other, label) => ({
      usage: '/' + name + ' [on|off]', help: label, op: true,
      run(s, a) {
        const ab = c.abilities.get(s.e), on = a[0] === 'on' ? true : a[0] === 'off' ? false : !ab[name];
        ab[name] = on; if (on) ab[other] = false;
        return label.split(' (')[0] + ': ' + (on ? 'ON' : 'OFF');
      },
    });
    commands.register('fly', ability('fly', 'noclip', 'Flight with collision (double-tap jump: fly/walk; jump = up, ⤓ = down)'));
    commands.register('noclip', ability('noclip', 'fly', 'Noclip flight through blocks (double-tap jump: fly/walk)'));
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
    commands.register('who', { usage: '/who', help: 'players online', run: () => [...sessions].map(o => `${o.id} ${o.name}${o.op ? ' (op)' : ''}`).join('\n') });
    return { update() {} };
  },
};

export default { systems: [debugCommands] };
