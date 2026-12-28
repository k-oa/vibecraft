import { cellKey, DIRS } from '../../shared/world/coords.js';

// Start each flood at the lowest remaining key. Battery priority then depends
// only on geometry, even after a column loads in a different order.
export function circuits(devices, height) {
  const remaining = new Set([...devices.keys()].sort((a, b) => a - b));
  const result = [];
  for (const root of remaining) {
    remaining.delete(root);
    const cells = [devices.get(root)];
    const groups = { battery: [], solar: [], dial: [], motor: [], lamp: [] };
    for (const cell of cells) {
      groups[cell.role]?.push(cell);
      for (const [dx, dy, dz] of DIRS) {
        const y = cell.y + dy;
        if (y < 0 || y >= height) continue;
        const key = cellKey(cell.x + dx, y, cell.z + dz);
        if (remaining.delete(key)) cells.push(devices.get(key));
      }
    }
    result.push({ ...groups, cells });
  }
  return result;
}

export const CAPACITY = 100;

// All motors start together or none do. A shortfall never consumes the
// remaining charge. Domestic loads only need a live supply.
export function balance(circuit, state, inSun) {
  const signal = circuit.dial.length
    ? circuit.dial.reduce((max, dial) => Math.max(max, state(dial) & 15), 0)
    : 15;
  const supply = circuit.solar.filter(inSun).length * 2;
  const stored = circuit.battery.reduce((sum, battery) => sum + CAPACITY - state(battery), 0);
  const demand = signal ? circuit.motor.length : 0;
  const available = stored + supply;
  const running = demand > 0 && available >= demand;
  return { signal, live: available > 0, running, surplus: supply - (running ? demand : 0) };
}
