// Mime minds (server). Every mime animal (vanilla/critters) is adopted here (m.own) and decides 20 times a second what its body does:
//   idle    a number at a time: alone (NUMBERS), or two together (tug of war, playing catch, one is the other's mirror). What fits comes first: an umbrella in the rain, a bed at night, leaning into a
//           storm. With somebody watching it is a show: they turn to the audience, bow at the end, and now and then what they pull out of the air is a real apple
//   copy    the copycat: your mirror image when you look at it, on your heels when you do not; look round and it is a statue
//   trick   the trickster: a wall in the way of who comes running
//   cross   struck more than once: glass boxes, a lasso, a mallet nobody can see, a pane held up as a shield. Wave, dance or hold out an apple and it forgives you
//   away    who runs after one with a sword sees it open a door that is not there, slip through and slam it: a wall now. In a strong wind a mime blows up a balloon and is gone
//           with time on its hands it makes balloon animals, real ones (balloons.js)
//   friend  applauded (petted) often enough: comes along, copies you, and puts who attacks you into a box
// Things they play with (rope, ladder, bed, chair, counter, a floor in the air) are entities too, with a place in the world, and belong to nobody: a mime looks for one that is there already
// before it makes one up, others join in (the other end of the rope, holding the ladder, the other side of the pane). When the last one lets go it is gone at once, or some seconds later if another
// mime is near who could take it up. What the weather or the hour asks for (umbrella, bed) is begun once and goes on until the reason is gone; then it is brought to its end (close). Only mimes can
// use them; but anybody can shoot the balloon a mime hangs on.
// Glass is an entity with the component `glass`; it is solid for all (shared.js). Three blows break it, so do explosions, and it is gone after a while by itself.
import { balloonAnimals } from './balloons.js';
import {
  ACTS,
  A,
  NAMES,
  BEAT,
  LAST,
  LIFE,
  MOST,
  petOf,
  gest,
  kindOf,
  solidGlass,
  panes,
  through,
  BOX,
  isFemale,
  PROP,
  KP,
  NEEDS,
  LINGER,
  COMPANY,
  FLOOR,
  floorY,
  slotAt,
  balloonAt
} from './shared.js';
import { GESTURES } from '../../client/anim/clips/gestures.js';
import { GOBLIN } from '../critters/path.js';
import { ST } from '../critters/states.js';
import { rnd, chance, pick, wrap, dist } from '../critters/minds.js';
import { touches } from '../combat/shared.js';
const SEE = 15,
  LONG = 1e4,
  TOLD = 1e6,
  NUMBERS = [
    ['wall', 3],
    ['box', 2.5],
    ['rope', 2],
    ['ladder', 2],
    ['flower', 2],
    ['balloon', 2],
    ['dog', 2],
    ['chair', 1.6],
    ['lean', 1.4],
    ['lift', 1.6],
    ['stairs', 1.6],
    ['heart', 1.2],
    ['hush', .7],
    ['floor', 2.2]
  ],
  QUIET = ['look', 'scratch', 'stretch', 'sneeze', 'yawn', 'nod', 'shrug'];

const mimes = {
  name: 'mimes',
  order: 57.5,
  deps: ['ecs', 'entities', 'events', 'sessions', 'world', 'registry', 'physics', 'commands', 'system:critters',
    'system:survival', 'system:harm', 'system:push', 'system:use', 'system:minds', 'system:effects',
    'system:time', 'system:weather', 'system:fire', 'system:physicsWorld', 'system:goblins', 'system:status',
    'system:relations', 'wind', 'system:senses'
  ],
  create({
    ecs,
    entities,
    events,
    sessions,
    world,
    registry,
    physics,
    commands,
    'system:critters': crit,
    'system:survival': survival,
    'system:harm': harm,
    'system:push': push,
    'system:use': hands,
    'system:minds': minds,
    'system:effects': effects,
    'system:time': time,
    'system:weather': weather,
    'system:fire': fire,
    'system:goblins': goblins,
    wind,
    'system:status': status,
    'system:relations': rel,
    'system:senses': senses
  }) {
    const c = ecs.c,
      mind = new Map(),
      glass = new Map(),
      props = new Map(),
      air = { x: 0, y: 0, z: 0 };
    const night = () => time.night(),
      fall = (p, least = .25) => weather.state.fallAt(p.x, p.y, p.z) > least && ['rain', 'snow'].includes(weather.state.local(p.x, p.y, p.z)),
      gale = p => {
        wind.at(p.x, p.y + 1, p.z, air);
        return Math.hypot(air.x, air.z);
      };
    const legs = minds.legs(GOBLIN, { most: 700 }),
      walker = legs.walker;
    let now = 0;
    // ---- glass
    solidGlass(physics, c, e => c.pos.get(e));
    /** k: 0 a wall, 1 a box; q: quarter turns; life: seconds */
    function put(k, x, y, z, q, life, owner = null, hp = 3) {
      const e = entities.spawn('mime_glass', { x, y, z }, {
        components: {
          glass: { k, q, hp },
          transient: {}
        }
      });
      glass.set(e, { t: life, owner });
      return e;
    }
    ecs.onRemove('glass', e => glass.delete(e));

    function strike(e, n, x, y, z) {
      const g = c.glass.get(e),
        w = glass.get(e),
        p = c.pos.get(e);
      if (!g || !p) return;
      if (g.hp > n) {
        g.hp -= n;
        effects.at('glass.tap', { x, y, z });
        return;
      }
      effects.at('glass.break', p);
      entities.remove(e);
      events.emit('glassBroke', e, w && w.owner);
      const o = w && mind.get(w.owner);
      if (o && o.glass === e) {
        o.glass = null;
        if (o.mode === 'cross') {
          status.apply(o.e, 'stunned', { secs: 1.6 });
          say(o, 'sob', 1.6);
        }
      }
    }
    // a sword in its arc, whatever flies, explosions
    events.on('blow', (s, p, yaw, mv, dmg) => {
      for (const [e, g] of [...c.glass]) {
        const q = c.pos.get(e);
        for (const b of panes(g, q, e)) {
          const x = Math.max(b[0], Math.min(b[3], p.x)),
            z = Math.max(b[2], Math.min(b[5], p.z));
          if (!touches(mv, p, yaw, {
              x,
              y: Math.max(q.y, Math.min(b[4], p.y + .6)),
              z
            }, .1, .8)) continue;
          strike(e, dmg >= 9 ? 2 : 1, x, p.y + 1.1, z);
          break;
        }
      }
    });
    harm.group('glass', {
      has: e => c.glass.has(e),
      all: () => [...c.glass.keys()],
      spot: e => {
        const q = c.pos.get(e);
        return q && { x: q.x, y: q.y + 1, z: q.z };
      },
      take(e, n, { at }) {
        const q = at || c.pos.get(e);
        strike(e, n, q.x, q.y, q.z);
        return n;
      }
    });
    const was = new Map(),
      FLY = new Set(['arrow', 'goblin_arrow', 'pebble', 'apple', 'goblin_ball']);

    function shots() {
      if (!c.glass.size) {
        was.clear();
        return;
      }
      for (const [e, pf] of c.prefab) {
        if (!FLY.has(pf.name)) continue;
        const p = c.pos.get(e),
          v = c.vel.get(e),
          o = was.get(e);
        if (!p || !v) continue;
        if (o && !c.stuck.has(e) && Math.hypot(v.x, v.y, v.z) > 1.5) {
          const h = through(c, e2 => c.pos.get(e2), o, p, .03);
          if (h && h.t > 0) {
            Object.assign(p, { x: o.x, y: o.y, z: o.z });
            const a = h.b[3] - h.b[0] < h.b[5] - h.b[2] ? 'x' : 'z',
              sp = Math.hypot(v.x, v.y, v.z);
            v[a] *= -.3;
            v.x *= .5;
            v.z *= .5;
            v.y = Math.max(v.y * .3, 1);
            strike(h.e, sp > 14 ? 1 : 0, h.x, h.y, h.z);
          }
        }
        was.set(e, { x: p.x, y: p.y, z: p.z });
      }
      if (was.size > 60)
        for (const e of was.keys())
          if (!c.prefab.has(e)) was.delete(e);
    }
    /** arrows and pebbles find the balloon somebody hangs on */
    function balloons() {
      for (const g of mind.values()) {
        const b = balloonAt(g.name, g.t),
          p = c.pos.get(g.e);
        if (!b || !p) continue;
        const x = p.x,
          y = p.y + b[0],
          z = p.z;
        for (const [e, pf] of c.prefab) {
          if (!FLY.has(pf.name) || c.stuck.has(e)) continue;
          const q = c.pos.get(e),
            o = c.vel.get(e);
          if (!q || !o) continue;
          let near = 9;
          for (let i = 0; i <= 4; i++) near = Math.min(near, Math.hypot(q.x - o.x * .05 * i / 4 - x, q.y - o.y *
            .05 * i / 4 - y, q.z - o.z * .05 * i / 4 - z));
          if (near < b[1] + .12) {
            burst(g, x, y, z);
            break;
          }
        }
      }
    }

    function burst(g, x, y, z) {
      effects.at('balloon.pop', { x, y, z }, { v: (M_(g).look >>> 17) % 5 });
      if (g.mode === 'fly') {
        g.stuck = 0;
        g.m.lift = -1.7;
        g.windy = -20;
        stop(g);
        say(g, 'float', 1e3);
      } else {
        const show = g.show;
        stop(g);
        say(g, 'plop');
        g.show = false;
        void show;
      }
    }
    /** what weighs a lot does not even notice it */
    function heavy() {
      if (c.glass.size)
        for (const [e, m] of crit.all) {
          if (!(m.k.mass >= 4) || m.dead) continue;
          const p = c.pos.get(e);
          for (const [o] of [...c.glass]) {
            const q = c.pos.get(o);
            if (q && Math.hypot(q.x - p.x, q.z - p.z) < m.k.w + 1.5 && q.y < p.y + m.k.h && q.y + 2.6 > p.y)
              strike(o, 9, q.x, q.y, q.z);
          }
        }
    }
    /** nothing gets at anybody through glass: blows and bites of all kinds ask this (critters.cover) */
    const cover = crit.cover = (a, b) => c.glass.size > 0 && !!through(c, e => c.pos.get(e), a, b),
      eye = (p, h = 1.1) => ({ x: p.x, y: p.y + h, z: p.z });
    events.on('glassBroke', e => {
      for (const s of sessions)
        if (s.box === e) {
          s.box = null;
          s.boxed = Math.min(s.boxed, 6);
        }
    });
    /** nothing solid where a piece of glass should stand, and nobody in the pane */
    const room = (x, y, z, r = .3) => !physics.overlaps(x - r, y + .1, z - r, x + r, y + 1.9, z + r);
    // ---- mimes
    function adopt(e, look = Math.floor(Math.random() * 0xffffffff)) {
      const m = crit.all.get(e),
        p = c.pos.get(e);
      m.own = m.sure = true;
      c.mime.set(e, { look: look >>> 0, act: 0, n: 0, who: 0, prop: 0, slot: 0, over: 0 });
      const g = {
        e,
        m,
        kind: kindOf(look),
        female: isFemale(look),
        mode: 'idle',
        t: 0,
        d: 0,
        act: 0,
        home: { x: p.x, z: p.z },
        idle: rnd(.5, 2),
        cool: 0,
        applause: new WeakMap(),
        hits: 0,
        trick: rnd(3, 8),
        gift: rnd(20, 70),
        fan: null,
        pal: null,
        glass: null,
        side: chance(.5) ? 1 : -1,
        flee: 0,
        fled: 0,
        doorT: 0,
        windy: 0,
        door: null
      };
      mind.set(e, g);
      return g;
    }
    events.on('mobPlaced', (e, p) => {
      const g = mind.get(e);
      if (g) {
        g.home = { x: p.x, z: p.z };
        g.nav = null;
        g.last = null;
        letGo(g);
        g.goal = null;
      }
    });
    ecs.onRemove('mime', e => {
      const g = mind.get(e);
      if (g) g.gone = true;
      if (g && g.glass !== null && c.glass.has(g.glass)) entities.remove(g.glass);
      if (g && g.pal) part(g.pal);
      if (g) letGo(g);
      mind.delete(e);
    });
    const M_ = g => c.mime.get(g.e);
    /** begins an act (a name from ACTS, or a gesture), for d seconds */
    function say(g, name, d, who = 0) {
      const D = M_(g),
        id = name in A ? A[name] : gest(name);
      if (D.act === id && g.act === id && !g.over && ACTS[name]?.loop && D.who === who) {
        g.d = Math.max(g.d, d ?? 0);
        return;
      }
      g.act = id;
      g.name = name;
      g.t = 0;
      g.over = false;
      D.over = 0;
      g.d = d ?? ACTS[name]?.dur ?? GESTURES[name]?.dur ?? 3;
      if (g.use && PROP[g.use.k].slots[g.use.i][3] !== name) letGo(g);
      D.prop = g.use ? g.use.e + 1 : 0;
      D.slot = g.use ? g.use.i : 0;
      D.act = id;
      D.who = who;
      D.n = D.n + 1 & 255;
      g.beat = 0;
      if (name !== 'shield' && name !== 'wall' && name !== 'box') clearGlass(g);
    }
    /** no reason for it any more: the act comes to its end, but its beginning is played out first */
    function close(g) {
      if (!g.over) g.d = Math.min(g.d, Math.max(g.t, ACTS[g.name]?.start || 0));
    }
    /** the last part of an act that has one: true while it is still to be played */
    function ending(g) {
      const T = !g.over && ACTS[g.name]?.end;
      if (!T) return false;
      g.over = true;
      M_(g).over = 1;
      g.d = g.t + T;
      return true;
    }

    function clearGlass(g) {
      if (g.glass !== null) {
        if (c.glass.has(g.glass)) entities.remove(g.glass);
        g.glass = null;
      }
    }

    function stop(g) {
      if (g.mode === 'cross' && g.name === 'shield') g.glass = null;
      clearGlass(g); /* in a fight the pane stays where it is */
      letGo(g);
      g.goal = null;
      if (g.air) {
        g.air = null;
        g.m.lift = undefined;
      }
      const D = M_(g);
      if (D?.act) {
        D.act = 0;
        D.who = 0;
      }
      if (D?.over) D.over = 0;
      g.over = false;
      g.next = null;
      g.act = 0;
      g.name = '';
      g.d = 0;
      g.t = 0;
    }
    const { face, still, speed, looks } = minds, square = g => {
      const q = Math.round(g.m.yaw / (Math.PI / 2));
      g.m.yaw = q * Math.PI / 2;
      return q & 3;
    };
    /** its own real pane, half a block in front of the hands */
    function pane(g, life) {
      const p = c.pos.get(g.e),
        q = square(g),
        x = p.x + Math.sin(g.m.yaw) * .78,
        z = p.z + Math.cos(g.m.yaw) * .78;
      clearGlass(g);
      if (room(x, p.y, z, .1)) g.glass = put(0, x, p.y, z, q, life, g.e);
    }

    function part(g) {
      const o = g.pal;
      g.pal = null;
      g.pair = null;
      if (o && o.pal === g) {
        o.pal = null;
        o.pair = null;
        if (o.mode === 'idle') stop(o);
      }
      if (g.mode === 'idle') stop(g);
    }
    // ---- the things. w = {t: seconds left when nobody uses it, by: which mime at which slot, last: who let go of it last}
    function letGo(g) {
      const u = g.use;
      if (!u) return;
      g.use = null;
      const w = props.get(u.e);
      if (w) {
        if (w.by[u.i] === g) w.by[u.i] = null;
        w.last = g;
      }
      const D = M_(g);
      if (D) {
        D.prop = 0;
        D.slot = 0;
      }
    }
    ecs.onRemove('mimeprop', e => props.delete(e));
    /** makes one up so that whoever stands at p, looking along yaw, is at its slot i */
    function conjure(k, i, p, yaw) {
      const [x, z, a] = PROP[k].slots[i], q = wrap(yaw - a), s = Math.sin(q), o = Math.cos(q), at = { x: p.x - x * o - z * s, y: p.y, z: p.z + x * s - z * o };
      const e = entities.spawn('mime_prop', at, {
        components: {
          mimeprop: { k, q, left: LINGER },
          transient: {}
        }
      });
      props.set(e, { t: LINGER, by: PROP[k].slots.map(() => null) });
      return e;
    }
    /** is there another mime who could take this up? */
    function company(e, w) {
      const p = c.pos.get(e);
      for (const o of mind.values()) {
        if (o.pair && o.pair.prop === e) return true;
        if (o === w.last || o.mode !== 'idle' || o.m.dead) continue;
        const q = c.pos.get(o.e);
        if (q && dist(p, q) < COMPANY && Math.abs(p.y - q.y) < 2) return true;
      }
      return false;
    }
    const spot = (e, i) => slotAt(c.mimeprop.get(e), c.pos.get(e), i);
    /** a prop near by with a free place where one could do `act`: {e, i, k}; busy: only where somebody is playing already */
    function vacancy(p, act, r = 10, busy = false) {
      const N = NEEDS[act];
      if (!N) return null;
      let best = null;
      for (const [e, w] of props) {
        const q = c.mimeprop.get(e),
          at = c.pos.get(e);
        if (!q || q.k !== N[0] || dist(at, p) > r || Math.abs(at.y - p.y) > 1.2 || busy && !w.by.some(Boolean))
          continue;
        for (const i of N[1])
          if (!w.by[i] && !(act === 'rope' && w.by.some(Boolean)) && !(act !== 'floor' && w.by.some((o, j) => o &&
              j !== i && Math.hypot(PROP[q.k].slots[j][0] - PROP[q.k].slots[i][0], PROP[q.k].slots[j][1] - PROP[
                q.k].slots[i][1]) < .5))) {
            const d = dist(spot(e, i), p);
            if (!best || d < best.d) best = { e, i, k: q.k, d };
          }
      }
      return best;
    }
    /** goes to its place at a prop and begins there */
    function use(g, v, act, d) {
      const w = props.get(v.e);
      if (!w) return false;
      letGo(g);
      w.by[v.i] = g;
      g.use = { e: v.e, i: v.i, k: v.k };
      g.goal = { act, d, t: 0 };
      return true;
    }

    function toPlace(g, p, dt) {
      const G = g.goal,
        u = g.use;
      if (!u || !props.has(u.e) || (G.t += dt) > 9) {
        letGo(g);
        g.goal = null;
        return;
      }
      const s = spot(u.e, u.i);
      if (!go(g, p, s, g.m.k.speed * 1.2, dt, .22)) return;
      if (dist(p, s) > .8) {
        letGo(g);
        g.goal = null;
        return;
      }
      p.x = s.x;
      p.z = s.z;
      g.m.yaw = s.yaw;
      still(g);
      g.goal = null;
      say(g, G.act, G.d);
      g.walk = null;
      if (G.act === 'floor') g.air = {
        s: u.i ? FLOOR.long + .4 : -.4,
        dir: u.i ? -1 : 1,
        wait: 0,
        turns: Math.floor(rnd(0, 3))
      };
    }
    /** over the floor in the air: up the steps, across, now and then a stop to look down; at the end down again, or round and back */
    function airwalk(g, p, dt) {
      const A_ = g.air,
        u = g.use,
        q = u && c.mimeprop.get(u.e),
        o = u && c.pos.get(u.e);
      if (!q || !o) return stop(g);
      let ahead = false;
      for (const x of mind.values())
        if (x !== g && x.air && x.use?.e === u.e) {
          const d = (x.air.s - A_.s) * A_.dir;
          if (d > 0 && d < .8) ahead = true;
        }
      if (ahead) {
        A_.dir = -A_.dir;
        A_.wait = .5;
      }
      if ((A_.wait -= dt) <= 0) {
        A_.s += A_.dir * 1.15 * dt;
        if (chance(dt * .22)) A_.wait = rnd(.8, 2);
      }
      const edge = A_.dir > 0 ? A_.s > FLOOR.long + .35 : A_.s < -.35;
      if (edge) {
        if (A_.turns-- > 0) {
          A_.dir = -A_.dir;
          A_.wait = .8;
        } else return stop(g);
      }
      const s = Math.sin(q.q),
        k = Math.cos(q.q);
      p.x = o.x + A_.s * s;
      p.z = o.z + A_.s * k;
      const y = o.y + floorY(A_.s);
      p.y += Math.max(-3.4 * dt, Math.min(3.4 * dt, y - p.y));
      g.m.lift = 0;
      const v = c.vel.get(g.e);
      if (v) {
        const w = A_.wait > 0 ? 0 : 1.15 * A_.dir;
        v.x = s * w;
        v.y = 0;
        v.z = k * w;
      }
      g.m.yaw = q.q + (A_.dir > 0 ? 0 : Math.PI);
      g.m.sp = 0;
      g.d = 1e3;
    }
    /** somebody plays with something: is there a part in it for g? */
    function joinIn(g, p) {
      for (const [e, w] of props) {
        const o = w.by.find(x => x && x !== g && x.act && !x.pal),
          at = c.pos.get(e);
        if (!o || dist(at, p) > 11 || Math.abs(at.y - p.y) > 1.2) continue;
        const k = c.mimeprop.get(e).k,
          n = PROP[k].name;
        if (n === 'rope' && o.name === 'rope') {
          const [a, b] = [spot(e, 2), spot(e, 3)], near = dist(c.pos.get(o.e), a) < dist(c.pos.get(o.e), b);
          stop(o);
          w.t = 30;
          for (const [u, i] of [
              [o, near ? 2 : 3],
              [g, near ? 3 : 2]
            ]) {
            const s = spot(e, i);
            u.pal = u === o ? g : o;
            u.pair = { k: 'tug', x: s.x, z: s.z, t: 0, lead: u === o, d: LAST.tug, prop: e, slot: i };
          }
          return true;
        }
        const act = n === 'ladder' ? 'brace' : n === 'counter' ? 'lean' : n === 'bed' ? 'hush' : n === 'floor' ?
          'floor' : null,
          v = act && vacancy(p, act, 11, true);
        if (v && v.e === e) return use(g, v, act, act === 'hush' ? undefined : rnd(6, 11));
      }
      for (const [e, w] of glass) {
        const o = w.owner !== null && mind.get(w.owner),
          q = c.pos.get(e),
          G = c.glass.get(e);
        if (!o || o === g || !['wall', 'box'].includes(o.name) || !q || dist(q, p) > 10 || w.guest && mind.has(w.guest.e) && w.guest.glassOf === e) continue;
        const a = G.q * Math.PI / 2,
          side = G.k ? wrap(o.m.yaw + Math.PI) : wrap(o.m.yaw + Math.PI),
          D = G.k ? BOX.r + .14 + .68 : .75;
        void a;
        const s = { x: q.x - Math.sin(side) * D, y: q.y, z: q.z - Math.cos(side) * D };
        if (!room(s.x, s.y, s.z, .25)) continue;
        w.guest = g;
        g.glassOf = e;
        g.visit = {
          ...s,
          yaw: side,
          e,
          t: 0
        };
        return true;
      } // the other side of the pane, or a box from outside
      return false;
    }

    function visiting(g, p, dt) {
      const V = g.visit;
      if (!c.glass.has(V.e) || (V.t += dt) > 9) {
        g.visit = null;
        g.glassOf = null;
        return;
      }
      if (!go(g, p, V, g.m.k.speed * 1.2, dt, .22)) return;
      p.x = V.x;
      p.z = V.z;
      g.m.yaw = V.yaw;
      still(g);
      g.visit = null;
      g.walk = null;
      say(g, 'wall', Math.min(LAST.wall, Math.max(3, glass.get(V.e).t - .3)));
    }
    // ---- getting about: straight on, else along a searched way (system:minds legs)
    function go(g, p, t, sp, dt, near = .5) {
      const r = legs.go(g, p, t, sp, dt, near);
      if (r === 'on') {
        c.critter.get(g.e).state = ST.move;
        return false;
      }
      if (r === 'no') g.lost = 1.5;
      return true;
    }
    /** the nearest player who is awake and not flying: {s, q, d} */
    const guest = (g, r) => senses.guest(g.e, r),
      notice = (g, dt) => {
        const who = [];
        for (const s of sessions)
          if (!c.abilities.get(s.e)?.fly) who.push(s.e);
        const bed = g.name === 'bed';
        senses.sense(g.e, dt, { who, eyes: bed ? 0 : 1, ears: bed ? .5 : 1 });
      }; // whom it has noticed (vanilla/senses): only he is an audience
    const anim = s => c.avatar.get(s.e)?.anim ?? -1;
    const real = s => survival.on && !survival.busy(s) && !c.abilities.get(s.e)?.fly;

    // ---- what happens to them
    events.on('critterHurt', (e, by, opt) => {
      const g = mind.get(e);
      if (!g || opt?.kind === 'shock') return;
      if (by) senses.reveal(e, by.e);
      if (g.pal) part(g);
      stop(g);
      if (g.mode === 'fly') {
        g.mode = 'idle';
        g.m.lift = undefined;
      }
      g.door = null;
      if (!by) {
        say(g, 'flinch', .5);
        return;
      }
      g.hits++;
      g.patience = 25;
      rel.forget(e, by.e);
      g.fan = null;
      if (g.mode === 'friend') g.mode = 'idle';
      if (g.hits < 2) {
        say(g, 'nono');
        face(g, sessions.pos(by));
        return;
      }
      if (g.mode !== 'cross' || chance(.7)) {
        g.flee = rnd(3, 5);
        g.fled = 0;
        g.doorT = Math.min(g.doorT, .5);
      }
      g.mode = 'cross';
      g.target = by;
      g.cool = rnd(.5, 1);
      g.lost = 0;
      for (const o of mind.values())
        if (o !== g && o.mode !== 'cross' && !o.m.dead && dist(c.pos.get(o.e), c.pos.get(e)) < 14) {
          if (o.pal) part(o);
          if (rel.feels(o.e, by.e) === 'likes') {
            stop(o);
            say(o, 'sob');
          } /* a friend of his keeps out of it */
          else {
            o.mode = 'cross';
            o.target = by;
            o.cool = rnd(1, 2.4);
            o.lost = 0;
          }
        }
    });
    events.on('critterDied', (e, k, p) => {
      const g = mind.get(e);
      if (!g) return;
      g.m.lift = undefined;
      g.door = null;
      if (g.pal) part(g);
      stop(g);
      g.gone = true;
      say(g, 'die');
      g.m.dead = 2.9;
      for (const o of mind.values())
        if (o !== g && o.mode !== 'cross' && dist(c.pos.get(o.e), p) < 14) {
          stop(o);
          face(o, p);
          say(o, 'sob', 3);
        }
    });
    events.on('critterShocked', e => {
      const g = mind.get(e);
      if (g) {
        if (g.pal) part(g);
        stop(g);
        say(g, 'shock', 1.2);
      }
    });
    // applause
    events.on('critterPet', (entity, session) => {
      const mime = mind.get(entity);
      if (!mime || mime.mode === 'cross') return;
      if (mime.mode === 'friend' && mime.fan !== session) return;
      const last = mime.applause.get(session) ?? -Infinity;
      if (now - last < 1.5) return;
      mime.applause.set(session, now);

      if (mime.pal) part(mime);
      stop(mime);
      still(mime);
      face(mime, sessions.pos(session));
      effects.play('hearts', entity);
      const count = rel.like(entity, session.e, 1, { secs: 300 });
      if (count >= 3 && mime.mode !== 'friend') {
        mime.fan = session;
        mime.mode = 'friend';
        mime.hits = 0;
        say(mime, 'heart');
        session.say('The mime tips an invisible hat: it comes with you now');
      } else {
        say(mime, count === 2 ? 'heart' : 'bow');
      }
    });
    events.on('status', (e, name) => {
      const g = name === 'soothed' && mind.get(e);
      if (!g || g.m.dead || g.mode !== 'cross') return;
      calm(g);
      g.hits = 0;
      say(g, 'bow');
    }); /* a mermaid sings (vanilla/mermaids) */
    for (const ev of ['lightning', 'explosion']) events.on(ev, (x, y, z) => {
      for (const g of mind.values()) {
        const p = c.pos.get(g.e);
        if (p && g.mode !== 'cross' && g.mode !== 'fly' && Math.hypot(p.x - x, p.z - z) < 24) {
          if (g.pal) part(g);
          stop(g);
          still(g);
          say(g, 'cower', rnd(1.2, 2.4));
        }
      }
    });

    // ---- idle
    const weigh = l => {
      let r = Math.random() * l.reduce((n, x) => n + x[1], 0);
      for (const [k, w] of l)
        if ((r -= w) <= 0) return k;
      return l[0][0];
    };
    /** two of them, close to each other and with nothing to do */
    function join(g, o, k) {
      const p = c.pos.get(g.e),
        q = c.pos.get(o.e),
        gap = k === 'mirror' ? 1.5 : k === 'tug' ? 3 : 4,
        x = (p.x + q.x) / 2,
        z = (p.z + q.z) / 2,
        a = Math.atan2(q.x - p.x, q.z - p.z);
      for (const [u, s] of [
          [g, -1],
          [o, 1]
        ]) {
        u.pal = u === g ? o : g;
        u.pair = {
          k,
          x: x + Math.sin(a) * gap / 2 * s,
          z: z + Math.cos(a) * gap / 2 * s,
          t: 0,
          lead: u === g,
          d: k === 'tug' ? LAST.tug : rnd(9, 15)
        };
      }
      if (k === 'tug') {
        const e = conjure(KP.rope, 2, { x: g.pair.x, y: p.y, z: g.pair.z }, a);
        props.get(e).t = 30;
        g.pair.prop = o.pair.prop = e;
        g.pair.slot = 2;
        o.pair.slot = 3;
      }
      return true;
    }

    function pairUp(g, p) {
      for (const o of mind.values()) {
        if (o === g || o.mode !== 'idle' || o.pal || o.act || o.m.dead || status.has(o.e, 'stunned')) continue;
        const q = c.pos.get(o.e);
        if (dist(p, q) > 11 || Math.abs(p.y - q.y) > 1.5) continue;
        return join(g, o, pick(['tug', 'tug', 'catch', 'mirror']));
      }
      return false;
    }

    function together(g, p, dt) {
      const j = g.pair,
        o = g.pal,
        q = o && c.pos.get(o.e);
      j.t += dt;
      if (!q || o.pal !== g || o.m.dead || j.t > 30) return part(g);
      if (!j.there) {
        if (go(g, p, j, g.m.k.speed * 1.2, dt, .35)) {
          j.there = true;
          still(g);
          face(g, q);
          if (j.prop !== undefined && props.has(j.prop)) {
            const s = spot(j.prop, j.slot);
            p.x = s.x;
            p.z = s.z;
            g.m.yaw = s.yaw;
            props.get(j.prop).by[j.slot] = g;
            g.use = { e: j.prop, i: j.slot, k: KP.rope };
          }
        }
        return;
      }
      still(g);
      if (j.prop === undefined) face(g, q);
      if (!o.pair.there) return;
      if (j.k === 'mirror') {
        if (j.lead) {
          if (!g.act) say(g, pick(['wave', 'stretch', 'hips', 'flex', 'shrug', 'clap', 'taunt']));
        } else if (g.name !== 'mirror') say(g, 'mirror', 60, o.e + 1);
      } else if (!g.act && j.lead) {
        say(g, j.k, 60, o.e + 1);
        say(o, j.k, 60, g.e + 1);
      }
      if (j.lead && (j.d -= dt) < 0) {
        const mate = o;
        g.pal = o.pal = null;
        g.pair = o.pair = null;
        stop(g);
        stop(mate);
        face(g, c.pos.get(mate.e));
        say(g, 'bow');
        say(mate, 'bow');
      }
    }

    function idle(g, p, cr, dt) {
      const v = guest(g, SEE),
        watched = v && v.d < 11 && looks(v.s, v.q, p, .9);
      if (g.hits && (g.patience -= dt) < 0) g.hits = 0;
      if (g.pair) return together(g, p, dt);
      if (g.copying) {
        if (v && copy(g, p, cr, v, dt)) return;
        g.copying = null;
        stop(g);
      }
      if (g.goal) return toPlace(g, p, dt);
      if (g.visit) return visiting(g, p, dt);
      if (g.act) { // a number is on
        if (g.air) {
          airwalk(g, p, dt);
          return;
        }
        if (g.name === 'dog' && !g.over && g.t > ACTS.dog.start) walkies(g, p, cr, dt);
        else still(g);
        if (v && g.name === 'freeze') face(g, v.q);
        if (!g.over && g.d < TOLD) reasons(g, p, v);
        if (g.name === 'gift' && !g.beat && g.t > BEAT.gift) {
          g.beat = 1;
          if (v) entities.spawn('apple', { x: p.x + Math.sin(cr.yaw) * .6, y: p.y + 1.2, z: p.z + Math.cos(cr.yaw) * .6 }, {
            vel: { x: Math.sin(cr.yaw) * 2.4, y: 3, z: Math.cos(cr.yaw) * 2.4 }
          });
        }
        if (g.t > g.d) {
          if (ending(g)) return;
          const show = g.show,
            last = g.name,
            next = g.next;
          stop(g);
          if (next && v) {
            g.show = false;
            g.idle = rnd(.6, 1.5);
            face(g, v.q);
            return void say(g, next);
          }
          g.show = false;
          g.idle = rnd(.6, 2.4);
          if (show && v && !['bow', 'gift', 'hush'].includes(last)) {
            face(g, v.q);
            if (g.gift < 0) {
              g.gift = rnd(70, 140);
              say(g, 'gift');
            } else say(g, 'bow');
            g.idle = rnd(1.5, 4);
          }
        }
        return;
      }
      g.gift -= dt;
      g.trick -= dt;
      if (g.kind === 1 && v && copy(g, p, cr, v, dt)) return;
      if (g.kind === 2 && v && trick(g, p, v)) return;
      if (v && v.d < 9 && anim(v.s) === 0 && g.greeted !== v.s) {
        g.greeted = v.s;
        still(g);
        face(g, v.q);
        say(g, 'bow');
        return;
      }
      if (v && v.d < 10 && anim(v.s) === 1) {
        still(g);
        face(g, v.q);
        say(g, 'mirror', 1.5, v.s.e + 1);
        return;
      }
      if (!v) g.greeted = null; // a greeting; a dance is danced along
      g.hintT = (g.hintT || 0) - dt;
      const h = !v && g.hintT < 0 && senses.hint(g.e);
      if (h) {
        g.hintT = 7;
        g.walk = null;
        still(g);
        face(g, h);
        g.idle = 1;
        if (h.saw > 1) say(g, 'look', 2.2);
        return;
      } // was that a noise? It looks there
      if (g.walk) {
        if (go(g, p, g.walk, g.m.k.speed, dt)) {
          g.walk = null;
          still(g);
          g.idle = rnd(.3, 1.2);
        }
        return;
      }
      still(g);
      if ((g.idle -= dt) > 0) {
        if (v && v.d < 8) face(g, v.q);
        return;
      }
      if (fall(p) && physics.solidCell && !under(p)) return void say(g, 'umbrella', LONG);
      if (night() && !(v && v.d < 7)) return void perform(g, null, 'bed');
      if (gale(p) > 4.6 && chance(.5)) {
        wind.at(p.x, p.y + 1, p.z, air);
        g.m.yaw = Math.atan2(-air.x, -air.z);
        return void say(g, 'wind', rnd(9, 18));
      }
      if (chance(.6) && joinIn(g, p)) return;
      if (chance(watched ? .25 : .4) && pairUp(g, p)) return;
      if (chance(watched ? .15 : .45)) {
        const a = Math.random() * 6.283,
          r = rnd(2, 7),
          b = dist(p, g.home) > 16 ? g.home : { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r };
        g.walk = { x: b.x, z: b.z };
        return;
      }
      if (!v && chance(.3)) return void say(g, pick(QUIET));
      perform(g, v);
    }
    /** what an act is for may be gone while it goes on: no rain, no wind, morning. And whoever waves gets his bow, dance and he joins in */
    function reasons(g, p, v) {
      const n = g.name;
      if (n === 'umbrella' && (!fall(p, .12) || under(p)) || n === 'wind' && gale(p) < 3 || n === 'bed' && (!
          night() || v && v.d < 3 && speed(v.s) > 3 || senses.hint(g.e) || fall(p) && !under(p))) return close(g);
      if (n !== 'umbrella' && n !== 'wind' || !v || v.d > 9 || g.next) return;
      const a = anim(v.s);
      if (a === 0 && g.greeted !== v.s) {
        g.greeted = v.s;
        g.next = 'bow';
        close(g);
      } else if (a === 1) close(g);
    }
    /** the dog decides where they go */
    function walkies(g, p, cr, dt) {
      if ((g.pull = (g.pull || 0) - dt) < 0) {
        g.pull = rnd(1, 3);
        g.sniff = !g.sniff && chance(.4);
        if (!g.sniff) {
          g.lead = (g.lead ?? g.m.yaw) + rnd(-.9, .9);
          for (let i = 0; i < 7 && !walker.straight(p, { x: p.x + Math.sin(g.lead) * 3, y: p.y, z: p.z + Math.cos(g.lead) * 3 }); i++) {
            g.lead += .9;
            if (i === 6) g.sniff = true;
          }
        }
      }
      if (g.sniff) still(g);
      else {
        g.m.yaw = g.lead;
        g.m.sp = 1.9;
        cr.state = ST.move;
      }
    }

    function under(p) {
      for (let y = Math.floor(p.y) + 2; y < p.y + 14; y++)
        if (physics.solidCell(Math.floor(p.x), y, Math.floor(p.z))) return true;
      return false;
    }
    /** a number; with an audience it is played towards them, so that a wall stands between */
    function perform(g, v, name = weigh(NUMBERS.filter(n => n[0] !== g.last2))) {
      g.last2 = name;
      g.show = !!v;
      if (v) face(g, v.q);
      if (NEEDS[name]) {
        const p = c.pos.get(g.e),
          d = name === 'bed' ? LONG : ACTS[name].dur ?? LAST[name] ?? rnd(7, 12);
        let u = vacancy(p, name);
        if (!u) {
          const [k, L] = NEEDS[name];
          if (name === 'floor' && !clearWay(p, g)) name = 'balloon';
          else u = {
            e: conjure(k, L[0], p, g.m.yaw),
            i: L[0],
            k
          };
        }
        if (u) {
          use(g, u, name, d);
          return;
        }
      }
      say(g, name, ACTS[name].dur ?? LAST[name] ?? rnd(7, 12));
      if (name === 'wall') pane(g, g.d);
      else if (name === 'box') {
        const p = c.pos.get(g.e);
        square(g);
        if (free(p, null)) g.glass = put(1, p.x, p.y, p.z, 0, g.d, g.e);
      }
    }
    /** is there air for a floor ahead of p, and ground at its end? Turns until there is */
    function clearWay(p, g) {
      for (let i = 0; i < 6; i++) {
        const a = g.m.yaw + i * 1.05,
          s = Math.sin(a),
          k = Math.cos(a);
        let ok = true;
        for (let z = .4; z < FLOOR.long + .8 && ok; z += .8) {
          const y = p.y + floorY(z);
          if (physics.overlaps(p.x + s * z - .3, y + .1, p.z + k * z - .3, p.x + s * z + .3, y + 1.9, p.z + k *
              z + .3)) ok = false;
        }
        const e = FLOOR.long + .8;
        if (ok && physics.pointSolid(p.x + s * e, p.y - .6, p.z + k * e)) {
          g.m.yaw = a;
          return true;
        }
      }
      return false;
    }
    /** nobody would be cut in two by a box around p */
    const free = (p, but) => {
      const R = BOX.r + .45;
      for (const s of sessions) {
        const q = sessions.pos(s);
        if (s !== but && Math.max(Math.abs(q.x - p.x), Math.abs(q.z - p.z)) < R + .2 && Math.abs(q.y - p.y) <
          2.6) return false;
      }
      return true;
    };
    /** the copycat. In front of you: your mirror, a pane's width away; behind you: on your heels; and if you turn round: a statue */
    function copy(g, p, cr, v, dt, close = false) {
      const { s, q, d } = v, seen = looks(s, q, p, .6), yaw = c.avatar.get(s.e)?.yaw ?? 0, m = g.m;
      g.copyT = (g.copyT || 0) - dt;
      if (!g.copying && g.copyT > 0 && !close) return false;
      if (d > SEE) {
        if (g.copying) {
          g.copying = null;
          stop(g);
        }
        return false;
      }
      if (!g.copying) {
        if (seen && d > 6 && !close) return false;
        g.copying = seen ? 'mirror' : 'shadow';
        g.copyFor = rnd(12, 24);
        g.nerve = 0;
      }
      if ((g.copyFor -= dt) < 0 && !close) {
        g.copying = null;
        g.copyT = rnd(8, 20);
        stop(g);
        still(g);
        face(g, q);
        say(g, 'bow');
        return true;
      }
      if (g.copying === 'mirror') { // it stays where your mirror image would be
        if (!seen && d > 1.5 && speed(s) > 1.5) {
          g.copying = 'shadow';
          stop(g);
          return true;
        }
        const D = Math.max(1.9, Math.min(4.2, d)),
          t = { x: q.x + Math.sin(yaw) * D, y: q.y, z: q.z + Math.cos(yaw) * D };
        const off = dist(p, t);
        say(g, 'mirror', 99, s.e + 1);
        if (off > .35) {
          go(g, p, t, Math.min(m.k.run, 1.2 + off * 2.4), dt, .25);
        } else still(g);
        if (off < 2.5) m.look = yaw + Math.PI;
        return true;
      }
      if (seen && d < 9) {
        if (g.name !== 'freeze') {
          stop(g);
          say(g, 'freeze', 99, s.e + 1);
          g.nerve = 0;
        }
        still(g);
        if ((g.nerve += dt) > 5) {
          if (d < 5) {
            g.copying = 'mirror';
            stop(g);
          } else {
            stop(g);
            say(g, pick(['hush', 'shrug']));
            g.copying = null;
            g.copyT = rnd(3, 7);
          }
        }
        return true;
      }
      const t = { x: q.x - Math.sin(yaw) * 2, y: q.y, z: q.z - Math.cos(yaw) * 2 },
        off = dist(p, t);
      say(g, 'shadow', 99, s.e + 1);
      if (off > .7) go(g, p, t, Math.min(m.k.run * 1.15, 1 + off * 1.8), dt, .4);
      else {
        still(g);
        m.yaw = yaw;
      }
      return true;
    }
    /** the trickster: a wall where a runner is about to be, and then: how funny */
    function trick(g, p, v) {
      const { s, q, d } = v, u = c.vel.get(s.e), sp = speed(s);
      if (g.trick > 0 || d < 3 || d > 12 || sp < 3 || Math.abs(u.y) > 2 || (s.v && s.v.hp < 5) || (s.turn || 0) >
        0 || !looks(s, q, p, 1.3)) return false;
      const ax = Math.abs(u.x) > Math.abs(u.z),
        T = .62,
        x = q.x + u.x * T + (ax ? Math.sign(u.x) * .5 : 0),
        z = q.z + u.z * T + (ax ? 0 : Math.sign(u.z) * .5);
      if (!room(x, q.y, z, .25)) return false;
      g.trick = rnd(14, 30);
      still(g);
      face(g, q);
      say(g, 'build', 5);
      g.set = { x, y: q.y, z, q: ax ? 1 : 0, s };
      return true;
    }

    function building(g, p, dt) {
      const W = g.set,
        q = sessions.pos(W.s);
      if (!q) {
        g.set = null;
        return;
      }
      still(g);
      if (!g.beat && g.t > .2) {
        g.beat = 1;
        g.wall = put(0, W.x, W.y, W.z, W.q, 4, g.e);
      }
      if (g.beat !== 1) return;
      const n = W.q ? 'x' : 'z',
        o = W.q ? 'z' : 'x';
      if (Math.abs(q[n] - W[n]) < .55 && Math.abs(q[o] - W[o]) < 1.6) {
        g.beat = 2;
        g.set = null;
        face(g, q);
        say(g, 'point');
        for (const m of mind.values())
          if (m !== g && !m.act && m.mode === 'idle' && dist(c.pos.get(m.e), p) < 12) {
            still(m);
            face(m, q);
            say(m, 'point');
          }
      } else if (g.t > 3) {
        g.set = null;
        stop(g);
        say(g, 'shrug');
      }
    }
    // ---- cross
    function boxIn(x, y, z, life, owner, who) {
      const q = { x, y, z };
      if (!room(x, y, z, .2) || !free(q, who)) return null;
      for (const [e] of c.glass)
        if (dist(c.pos.get(e), q) < 2.4) return null;
      return put(1, x, y, z, 0, life, owner);
    }

    function cross(g, p, cr, dt) {
      const s = g.target,
        q = s && [...sessions].includes(s) && sessions.pos(s),
        m = g.m;
      if (!q || survival.on && (!s.v || s.v.out > 0 || c.abilities.get(s.e)?.fly) || !survival.on && ((g.tame = (g.tame || 0) + dt) > 14)) {
        calm(g);
        return;
      }
      if (survival.on && status.has(s.e, 'safe') && g.cool < .4) g.cool = .4;
      const d = dist(p, q),
        look = Math.atan2(q.x - p.x, q.z - p.z);
      g.lost = d > 20 || Math.abs(q.y - p.y) > 7 ? (g.lost || 0) + dt : 0;
      if (g.lost > 5 || d > 32) return calm(g);
      if (d < 9 && (anim(s) >= 0 || hands.food(s)) && !(g.act && g.t < g.d)) {
        calm(g);
        g.hits = 0;
        face(g, q);
        say(g, 'bow');
        for (const o of mind.values())
          if (o.mode === 'cross' && o.target === s) {
            calm(o);
            o.hits = 0;
            say(o, 'bow');
          } return;
      } // you waved, danced or hold out an apple: all is forgiven
      if (g.door) return leaving(g, p, q, cr);
      g.cool -= dt;
      g.doorT -= dt;
      const v = c.vel.get(s.e),
        closing = v && d > .1 ? (v.x * (p.x - q.x) + v.z * (p.z - q.z)) / d : 0;
      if (g.flee > 0) return flee(g, p, q, d, look, cr, dt);
      if (g.doorT <= 0 && closing > 2.2 && d > 1.8 && d < 6 && (!g.act || g.name === 'shield') && chance(dt *
        6)) {
        stop(g);
        g.flee = 2.5;
        g.fled = .3;
        return;
      }
      if (!survival.on) {
        if (g.act) {
          still(g);
          m.yaw = look;
          if (g.t > g.d) stop(g);
        } else if (d < 7 && closing > 1) {
          g.flee = 2;
          g.fled = 0;
        } else {
          still(g);
          m.yaw = look;
        }
        return;
      } // nobody can be hurt: then it only runs
      if (g.act && g.name !== 'shield') {
        if (g.name === 'boxin') {
          still(g);
          if (g.t < BEAT.boxin[0]) {
            m.yaw = look;
            g.aim = { x: q.x, y: q.y, z: q.z };
          } else if (!g.beat && g.t > BEAT.boxin[1]) {
            g.beat = 1;
            const a = g.aim;
            if (dist(a, q) < BOX.r - .32) {
              if ((s.box = boxIn(a.x, a.y, a.z, LIFE.trap, g.e, s)) !== null) {
                s.boxed = LIFE.trap + 6;
                g.after = 'point';
              }
            } else {
              boxIn(a.x, a.y, a.z, LIFE.miss, g.e, s);
              g.after = 'shrug';
            }
          }
        } else if (g.name === 'lasso') {
          still(g);
          if (g.t < BEAT.lasso - .1) m.yaw = look;
          else if (!g.beat) {
            g.beat = 1;
            if (d < 10 && !harm.evades(null, s) && !through(c, e => c.pos.get(e), { x: p.x, y: p.y + 1.2, z: p.z }, { x: q.x, y: q.y + 1, z: q.z })) {
              M_(g).who = s.e + 1;
              push.push(s.e, {
                x: (p.x - q.x) / d * Math.min(11, 3 + d * 1.3),
                y: 3.6,
                z: (p.z - q.z) / d * Math.min(11, 3 + d * 1.3)
              });
              g.after = 'swing';
            }
          }
        } else if (g.name === 'twist') { // not while somebody stands beside it
          still(g);
          m.yaw = look;
          if (d < 2.7 && !(s.boxed > 6) && !cover(eye(p), eye(q))) {
            stop(g);
            g.flee = 2;
            g.fled = .3;
            return;
          }
          if (!g.beat && g.t > BEAT.twist) {
            g.beat = 1;
            const D = M_(g),
              P = petOf(D.look, D.n),
              a = { x: p.x + Math.sin(look) * .75, y: p.y + .95, z: p.z + Math.cos(look) * .75 },
              free = !cover(eye(p), {
                ...a,
                y: a.y + .2
              }) && room(a.x, p.y, a.z, .25);
            pets.make(g, P.kind, P.colour, free ? a.x : p.x, a.y, free ? a.z : p.z);
          }
        } else if (g.name === 'hammer') {
          still(g);
          if (g.t < BEAT.hammer - .22) m.yaw = look;
          else if (!g.beat && g.t > BEAT.hammer) {
            g.beat = 1;
            const x = p.x + Math.sin(m.yaw) * 1.4,
              z = p.z + Math.cos(m.yaw) * 1.4;
            if (!cover(eye(p), eye(q)) && Math.hypot(q.x - x, q.z - z) < 1.25 && Math.abs(q.y - p.y) < 1.8) {
              harm.attack(g.e, s, {
                n: 2,
                thrown: { x: Math.sin(m.yaw) * 6, y: 4.4, z: Math.cos(m.yaw) * 6 }
              });
            }
          }
        } else still(g);
        if (g.t > g.d) {
          const a = g.after;
          g.after = null;
          stop(g);
          if (a === 'swing' && d < 5) {
            m.yaw = look;
            g.cool = 0;
            say(g, 'hammer');
          } else if (a) say(g, a, a === 'point' ? 1.1 : undefined);
          else g.cool = rnd(1.3, 2.4);
        }
        return;
      }
      m.yaw = look;
      cr.state = ST.hunt;
      const wait = (s.turn || 0) > 0 && s.turnOf !== g.e;
      g.twistT = (g.twistT || 0) - dt;
      const caught = s.boxed > 6.5;
      if (g.twistT <= 0 && (caught || g.cool < 1) && survival.on && pets.of(g) < MOST) {
        const safe = caught || d > 6.5 || q.y - p.y > 1.8 || d > 1.5 && cover(eye(p), eye(q));
        if (safe) {
          stop(g);
          g.twistT = caught ? 2.5 : rnd(6, 9);
          return say(g, 'twist');
        }
      }
      if (g.cool <= 0 && !wait) {
        if (through(c, e => c.pos.get(e), { x: p.x, y: p.y + 1.2, z: p.z }, { x: q.x, y: q.y + 1, z: q.z }) && !(s.boxed > 5)) {
          stop(g);
          g.cool = rnd(.6, 1.6);
          return say(g, pick(['jeer', 'jeer', 'point', 'nono']));
        } // safe behind glass
        s.turn = 1.6;
        s.turnOf = g.e;
        if (d < 2.3) {
          stop(g);
          return say(g, 'hammer');
        }
        if (d < 9 && !(s.boxed > 0) && chance(.6)) {
          stop(g);
          return say(g, 'boxin');
        }
        if (d > 2.6 && d < 9 && !(s.boxed > 6)) {
          stop(g);
          return say(g, 'lasso');
        }
        g.cool = .4;
      }
      // between two tricks: behind a pane if somebody comes near, else a few steps to the side
      if (d < 4.5 && !caught && g.cool > .5 && !g.act && chance(dt * 1.3)) {
        still(g);
        say(g, 'shield', g.cool);
        pane(g, g.cool + LIFE.shield);
        return;
      }
      if (g.name === 'shield') {
        still(g);
        if (g.t > g.d) stop(g);
        return;
      }
      const a = look + (d < 3.5 ? Math.PI * .8 : d > 8 ? 0 : 1.5) * (d > 8 ? 1 : g.side),
        t = { x: p.x + Math.sin(a) * 1.4, y: p.y, z: p.z + Math.cos(a) * 1.4 };
      if (walker.straight(p, t)) {
        m.sp = d > 8 ? m.k.run : m.k.speed * 1.5;
        cr.state = ST.move;
        m.yaw = a;
        m.look = look;
      } else {
        still(g);
        g.side = -g.side;
      }
      if (chance(dt * .4)) g.side = -g.side;
    }
    /** away from q, round what is in the way, until there is a chance for a door */
    function flee(g, p, q, d, look, cr, dt) {
      const m = g.m;
      if (g.act) {
        if (g.name === 'flinch' && g.t < .25) return still(g);
        stop(g);
      }
      g.flee -= dt;
      g.fled += dt;
      if (d > 12) {
        g.flee = 0;
        still(g);
        return;
      }
      let a = look + Math.PI;
      if (g.dodge && (g.dodge.t -= dt) > 0) a = g.dodge.a;
      else
        for (const o of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.3]) {
          const b = look + Math.PI + o * g.side;
          if (walker.straight(p, { x: p.x + Math.sin(b) * 2.4, y: p.y, z: p.z + Math.cos(b) * 2.4 })) {
            a = b;
            g.dodge = { a, t: .3 };
            break;
          }
        }
      m.yaw = a;
      m.sp = m.k.run * 1.25;
      cr.state = ST.flee;
      if (g.fled > .35 && g.doorT <= 0 && d > 1.1 && d < 8.5) doorway(g, p, a);
    }
    /** a door that is not there, right ahead */
    function doorway(g, p, a) {
      const q = Math.round(a / (Math.PI / 2)),
        Y = q * Math.PI / 2,
        x = p.x + Math.sin(Y) * 1.05,
        z = p.z + Math.cos(Y) * 1.05;
      if (!walker.straight(p, { x: p.x + Math.sin(Y) * 2.6, y: p.y, z: p.z + Math.cos(Y) * 2.6 }) || !room(x, p.y, z, .3)) return false;
      for (const [e] of c.glass)
        if (dist(c.pos.get(e), { x, z }) < 1.9) return false;
      stop(g);
      say(g, 'door');
      g.door = {
        e: put(2, x, p.y, z, q & 3, LIFE.door, g.e),
        yaw: Y,
        x,
        z,
        shut: false
      };
      g.flee = 0;
      g.doorT = rnd(5, 8);
      return true;
    }
    /** through it, round, slam; then the key, and a long nose */
    function leaving(g, p, q, cr) {
      const D = g.door,
        m = g.m,
        past = (p.x - D.x) * Math.sin(D.yaw) + (p.z - D.z) * Math.cos(D.yaw);
      m.yaw = D.yaw;
      if (!D.shut) {
        m.sp = 6.8;
        cr.state = ST.flee;
        if (past > .42) { // whoever is in the doorway just now gets it in the face
          const G = c.glass.get(D.e),
            s = g.target,
            at = (q.x - D.x) * Math.sin(D.yaw) + (q.z - D.z) * Math.cos(D.yaw),
            side = Math.abs((q.x - D.x) * Math.cos(D.yaw) - (q.z - D.z) * Math.sin(D.yaw));
          if (side < 1.5 && at > .35) {
            if (G) entities.remove(D.e);
            g.door = null;
            g.doorT = 1.2;
            g.flee = 1.5;
            stop(g);
            return;
          }
          if (side < .9 && at > -.75 && s) push.push(s.e, { x: -Math.sin(D.yaw) * 7, y: 3, z: -Math.cos(D.yaw) * 7 });
          if (G) G.k = 0;
          D.shut = true;
        } else if (g.t > 1.1) {
          if (c.glass.has(D.e)) entities.remove(D.e);
          g.door = null;
          g.flee = 1.5;
          stop(g);
        }
        return;
      }
      m.sp = 0;
      cr.state = ST.idle;
      m.look = g.t < .8 ? D.yaw + Math.PI : Math.atan2(q.x - p.x, q.z - p.z);
      if (g.t < g.d) return;
      if (g.name === 'door') {
        say(g, 'jeer');
        return;
      }
      g.door = null;
      m.yaw = m.look;
      stop(g);
      g.cool = .3;
    }
    // ---- a storm: up and away
    function takeOff(g) {
      if (g.pal) part(g);
      stop(g);
      g.mode = 'fly';
      g.walk = null;
      g.copying = null;
      g.stuck = 0;
      say(g, 'fly', 1e3);
    }

    function flying(g, p, cr, dt) {
      const m = g.m;
      if (g.t < BEAT.fly && g.name !== 'float') {
        still(g);
        return;
      }
      wind.at(p.x, p.y + 1, p.z, air);
      const w = Math.hypot(air.x, air.z),
        up = g.t - BEAT.fly;
      m.lift = Math.min(2.6, .7 + up * .8);
      m.yaw = w > .5 ? Math.atan2(air.x, air.z) : m.yaw;
      m.sp = Math.max(1.5, Math.min(7, w * .8));
      cr.state = ST.move;
      const v = guest(g, 40);
      m.look = v ? Math.atan2(v.q.x - p.x, v.q.z - p.z) : m.yaw;
      if (g.name === 'float') {
        m.lift = -1.7;
        m.sp = Math.min(m.sp, 2);
        if (m.ground) {
          m.lift = undefined;
          g.mode = 'idle';
          stop(g);
          say(g, 'nono');
        }
        return;
      }
      // Only an ascending mime can get stuck under a ceiling.
      const climbed = p.y - (g.lastY ?? p.y);
      g.stuck = climbed < .1 * dt ? g.stuck + dt : 0;
      g.lastY = p.y;
      if (g.stuck > 1.2) {
        m.lift = undefined;
        g.mode = 'idle';
        g.windy = -8;
        stop(g);
        say(g, 'shrug');
        return;
      }
      if (up > 26 || up > 9 && m.away > 46) entities.remove(g.e); // a dot in the clouds, and then nothing
    }

    function calm(g) {
      g.twistT = 0;
      g.flee = 0;
      g.tame = 0;
      stop(g);
      g.mode = 'idle';
      g.target = null;
      g.idle = 1;
      g.trick = 20;
      still(g);
    }
    // ---- friend
    function friend(g, p, cr, dt) {
      const s = g.fan,
        q = s && [...sessions].includes(s) && sessions.pos(s);
      if (!q || rel.feels(g.e, s.e) !== 'likes') {
        g.mode = 'idle';
        g.fan = null;
        stop(g);
        if (q) say(g, 'bow');
        return;
      }
      const d = dist(p, q);
      g.save = (g.save || 0) - dt;
      if (g.act && !['mirror', 'shadow', 'freeze'].includes(g.name)) {
        still(g);
        if (g.name === 'boxin') {
          const f = g.foe && c.pos.get(g.foe);
          if (!f) return stop(g);
          face(g, f);
          if (!g.beat && g.t > BEAT.boxin[1]) {
            g.beat = 1;
            if (boxIn(f.x, f.y, f.z, 14, g.e, null) !== null) g.after = 'point';
            else g.save = 1.5;
          }
        }
        if (g.t > g.d) {
          const a = g.after;
          g.after = null;
          stop(g);
          if (a) say(g, a, 1.4);
        }
        return;
      }
      if (g.save <= 0 && survival.on)
        for (const o of goblins.all.values())
          if (o.mode === 'fight' && o.target === s && !o.m.dead) {
            const f = c.pos.get(o.e);
            if (dist(f, p) < 11 && dist(f, q) > 1.7 && !through(c, e => c.pos.get(e), { x: p.x, y: p.y + 1, z: p.z }, { x: f.x, y: f.y + .7, z: f.z })) {
              g.save = 6;
              g.foe = o.e;
              stop(g);
              face(g, f);
              return say(g, 'boxin');
            }
          }
      if (d > 30) {
        const a = Math.random() * 6.283;
        if (room(q.x + Math.cos(a) * 2, q.y, q.z + Math.sin(a) * 2)) Object.assign(p, { x: q.x + Math.cos(a) * 2, y: q.y, z: q.z + Math.sin(a) * 2 });
        return;
      }
      if (d > 4.5 || g.coming) {
        if (g.act) stop(g);
        g.coming = d > 2.6;
        go(g, p, { x: q.x, y: q.y, z: q.z }, Math.min(g.m.k.run * 1.15, 1.5 + d * .7), dt, 2.4);
        return;
      }
      if (copy(g, p, cr, { s, q, d }, dt, true)) return;
      still(g);
    }
    const pets = balloonAnimals({ c, status, crit, events, sessions, survival, harm, push, entities, go, effects });
    commands.thing('mime', {
      usage: '/mime [showman|copycat|trickster|angry|friend|scared|balloons|two] [act]',
      help: 'a mime; balloons: cross, with three balloon animals; two: a pair that plays tug, catch or mirror; with the name of an act it plays that: ' +
        NAMES.slice(1).join(' '),
      make(s, i, a) {
        const p = sessions.pos(s),
          v = c.avatar.get(s.e).yaw,
          e = crit.add('mime', p.x + Math.sin(v) * 3, p.y + .3, p.z + Math.cos(v) * 3),
          K = { showman: 0, copycat: 1, trickster: 2 } [a[0]] ?? 0;
        let look;
        do look = Math.floor(Math.random() * 0xffffffff); while (kindOf(look) !== K);
        const g = adopt(e, look);
        face(g, p);
        c.critter.get(e).yaw = g.m.yaw;
        g.trick = 0;
        if (a[0] === 'two') {
          const o = adopt(crit.add('mime', p.x + Math.sin(v) * 3 + Math.cos(v) * 3, p.y + .3, p.z + Math.cos(
            v) * 3 - Math.sin(v) * 3));
          join(g, o, ['tug', 'catch', 'mirror'].includes(a[1]) ? a[1] : 'tug');
          return;
        }
        if (a[0] === 'balloons' || a[1] === 'twist') {
          g.mode = 'cross';
          g.target = s;
          g.hits = 2;
          g.cool = 2;
          if (a[1] === 'twist') return say(g, 'twist');
          for (let i = 0, k = Math.floor(Math.random() * 4); i < MOST; i++) pets.make(g, (k + i) % 4, Math.floor(Math.random() * 5), p.x + Math.sin(v) * 3 + Math.cos(v) * (i - 1) * 1.3, p.y + .6, p.z +
            Math.cos(v) * 3 - Math.sin(v) * (i - 1) * 1.3);
          return;
        }
        if (a[0] === 'scared') {
          g.mode = 'cross';
          g.target = s;
          g.hits = 2;
          g.flee = 4;
        }
        if (a[0] === 'angry') {
          g.mode = 'cross';
          g.target = s;
          g.hits = 2;
          g.cool = 1;
        }
        if (a[0] === 'friend') {
          g.mode = 'friend';
          g.fan = s;
          rel.like(e, s.e, 3, { secs: 300 });
        }
        if (a[1]) {
          if (!(a[1] in ACTS)) throw new Error('no such act');
          if (a[1] === 'fly') return takeOff(g);
          if (a[1] === 'door') {
            g.mode = 'cross';
            g.target = s;
            g.hits = 2;
            g.m.yaw += Math.PI;
            doorway(g, c.pos.get(e), g.m.yaw);
            return;
          }
          if (a[0] === 'angry' && ['boxin', 'lasso', 'hammer', 'shield', 'point'].includes(a[1])) return say(
            g, a[1]);
          perform(g, null, a[1]);
          const long = ACTS[a[1]].loop ? TOLD : undefined;
          if (!long) return;
          if (g.goal) {
            g.goal.d = long;
            return;
          }
          g.d = long;
          if (g.glass !== null) glass.get(g.glass).t = long;
        }
      }
    });
    senses.sneak('mime', e => {
      const g = adopt(e);
      g.idle = 12;
    });
    senses.tells('mime', e => {
      const g = mind.get(e);
      return g && {
        state: g.mode === 'cross' ? 'angry' : g.flee > 0 ? 'flees' : g.mode,
        doing: g.act ? `${g.over ? 'ends ' : ''}${g.name} (${g.t.toFixed(0)} s)` : g.m.sp > .3 ? 'walks' :
          'stands',
        why: g.show ? 'has an audience' : g.pal ? 'with another mime' : ''
      };
    }); // over its head in the debug view (/mind)
    return {
      all: mind,
      glass,
      props,
      pets,
      adopt,
      put,
      say,
      perform,
      stop,
      update(dt) {
        now += dt;
        for (const e of minds.strays('mime')) adopt(e);
        for (const s of sessions)
          if (s.boxed > 0) s.boxed -= dt;
        for (const [e, w] of glass)
          if ((w.t -= dt) <= 0) entities.remove(e);
        for (const [e, w] of [...props]) {
          if (w.by.some(o => o && !o.gone && mind.has(o.e))) w.t = Math.max(w.t, LINGER);
          else if ((w.t -= dt) <= 0 || !company(e, w)) {
            entities.remove(e);
            continue;
          }
          const q = c.mimeprop.get(e),
            l = Math.min(LINGER, Math.ceil(w.t));
          if (q && q.left !== l) q.left = l;
        }
        shots();
        balloons();
        heavy();
        pets.update(dt);
        minds.run(mind, dt, {
          before(g) {
            notice(g, dt);
            g.t += dt;
            g.m.look = undefined;
            if (g.lost > 0 && g.mode !== 'cross') g.lost -= dt;
          },
          led(g) {
            if (g.pal) part(g);
            if (g.act || g.use) stop(g);
            g.mode = 'idle';
            g.goal = g.visit = g.walk = g.copying = null;
          },
          burning(g, p, cr) {
            if (g.pal) part(g);
            if (g.act) stop(g);
            cr.state = ST.move;
          },
          think(g, p, cr) {
            if (['flinch', 'nono', 'sob', 'cower', 'shock', 'point', 'heart', 'plop'].includes(g.name) && g.mode !== 'cross') {
              still(g);
              if (g.t > g.d) stop(g);
              return;
            }
            if (g.mode === 'idle' && !g.act && !g.pal && (g.missT = (g.missT ?? 1) - dt) < 0) {
              g.missT = 1;
              const s = rel.friend(g.e);
              if (s && rel.points(g.e, s.e) >= 3 && dist(p, sessions.pos(s)) < 30) {
                g.mode = 'friend';
                g.fan = s;
                say(g, 'heart');
                return;
              }
            } // a friend is back
            if (g.mode === 'idle' && !g.set) {
              g.windy = gale(p) > 6.1 && !under(p) ? g.windy + dt : Math.min(0, g.windy);
              if (g.windy > 1.6) takeOff(g);
            }
            if (g.mode === 'fly') flying(g, p, cr, dt);
            else if (g.set) building(g, p, dt);
            else if (g.mode === 'cross') cross(g, p, cr, dt);
            else if (g.mode === 'friend') friend(g, p, cr, dt);
            else idle(g, p, cr, dt);
          },
        });
      },
    };
  },
};
export default { systems: [mimes] };
