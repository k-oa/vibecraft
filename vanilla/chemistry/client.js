// What the elements look like on things and creatures (client), whatever they are: flames and light on what burns, drips, a darker look and wet spots on
// the ground behind what is wet, arcs around what is live. Every entity with one of the components burning / wet / charged gets them, so a new animal or a new
// thing needs nothing here. (Blocks: vanilla/fire and vanilla/electricity draw their layers, vanilla/physics those of machines.)
//   system:elementsView: addSize(e => [half width, height, bottom above its position, lives in water] | null) for what is not a prefab with a size
//                        own(e => true) for those whose flames another module draws itself (a club burns at its tip)
import { cellId } from '../../shared/world/coords.js';
const FIRE = [0xfbff86, 0xf9c22b, 0xfb6b1d, 0xe83b3b], R = (a, b) => a + Math.random() * (b - a), VIEW = 60;

const elementsView = {
  name: 'elementsView', order: 61.5, deps: ['ecs', 'player', 'prefabs', 'renderer', 'particles', 'decals', 'arcs', 'sound', 'ui', 'physics', 'world', 'registry', 'movement', 'system:lighting'],
  create({ ecs, player, prefabs, renderer, particles: P, decals, arcs, sound, ui, physics, world, registry, movement, 'system:lighting': light }) {
    const c = ecs.c, cam = renderer.cam, sizes = [], owners = [], drip = new Map(), body = prefabs.get('player').size, box = { x: 0, y: 0, z: 0, w: 0, h: 0, swims: false }; let shown = -1;
    /** where an entity is and how big: box, or null when it is too far away */
    function find(e) {
      const q = c.transform.get(e)?.pos || c.rpos.get(e); if (!q) return null; let s = null; for (const f of sizes) if ((s = f(e))) break;
      if (!s) { const n = c.prefab.get(e)?.name; s = n ? prefabs.has(n) ? c.fallingBlock.has(e) ? [.5, 1, -.5] : prefabs.get(n).size : null : c.model.has(e) ? body : null; } if (!s) return null;
      box.x = q.x; box.y = q.y + (s[2] || 0); box.z = q.z; box.w = Math.max(.06, s[0]); box.h = Math.max(.12, s[1]); box.swims = !!s[3]; return Math.hypot(q.x - cam.position.x, q.y - cam.position.y, q.z - cam.position.z) < VIEW ? box : null;
    }
    const wetness = (e, v) => { const b = c.body.get(e), m = c.model.get(e); if (b) b.wetness = v; if (m) m.wetness = v; };
    ecs.onRemove('wet', e => { wetness(e, 0); drip.delete(e); });
    ecs.onRemove('burning', e => { const b = find(e); if (b) { P.burst(6, { x: b.x, y: b.y + b.h * .7, z: b.z, color: [0xffffff, 0xdfe6f5, 0x8b8792], size: .14, size2: .5, life: .9, vy: 1.1, kind: 2, a: .45 }, { p: b.w, v: .4 }); sound.play('fizz', { x: b.x, y: b.y, z: b.z, vol: .4, gap: 120 }); } });
    /** the top of what is under a point, or null */
    function ground(x, y, z) { for (const Y of [Math.floor(y + .3), Math.floor(y + .3) - 1]) { let top = 0; for (const b of physics.collisionBoxes(Math.floor(x), Y, Math.floor(z))) top = Math.max(top, b[4]); if (top && Y + top <= y + .35) return Y + top > y - 1.2 ? { y: Y + top, id: cellId(world.cell(Math.floor(x), Y, Math.floor(z))) } : null; } return null; }
    return {
      addSize: f => { sizes.push(f); }, own: f => { owners.push(f); },
      update(dt) {
        for (const e of c.burning.keys()) {
          if (owners.some(f => f(e))) continue; const b = find(e), pl = c.plight.get(e); if (!b || pl && pl.d) continue; const first = e === player && c.view.get(player)?.first, r = c.rpos.get(e), vx = r ? r.vx || 0 : 0, vz = r ? r.vz || 0 : 0, big = Math.min(1.6, .35 + b.w + b.h * .4), h = first ? b.h * .5 : b.h;
          for (let n = dt * (16 + 26 * big); n > 0; n--) { if (Math.random() > n) break; P.add({ x: b.x + R(-b.w, b.w) * 1.1, y: b.y + R(.05, 1) * h, z: b.z + R(-b.w, b.w) * 1.1, vx: vx * .12, vz: vz * .12, vy: R(1.1, 2.1), color: FIRE[Math.random() * 4 | 0], size: .13 + .12 * big, size2: .04, life: R(.3, .5), kind: 0, a: .95 }); }
          if (Math.random() < dt * 3 * big) P.add({ x: b.x, y: b.y + b.h, z: b.z, vy: 1.1, color: 0x5a4a5e, size: .16, size2: .5, life: 1.3, kind: 2, a: .3, lit: true });
          const f = 1 + .12 * Math.sin(performance.now() / 60 + e); light.addSource(b.x, b.y + b.h * .6 + .2, b.z, [13 * f, 8 * f, 2.5 * f]); if (Math.random() < dt * 2.4) sound.play('fizz', { x: b.x, y: b.y, z: b.z, vol: .2, gap: 350 });
        }
        for (const [e, w] of c.wet) {
          wetness(e, w.v / 100); if (w.v < 16) continue; const b = find(e); if (!b || Math.hypot(b.x - cam.position.x, b.z - cam.position.z) > 34 || movement.waterHeight(Math.floor(b.x), Math.floor(b.y + .1), Math.floor(b.z)) > 0) continue;
          let D = drip.get(e); if (!D) drip.set(e, D = { t: 0, x: b.x, z: b.z, d: 0 }); const go = Math.hypot(b.x - D.x, b.z - D.z); D.d += Math.min(1, go); D.x = b.x; D.z = b.z;
          if ((D.t -= dt) <= 0) { D.t = (.62 - w.v * .0052) / Math.min(1.6, .55 + b.w * 1.4); P.add({ x: b.x + R(-b.w, b.w), y: b.y + R(.15, .85) * b.h, z: b.z + R(-b.w, b.w), color: 0xbfe9ff, size: .05, life: .8, g: 12, floor: true, a: .85 }); }
          if (D.d > .55 && w.v > 28) {   // a trail of wet spots
            D.d = 0; const x = b.x + R(-b.w, b.w) * .8, z = b.z + R(-b.w, b.w) * .8, g = ground(x, b.y, z); if (g) { const m = registry.def(g.id)?.material, sand = m === 'sand'; if (m !== 'snow') decals.add({ x, y: g.y + .011, z, yaw: R(0, 6), size: .09 + .1 * Math.min(1, b.w * 1.6), size2: .12 + .16 * Math.min(1, b.w * 1.6), life: sand ? 24 : 9, a: (sand ? .42 : .26) * w.v / 100, color: sand ? 0x7a4a34 : 0x1f2a44, kind: 3 }); }
          }
        }
        const mine = Math.round((c.wet.get(player)?.v || 0) / 4); if (mine !== shown) { shown = mine; ui.set('wet', mine < 4 ? null : mine / 25); }
        for (const e of c.charged.keys()) { const b = find(e); if (!b) continue; if (Math.random() < dt * 34) arcs.body(b.x, b.y, b.z, b.h, b.w + .12, { color: Math.random() < .4 ? 0xfbff86 : 0x8ff8e2 }); light.addSource(b.x, b.y + b.h * .5, b.z, [6, 10, 11]); }
        if (c.burning.size || c.charged.size) renderer.bump();
      },
    };
  },
};
export default { systems: [elementsView] };
