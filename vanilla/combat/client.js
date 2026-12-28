// The sword in your hand (client). What makes it answer at once:
//   - a blow starts in the frame of the press, turns you to the likeliest target and takes a step towards it
//   - a press that comes too early is remembered (BUFFER seconds) and fires at the first moment the move allows it
//   - a dodge cuts any move short after its sharp moment, a blow cuts the end of a dodge short
//   - hits are found and shown here (freeze, sparks, sound); the server only confirms the damage
// Keys: tap = combo, hold = charge and release (spin; whirlwind with a full blade), in the air = slam, target button = lock on,
// dodge button or jump with the stick aside or back while locked = side hop, back flip, forward roll.
import { THREE } from '../../client/lib/three.js';
import { MOVES, M, DODGE, blowOf, touches, onHead, turned } from './shared.js';
import { combatPoses, ghosts } from './poses.js';
const BUFFER = .36,
  COMBO = [M.slash, M.back, M.chop, M.finish],
  CHARGE = .55,
  wrap = a => Math.atan2(Math.sin(a), Math.cos(a)),
  R = (a, b) => a + Math.random() * (b - a),
  sm = t => {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  };

const combat = {
  name: 'combat',
  order: 19,
  deps: ['ecs', 'net', 'player', 'events', 'hotbar', 'ui', 'resources', 'system:critterView', 'particles',
    'decals', 'sound', 'renderer', 'flight', 'physics', 'system:lighting', 'replica', 'movement'
  ],
  create({
    ecs,
    net,
    player,
    events,
    hotbar,
    ui,
    resources,
    'system:critterView': view,
    particles: P,
    decals,
    sound,
    renderer,
    flight,
    physics,
    'system:lighting': light,
    replica,
    movement
  }) {
    const c = ecs.c,
      K = resources.critters.kinds,
      cam = renderer.cam,
      acts = new Map(),
      trails = trailPool(renderer),
      mark = reticle(renderer),
      ghost = ghosts(renderer, THREE);
    const S = {
      held: false,
      first: false,
      cur: null,
      want: 0,
      combo: 0,
      comboT: 0,
      down: false,
      charge: 0,
      full: false,
      lock: null,
      dodge: null,
      wait: 0,
      rage: 0,
      stop: 0,
      slam: false,
      energy: 0
    };
    const tr = () => c.transform.get(player),
      body = () => c.body.get(player),
      able = () => S.held && !flight.isFlying && !c.climb.has(player) && !body().ride && !(body().stun > 0) && !
      body().led && !body().cling;
    const alive = e => {
      const cr = c.critter.get(e);
      return cr && c.rpos.has(e) && cr.hp > 0 && cr.state !== 8;
    };
    /** where the stick points in the world (or null) */
    function stick() {
      const i = c.intent.get(player),
        y = c.view.get(player).yaw;
      if (Math.hypot(i.mx, i.mz) < .25) return null;
      const s = Math.sin(y),
        co = Math.cos(y);
      return Math.atan2(i.mx * co + i.mz * s, -i.mx * s + i.mz * co);
    }
    /** the best one to strike: the locked one, else near and close to where you push the stick or look; harmless animals only when right in front */
    function aim() {
      if (S.lock !== null && alive(S.lock)) return S.lock;
      const p = tr().pos,
        st = stick(),
        want = st ?? c.view.get(player).yaw + Math.PI;
      let best = null,
        bs = 1e9;
      for (const [e, cr] of c.critter) {
        if (!alive(e)) continue;
        const q = c.rpos.get(e),
          k = K[cr.kind],
          d = Math.hypot(q.x - p.x, q.z - p.z) - k.w;
        if (d > (k.bite ? 6 : 3.4) || Math.abs(q.y - p.y) > 3) continue;
        const a = Math.abs(wrap(Math.atan2(q.x - p.x, q.z - p.z) - want));
        if (a > (k.bite ? 1.9 : .8)) continue;
        const s = d + a * 2.2 + (k.bite ? 0 : 1.5);
        if (s < bs) {
          bs = s;
          best = e;
        }
      }
      return best;
    }

    function start(i) {
      if (S.slam) return;
      const mv = MOVES[i],
        b = body(),
        t = tr(),
        a = aim();
      let yaw = stick() ?? (S.lock === null && a === null ? c.view.get(player).yaw + Math.PI : t.yaw),
        gap = 9;
      if (a !== null) {
        const q = c.rpos.get(a);
        yaw = Math.atan2(q.x - t.pos.x, q.z - t.pos.z);
        gap = Math.hypot(q.x - t.pos.x, q.z - t.pos.z) - K[c.critter.get(a).kind].w;
      }
      const lunge = Math.min(mv.lunge * (gap > 8 ? .7 : 1), Math.max(0, gap - .75) *
      5.6); // never step into the target
      S.cur = { i, mv, t: 0, n: 0, yaw, lunge, two: false };
      S.want = 0;
      b.face = yaw;
      acts.set(player, S.cur);
      net.send('swing', { move: i, yaw });
      trail(player, mv, yaw);
      if (i === M.whirlwind) S.energy = 0;
      if (i === M.whirlwind) {
        events.emit('flash', [.78, .66, 1], .35, 3);
        sound.play('perfect', { pitch: .7, gap: 0 });
      }
      if (mv.water) {
        const p = t.pos,
          ph = c.view.get(player).pitch,
          f = Math.cos(ph);
        sound.play('swim', { pitch: .7, vol: 1.2, gap: 0 });
        for (let n = 0; n < 16; n++) P.add({
          x: p.x + Math.sin(yaw) * R(0, 1) + R(-.3, .3),
          y: p.y + R(.5, 1.4),
          z: p.z + Math.cos(yaw) * R(0, 1) + R(-.3, .3),
          vx: Math.sin(yaw) * R(1, 5) * f,
          vy: R(.4, 1.6) + Math.sin(ph) * 3,
          vz: Math.cos(yaw) * R(1, 5) * f,
          color: [0xffffff, 0x8ff8e2, 0x8fd3ff][n % 3],
          size: R(.06, .14),
          size2: .2,
          life: R(.6, 1.2),
          drag: 2.4,
          sway: .3,
          kind: 2,
          a: .7
        });
      }
      sound.play('swing', {
        pitch: mv.water ? .55 : i === M.finish || i === M.spin ? .75 : i === M.flurry ? 1.5 : .95 + S.combo *
          .06,
        vol: i === M.flurry ? .5 : 1,
        gap: 0
      });
    }

    function trail(e, mv, yaw) {
      if (mv === MOVES[M.slam]) return;
      trails.add(e, mv, yaw);
      if (mv === MOVES[M.whirlwind]) {
        trails.add(e, mv, yaw, 1);
        trails.add(e, mv, yaw, 2);
      }
    } // the storm has three rings
    function attack() {
      if (!able() || S.slam) return;
      const b = body(); // a slam cannot be started again or turned into another move before it lands
      if (S.cur && S.cur.t < S.cur.mv.next || S.dodge && S.dodge.t < .16) {
        S.want = BUFFER;
        return;
      }
      if (S.rage > 0) return start(M.flurry);
      if (b.wet && !b.ground) {
        S.sea = S.comboT > 0 ? !S.sea : false;
        const i = S.sea ? M.draw : M.thrust;
        S.comboT = MOVES[i].dur + .4;
        return start(i);
      } // swimming: thrust and draw take turns
      if (!b.ground && b.vy < 6 && !S.dodge && (S.lock !== null || b.vy < 3) && !(b.coyote > 0)) {
        if (S.slammed) return;
        b.glide = false;
        b.vy = 5;
        S.slam = S.slammed = true;
        S.cur = null;
        b.face = stick() ?? tr().yaw;
        acts.set(player, { i: M.slam, mv: MOVES[M.slam], t: -1, yaw: b.face });
        sound.play('swing', { pitch: .8, gap: 0 });
        return;
      }
      const i = COMBO[S.comboT > 0 ? S.combo : 0];
      S.combo = (S.comboT > 0 ? S.combo : 0) + 1;
      if (S.combo >= COMBO.length) S.combo = 0;
      S.comboT = MOVES[i].dur + .3;
      start(i);
    }

    function dodge(side = null) {
      if (!able() || S.wait > 0 || S.slam) return false;
      const b = body();
      if (!b.ground && !(b.coyote > 0)) return false;
      if (S.cur && S.cur.n === 0 && S.cur.t < S.cur.mv.hits[0]) S.cur = null;
      if (b.tired || (b.stamina ?? 1) < DODGE.cost - .02) {
        ui.set('stamina', { value: b.stamina, glide: true, tired: !!b.tired, no: true });
        sound.play('slide', { vol: .25, gap: 200 });
        return false;
      }
      const t = tr(),
        st = side ?? stick(),
        face = S.lock !== null && alive(S.lock) ? Math.atan2(c.rpos.get(S.lock).x - t.pos.x, c.rpos.get(S.lock)
          .z - t.pos.z) : t.yaw,
        dir = st ?? face + Math.PI,
        rel = wrap(dir - face);
      // kind: 0 back flip, 1 side hop, 2 roll
      const kind = Math.abs(rel) > 2.2 ? 0 : Math.abs(rel) > .75 && S.lock !== null ? 1 : 2;
      S.cur = null;
      S.want = 0;
      S.charge = 0;
      S.dodge = { t: 0, dir, kind, s: Math.sign(rel) || 1, face: kind === 2 ? dir : face };
      b.vy = kind === 2 ? 0 : kind === 0 ? 5.4 : 4.2;
      if (kind !== 2) b.ground = false;
      b.face = S.dodge.face;
      b.stamina ??= 1;
      movement.spend(b, DODGE.cost, .45);
      acts.set(player, { dodge: S.dodge });
      net.send('dodge', { side: kind });
      sound.play('dodge', { gap: 0 });
      P.burst(7, {
        x: t.pos.x,
        y: t.pos.y + .1,
        z: t.pos.z,
        color: 0xe8e0d0,
        size: .22,
        size2: .5,
        life: .4,
        kind: 2,
        a: .3,
        lit: true
      }, { p: .25, v: 1.6 });
      return true;
    }
    /** the sharp moment: everything within the arc is hit now */
    function strike(cur) {
      const t = tr(),
        mv = blowOf(cur.mv, cur.n),
        ids = [],
        hits = [],
        last = cur.i === M.whirlwind && cur.n === cur.mv.hits.length - 1,
        p0 = t.pos;
      for (const [e, cr] of c.critter) {
        if (!alive(e)) continue;
        const q = c.rpos.get(e),
          k = K[cr.kind];
        if (touches(mv, t.pos, cur.yaw, q, k.w, k.h)) {
          hits.push([e, k, q, onHead(mv, t.pos, cur.yaw, k, q, cr.yaw)]);
          const id = c.net.get(e)?.id;
          if (id !== undefined) ids.push(id);
        }
      }
      net.send('blow', { move: cur.i, n: cur.n, yaw: cur.yaw, ids: Int32Array.from(ids) });
      if (cur.i === M.slam || cur.i === M.finish || cur.i === M.spin || last) decals.add({
        x: p0.x,
        y: p0.y + .02,
        z: p0.z,
        size: .3,
        size2: mv.reach + (last ? 2.4 : .6),
        life: last ? .6 : .45,
        a: .8,
        color: 0xffffff,
        kind: 1
      });
      if (cur.i === M.slam || last) { // a ring of dust and stones runs outwards
        for (let i = 0; i < 26; i++) {
          const a = i / 26 * 6.283,
            v = R(5, 8.5);
          P.add({
            x: p0.x + Math.sin(a) * .7,
            y: p0.y + .12,
            z: p0.z + Math.cos(a) * .7,
            vx: Math.sin(a) * v,
            vz: Math.cos(a) * v,
            vy: R(.2, 1.4),
            color: [0xe8e0d0, 0xb8a890, 0xffffff][i % 3],
            size: .3,
            size2: .8,
            life: R(.4, .7),
            kind: 2,
            a: .5,
            lit: true
          });
        }
        P.burst(14, {
          x: p0.x,
          y: p0.y + .2,
          z: p0.z,
          color: [0x8a7a6a, 0xb8a890],
          size: .16,
          size2: .1,
          life: .7,
          g: 16,
          kind: 0,
          lit: true
        }, { p: .8, v: 6, vy: 6 });
        if (last) {
          sound.play('thud', { gap: 0 });
          sound.play('hitbig', { pitch: .6, gap: 0 });
          events.emit('flash', [.85, .75, 1], .3, 4);
        }
      } else if (cur.i === M.whirlwind) {
        if (cur.n % 2 === 0) sound.play('swing', { pitch: .8 + cur.n * .045, vol: .9, gap: 0 });
        decals.add({
          x: p0.x,
          y: p0.y + .02,
          z: p0.z,
          size: mv.reach + .6,
          size2: .8,
          life: .3,
          a: .3,
          color: 0xc8a8ff,
          kind: 1
        });
      } {
        const f = Math.min(1.5, mv.reach * .55);
        events.emit('blade', p0.x + Math.sin(cur.yaw) * f, p0.y + .9, p0.z + Math.cos(cur.yaw) * f);
        if ((cur.i === M.slam || last) && body().ground) events.emit('crack', p0.x + Math.sin(cur.yaw) * .4, p0.y,
          p0.z + Math.cos(cur.yaw) * .4, mv.reach * (last ? 1.5 : 1.15));
      }
      if (!hits.length) return;
      S.stop = Math.max(S.stop, mv.stop);
      S.comboT += mv.stop;
      for (const [e, k, q, head] of hits) {
        view.hit(e, mv.stop + .03);
        events.emit('landed', e, mv.dmg >= 9 || head);
        const x = q.x + (t.pos.x - q.x) * .35,
          y = Math.min(q.y + k.h * .65, t.pos.y + 1.3),
          z = q.z + (t.pos.z - q.z) * .35,
          big = mv.dmg >= 9 || head;
        P.add({ x, y, z, color: 0xffffff, size: big ? 1.5 : 1, size2: .1, life: .11, kind: 1, a: 1 });
        if (head) crown(k, q, c.critter.get(e).yaw);
        P.burst(big ? 16 : 9, {
          x,
          y,
          z,
          color: [0xffffff, 0xfbff86, 0xf9c22b, 0x8ff8e2],
          size: .13,
          size2: .02,
          life: .3,
          g: 9,
          kind: 0
        }, { p: .1, v: big ? 7 : 5, vy: 1.5 });
        sound.play(big ? 'hitbig' : 'hit', { x, y, z, gap: 12, pitch: k.h > 2.5 ? .7 : k.h < .6 ? 1.3 : 1 });
      }
    }
    /** a hit on the head: a yellow star bursts out of it */
    function crown(k, q, yaw) {
      const x = q.x + Math.sin(yaw) * k.head[0],
        y = q.y + k.head[1] + k.head[2],
        z = q.z + Math.cos(yaw) * k.head[0];
      P.add({ x, y, z, color: 0xfbff86, size: 1.9, size2: .2, life: .16, kind: 1, a: 1 });
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * 6.283;
        P.add({
          x,
          y,
          z,
          vx: Math.cos(a) * 5,
          vy: 2 + Math.sin(a) * 4,
          vz: Math.sin(a * 2) * 2,
          color: i & 1 ? 0xfbff86 : 0xf79617,
          size: .2,
          size2: .03,
          life: .38,
          g: 7,
          kind: 0
        });
      }
    }

    function choose() { // lock on: hunters first, near the middle of the picture
      const p = tr().pos,
        f = c.view.get(player).yaw + Math.PI,
        was = S.lock;
      let best = null,
        bs = 1e9;
      for (const [e, cr] of c.critter) {
        if (!alive(e) || e === was) continue;
        const q = c.rpos.get(e),
          k = K[cr.kind],
          d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d > 18 || k.sky || Math.abs(q.y - p.y) > 9) continue;
        const a = Math.abs(wrap(Math.atan2(q.x - p.x, q.z - p.z) - f));
        if (a > 1.9) continue;
        const s = d * .35 + a * 5 + (k.bite ? 0 : 5);
        if (s < bs) {
          bs = s;
          best = e;
        }
      }
      return best;
    }
    net.on('swing_play', m => {
      const e = replica.local(m.entity),
        mv = MOVES[m.move];
      if (e === undefined || !mv) return;
      acts.set(e, { i: m.move, mv, t: m.move === M.slam ? .02 : 0, yaw: m.yaw });
      trail(e, mv, m.yaw);
      const p = c.transform.get(e)?.pos;
      if (p) sound.play('swing', { x: p.x, y: p.y, z: p.z });
    });
    net.on('perfect', m => {
      S.rage = 1.9;
      S.wait = 0;
      events.emit('flash', [.56, .97, .89], .32, 3);
      sound.play('perfect', { gap: 0 });
      const e = replica.local(m.id);
      if (e !== undefined && alive(e) && S.lock === null) {
        S.lock = e;
        S.auto = true;
      }
      ui.say('Flurry!');
    });
    events.on('attack', (k, q) => {
      if (!S.held) return;
      if (k === 'tap') attack();
      else if (k === 'press') api.press();
      else if (k === 'down') {
        S.down = true;
        S.charge = .25;
      } else if (k === 'up') api.release();
      else if (k === 'dodge') dodge();
      else if (k === 'target') api.target();
      else if (k === 'jump' && api.jump()) q.used = true;
    });
    events.on('tool', () => {
      const h = hotbar.current()?.kind === 'sword' && c.robbed?.get(player)?.item !== hotbar.current()?.name,
        v = c.view.get(player);
      if (h === S.held) return;
      S.held = h;
      if (h) {
        S.first = v.first;
        v.first = false;
      } else {
        if (S.first) v.first = true;
        Object.assign(S, { lock: null, cur: null, charge: 0, down: false, dodge: null, slam: false });
        body().face = null;
        body().drive = null;
        body().heavy = body().noHop = false;
        acts.delete(player);
      }
    });
    /** the whirlwind: dust and light are drawn into a turning funnel that grows */
    function storm(cur, t, dt) {
      const k = Math.min(1, cur.t / 1.2) * (cur.t < 3.1 ? 1 : 0);
      light.addSource(t.pos.x, t.pos.y + 1.4, t.pos.z, [11, 8, 15]);
      if (!k) return;
      for (let n = dt * 110 * k; n > 0; n--) {
        if (Math.random() > n) break;
        const a = Math.random() * 6.283,
          h = Math.random(),
          r = (1.2 + h * 2.4) * k + .6,
          v = 9 + 5 * h;
        P.add({
          x: t.pos.x + Math.sin(a) * r,
          y: t.pos.y + .1 + h * 2.6,
          z: t.pos.z + Math.cos(a) * r,
          vx: Math.cos(a) * v - Math.sin(a) * 3,
          vz: -Math.sin(a) * v - Math.cos(a) * 3,
          vy: 1.5 + h * 2,
          color: [0xffffff, 0xc8a8ff, 0x8ff8e2, 0xe8e0d0][Math.random() * 4 | 0],
          size: .16,
          size2: .04,
          life: .34,
          kind: h < .3 ? 2 : 0,
          a: .85
        });
      }
    }
    const api = {
      CHARGE,
      S,
      acts,
      attack,
      dodge,
      start,
      /** press and release of the attack button (or a finger held on the world) */
      press() {
        S.down = true;
        S.charge = 0;
        attack();
      },
      release() {
        const ready = S.charge >= CHARGE;
        S.down = false;
        if (ready && able() && !S.slam) {
          S.comboT = 0;
          S.combo = 0;
          if (S.cur || S.dodge) S.want = 0;
          if (body().wet && !body().ground) return start(M.draw), void(S.charge = 0);
          start(S.energy >= 100 ? M.whirlwind : M.spin);
        }
        S.charge = 0;
      },
      target() {
        if (!S.held) return;
        S.auto = false;
        if (S.lock !== null) {
          const n = choose(),
            near = n !== null && K[c.critter.get(n).kind].bite;
          S.lock = near && !S.once ? n : null;
          S.once = !S.once;
        } else {
          S.lock = choose();
          S.once = false;
        }
        sound.play('ui', { vol: .7 });
      },
      /** jump button while locked on: with the stick aside or back it dodges */
      jump() {
        if (!S.held || S.lock === null) return false;
        const st = stick();
        if (st === null) return false;
        const t = tr(),
          q = c.rpos.get(S.lock);
        if (!q) return false;
        return Math.abs(wrap(st - Math.atan2(q.x - t.pos.x, q.z - t.pos.z))) > .75 && dodge(st);
      },
      update(dt) {
        const b = body(),
          t = tr(),
          v = c.view.get(player);
        if (!b || !t) return;
        S.energy = c.fighter.get(player)?.energy ?? 0;
        b.coyote = b.ground ? .1 : Math.max(0, (b.coyote || 0) - dt);
        if (b.ground || b.wet) S.slammed = false;
        b.heavy = S.slam;
        b.noHop = !!S.cur && S.cur.i !== M.whirlwind && S.cur.i !== M.spin;
        // hit-stop: the blow stands still for a moment (the world around goes on)
        b.drive = null;
        if (S.stop > 0) {
          S.stop -= dt;
          b.drive = { x: 0, z: 0 };
          b.vy = Math.max(b.vy, 0);
          renderer.bump();
          return tail(dt, v, t, true);
        }
        S.want -= dt;
        S.comboT -= dt;
        S.wait -= dt;
        S.rage -= dt;
        if (S.comboT <= 0 && !S.cur) S.combo = 0;
        if (!S.held) {
          b.face = null;
          return tail(dt, v, t);
        }
        if (b.stun > 0) {
          S.cur = null;
          S.charge = 0;
          S.slam = false;
          acts.delete(player);
        }
        if (S.down) {
          if (S.cur && S.cur.t < S.cur.mv.next) S.charge = 0;
          else if (able() && !S.slam && !S.dodge) {
            const was = S.charge;
            S.charge += dt;
            if (was < CHARGE && S.charge >= CHARGE) {
              sound.play('ready', { pitch: S.energy >= 100 ? 1.35 : 1, gap: 0 });
              P.burst(10, {
                x: t.pos.x,
                y: t.pos.y + 1,
                z: t.pos.z,
                color: [0xffffff, S.energy >= 100 ? 0xc8a8ff : 0x8ff8e2],
                size: .14,
                size2: .02,
                life: .35,
                kind: 1
              }, { p: .4, v: 3 });
            }
          }
        }
        if (S.slam) { // up a little, then down like a stone
          const a = acts.get(player);
          if (a && a !== S.cur) a.t = -1;
          if (b.glide) b.glide = false;
          if (b.vy < .8) b.vy = Math.min(b.vy, -21);
          if (b.vy < -9 && Math.random() < dt * 60) P.add({
            x: t.pos.x + R(-.4, .4),
            y: t.pos.y + R(1, 2.4),
            z: t.pos.z + R(-.4, .4),
            vy: 5,
            color: 0xffffff,
            size: .1,
            size2: .3,
            life: .2,
            kind: 0,
            a: .7
          });
          b.drive = { x: 0, z: 0 };
          if (b.ground || b.wet) {
            S.slam = false;
            if (!b.wet) {
              S.cur = { i: M.slam, mv: MOVES[M.slam], t: 0, n: 0, yaw: b.face, lunge: 0 };
              acts.set(player, S.cur);
              net.send('swing', { move: M.slam, yaw: b.face });
              trails.add(player, MOVES[M.slam], b.face);
              sound.play('thud', { gap: 0 });
              P.burst(10, {
                x: t.pos.x,
                y: t.pos.y + .1,
                z: t.pos.z,
                color: [0xe8e0d0, 0xb8a890],
                size: .3,
                size2: .7,
                life: .5,
                kind: 2,
                a: .4,
                lit: true
              }, { p: .4, v: 5 });
            }
          }
        }
        const cur = S.cur;
        if (cur) {
          cur.t += dt;
          while (cur.n < cur.mv.hits.length && cur.t >= cur.mv.hits[cur.n]) {
            strike(cur);
            cur.n++;
          }
          const sea = cur.mv.water,
            l = cur.lunge * Math.exp(-Math.max(0, cur.t) * (sea ? 3.4 : 6.6)) * (sea ? Math.cos(v.pitch) : 1),
            st = cur.i === M.whirlwind || cur.i === M.spin ? stick() : null,
            w = st === null ? 0 : cur.i === M.whirlwind ? 5.6 * Math.min(1, cur.t * 3) * (cur.t > 3.05 ? .25 :
              1) : 2.4;
          b.drive = {
            x: Math.sin(cur.yaw) * l + (w ? Math.sin(st) * w : 0),
            z: Math.cos(cur.yaw) * l + (w ? Math.cos(st) * w : 0)
          };
          b.face = cur.yaw;
          if (sea && l > .8) b.vy = Math.sin(v.pitch) * cur.lunge * Math.exp(-cur.t * 3.4);
          if (cur.i === M.whirlwind) storm(cur, t, dt);
          if (cur.t >= cur.mv.next && S.want > 0) attack();
          else if (cur.t >= cur.mv.next && stick() !== null && !S.down && cur.t > cur.mv.next + .06) {
            S.cur = null;
            acts.delete(player);
          } // walking on cuts the follow-through
          else if (cur.t >= cur.mv.dur) {
            S.cur = null;
            acts.delete(player);
          }
        }
        const d = S.dodge;
        if (d) {
          d.t += dt;
          const k = DODGE.speed * (d.kind === 2 ? .92 : 1) * Math.exp(-d.t * 3.6);
          b.drive = { x: Math.sin(d.dir) * k, z: Math.cos(d.dir) * k };
          b.face = d.face;
          if (d.t > .16 && S.want > 0) {
            S.dodge = null;
            attack();
          } else if (d.t >= DODGE.dur) {
            S.dodge = null;
            S.wait = DODGE.wait;
            acts.delete(player);
          }
        }
        if (!S.cur && !S.dodge && !S.slam) {
          if (S.lock !== null && alive(S.lock)) {
            const q = c.rpos.get(S.lock);
            b.face = Math.atan2(q.x - t.pos.x, q.z - t.pos.z);
          } else b.face = null;
          if (S.want > 0) attack();
        }
        b.weakSword = S.charge > .12 ? .55 : S.lock !== null ? .82 : 1;
        tail(dt, v, t);
      },
    };
    /** what goes on also during a hit-stop: camera, marks, the others' moves */
    let gt = 0;

    function tail(dt, v, t, frozen) {
      v.pull = S.cur && S.cur.i === M.whirlwind && S.cur.t < 3.4 ? 2.2 : 0;
      if (ghost.update(dt)) renderer.bump();
      if (!frozen)
        for (const [e, a] of acts) { // after-images on the fast parts
          const fast = a.dodge ? a.dodge.t < .3 : a.mv && (a.i === M.finish ? a.t > .14 && a.t < .5 : a.i === M.slam ? a.t < 0 && e === player && S.slam && body().vy < -6 : a.i === M.flurry || (a.i === M.whirlwind && a.t > 1 && a.t < 3.2));
          if (!fast) continue;
          if ((a.gt = (a.gt ?? 0) - dt) <= 0) {
            a.gt = a.i === M.whirlwind ? .16 : .065;
            const m = c.model.get(e);
            if (m && (e !== player || (v.cur ?? 9) > .8)) ghost.add(m, gt++);
          }
        }
      if (S.lock !== null) {
        const q = c.rpos.get(S.lock);
        if (!alive(S.lock) || !S.held || !q || Math.hypot(q.x - t.pos.x, q.z - t.pos.z) > 22) {
          S.lock = S.held && !S.auto ? choose() : null;
          if (S.lock !== null && !K[c.critter.get(S.lock).kind].bite) S.lock = null;
          S.auto = false;
        } else {
          const dx = q.x - t.pos.x,
            dz = q.z - t.pos.z,
            d = Math.hypot(dx, dz),
            k = K[c.critter.get(S.lock).kind],
            want = Math.atan2(-dx, -dz),
            off = wrap(want - v.yaw);
          if (d > 1.2) v.yaw += off * Math.min(1, dt * (Math.abs(off) > .5 ? 5.5 : 3.2));
          const pt = Math.max(-.6, Math.min(.35, Math.atan2(q.y + k.h * .5 - t.pos.y - 1.5, d + 3) - .16));
          v.pitch += (pt - v.pitch) * Math.min(1, dt * 2.6);
          mark.show(q.x, q.y + k.h + .55, q.z, dt);
        }
      }
      if (S.lock === null) mark.hide();
      for (const [e, a] of acts)
        if (e !== player && a.mv) {
          a.t += dt;
          if (a.t > a.mv.dur) acts.delete(e);
        }
      if (!frozen) trails.update(dt, e => (e === player ? t.pos : c.transform.get(e)?.pos));
      const ch = Math.min(1, S.charge / CHARGE);
      if (ch > .2 && Math.random() < dt * 40) {
        const a = Math.random() * 6.28,
          r = 1.5;
        P.add({
          x: t.pos.x + Math.cos(a) * r,
          y: t.pos.y + R(.3, 1.6),
          z: t.pos.z + Math.sin(a) * r,
          vx: -Math.cos(a) * 3.4,
          vz: -Math.sin(a) * 3.4,
          color: S.energy >= 100 ? 0xc8a8ff : 0x8ff8e2,
          size: .11,
          size2: .02,
          life: .4,
          kind: 1
        });
      }
      if (ch >= 1) light.addSource(t.pos.x, t.pos.y + 1.2, t.pos.z, S.energy >= 100 ? [11, 7, 14] : [6, 12, 13]);
      if (S.rage > 0) light.addSource(t.pos.x, t.pos.y + 1.2, t.pos.z, [6, 12, 12]);
      const key =
        `${S.held && !flight.isFlying}|${S.lock !== null}|${S.energy}|${Math.round(ch * 12)}|${S.rage > 0}`;
      if (key !== S.key) {
        S.key = key;
        ui.set('combat', S.held && !flight.isFlying ? { lock: S.lock !== null, energy: S.energy / 100, charge: ch, rage: S.rage > 0 } : null);
      }
      if (S.cur || S.dodge || S.lock !== null || S.stop > 0) renderer.bump();
    }
    void physics;
    return api;
  },
};

// ---- the trail of the blade: a piece of a ring that wipes itself out behind the edge, in the pixels of the world
function trailPool({ scene }) {
  const N = 40,
    pos = [],
    uv = [],
    idx = [];
  for (let i = 0; i <= N; i++) {
    for (const r of [0, 1]) {
      pos.push(0, 0, 0);
      uv.push(i / N, r);
    }
    if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const list = [];
  const make = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        h: { value: 0 },
        k: { value: 1 },
        a0: { value: 0 },
        a1: { value: 1 },
        r: { value: 2 },
        tilt: { value: 0 },
        tail: { value: .5 },
        gold: { value: 0 }
      },
      vertexShader: 'uniform float a0, a1, r, tilt; varying vec2 u; varying float len; void main(){ u = uv; float a = mix(a0, a1, uv.x), q = r * mix(.3, 1., uv.y); len = abs(a1 - a0) * r; vec3 p = vec3(sin(a) * cos(tilt), sin(a) * sin(tilt), cos(a)) * q; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
      fragmentShader: `precision highp float; varying vec2 u; varying float len; uniform float h, k, r, tail, gold; void main(){ vec2 n = vec2(max(8., floor(len * 9.)), max(6., floor(r * 8.))), q = (floor(u * n) + .5) / n; float b = (h - q.x) / tail; if (b < 0. || b > 1.) discard; float w = (1. - b), e = q.y; if (e < 1. - w * .82) discard; float chk = mod(floor(u.x * n.x) + floor(u.y * n.y), 2.); if (w * k < .32 && chk < .5) discard;
  vec3 c = e > .9 || w > .86 ? vec3(1.) : e > .72 - .2 * w ? mix(vec3(.56, .97, .89), vec3(.98, 1., .52), gold) : mix(vec3(.3, .61, .9), vec3(.78, .66, 1.), gold); gl_FragColor = vec4(c, (e > .9 ? .95 : .3 + .45 * w) * k); }`
    }));
    m.frustumCulled = false;
    m.renderOrder = 40;
    m.userData.noTint = true;
    scene.add(m);
    const o = { m, live: false };
    list.push(o);
    return o;
  };
  return {
    add(e, mv, yaw, n = 0) {
      const o = list.find(x => !x.live) || (list.length < 10 ? make() : list[0]),
        u = o.m.material.uniforms;
      Object.assign(o, { live: true, e, t: 0, mv, yaw });
      const slam = mv.name === 'slam';
      o.ring = mv.name === 'whirlwind';
      o.n = n;
      o.t0 = slam ? 0 : mv.hits[0] * .55;
      o.d = mv.dmg >= 9 && mv.arc > 3 && !slam ? (mv.name === 'finish' ? .24 : mv.next - .12) : mv.name ===
        'flurry' ? .07 : .13;
      u.a0.value = mv.from;
      u.a1.value = mv.to;
      u.r.value = mv.r;
      u.tilt.value = mv.tilt * (Math.random() * .3 + .85);
      u.tail.value = Math.min(.75, 3.4 / Math.abs(mv.to - mv.from));
      u.gold.value = mv.name === 'whirlwind' ? 1 : 0;
    },
    update(dt, at) {
      for (const o of list) {
        if (!o.live) {
          o.m.visible = false;
          continue;
        }
        o.t += dt;
        const u = o.m.material.uniforms,
          p = at(o.e),
          k = (o.t - o.t0) / o.d;
        if (!p || (o.ring ? o.t > 3.6 : k > 1 + u.tail.value + .5)) {
          o.live = false;
          o.m.visible = false;
          continue;
        }
        o.m.visible = k > 0;
        o.m.position.set(p.x, p.y + (o.mv.name === 'slam' ? .9 : 1.12), p.z);
        o.m.rotation.y = o.yaw;
        u.h.value = k <= 1 ? k : 1 + (k - 1) * .8;
        u.k.value = Math.max(0, 1 - Math.max(0, k - 1) * 1.1);
        if (o.ring) {
          const T = o.t,
            a = turned('whirlwind', T) - .85 + [0, 2.6, 4.4][o.n],
            out = Math.max(0, (T - 3.3) / .3);
          u.a1.value = a;
          u.a0.value = a - Math.min(5.4, Math.max(.2, a + .85));
          u.h.value = 1;
          u.tail.value = 1;
          u.r.value = o.mv.r * [1, .62, .4][o.n] * (.72 + .28 * Math.min(1, T / 1.4));
          u.tilt.value = [0, .22, -.3][o.n] * Math.sin(T * 2.2 + o.n);
          u.gold.value = o.n === 1 ? 0 : 1;
          u.k.value = Math.min(1, T * 3) * (1 - Math.min(1, out));
          o.m.visible = true;
          o.m.position.y += [.1, -.55, .75][o.n] + .34 * Math.min(1, T / 2.7);
        }
      }
    },
  };
}
// ---- the mark over the target: a yellow pixel arrow that bobs
function reticle({ scene }) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 11;
  const g = cv.getContext('2d'),
    rows = ['kkkkkkkkkkk', 'kyyyyyyyyyk', 'kywwwwwwwyk', '.kywwwwwyk.', '..kywwwyk..', '...kywyk...', '....kyk....',
      '.....k.....'
    ];
  rows.forEach((r, y) => [...r].forEach((ch, x) => {
    if (ch === '.') return;
    g.fillStyle = { k: '#2e222f', y: '#f9c22b', w: '#fbff86' } [ch];
    g.fillRect(x, y, 1, 1);
  }));
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.setScalar(.62);
  s.renderOrder = 90;
  s.visible = false;
  s.userData.noTint = true;
  scene.add(s);
  let T = 0,
    k = 0;
  return {
    show(x, y, z, dt) {
      T += dt;
      k = Math.min(1, s.visible ? k + dt * 6 : 0);
      s.visible = true;
      s.position.set(x, y + .1 * Math.sin(T * 6) + (1 - k) * .9, z);
      s.scale.setScalar(.62 + (1 - k) * .8);
    },
    hide() {
      s.visible = false;
    }
  };
}
export default {
  systems: [combat, combatPoses]
};
