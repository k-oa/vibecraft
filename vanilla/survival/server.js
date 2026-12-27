// The body's state (server). Four times a second for every player; the client only shows it.
import { cellLiquid } from '../../shared/world/coords.js';
import { createRescueRegistry } from './rescue.js';
const survival = {
  name: 'survival',
  order: 52,
  afterIfPresent: ['physicsWorld'],
  deps: ['ecs', 'events', 'sessions', 'world', 'terrain', 'registry', 'items', 'resources', 'commands', 'wind',
    'cellStates', 'spawn', 'system:players', 'system:weather', 'system:time', 'system:matter', 'system:fire',
    'system:harm', 'system:status'
  ],
  create({
    ecs,
    events,
    sessions,
    world,
    terrain,
    registry,
    items,
    resources,
    commands,
    wind,
    cellStates,
    spawn,
    'system:players': players,
    'system:weather': weather,
    'system:time': time,
    'system:matter': matter,
    'system:fire': flames,
    'system:harm': harm,
    'system:status': status
  }) {
    const rescue = createRescueRegistry();
    const C = resources.survival,
      c = ecs.c,
      fire = cellStates.layer('fire');
    let on = true,
      tick = 0;
    events.on('join', s => {
      c.vitals.set(s.e, { felt: 20, exp: 0, air: 100, spark: 0, buff: 0, hp: 10 });
      c.plight.set(s.e, { k: 0, d: 0 });
      s.v = {
        burnT: 0,
        felt: null,
        exp: 0,
        air: 100,
        spark: 0,
        buff: 0,
        bk: 0,
        hp: 10,
        calm: 0,
        out: 0,
        safe: null,
        frozen: 0
      };
      status.apply(s.e, 'safe', { secs: 5 });
    });
    /** 1 at noon, 0 in the middle of the night */
    const sun = () => {
      if (!time.cycle) return 1;
      return Math.max(0, Math.min(1, .5 + 1.4 * Math.cos(time.t / time.cycle * Math.PI * 2) + .1));
    };
    const nearFire = p => {
      const x = Math.floor(p.x),
        y = Math.floor(p.y),
        z = Math.floor(p.z);
      let n = 0;
      if (wind.at(p.x, p.y + 1, p.z).y > .5) n = 1;
      for (let i = -3; i <= 3; i++)
        for (let j = -3; j <= 3; j++)
          for (let k = -1; k <= 2; k++) {
            const d = Math.hypot(i, j, k);
            if (d > 3.6) continue;
            if (fire.size && fire.has(x + i, y + k, z + j)) n = Math.max(n, 1.2 - d / 5);
            const id = world.id(x + i, y + k, z + j);
            if (id && registry.lightEmit[id] && (registry.hot[id] || registry.lightEmit[id] >> 8 > 12)) n = Math.max(n, (registry.hot[id] ? 1.3 : .8) - d / 5);
          }
      return Math.min(1, n);
    };
    /** degrees felt at a point by a player */
    function felt(s, p) {
      const x = Math.floor(p.x),
        y = Math.floor(p.y),
        z = Math.floor(p.z),
        b = terrain.zone ? terrain.zone(p.x, p.y + .5, p.z) : null;
      if (!b) return { T: 20, b, wet: false };
      const cave = !!b.cave,
        day = cave ? 1 : sun(),
        u = c.appearance.get(s.e)?.outfit;
      let T = b.temp ?? 18;
      if (!cave) T += ((b.night ?? T - 7) - T) * (1 - day);
      if (p.y > 105) T -= Math.min(26, (p.y - 105) * .17);
      const inWater = cellLiquid(world.cell(x, Math.floor(p.y + .4), z)),
        st = weather.state,
        fall = cave ? 0 : st.fallAt(p.x, p.y, p.z),
        kind = fall > .05 && st.local(p.x, p.y, p.z),
        open = !cave && weather.openSky(x, y + 1, z);
      if (kind && open) T += { rain: -4, snow: -6, sand: 5, ash: 3 } [kind] * fall;
      if (T > 28 && !cave && !open) T -= 9 * day; // shade
      if (inWater) T = T > 24 ? 22 + (T - 24) * .3 : T - 11;
      else T -= matter.wet(s.e) / 100 * (T > 30 ? 12 : 7);
      T += nearFire(p) * (T < 30 ? 22 : 12);
      const h = items.byName.get(c.avatar.get(s.e)?.held),
        e = h && h.block ? registry.lightEmit[h.block] : 0;
      if (e && e >> 8 > 9 && !inWater) T += 8; // a torch in the hand warms
      const V = s.v;
      if (V.buff > 0) T += V.bk * C.eat.degrees;
      const lo = C.comfort[0],
        hi = C.comfort[1];
      if (T < lo) T = Math.min(lo + 8, T + (C.warm[u] || 0));
      else if (T > hi) T = Math.max(hi - 8, T - (C.cool[u] || 0));
      if (V.buff > 0) T = V.bk > 0 ? Math.min(T, Math.max(hi - 2, T - C.eat.degrees)) : Math.max(T, Math.min(lo +
        2, T + C.eat.degrees));
      return { T, b, inWater, fall, open };
    }
    /** kind: what did it (shared/resources/harm.json) */
    function faint(s, kind) {
      const V = s.v,
        { cause } = harm.kinds[kind];
      if (V.out > 0 || status.stops(s.e, 'harm') || c.abilities.get(s.e)?.god) return;
      V.out = 3.5;
      V.why = kind;
      const pl = c.plight.get(s.e);
      pl.d = cause + 16 * (1 + Math.floor(Math.random() * 6));
      pl.k = kind === 'cold' ? 3 : 5; // d: the cause, and a die for the client's choice of how one falls
      s.send('faint', { kind: cause });
      events.emit('fainted', s, kind);
    }

    function wake(s) {
      const V = s.v,
        q = V.safe || { x: spawn[0], y: spawn[1], z: spawn[2] };
      players.teleport(s, q.x, q.y + .05, q.z);
      Object.assign(V, { exp: 0, air: 100, spark: 0, hp: 10, out: 0 });
      status.cure(s.e);
      status.apply(s.e, 'safe', { secs: 14 });
      flames.putOut(s.e);
      c.plight.get(s.e).d = 0;
      s.say(harm.kinds[V.why].says + '. You wake up where it was safe');
    }

    function body(s, dt) {
      const p = sessions.pos(s),
        V = s.v,
        vt = c.vitals.get(s.e),
        pl = c.plight.get(s.e);
      if (!V || !vt || !world.isLoaded(p.x, p.z)) {
        if (V) V.st = 0;
        return;
      }
      const ab = c.abilities.get(s.e),
        F = felt(s, p),
        flying = !!(ab?.fly || ab?.noclip) && !!c.avatar.get(s.e)?.fly;
      if (V.out > 0) {
        V.st = 0;
        V.out -= dt;
        if (V.out <= 0) wake(s);
        return;
      }
      V.buff = Math.max(0, V.buff - dt);
      V.felt = V.felt === null ? F.T : V.felt + (F.T - V.felt) * Math.min(1, dt * .9);
      const [lo, hi] = C.comfort, over = V.felt < lo ? V.felt - lo : V.felt > hi ? V.felt - hi : 0, god = !!(ab &&
        ab.god), safe = !on || flying || !!status.stops(s.e, 'harm') || god;
      if (over && !safe) V.exp = Math.max(-100, Math.min(100, V.exp + Math.sign(over) * (C.base + Math.abs(over) *
        C.slope) * dt * (Math.sign(over) === -Math.sign(V.exp) ? 4 : 1)));
      else V.exp -= Math.sign(V.exp) * Math.min(Math.abs(V.exp), C.recover * dt);
      c.matter.get(s.e).immune = safe;
      if (!flames.burns(s.e)) V.burnT = Math.max(0, V.burnT - dt); // nothing burns those who are safe
      // breath: the head in water or quicksand
      const hx = Math.floor(p.x),
        hy = Math.floor(p.y + 1.55),
        hz = Math.floor(p.z),
        head = world.cell(hx, hy, hz),
        mud = registry.mire[head & 4095],
        drown = mud || cellLiquid(head);
      if (drown && !safe) V.air = Math.max(0, V.air - 100 / (mud ? C.mire : C.breath) * dt);
      else V.air = Math.min(100, V.air + 100 / C.breathBack * dt);
      // sparks: metal in the hand under a thunderstorm, or among magnetic rock
      const K = weather.state.cfg.kinds[weather.state.v.kind],
        storm = !F.b?.cave && F.open && (F.b?.always === 'storm' || (K.bolts && F.fall > .5)),
        risky = !safe && (storm || F.b?.shock) && matter.metal(s.e) && !matter.insulated(s.e);
      V.spark = Math.max(0, Math.min(100, V.spark + (risky ? 100 / C.spark.seconds : -100 / C.spark.cool) * dt));
      if (V.spark >= 100) {
        V.spark = 0;
        if (storm) weather.strike(Math.floor(p.x), Math.floor(p.y - .1), Math.floor(p.z));
        else {
          weather.jolt(s, 1.3, (Math.random() - .5) * 9, 6, (Math.random() - .5) * 9);
        }
      }
      if (V.exp <= -100) faint(s, 'cold');
      else if (V.exp >= 100) faint(s, 'heat');
      else if (V.air <= 0 && (mud || !rescue.assist(s))) {
        faint(s, mud ? 'mire' : 'drowned');
      }
      if (V.air > 0 || mud) rescue.reset(s);

      // A checkpoint requires one continuous stay on safe ground.
      const below = world.id(hx, Math.floor(p.y - .1), hz);
      const comfortable = !over && F.T >= lo && F.T <= hi && Math.abs(V.exp) < 20;
      const hazard = F.b?.shock || F.b?.always === 'storm' || F.inWater || registry.mire[below];
      const settled = c.avatar.get(s.e).ground && !flying && !V.out && !(V.threat > 0);
      const safeGround = settled && comfortable && !hazard && V.air >= 100 && V.spark < 10;
      V.st = safeGround ? (V.st || 0) + dt : 0;
      if (V.st > 2) {
        V.st = 0;
        V.safe = { x: p.x, y: p.y, z: p.z };
      }
      V.threat = Math.max(0, (V.threat || 0) - dt);
      V.calm += dt;
      if (V.hp < 10 && V.calm > 7) V.hp = Math.min(10, V.hp + dt * .4); // hearts come back when things are quiet
      const set = (k, v) => {
        if (vt[k] !== v) vt[k] = v;
      };
      set('felt', Math.max(-99, Math.min(99, Math.round(V.felt))));
      set('exp', Math.round(V.exp / 2) * 2);
      set('air', Math.round(V.air));
      set('spark', Math.round(V.spark / 5) * 5);
      set('buff', Math.round(Math.ceil(V.buff) * V.bk));
      set('hp', Math.ceil(V.hp));
      if (V.out <= 0) {
        const k = flames.burns(s.e) ? 6 : V.spark > 25 ? 4 : V.exp < -45 ? 1 : V.exp > 45 ? 2 : 0;
        if (pl.k !== k) pl.k = k;
      }
    }
    // eating a fire pepper or a frost mint: pick it
    events.on('broke', (s, x, y, z, id) => {
      const e = registry.def(id)?.eat;
      if (!e || !s.v) return;
      s.v.buff = C.eat.seconds;
      s.v.bk = e === 'warm' ? 1 : -1;
      s.say(e === 'warm' ? 'Fire pepper: you feel warm inside' : 'Frost mint: a cool breath');
    });
    commands.register('heal', {
      usage: '/heal',
      help: 'all hearts, air and a normal temperature',
      op: true,
      run(s) {
        events.emit('healed', s);
        return 'Healed';
      }
    });
    commands.register('survival', {
      usage: '/survival [on|off]',
      help: 'heat, cold, drowning and sparks',
      op: true,
      run(s, a) {
        if (a[0]) on = a[0] !== 'off';
        const V = s.v;
        return `Survival ${on ? 'on' : 'off'}. Feels like ${Math.round(V.felt ?? 20)} degrees, exposure ${Math.round(V.exp)}, air ${Math.round(V.air)}`;
      }
    });
    events.on('healed', s => {
      if (s.v && s.v.out <= 0) {
        Object.assign(s.v, { hp: 10, exp: 0, air: 100, spark: 0, felt: 20 });
        Object.assign(c.vitals.get(s.e), { hp: 10, exp: 0, air: 100, spark: 0, felt: 20 });
      }
      status.cure(s.e);
      if (s.v) flames.putOut(s.e);
    });
    /** how a player takes harm: hearts, and when none are left he faints, in the way of what did it. Nothing for who is safe (creative, just woken up, survival off) */
    const safe = s => {
      const V = s.v;
      return !on || !V || status.stops(s.e, 'harm') || V.out > 0 || !!c.abilities.get(s.e)?.god;
    };
    /** nobody strikes at him: he lies there, or has only just woken up */
    const busy = s => !s.v || s.v.out > 0 || !!status.stops(s.e, 'harm');
    harm.group('player', {
      has: e => !!matter.session(e)?.v,
      * all() {
        for (const s of sessions) yield s.e;
      },
      spot: (e, to) => {
        const p = c.pos.get(e);
        return to === 'middle' ? { x: p.x, y: p.y + .9, z: p.z } : p;
      },
      take(e, n, { kind }) {
        const s = matter.session(e),
          V = s.v;
        if (safe(s)) return 0;
        V.threat = 6;
        V.calm = 0;
        const applied = Math.min(V.hp, n);
        V.hp -= applied;
        c.vitals.get(e).hp = Math.ceil(V.hp);
        if (V.hp <= 0) faint(s, kind);
        return applied;
      },
      jolt: 'jolted',
      burning(e, sec, every) {
        const V = matter.session(e).v;
        if ((V.burnT -= sec) > 0) return false;
        V.burnT = every;
        return true;
      },
      busy,
      /** burnt by a torch or a fire arrow: heat, all at once */
      scorch(s, n) {
        if (safe(s)) return;
        const V = s.v;
        V.exp = Math.min(95, V.exp + n * (1 - .7 * Math.min(1, matter.wet(s.e) / 60)));
        flames.igniteBody(s.e);
      },
    });
    /** how fast somebody comes down: the ground says stop. Water, a bed of slime or a rope that holds him do not */
    function landing(s) {
      const a = c.avatar.get(s.e),
        p = c.pos.get(s.e),
        v = c.vel.get(s.e);
      if (!a || !v || a.fly || cellLiquid(world.cell(Math.floor(p.x), Math.floor(p.y + .2), Math.floor(p.z)))) {
        s.fall = 0;
        return;
      }
      if (!a.ground) {
        s.fall = Math.max(s.fall || 0, -v.y);
        return;
      }
      const speed = s.fall || 0;
      s.fall = 0;
      if (speed && !(registry.bounce[world.id(Math.floor(p.x), Math.floor(p.y - .1), Math.floor(p.z))] > 0)) harm.fell(s.e, speed);
    }
    const api = {
      rescue,
      get on() {
        return on;
      },
      set on(v) {
        on = v;
      },
      felt,
      faint,
      heal(s, n) {
        if (s.v) s.v.hp = Math.min(10, s.v.hp + n);
      },
      busy,
      update(dt) {
        if (harm.kinds.fall.player?.each > 0)
          for (const s of sessions) landing(s);
        if (++tick % 5 === 0)
          for (const s of sessions) body(s, dt * 5);
      },
    };
    return api;
  },
};
export default { systems: [survival] };
