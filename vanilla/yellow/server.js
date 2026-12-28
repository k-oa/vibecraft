import { cellId, cellKey, cellState, colOf, COL } from '../../shared/world/coords.js';
import { balance, CAPACITY, circuits } from './circuit.js';

const yellow = {
  name: 'yellow', order: 55.54,
  deps: ['world', 'registry', 'events', 'cellStates', 'system:rotation', 'system:time', 'system:use'],
  create({ world, registry, events, cellStates, 'system:rotation': rotation, 'system:time': time, 'system:use': use }) {
    const devices = new Map();
    const power = cellStates.layer('yellow');
    const roles = registry.defs.map(d => d?.yellow);
    const off = registry.id('yellow:lamp'), on = registry.id('yellow:lamp_on');
    const state = p => cellState(world.cell(p.x, p.y, p.z));
    let dirty = false, networks = [];

    function index(x, y, z, id, old) {
      const role = roles[id];
      if (role === roles[old]) return;
      const key = cellKey(x, y, z);
      if (role) devices.set(key, { x, y, z, role });
      else devices.delete(key);
      if (roles[old]) power.set(x, y, z, 0);
      dirty = true;
    }
    events.on('blockChanged', index);
    events.on('columnLoaded', col => {
      for (const i of col.changed) {
        const id = cellId(col.cell(i));
        if (roles[id]) index(col.cx * COL + (i & 15), i >> 8, col.cz * COL + (i >> 4 & 15), id);
      }
    });
    events.on('columnUnloading', col => {
      for (const [key, p] of devices) {
        if (colOf(p.x) !== col.cx || colOf(p.z) !== col.cz) continue;
        devices.delete(key);
        dirty = true;
      }
    });

    function inSun({ x, y, z }) {
      if (time.night(.25)) return false;
      for (let h = y + 1; h < world.H; h++) if (world.id(x, h, z)) return false;
      return true;
    }

    // Store spent units in the block state so a freshly placed battery is full.
    function settle(network) {
      const { live, signal, running, surplus } = balance(network, state, inSun);
      let remaining = surplus;
      for (const battery of network.battery) {
        if (!remaining) break;
        const spent = state(battery);
        const next = Math.max(0, Math.min(CAPACITY, spent - remaining));
        remaining -= spent - next;
        if (next !== spent) world.set(battery.x, battery.y, battery.z, registry.id('yellow:battery'), next);
      }
      const value = live ? signal + 1 : 0;
      if (network.value !== value) {
        for (const p of network.cells) power.set(p.x, p.y, p.z, value);
        network.value = value;
      }
      for (const p of network.lamp) {
        const target = live ? on : off;
        if (world.id(p.x, p.y, p.z) !== target) world.set(p.x, p.y, p.z, target);
      }
      for (const motor of network.motor) motor.speed = running ? signal : 0;
    }

    rotation.drives.set('yellowMotor', n => {
      if (n.e) return null;
      const speed = devices.get(cellKey(n.x, n.y, n.z))?.speed;
      return speed ? { push: speed * 4, hold: 4, limit: speed } : null;
    });

    use.block('yellow', {
      start(s, p, back) {
        if (p.e) return s.say('Yellow circuits need stationary blocks.');
        const role = roles[p.id];
        if (role === 'dial') {
          const next = (p.state + (back ? 15 : 1)) & 15;
          world.set(p.x, p.y, p.z, p.id, next);
          return s.say('Yellow dial = ' + next);
        }
        const value = power.get(p.x, p.y, p.z);
        const info = [value ? 'Yellow signal = ' + (value - 1) : 'Yellow network offline'];
        if (role === 'battery') info.push('charge ' + (CAPACITY - p.state) + '/' + CAPACITY);
        if (role === 'solar') info.push(inSun(p) ? 'generating' : 'dark or covered');
        if (role === 'motor') info.push(devices.get(cellKey(p.x, p.y, p.z))?.speed ? 'driving' : 'idle');
        s.say(info.join(' | '));
      },
    });

    // Settle even without rotors so domestic circuits keep working on their own.
    events.on('beforeRotationStep', () => {
      if (dirty) {
        networks = circuits(devices, world.H);
        dirty = false;
      }
      for (const network of networks) settle(network);
    });
    return {};
  },
};

export default { systems: [yellow] };
