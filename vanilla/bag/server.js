// The bag (server). See module.js.
import * as Inv from '../player/inventory.js';
import { readRecipes, spend, times } from './recipes.js';

const NEAR = 1.7;        // so close things come along by themselves
const REACH = 4.6;       // so far one can take things out of the bag window
const LEFT_BEHIND = 3.5; // whoever put it down has to go so far away before it comes along again
const DELAY = .45;
const MOST = 300;        // things on the ground at the same time

const bag = {
  name: 'bag',
  order: 58.5,
  deps: ['ecs', 'events', 'sessions', 'entities', 'items', 'registry', 'resources', 'commands', 'system:players', 'system:matter', 'system:survival'],
  create({
    ecs, events, sessions, entities, items, registry, resources, commands,
    'system:players': players, 'system:matter': matter, 'system:survival': survival,
  }) {
    const c = ecs.c, recipes = readRecipes(resources.recipes, items);
    const inventory = s => c.inventory.get(s.e);
    const label = name => items.byName.get(name)?.label || name;

    // armour is worn: what it is made of counts as much as what is in the hand (a helmet of iron stops blows and draws the lightning)
    matter.wears(e => {
      const inv = c.owner.has(e) && c.inventory.get(e);
      if (!inv) return null;
      return inv.items.filter(s => Inv.wornPlace(s.at)).map(s => items.byName.get(s.name)?.props);
    });

    // ---- things on the ground
    const age = new Map();   // entity -> { t, by: the player who put it down and has not gone away yet }
    ecs.onRemove('drop', e => age.delete(e));

    function lay(stack, pos, { vel = null, by = 0 } = {}) {
      if (c.drop.size >= MOST) entities.remove(c.drop.keys().next().value);
      const e = entities.spawn('drop', pos, {
        vel: vel || { x: (Math.random() - .5) * 1.6, y: 2.4, z: (Math.random() - .5) * 1.6 },
        components: { drop: { name: stack.name, count: stack.count, inside: stack.inside || null } },
      });
      age.set(e, { t: 0, by });
      return e;
    }

    /** puts it down before the player's feet */
    function putDown(s, stack) {
      if (!stack) return;
      const p = sessions.pos(s), yaw = (c.avatar.get(s.e)?.yaw || 0) + (Math.random() - .5) * 1.1, x = Math.sin(yaw), z = Math.cos(yaw);
      lay(stack, { x: p.x + x * .4, y: p.y + 1.1, z: p.z + z * .4 }, { vel: { x: x * 1.8, y: 1.6, z: z * 1.8 }, by: s.e });
    }

    /** from where it was broken it hops over to whoever broke it */
    function hop(s, stack, x, y, z) {
      const p = sessions.pos(s), T = .55, g = 16;
      const vel = { x: (p.x - x) / T, y: Math.min(9, (p.y + .6 - y) / T + g * T / 2), z: (p.z - z) / T };
      const e = lay(stack, { x, y, z }, { vel });
      age.get(e).to = s.e;
    }

    /** what is left of a block: itself, unless blocks.json says "drops": another one, or null for nothing */
    function remains(id, state) {
      const def = registry.def(id), name = def.drops === undefined ? def.name : def.drops;
      if (!name || !items.byName.has(name) || def.eat) return null;
      return { name, count: def.shape === 'layer' ? Math.max(1, state & 15) : 1 };
    }

    // a block of the world or of a machine was broken by somebody
    const broken = (s, x, y, z, id, state = 0) => {
      const stack = players.creative(s) ? null : remains(id, state);
      if (stack) hop(s, stack, x, y, z);
    };
    events.on('broke', (s, x, y, z, id, state) => broken(s, x + .5, y + .5, z + .5, id, state));
    events.on('brokeOff', broken);
    events.on('noRoom', (s, name, n) => putDown(s, { name, count: n }));

    /** takes a thing on the ground along; what has no room stays. Returns whether anything changed */
    function collect(s, e) {
      const d = c.drop.get(e), inv = inventory(s);
      if (d.inside?.length) return false;   // a full bag has to be put on
      const rest = Inv.add(inv, items, d.name, d.count);
      if (rest === d.count) return false;
      if (rest) d.count = rest;
      else entities.remove(e);
      return true;
    }

    function near(s, e, far) {
      const p = c.pos.get(e), q = sessions.pos(s);
      return !!p && Math.hypot(p.x - q.x, p.z - q.z) < far && Math.abs(p.y - q.y - .6) < far;
    }

    /** equal things that lie together are one */
    function gather() {
      const list = [...c.drop].filter(([e]) => age.get(e)?.t > 1);
      for (const [e, d] of list) {
        if (!c.drop.has(e) || d.inside?.length) continue;
        const p = c.pos.get(e), size = Inv.stackSize(items.byName.get(d.name));
        for (const [o, q] of list) {
          if (o === e || !c.drop.has(o) || q.name !== d.name || q.inside?.length || d.count + q.count > size) continue;
          const r = c.pos.get(o);
          if (Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z) > .9) continue;
          d.count += q.count;
          entities.remove(o);
        }
      }
    }

    // ---- requests from the bag window. In creative there is no such window
    const request = (name, run) => sessions.on(name, (s, m) => {
      if (players.creative(s)) return;
      const why = run(s, m, inventory(s));
      if (why) s.say(why);
    });
    request('bag_move', (s, m, inv) => Inv.move(inv, items, m.from, m.to, m.n));
    request('bag_drop', (s, m, inv) => putDown(s, Inv.pull(inv, m.from, m.n)));
    request('bag_seen', (s, m, inv) => {
      const q = Inv.stackAt(inv, m.at);
      if (q) q.fresh = false;
    });
    request('bag_take', (s, m, inv) => {
      const d = c.drop.get(m.id);
      if (!d || !near(s, m.id, REACH)) return null;
      const place = Inv.wornPlace(m.to), stack = { name: d.name, count: d.count, inside: d.inside };
      if (place) {
        const q = Inv.putOn(inv, items, stack, place);
        if (q.why) return q.why;
        entities.remove(m.id);
        if (q.out && Inv.add(inv, items, q.out.name, 1)) putDown(s, q.out);
        return null;
      }
      if (d.inside?.length) return 'It is full. Wear it to take it along';
      if (Inv.openSlots(inv, items).includes(m.to)) {
        const there = Inv.stackAt(inv, m.to), size = Inv.stackSize(items.byName.get(d.name));
        if (there && there.name === d.name && size > 1) {
          const k = Math.min(size - there.count, d.count);
          there.count += k;
          d.count -= k;
          if (!d.count) entities.remove(m.id);
          return null;
        }
        entities.remove(m.id);
        if (there) putDown(s, Inv.pull(inv, m.to));
        inv.items.push({ name: stack.name, count: stack.count, at: m.to });
        return null;
      }
      return collect(s, m.id) ? null : 'No room. Drag it onto a thing to swap them';
    });
    request('bag_eat', (s, m, inv) => {
      const q = Inv.stackAt(inv, m.from), hearts = items.byName.get(q?.name)?.hearts;
      if (!hearts) return null;
      if (!s.v || s.v.hp >= 10) return 'You are not hurt';
      Inv.pull(inv, m.from, 1);
      survival.heal(s, hearts * 2);
      return null;
    });
    request('craft', (s, m, inv) => {
      const r = recipes[m.id], k = r && Math.min(m.times, times(inv, r));
      if (!(k > 0)) return null;
      spend(inv, r, k);
      const rest = Inv.add(inv, items, r.name, r.n * k, { made: true });
      if (rest) putDown(s, { name: r.name, count: rest });
      return null;
    });

    commands.register('give', {
      usage: '/give item [number]', help: 'puts a thing into your survival bag', op: true, args: ['word', 'number?'],
      run(s, [name, n = 1]) {
        if (!items.byName.has(name)) throw new Error('There is nothing called ' + name);
        const many = Math.max(1, Math.min(999, Math.floor(n)));
        players.give(s, name, many);
        return `${many} x ${label(name)}`;
      },
    });

    let tick = 0;
    return {
      recipes, lay, remains,
      update(dt) {
        for (const [e] of c.drop) {
          const a = age.get(e);
          if (a) a.t += dt;
          else age.set(e, { t: 0, by: 0 });
        }
        if (++tick % 3) return;
        for (const s of sessions) {
          if (players.creative(s)) continue;
          for (const [e] of [...c.drop]) {
            const a = age.get(e);
            if (!a || a.t < DELAY) continue;
            if (a.by === s.e) {
              if (!near(s, e, LEFT_BEHIND)) a.by = 0;
              continue;
            }
            // what one has broken oneself comes from a little further
            if (near(s, e, a.to === s.e && a.t < 3 ? NEAR * 1.7 : NEAR)) collect(s, e);
          }
        }
        if (tick % 30 === 0) gather();
      },
    };
  },
};

export default { systems: [bag] };
