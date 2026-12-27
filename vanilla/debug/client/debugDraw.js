// Debug overlays: entity hitboxes (/hitbox: players + every replicated entity with a body, sized from its prefab) and
// chunk borders (/chunk). Line drawings rebuilt only when needed.
import { THREE } from '../../../client/lib/three.js';
import { COL } from '../../../shared/world/coords.js';

export default {
  name: 'debugDraw', order: 89, deps: ['ecs', 'player', 'renderer', 'debug', 'prefabs', 'rules', 'options', 'resources'],
  create({ ecs, player, renderer, debug, prefabs, rules, options, resources }) {
    const c = ecs.c, scene = renderer.scene, P = rules.player;
    // hitboxes: a pool of unit-box outlines scaled per entity
    const edge = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), pool = [], mats = { player: 0xffffff, apple: 0xff4040, arrow: 0xffe34d, animal: 0x6cf27a, head: 0xff5d6c }, KIND = resources.critters.kinds;
    const lineMat = {}; for (const [k, col] of Object.entries(mats)) lineMat[k] = new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true });
    function boxAt(i, kind, x, y, z, w, h, d) {
      let m = pool[i]; if (!m) { m = new THREE.LineSegments(edge, lineMat.player); m.renderOrder = 10; scene.add(m); pool.push(m); }
      m.material = lineMat[kind]; m.visible = true; m.position.set(x, y + h / 2, z); m.scale.set(w, h, d); return i + 1;
    }
    // chunk borders
    let chunkLines = null, chunkKey = '';
    function buildChunk(cx, cz) {
      const pts = { y: [], r: [], b: [] }, H = 256, R = options.values.chunk;
      const vline = (arr, x, z) => arr.push(x, 0, z, x, H, z);
      const x0 = cx * COL, z0 = cz * COL;
      for (const [x, z] of [[0, 0], [COL, 0], [0, COL], [COL, COL]]) vline(pts.y, x0 + x, z0 + z);
      for (let y = 0; y <= H; y += 16) for (const [a, b, e, f] of [[0, 0, COL, 0], [COL, 0, COL, COL], [COL, COL, 0, COL], [0, COL, 0, 0]]) pts.y.push(x0 + a, y, z0 + b, x0 + e, y, z0 + f);
      for (let a = -1; a <= 2; a++) for (let b = -1; b <= 2; b++) if (a < 0 || a > 1 || b < 0 || b > 1) vline(pts.r, x0 + a * COL, z0 + b * COL);
      const rx = Math.floor(x0 / R) * R, rz = Math.floor(z0 / R) * R;
      for (const [x, z] of [[0, 0], [R, 0], [0, R], [R, R]]) vline(pts.b, rx + x + .02, rz + z + .02);
      const g = new THREE.Group();
      for (const [k, col] of [['y', 0xffe34d], ['r', 0xff5050], ['b', 0x4da6ff]]) {
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts[k], 3));
        const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: .9 })); l.renderOrder = 10; g.add(l);
      }
      return g;
    }
    return {
      update() {
        let n = 0;
        if (debug.hitbox) {
          for (const [e, t] of c.transform) n = boxAt(n, 'player', t.pos.x, t.pos.y, t.pos.z, P.halfWidth * 2, P.height, P.halfWidth * 2);
          for (const [e, pf, p] of ecs.query('prefab', 'rpos')) {
            const cr = c.critter && c.critter.get(e), k = cr && KIND[cr.kind];   // animals and goblins: the body, and the head (blows on it count double)
            if (k) { n = boxAt(n, 'animal', p.x, p.y, p.z, k.w * 2, k.h, k.w * 2); if (k.head) { const [f, y, r] = k.head; n = boxAt(n, 'head', p.x + Math.sin(cr.yaw) * f, p.y + y - r, p.z + Math.cos(cr.yaw) * f, r * 2, r * 2, r * 2); } continue; }
            const ph = prefabs.has(pf.name) && prefabs.get(pf.name).components.phys, r = Math.max(.1, (ph && ph.radius || 0) * 2);
            n = boxAt(n, mats[pf.name] ? pf.name : 'arrow', p.x, p.y - r / 2, p.z, r, r, r);
          }
        }
        for (let i = n; i < pool.length; i++) pool[i].visible = false;
        if (debug.chunk) {
          const p = c.transform.get(player).pos, cx = Math.floor(p.x / COL), cz = Math.floor(p.z / COL), key = cx + ',' + cz + ',' + options.values.chunk;
          if (key !== chunkKey) { if (chunkLines) scene.remove(chunkLines); chunkLines = buildChunk(cx, cz); scene.add(chunkLines); chunkKey = key; }
        } else if (chunkLines) { scene.remove(chunkLines); chunkLines = null; chunkKey = ''; }
        if (n || chunkLines) renderer.bump();
      },
    };
  },
};
