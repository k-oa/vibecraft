// Client side of the entities module.
//   entityMotion  every replicated entity with a position gets `rpos` {x,y,z, vx,vy,vz}: where to draw it. Bodies that
//                 stick (arrows) are extrapolated along their ballistic path between server updates (same gravity as
//                 the server, from entities.json); everything else is smoothed towards the server position.
//   entityPicker  pick(ray, maxDistance) -> server id of the pickable entity (prefab with "pickup") under a ray.
// Views (apples, arrows) only read rpos and their replicated components.
import { THREE } from '../../client/lib/three.js';

const entityMotion = {
  name: 'entityMotion', order: 30, deps: ['ecs', 'prefabs'],
  create({ ecs, prefabs }) {
    const c = ecs.c, phys = new Map();
    const physOf = name => { if (!phys.has(name)) phys.set(name, prefabs.has(name) ? prefabs.get(name).components.phys || null : null); return phys.get(name); };
    ecs.onAdd('prefab', (e, pf) => { const p = c.pos.get(e) || { x: 0, y: 0, z: 0 }, v = c.vel.get(e) || { x: 0, y: 0, z: 0 }; c.rpos.set(e, { x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z }); });
    return {
      update(dt) {
        const k = Math.min(1, dt * 15);
        for (const [e, pf, r, p] of ecs.query('prefab', 'rpos', 'pos')) {
          const v = c.vel.get(e), age = c.netAge.get(e), b = physOf(pf.name);
          if (age) age.t += dt;
          if (b && b.sticks && v && !c.stuck.has(e)) {
            const a = age ? age.t : 0, g = b.gravity || 0;
            r.x = p.x + v.x * a; r.y = p.y + v.y * a - g * a * a / 2; r.z = p.z + v.z * a; r.vx = v.x; r.vy = v.y - g * a; r.vz = v.z;
          } else if (Math.abs(p.x - r.x) + Math.abs(p.y - r.y) + Math.abs(p.z - r.z) > 24) { r.x = p.x; r.y = p.y; r.z = p.z;   // put somewhere else: it does not fly there
          } else { r.x += (p.x - r.x) * k; r.y += (p.y - r.y) * k; r.z += (p.z - r.z) * k; if (v) { r.vx = v.x; r.vy = v.y; r.vz = v.z; } }
        }
      },
    };
  },
};

const DOT = { r: .2, y: 0 };
const entityPicker = {
  name: 'entityPicker', order: 31, deps: ['ecs', 'prefabs'],
  create({ ecs, prefabs }) {
    const c = ecs.c, P = new THREE.Vector3();
    const targets = [];   // addTarget(fn(e, prefabName) -> {r: radius, y: centre above the position} | null): other things to tap (animals)
    const pickable = name => prefabs.has(name) && !!prefabs.get(name).components.pickup;
    return {
      addTarget: f => targets.push(f),
      /** server id of the nearest pickable entity within .2 of the ray and closer than maxDistance, or 0 */
      pick(ray, maxDistance = 10) {
        let best = 0, bd = maxDistance;
        for (const [e, pf, r] of ecs.query('prefab', 'rpos')) {
          let t = pickable(pf.name) ? DOT : null; for (const f of targets) t = t || f(e, pf.name); if (!t) continue;
          P.set(r.x, r.y + t.y, r.z); const d = ray.origin.distanceTo(P); if (d > bd + .3) continue;
          if (ray.distanceSqToPoint(P) < t.r * t.r) { best = c.net.get(e).id; bd = d; }
        }
        return best;
      },
      update() {},
    };
  },
};

export default { systems: [entityMotion, entityPicker] };
