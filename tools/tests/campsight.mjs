// Only for tests: does the plan of a camp leave its places free and in sight of each other? (Goblins find their way with vanilla/critters/path.js.)
// Ways through a goblin camp. Tents (open at the front), the fence (four gaps), the fire, the stash and the stump are simple shapes; between
// them lie some forty points (tent corners and doors, both sides of the gaps, around the round things) with every pair that sees each other joined.
// The shortest routes are worked out once per plan, since all camps of a kind have the same plan (worked out when the first goblin asks). way(x, z, tx, tz, plan) -> the next point to walk to (camp
// coordinates). Small things in the way (posts, totems, pumpkins) are left to bumping into them and stepping aside.
import {
  CAMP as PLAIN
} from '../../shared/worldgen/goblincamp.js';
const W = 3.6,
  BACK = -2.9,
  FRONT = 1.9,
  DOOR = 1.5,
  GAP = .19;
const local = (t, x, z) => {
    const a = x - t.x - .5,
      b = z - t.z - .5;
    return [a * t.dx + b * t.dz, a * t.dz + b * t.dx];
  },
  world = (t, u, w) => [t.x + .5 + u * t.dx + w * t.dz, t.z + .5 + u * t.dz + w * t.dx];
const inTent = ([u, w]) => Math.abs(w) < W && u > BACK && u < FRONT;
/** does the straight line cross the box of a tent? (both ends outside) */
function cuts([u, w], [U, V]) {
  let a = 0,
    b = 1;
  for (const [p, d, lo, hi] of [
      [u, U - u, BACK, FRONT],
      [w, V - w, -W, W]
    ]) {
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return false;
      continue;
    }
    let s = (lo - p) / d,
      e = (hi - p) / d;
    if (s > e)[s, e] = [e, s];
    a = Math.max(a, s);
    b = Math.min(b, e);
  }
  return b - a > 1e-6;
}

function graph(CAMP) {
  const Q = CAMP.radius,
    rounds = [
      [CAMP.fire[0] + .5, CAMP.fire[1] + .5, 2.1],
      [.5, .5, 1.3],
      [CAMP.stump[0] + .5, CAMP.stump[1] + .5, .95]
    ];

  function sees(ax, az, bx, bz) {
    for (const t of CAMP.tents) {
      const A = local(t, ax, az),
        B = local(t, bx, bz),
        a = inTent(A),
        b = inTent(B);
      if (a && b) continue;
      if (a || b) {
        const [i, o] = a ? [A, B] : [B, A];
        if (o[0] <= FRONT) return false;
        if (Math.abs(i[1] + (o[1] - i[1]) * (FRONT - i[0]) / (o[0] - i[0])) > DOOR) return false;
      } else if (cuts(A, B)) return false;
    }
    const dx = bx - ax,
      dz = bz - az,
      L2 = dx * dx + dz * dz || 1e-9;
    for (const [x, z, r] of rounds) {
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)),
        d = Math.hypot(ax + dx * u - x, az + dz * u - z);
      if (d < r && d < Math.min(Math.hypot(ax - x, az - z), Math.hypot(bx - x, bz - z)) - .05) return false;
    }
    // the fence: where the line crosses the ring there has to be a gap
    const cx = ax - .5,
      cz = az - .5,
      h = (cx * dx + cz * dz) / L2,
      q = h * h - (cx * cx + cz * cz - Q * Q) / L2;
    if (q > 0)
      for (const s of [-1, 1]) {
        const u = -h + s * Math.sqrt(q);
        if (u <= 0 || u >= 1) continue;
        const g = Math.atan2(cz + dz * u, cx + dx * u);
        if (!CAMP.gaps.some(e => Math.abs(Math.atan2(Math.sin(g - e), Math.cos(g - e))) < GAP)) return false;
      }
    return true;
  }
  const P = [];
  for (const t of CAMP.tents)
    for (const [u, w] of [
        [2.6, 0],
        [2.6, -4.2],
        [2.6, 4.2],
        [-3.5, -4.2],
        [-3.5, 4.2],
        [.4, 0]
      ]) P.push(world(t, u, w));
  for (const a of CAMP.gaps)
    for (const r of [Q - 1.3, Q + 1.3]) P.push([.5 + Math.cos(a) * r, .5 + Math.sin(a) * r]);
  for (let i = 0; i < 10; i++) P.push([.5 + Math.cos((i + .5) * .6283) * (Q + 2.6), .5 + Math.sin((i + .5) *
    .6283) * (Q + 2.6)
  ]); // round the outside
  for (const [x, z, r] of rounds)
    for (let i = 0; i < 6; i++) P.push([x + Math.cos(i * 1.0472) * (r * 1.16 + .3), z + Math.sin(i * 1.0472) * (r *
      1.16 + .3)]);
  const N = P.length,
    E = P.map(a => P.map((b, j) => j).filter(j => P[j] !== a && sees(...a, ...P[j]))),
    D = P.map((a, i) => P.map((b, j) => i === j ? 0 : sees(...a, ...b) ? Math.hypot(a[0] - b[0], a[1] - b[1]) :
      1e6));
  for (let k = 0; k < N; k++)
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++)
        if (D[i][k] + D[k][j] < D[i][j]) D[i][j] = D[i][k] + D[k][j];

  function way(x, z, tx, tz) {
    if (Math.hypot(x, z) > Q + 16 || sees(x, z, tx, tz)) return [tx, tz];
    const T = [];
    for (let j = 0; j < N; j++) {
      const d = Math.hypot(P[j][0] - tx, P[j][1] - tz);
      if (sees(...P[j], tx, tz)) T.push([j, d]);
    }
    if (!T.length) return [tx, tz];
    const rest = i => {
      let e = 1e9;
      for (const [j, f] of T) e = Math.min(e, D[i][j] + f);
      return e;
    };
    let best = null,
      bd = 1e6;
    for (let i = 0; i < N; i++) {
      const d = Math.hypot(P[i][0] - x, P[i][1] - z);
      if (d > bd) continue;
      if (d < .5) {
        if (!sees(x, z, ...P[i])) continue;
        if (T.some(q => q[0] === i)) return [tx, tz];
        for (const j of E[i]) {
          const e = d + D[i][j] + rest(j);
          if (e < bd) {
            bd = e;
            best = P[j];
          }
        }
        continue;
      } // standing on it: on to the next one
      const e = rest(i);
      if (d + e < bd && sees(x, z, ...P[i])) {
        bd = d + e;
        best = P[i];
      }
    }
    return best || [tx, tz];
  }
  return { way, sees };
}
const made = new Map(),
  of = plan => {
    let g = made.get(plan);
    if (!g) made.set(plan, g = graph(plan));
    return g;
  };
export const way = (x, z, tx, tz, plan = PLAIN) => of(plan).way(x, z, tx, tz),
  sees = (ax, az, bx, bz, plan = PLAIN) => of(plan).sees(ax, az, bx, bz);
