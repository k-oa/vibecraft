import { inWorld } from '../../shared/world/coords.js';

// Operator commands (server). Flight is an ability the server grants (abilities component, sent to the player's own
// client); the anticheat can then check movement against it (server/anticheat/Validator.js).
const debugCommands = {
  name: 'debugCommands', order: 4, deps: ['ecs', 'events', 'sessions', 'commands', 'system:players'],
  create({ ecs, events, sessions, commands, 'system:players': players }) {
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
    commands.register('who', { usage: '/who', help: 'players online', run: () => [...sessions].map(o => `${o.id} ${o.name}${o.op ? ' (op)' : ''}`).join('\n') });
    return { update() {} };
  },
};

export default { systems: [debugCommands] };
