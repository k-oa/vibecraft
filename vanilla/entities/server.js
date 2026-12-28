// Server side of the entities module. Systems read their parameters from components (entities.json), never from
// prefab names, so a new kind of thrown or dropped thing is a JSON entry.
// Events: 'unanchored' (e) when an anchored entity starts falling, 'pickedUp' (e, session, itemName) before removal.
const anchors = {
  name: 'anchors', order: 54, deps: ['ecs', 'world', 'events'],
  create({ ecs, world, events }) {
    const c = ecs.c;
    return {
      update() {
        for (const [e, a] of c.anchor) {
          if (!world.isLoaded(a.x, a.z) || world.id(a.x, a.y, a.z) === a.id) continue;
          c.anchor.delete(e); events.emit('unanchored', e);
        }
      },
    };
  },
};

// Bodies: gravity + collision against the real block shapes. A body is a point with `radius` probes along each axis
// (bounce: velocity * -bounce on contact, horizontal * friction on landing) or, with `sticks`, a point that stops at
// the first solid cell it enters (arrows, `substeps` per tick so fast ones do not tunnel). Water carries them like it carries machines: what is
// lighter than water (its material's density) comes up and floats, the rest sinks slowly. Machines and logs are solid for them too.
const bodies = {
  name: 'bodies', order: 55, deps: ['ecs', 'world', 'physics', 'rules', 'current', 'carry'],
  create({ ecs, world, physics, rules, current, carry }) {
    const c = ecs.c, flow = { x: 0, y: 0, z: 0 }, belt = { x: 0, y: 0, z: 0, top: 0, slope: false }, AX = ['x', 'y', 'z'], P = rules.physics, F = Math.floor, solid = (x, y, z) => physics.pointSolid(x, y, z) || !!(physics.movingSolid && physics.movingSolid(x, y, z));
    /** share (0..1) of a body around p that is under water */
    function sunk(p, r) {
      const lo = p.y - r, hi = p.y + r, x = F(p.x), z = F(p.z); let wet = 0;
      for (let y = F(lo); y <= F(hi); y++) { const h = physics.liquidHeight(x, y, z); if (h) wet += Math.max(0, Math.min(hi, y + h) - Math.max(lo, y)); }
      return Math.min(1, wet / (hi - lo));
    }
    return {
      update(dt) {
        for (const [e, b, p, v] of ecs.query('phys', 'pos', 'vel')) {
          if (c.anchor.has(e) || c.stuck.has(e) || !world.isLoaded(p.x, p.z)) continue;
          const f = sunk(p, Math.max(.1, b.radius || 0)); v.y -= b.gravity * dt;
          if (f > 0) { const d = c.matter.get(e)?.props.density ?? 1, k = Math.exp(-P.bodyWaterDrag * f * dt); v.y += b.gravity * Math.min(4, P.waterDensity / d) * f * dt; current.at(p.x, p.y, p.z, flow); v.x = flow.x + (v.x - flow.x) * k; v.y *= k; v.z = flow.z + (v.z - flow.z) * k; }
          if (b.sticks) {
            const n = b.substeps || 1;
            for (let k = 0; k < n; k++) {
              p.x += v.x * dt / n; p.y += v.y * dt / n; p.z += v.z * dt / n;
              if (physics.pointSolid(p.x, p.y, p.z)) { c.stuck.set(e, {}); v.x = v.y = v.z = 0; break; }
            }
            continue;
          }
          const r = b.radius || 0;
          if (v.y < 1 && carry.under(p.x, p.y - r, p.z, belt) && belt.h < .2) { v.x = belt.x; v.z = belt.z; if (belt.slope && carry.under(p.x + v.x * dt, p.y - r, p.z + v.z * dt, belt)) { p.y = Math.max(p.y, belt.top + r + .08); v.y = Math.max(0, v.y); } }   // a belt takes it along, up its slope too
          for (const ax of AX) {
            const old = p[ax]; p[ax] += v[ax] * dt;
            const qx = p.x + (ax === 'x' ? Math.sign(v.x) * r : 0), qy = p.y + (ax === 'y' ? Math.sign(v.y) * r : 0), qz = p.z + (ax === 'z' ? Math.sign(v.z) * r : 0);
            if (solid(qx, qy, qz)) {
              p[ax] = old;
              if (ax === 'y') { v.x *= b.friction ?? 1; v.z *= b.friction ?? 1; }
              v[ax] *= -(b.bounce ?? 0);
              if (Math.abs(v[ax]) < 1e-3) v[ax] = 0;
            }
          }
        }
      },
    };
  },
};

const lifetimes = {
  name: 'lifetimes', order: 56, deps: ['ecs', 'entities'],
  create({ ecs, entities }) {
    const c = ecs.c;
    return {
      update(dt) {
        for (const [e, l] of ecs.query('lifetime')) {
          l.age = (l.age || 0) + dt;
          if (l.age > (c.stuck.has(e) && l.stuckSeconds != null ? l.stuckSeconds : l.seconds)) entities.remove(e);
        }
        for (const [e, p] of ecs.query('pos', 'phys')) if (p.y < -10) entities.remove(e);   // fell out of the world
      },
    };
  },
};

const pickups = {
  name: 'pickups', order: 57, deps: ['ecs', 'sessions', 'entities', 'events', 'system:players'],
  create({ ecs, sessions, entities, events, 'system:players': players }) {
    const c = ecs.c;
    function take(e, s) {
      const pk = c.pickup.get(e); if (!pk) return false;
      const item = c.cooked.has(e) && pk.cookedItem ? pk.cookedItem : pk.item;
      if (!players.hasRoom(s, item)) return false;
      players.give(s, item, 1);
      events.emit('pickedUp', e, s, item);
      entities.remove(e); return true;
    }
    players.onInteract((s, e) => {
      const pk = c.pickup.get(e), p = c.pos.get(e), me = sessions.pos(s);
      if (!pk || !p || Math.hypot(p.x - me.x, p.y - me.y - 1.5, p.z - me.z) > (pk.tapReach ?? 4) + 1) return false;
      return take(e, s);
    });
    return {
      take,
      update(dt) {
        for (const [e, pk, p] of ecs.query('pickup', 'pos')) {
          pk.age = (pk.age || 0) + dt;
          if (c.anchor.has(e) || pk.age < (pk.delay ?? 0)) continue;
          const near = sessions.nearest(p.x, p.y, p.z); if (!near) continue;
          const q = sessions.pos(near.session);
          if (Math.hypot(p.x - q.x, p.y - q.y - .8, p.z - q.z) < (pk.distance ?? 1.4)) take(e, near.session);
        }
      },
    };
  },
};

export default { systems: [anchors, bodies, lifetimes, pickups] };
