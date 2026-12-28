// Where to sit: on a ledge the legs dangle over it (which way, how far to the rim), on level ground anywhere. How it looks: the clips `sit.*` (client/anim/clips/gestures.js); life.js changes them.
const S = Math.sin, wrap = a => Math.atan2(S(a), Math.cos(a));
const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** the nearest ledge around somebody: {yaw, d} (blocks from the middle of the body to the rim) or null */
export function ledge(physics, p, yaw) {
  let best = null, bs = 9; const solid = (x, y, z) => physics.solidAt(x, y, z);
  for (const [x, z] of DIRS) for (let d = 0; d <= .95; d += .05) {
    const X = p.x + x * d, Z = p.z + z * d; if (solid(X, p.y + .3, Z)) break; if (solid(X, p.y - .2, Z) || solid(X, p.y - .9, Z)) continue; if (solid(X + x * .45, p.y - .4, Z + z * .45) || solid(X + x * .5, p.y + .3, Z + z * .5) || !solid(X - x * .3, p.y - .2, Z - z * .3)) break;
    const a = Math.atan2(x, z), w = d + Math.abs(wrap(a - yaw)) * .12; if (w < bs) { bs = w; best = { yaw: a, d }; } break;
  }
  return best;
}
