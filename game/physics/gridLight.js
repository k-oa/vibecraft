// Light of the glowing blocks of a machine, baked into the machine's own blocks: the light engine of the world (shared/lighting/LightEngine.js) run over
// the machine's cells, in the machine's own coordinates, whenever its blocks change. So walls of the machine block it and it turns with the machine.
// What the machine throws on the world around it is dynamic light, like a torch in somebody's hand (client.js: light.addSource).
import { createLightEngine, lightRegion } from '../../shared/lighting/LightEngine.js';
import { kx, ky, kz, key } from './cells.js';

const PAD = 2, MOST = 1.5e6;   // air around the machine that light may go through; cells of the largest box

export function createGridLight({ registry, liquids, shapes }) {
  const engine = createLightEngine(registry, liquids, shapes); let R = null, A = null, ST = null, LQ = null;
  /** does this block light the world? (the same answer as the engine's: a solid cube keeps its light to itself) */
  const glows = id => registry.lightEmit[id] > 0 && registry.lightOpacity[id] < 15;
  return {
    glows,
    /** cells: Map key -> {id, state}. -> null (nothing glows) or {level(x, y, z): r << 8 | g << 4 | b, or -1 inside a solid block} */
    bake(cells) {
      let any = false; const a = [256, 256, 256], b = [-1, -1, -1];
      for (const [k, c] of cells) { if (glows(c.id)) any = true; [kx(k), ky(k), kz(k)].forEach((v, i) => { if (v < a[i]) a[i] = v; if (v > b[i]) b[i] = v; }); }
      if (!any) return null;
      const [WX, HY, WZ] = a.map((v, i) => b[i] - v + 1 + 2 * PAD), n = WX * HY * WZ, [ox, oy, oz] = a.map(v => v - PAD); if (n > MOST) return null;
      if (!A || A.length < n) { A = new Uint8Array(n); ST = new Uint8Array(n); LQ = new Uint16Array(n); } else { A.fill(0, 0, n); ST.fill(0, 0, n); }
      const at = (x, y, z) => y - oy + HY * (x - ox) + HY * WX * (z - oz);
      for (const [k, c] of cells) { const i = at(kx(k), ky(k), kz(k)); A[i] = c.id; ST[i] = c.state; }
      R = lightRegion(WX, WZ, HY, R); Object.assign(R, { a: A, st: ST, lq: LQ, top: HY, yLow: 0 }); engine.prepare(R); engine.block(R);
      const L = new Int16Array(n); for (let i = 0; i < n; i++) L[i] = R.M[i] & 64 ? -1 : R.blk[i];
      return { level: (x, y, z) => x < ox || y < oy || z < oz || x >= ox + WX || y >= oy + HY || z >= oz + WZ ? 0 : L[at(x, y, z)] };
    },
    /** smooth light (0..1 per channel) of a corner p of a face that looks along axis ax (sign s): the mean of the four cells in front of it, like the terrain's */
    corner(baked, p, ax, s, out) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, q = [0, 0, 0], E = .01; q[ax] = Math.floor(p[ax] + s * E); let r = 0, g = 0, b = 0, n = 0; const l = [];
      for (let i = 0; i < 4; i++) { q[u] = Math.floor(p[u] + (i & 1 ? E : -E)); q[v] = Math.floor(p[v] + (i & 2 ? E : -E)); l[i] = baked.level(q[0], q[1], q[2]); }
      for (let i = 0; i < 4; i++) { if (l[i] < 0 || l[i ^ 1] < 0 && l[i ^ 2] < 0) continue; r += l[i] >> 8; g += l[i] >> 4 & 15; b += l[i] & 15; n++; }   // round a corner of walls no light comes
      const k = 1 / (15 * Math.max(1, n)); out[0] = r * k; out[1] = g * k; out[2] = b * k; return out;
    },
    /** the cells that shine on the world: the brightest first, not right beside each other, at most `most` */
    sources(cells, most = 16) {
      const l = []; for (const [k, c] of cells) if (glows(c.id)) { const e = registry.lightEmit[c.id]; l.push({ k, c, x: kx(k), y: ky(k), z: kz(k), emit: [e >> 8, e >> 4 & 15, e & 15] }); }
      const sum = o => o.emit[0] + o.emit[1] + o.emit[2], out = []; l.sort((p, q) => sum(q) - sum(p) || p.k - q.k);
      for (const o of l) { if (out.length >= most) break; if (!out.some(q => Math.abs(q.x - o.x) + Math.abs(q.y - o.y) + Math.abs(q.z - o.z) < 3 && String(q.emit) === String(o.emit))) out.push(o); } return out;
    },
  };
}
