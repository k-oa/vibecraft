// The body's state (server). Four times a second for every player; the client only shows it.
import { cellLiquid } from '../../shared/world/coords.js';
const WHY = { 1: 'You froze stiff', 2: 'The heat was too much', 3: 'You ran out of air', 4: 'The quicksand closed over you', 5: 'You were knocked out' };

const survival = {
  name: 'survival', order: 52, deps: ['ecs', 'events', 'sessions', 'world', 'terrain', 'registry', 'items', 'resources', 'commands', 'wind', 'cellStates', 'spawn', 'system:players', 'system:weather', 'system:time'],
  create({ ecs, events, sessions, world, terrain, registry, items, resources, commands, wind, cellStates, spawn, 'system:players': players, 'system:weather': weather, 'system:time': time }) {
    const C = resources.survival, c = ecs.c, fire = cellStates.layer('fire'), metalHeld = new Set(C.metal.held), metalOut = new Set(C.metal.outfits); let on = true, tick = 0;
    events.on('join', s => { c.vitals.set(s.e, { felt: 20, exp: 0, air: 100, spark: 0, buff: 0, web: 0, hp: 10 }); c.plight.set(s.e, { k: 0 }); s.v = { felt: null, exp: 0, air: 100, spark: 0, buff: 0, bk: 0, web: 0, hp: 10, calm: 0, out: 0, grace: 5, safe: null, frozen: 0 }; });
    /** 1 at noon, 0 in the middle of the night */
    const sun = () => { if (!time.cycle) return 1; return Math.max(0, Math.min(1, .5 + 1.4 * Math.cos(time.t / time.cycle * Math.PI * 2) + .1)); };
    const metal = s => { const a = c.avatar.get(s.e), it = a && items.byName.get(a.held), out = c.appearance.get(s.e)?.outfit; return !!(a && (metalHeld.has(a.held) || (it && it.block && registry.conducts[it.block]))) || metalOut.has(out); };
    const nearFire = p => {
      const x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z); let n = 0; if (wind.at(p.x, p.y + 1, p.z).y > .5) n = 1;
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -1; k <= 2; k++) { const d = Math.hypot(i, j, k); if (d > 3.6) continue; if (fire.size && fire.has(x + i, y + k, z + j)) n = Math.max(n, 1.2 - d / 5); const id = world.id(x + i, y + k, z + j); if (id && registry.lightEmit[id] && (registry.hot[id] || registry.lightEmit[id] >> 8 > 12)) n = Math.max(n, (registry.hot[id] ? 1.3 : .8) - d / 5); }
      return Math.min(1, n);
    };
    /** degrees felt at a point by a player */
    function felt(s, p) {
      const x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z), b = terrain.zone ? terrain.zone(p.x, p.y + .5, p.z) : null; if (!b) return { T: 20, b, wet: false }; const cave = !!b.cave, day = cave ? 1 : sun(), u = c.appearance.get(s.e)?.outfit;
      let T = b.temp ?? 18; if (!cave) T += ((b.night ?? T - 7) - T) * (1 - day); if (p.y > 105) T -= Math.min(26, (p.y - 105) * .17);
      const inWater = cellLiquid(world.cell(x, Math.floor(p.y + .4), z)), st = weather.state, fall = cave ? 0 : st.fallAt(p.x, p.y, p.z), kind = fall > .05 && st.local(p.x, p.y, p.z), open = !cave && weather.openSky(x, y + 1, z);
      if (kind && open) T += { rain: -4, snow: -6, sand: 5, ash: 3 }[kind] * fall;
      if (T > 28 && !cave && !open) T -= 9 * day;                                                    // shade
      if (inWater) T = T > 24 ? 22 + (T - 24) * .3 : T - 11; else T -= weather.wetness(s) * (T > 30 ? 12 : 7);
      T += nearFire(p) * (T < 30 ? 22 : 12); const h = items.byName.get(c.avatar.get(s.e)?.held), e = h && h.block ? registry.lightEmit[h.block] : 0; if (e && e >> 8 > 9 && !inWater) T += 8;   // a torch in the hand warms
      const V = s.v; if (V.buff > 0) T += V.bk * C.eat.degrees; const lo = C.comfort[0], hi = C.comfort[1]; if (T < lo) T = Math.min(lo + 8, T + (C.warm[u] || 0)); else if (T > hi) T = Math.max(hi - 8, T - (C.cool[u] || 0)); if (V.buff > 0) T = V.bk > 0 ? Math.min(T, Math.max(hi - 2, T - C.eat.degrees)) : Math.max(T, Math.min(lo + 2, T + C.eat.degrees));
      return { T, b, inWater, fall, open };
    }
    function faint(s, kind) {
      const V = s.v; if (V.out > 0 || V.grace > 0) return; V.out = 2.1; V.why = kind; c.plight.get(s.e).k = kind === 1 ? 3 : 5; s.send('faint', { kind });
    }
    function wake(s) {
      const V = s.v, q = V.safe || { x: spawn[0], y: spawn[1], z: spawn[2] }; players.teleport(s, q.x, q.y + .05, q.z); Object.assign(V, { exp: 0, air: 100, spark: 0, web: 0, hp: 10, out: 0, grace: 14 }); s.say(WHY[V.why] + '. You wake up where it was safe');
    }
    function body(s, dt) {
      const p = sessions.pos(s), V = s.v, vt = c.vitals.get(s.e), pl = c.plight.get(s.e); if (!V || !vt || !world.isLoaded(p.x, p.z)) return; const ab = c.abilities.get(s.e), F = felt(s, p), flying = ab && ab.fly && !c.avatar.get(s.e).ground;
      if (V.out > 0) { V.out -= dt; if (V.out <= 0) wake(s); return; } V.grace -= dt; V.buff = Math.max(0, V.buff - dt); V.web = Math.max(0, V.web - dt);
      V.felt = V.felt === null ? F.T : V.felt + (F.T - V.felt) * Math.min(1, dt * .9);
      const [lo, hi] = C.comfort, over = V.felt < lo ? V.felt - lo : V.felt > hi ? V.felt - hi : 0, safe = !on || flying || V.grace > 0;
      if (over && !safe) V.exp = Math.max(-100, Math.min(100, V.exp + Math.sign(over) * (C.base + Math.abs(over) * C.slope) * dt * (Math.sign(over) === -Math.sign(V.exp) ? 4 : 1))); else V.exp -= Math.sign(V.exp) * Math.min(Math.abs(V.exp), C.recover * dt);
      // breath: the head in water or quicksand
      const hx = Math.floor(p.x), hy = Math.floor(p.y + 1.55), hz = Math.floor(p.z), head = world.cell(hx, hy, hz), mud = registry.mire[head & 4095], drown = mud || cellLiquid(head);
      if (drown && !safe) V.air = Math.max(0, V.air - 100 / (mud ? C.mire : C.breath) * dt); else V.air = Math.min(100, V.air + 100 / C.breathBack * dt);
      // sparks: metal in the hand under a thunderstorm, or among magnetic rock
      const K = weather.state.cfg.kinds[weather.state.v.kind], storm = !F.b?.cave && F.open && (F.b?.always === 'storm' || (K.bolts && F.fall > .5)), risky = !safe && (storm || F.b?.shock) && metal(s); V.spark = Math.max(0, Math.min(100, V.spark + (risky ? 100 / C.spark.seconds : -100 / C.spark.cool) * dt));
      if (V.spark >= 100) { V.spark = 0; if (storm) weather.strike(Math.floor(p.x), Math.floor(p.y - .1), Math.floor(p.z)); else { weather.jolt(s, 1.3, (Math.random() - .5) * 9, 6, (Math.random() - .5) * 9); } }
      if (V.exp <= -100) faint(s, 1); else if (V.exp >= 100) faint(s, 2); else if (V.air <= 0) faint(s, mud ? 4 : 3);
      // the last safe place: standing on dry ground, comfortable, nothing going on
      const a = c.avatar.get(s.e); if (a.ground && !flying && !over && F.T >= lo && F.T <= hi && !F.b?.shock && F.b?.always !== 'storm' && Math.abs(V.exp) < 20 && V.air >= 100 && !F.inWater && V.spark < 10 && !registry.mire[world.id(hx, Math.floor(p.y - .1), hz)] && !(V.threat > 0)) { if ((V.st = (V.st || 0) + dt) > 2) { V.st = 0; V.safe = { x: p.x, y: p.y, z: p.z }; } } V.threat = Math.max(0, (V.threat || 0) - dt);
      V.calm += dt; if (V.hp < 10 && V.calm > 7) V.hp = Math.min(10, V.hp + dt * .4);   // hearts come back when things are quiet
      const set = (k, v) => { if (vt[k] !== v) vt[k] = v; }; set('felt', Math.max(-99, Math.min(99, Math.round(V.felt)))); set('exp', Math.round(V.exp / 2) * 2); set('air', Math.round(V.air / 4) * 4); set('spark', Math.round(V.spark / 5) * 5); set('buff', Math.round(Math.ceil(V.buff) * V.bk)); set('web', Math.round(V.web * 10)); set('hp', Math.ceil(V.hp));
      if (V.out <= 0) { const k = V.spark > 25 ? 4 : V.exp < -45 ? 1 : V.exp > 45 ? 2 : 0; if (pl.k !== k) pl.k = k; }
    }
    // eating a fire pepper or a frost mint: pick it
    events.on('broke', (s, x, y, z, id) => { const e = registry.def(id)?.eat; if (!e || !s.v) return; s.v.buff = C.eat.seconds; s.v.bk = e === 'warm' ? 1 : -1; s.say(e === 'warm' ? 'Fire pepper: you feel warm inside' : 'Frost mint: a cool breath'); });
    commands.register('survival', { usage: '/survival [on|off]', help: 'heat, cold, drowning and sparks', op: true, run(s, a) { if (a[0]) on = a[0] !== 'off'; const V = s.v; return `Survival ${on ? 'on' : 'off'}. Feels like ${Math.round(V.felt ?? 20)} degrees, exposure ${Math.round(V.exp)}, air ${Math.round(V.air)}`; } });
    return {
      get on() { return on; }, set on(v) { on = v; }, felt, faint,
      /** spiders: silk holds the legs for a while */
      web(s, sec) { if (on && s.v && s.v.grace <= 0) s.v.web = Math.min(8, s.v.web + sec); },
/** a blow: n half hearts. At none left you are knocked out */
      hurt(s, n) { const V = s.v; if (!on || !V || V.grace > 0 || V.out > 0) return; V.threat = 6; V.calm = 0; V.hp = Math.max(0, V.hp - n); c.vitals.get(s.e).hp = Math.ceil(V.hp); if (V.hp <= 0) faint(s, 5); },
      heal(s, n) { if (s.v) s.v.hp = Math.min(10, s.v.hp + n); },
      busy: s => !s.v || s.v.out > 0 || s.v.grace > 0,
      update(dt) { if (++tick % 5 === 0) for (const s of sessions) body(s, dt * 5); },
    };
  },
};
export default { systems: [survival] };
