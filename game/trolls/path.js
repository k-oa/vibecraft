// Finding a way for something as big as a troll (server): three blocks wide, four high. An A* search over places where the whole body fits, not just its
// middle, so it never plans a way through a gap it cannot pass. Leaves and other soft things (materials.json: crumples) are no obstacle, only a little
// slower: it walks through them (trample). Two blocks up is a step for it, water up to the hips is waded through, deeper water is swum.
// Quick, because the ground under a search is turned into bits first: one number per column (32 heights), the nine columns under a body put together
// with "or" give one number per place, and "does it fit here" is a shift and a mask.
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], HIGH = 4, BELOW = 12, WADE = 2;

export function makeWalker({ world, physics, registry }) {
  const soft = id => !!(id && registry.def(id)?.props?.crumples), fl = Math.floor;
  /** the land around y as bits; good for one search */
  function survey(y) {
    const base = fl(y) - BELOW, col = new Map(), place = new Map(), key = (x, z) => x * 65536 + z;
    function column(x, z) {
      const k = key(x, z); let c = col.get(k); if (c) return c; let hard = 0, leaf = 0, wet = 0;
      for (let i = 0; i < 32; i++) { const Y = base + i; if (world.liquid(x, Y, z)) wet |= 1 << i; const id = world.id(x, Y, z); if (!id || !physics.solidCell(x, Y, z)) continue; if (soft(id)) leaf |= 1 << i; else hard |= 1 << i; }
      col.set(k, c = [hard, leaf, wet]); return c;
    }
    function at(x, z) { const k = key(x, z); let p = place.get(k); if (p) return p; let h = 0, l = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const c = column(x + i, z + j); h |= c[0]; l |= c[1]; } place.set(k, p = [h, l, column(x, z)[2]]); return p; }
    const mask = (b, n) => ((1 << n) - 1) << b;
    /** the height (bit) one stands on at x, z coming from height b, or -1. up: how high it can step */
    const floats = (p, q) => !!(p[2] & 1 << q) && !!(p[2] & 1 << q + 1) && !(p[2] & 1 << q + WADE);   // deep water carries it, hips under the surface
    function stand(x, z, b, up = floats(at(x, z), b) ? 3 : 2, down = 4) {
      const p = at(x, z); for (let q = b + up; q >= b - down; q--) { if (q < 1 || q > 31 - HIGH) continue; if (p[2] & 1 << q + WADE || !(p[0] & 1 << q - 1) && !floats(p, q)) continue; const top = Math.min(31, Math.max(q, b) + HIGH); if (p[0] & mask(q, top - q)) continue; return q; } return -1;
    }
    return { base, stand, cost: (x, z, b) => { const p = at(x, z), l = p[1] >>> b & 15; return (l ? .8 : 0) + (p[2] & 1 << b ? 1.2 : 0) + (p[2] & 1 << b && !(p[0] & 1 << b - 1) ? 2 : 0); }, ground: (x, z, Y) => { const b = fl(Y + .3) - base; return stand(x, z, b, 1, 4); } };
  }
  const L = {
    soft, survey,
    /** can it walk straight from a to b (points with x, y, z; the feet)? */
    straight(a, b, S = survey(a.y)) {
      let h = S.ground(fl(a.x), fl(a.z), a.y); if (h < 0) return false; const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / .45); if (d > 26) return false; let X = fl(a.x), Z = fl(a.z);
      for (let i = 1; i <= n; i++) { const x = fl(a.x + (b.x - a.x) * i / n), z = fl(a.z + (b.z - a.z) * i / n); if (x === X && z === Z) continue; h = S.stand(x, z, h); if (h < 0) return false; X = x; Z = z; } return true;
    },
    /** a way from p to within `near` of q: {pts: [{x, y, z}], whole}; whole = false: only to the closest place it can reach. null: it cannot move at all */
    find(p, q, near = 2.2, most = 1100) {
      const S = survey(p.y), sx = fl(p.x), sz = fl(p.z); let s0 = null; for (const [i, j] of [[0, 0], ...DIRS]) { const h = S.ground(sx + i, sz + j, p.y); if (h >= 0) { s0 = [sx + i, sz + j, h]; break; } } if (!s0) return null;
      const key = (x, z, h) => ((x - sx + 128) * 256 + (z - sz + 128)) * 32 + h, est = (x, z) => { const a = Math.abs(x + .5 - q.x), b = Math.abs(z + .5 - q.z); return (Math.max(a, b) + .414 * Math.min(a, b)) * 1.15; };
      const nodes = [], best = new Map(), heap = [], lift = (i, v) => { while (i > 0) { const u = i - 1 >> 1; if (nodes[heap[u]].f <= nodes[v].f) break; heap[i] = heap[u]; i = u; } heap[i] = v; };
      const push = n => { nodes.push(n); heap.push(0); lift(heap.length - 1, nodes.length - 1); }, pop = () => { const t = heap[0], v = heap.pop(); if (heap.length) { let i = 0; for (;;) { let u = i * 2 + 1; if (u >= heap.length) break; if (u + 1 < heap.length && nodes[heap[u + 1]].f < nodes[heap[u]].f) u++; if (nodes[heap[u]].f >= nodes[v].f) break; heap[i] = heap[u]; i = u; } heap[i] = v; } return t; };
      push({ x: s0[0], z: s0[1], h: s0[2], g: 0, f: est(s0[0], s0[1]), from: -1 }); best.set(key(...s0), 0); let end = 0, close = 1e9, whole = false;
      for (let n = 0; heap.length && n < most; n++) {
        const i = pop(), a = nodes[i]; if (a.g > best.get(key(a.x, a.z, a.h)) + 1e-6) continue; const d = Math.hypot(a.x + .5 - q.x, a.z + .5 - q.z), dy = Math.abs(S.base + a.h - q.y), miss = d + dy * .6; if (miss < close) { close = miss; end = i; } if (d <= near && dy < 3.5) { end = i; whole = true; break; }
        for (const [dx, dz] of DIRS) {
          const x = a.x + dx, z = a.z + dz; if (Math.abs(x - sx) > 100 || Math.abs(z - sz) > 100) continue; const h = S.stand(x, z, a.h); if (h < 0) continue; if (dx && dz && (S.stand(a.x + dx, a.z, a.h) < 0 || S.stand(a.x, a.z + dz, a.h) < 0)) continue;   // no cutting corners
          const g = a.g + (dx && dz ? 1.414 : 1) + Math.abs(h - a.h) * .5 + (h > a.h + 1 ? 1.5 : 0) + S.cost(x, z, h), k = key(x, z, h); if (g >= (best.get(k) ?? 1e9)) continue; best.set(k, g); push({ x, z, h, g, f: g + est(x, z), from: i });
        }
      }
      const pts = []; for (let i = end; i >= 0; i = nodes[i].from) pts.push({ x: nodes[i].x + .5, y: S.base + nodes[i].h, z: nodes[i].z + .5 }); pts.reverse(); return { pts, whole };
    },
    /** everything soft that the body (feet at p, w half as wide, h high) touches is gone */
    trample(p, w = 1.5, h = 5, most = 40) {
      let n = 0; for (let y = fl(p.y + .05); y <= fl(p.y + h); y++) for (let x = fl(p.x - w); x <= fl(p.x + w); x++) for (let z = fl(p.z - w); z <= fl(p.z + w); z++) { if (n >= most) return n; const id = world.id(x, y, z); if (id && soft(id) && physics.solidCell(x, y, z)) { world.set(x, y, z, 0); n++; } } return n;
    },
    /** a place next to p where the body fits, if it is stuck in something */
    room(p, w, h) { for (const u of [0, .55, 1.05, 2.05]) for (const r of [0, .6, 1.2, 2]) for (let i = 0; i < (r ? 8 : 1); i++) { const x = p.x + Math.sin(i * .785) * r, z = p.z + Math.cos(i * .785) * r, y = p.y + u; if (!physics.overlaps(x - w, y, z - w, x + w, y + h, z + w)) return { x, y, z }; } return null; },
  };
  return L;
}
