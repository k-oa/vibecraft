// The river as a source of the service `current` (both sides). river(x, z) is remembered per column, and per small square of water whether it can flow.
import { cellId, cellLiquid, liqAmount, liqType, LIQ_FULL } from '../../shared/world/coords.js';
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], SQ = 6, DEEP = 6;

export function riverSource({ world, terrain, registry, liquids, rules, courses }) {
  const R = rules.current, SEA = terrain.SEA, cols = new Map(), squares = new Map(); let now = 0;
  const river = (x, z) => { const c = courses.at(x, z); if (c) return c; const k = x * 67108864 + z; let r = cols.get(k); if (r === undefined) { if (cols.size > 30000) cols.clear(); cols.set(k, r = terrain.river(x, z)); } return r; };
  const water = v => { const l = cellLiquid(v); return !!l && liqType(l) === liquids.WATER && liqAmount(l) >= LIQ_FULL / 2 && !registry.isOpaqueCube(cellId(v)); };
  /** does river water stand in this column (at any depth a gate could leave open)? */
  const wet = (x, z) => { const r = river(x, z); if (!r) return false; const top = r.top ? Math.ceil(r.top) - 1 : SEA; for (let y = top; y > top - DEEP; y--) if (water(world.cell(x, y, z))) return true; return false; };
  /** can it come from upstream and go on downstream? A walk through the water around: it must get `reach` blocks far both ways */
  function runs(x0, z0, r, above = false) {
    const seen = new Set([0]), q = [[0, 0]]; let up = false, down = false;
    for (let i = 0; i < q.length && !(up && down); i++) {
      const [a, b] = q[i], s = a * r.x + b * r.z; if (s >= R.reach) down = true; if (s <= -R.reach) up = true; const c = courses.at(x0 + a, z0 + b); if (c) { if (c.source) up = true; if (c.mouth) down = true; } if (above && up) return true;
      for (const [i2, j2] of N4) { const x = a + i2, z = b + j2, k = (x + 64) * 256 + z + 64; if (seen.has(k) || Math.abs(x * r.x + z * r.z) > R.reach + 1 || Math.abs(x * r.z - z * r.x) > R.reach * 1.6) continue; seen.add(k); if (wet(x0 + x, z0 + z)) q.push([x, z]); }
    }
    return up && down;
  }
  function open(x, z, r) {
    const X = Math.floor(x / SQ), Z = Math.floor(z / SQ), k = X * 67108864 + Z; let s = squares.get(k); if (s && s.till > now) return s.on;
    if (squares.size > 4000) squares.clear(); s = { on: runs(x, z, r), till: now + R.look * (.8 + Math.random() * .4) }; squares.set(k, s); return s.on;
  }
  const at = (x, y, z, out) => {
    const Y = Math.floor(y), X = Math.floor(x), Z = Math.floor(z), c = courses.at(X, Z); if (!c && (Y > SEA || Y < SEA - 14)) return; const r = river(X, Z); if (!r) return;
    const l = cellLiquid(world.cell(X, Y, Z)); if (l && liqType(l) === liquids.FALLING) { out.y -= R.fall; return; }   // under a waterfall
    if (c && Y >= c.top) return; if (!l || liqType(l) !== liquids.WATER || !open(X, Z, r)) return;
    out.x += r.x * r.k * R.speed; out.z += r.z * r.k * R.speed;
  };
  /** does the river still arrive at this place (whatever becomes of it below)? The place itself may be dry: at an edge it runs off as fast as it comes */
  const arrives = (x, z) => { const r = river(x, z); if (!r) return false; const top = r.top ? Math.ceil(r.top) - 1 : SEA; return [0, 1].some(d => !registry.isOpaqueCube(cellId(world.cell(x, top - d, z)))) && runs(x, z, r, true); };
  return { at, river, arrives, tick: dt => { now += dt; }, /** what was found out about dams is looked up again */ forget: () => squares.clear() };
}
