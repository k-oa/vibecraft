// Where belts are and how fast their bands go (both sides, the same code): the source of the service `carry`.
import { cellKey, cellFromKey, cellId, cellState } from '../../shared/world/coords.js';
import { beltTop, beltWay, carries, isSlope } from '../../shared/world/belts.js';
import { fromSpin } from '../rotation/shared.js';
export function beltField({ world, physics, registry, spin, carry, rules }) {
  const ID = registry.id('belt'), F = Math.floor, R = rules.belts.radius, all = new Set(), ways = [], c3 = [0, 0, 0];
  const way = st => ways[st] ||= beltWay(st);
  carry.addSource((x, y, z, out) => {
    if (!all.size) return false; const X = F(x), Z = F(z);
    for (let Y = F(y + .3); Y > y - 2; Y--) {
      const v = world.cell(X, Y, Z); if (cellId(v) !== ID) continue; const st = cellState(v); if (!carries(st)) continue; const top = beltTop(st, x - X, z - Z); if (top === null) continue;
      const h = y - Y - top; if (h < -.3 || h > .62) continue;   // on a slope one stands on the highest point under one's feet, the wider the higher
      const w = fromSpin(spin.get(X, Y, Z)) * R, d = way(st); out.x = d.x * w; out.y = d.y * w; out.z = d.z * w; out.top = Y + top; out.slope = isSlope(st); out.h = h; return true;
    }
    return false;
  });
  /** is there a belt within r of a point? */
  carry.near = (x, y, z, r) => { for (const k of all) { cellFromKey(k, c3); if (Math.abs(c3[0] + .5 - x) < r + 1 && Math.abs(c3[1] + .5 - y) < r + 1 && Math.abs(c3[2] + .5 - z) < r + 1) return true; } return false; };
  return { ID, all, way, /** a cell changed */ set(x, y, z, id, st) { const k = cellKey(x, y, z); if (id === ID) { all.add(k); if (isSlope(st)) physics.tall = true; } else all.delete(k); } };
}
