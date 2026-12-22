// Weather (server): owns the state, changes it by itself (weather.json next / last), tells clients on joining, on change and
// every 10 s, and does what weather does to the world:
//   rain     puts out fires under the open sky, soaks players
//   snow     slowly lays snow layers in cold biomes (they melt again elsewhere)
//   storm    lightning: strikes high and metal things, lights what burns, electrifies what conducts, turns sand to glass
//   wetness  component `wet` of every player; electricity near a wet player throws them
import { WeatherState } from './state.js';
import { cellId, cellLiquid, cellFromKey } from '../../shared/world/coords.js';

const weather = {
  name: 'weather', order: 3, deps: ['sessions', 'events', 'commands', 'resources', 'wind', 'world', 'terrain', 'registry', 'cellStates', 'ecs', 'system:randomTick', 'rules'],
  create({ sessions, events, commands, resources, wind, world, terrain, registry, cellStates, ecs, 'system:randomTick': randomTick, rules }) {
    const cfg = resources.weather, st = new WeatherState(cfg, 0, terrain), c = ecs.c, fire = cellStates.layer('fire'), charge = cellStates.layer('charge'); let since = 0, left = 200, tick = 0, bolt = 5, auto = true;
    wind.addSource(st.source());
    const msg = () => ({ ...st.v }), sync = () => { since = 0; sessions.broadcast('weather', msg()); };
    const go = (i, now = false) => {
      st.v.kind = i; const k = cfg.kinds[i]; left = k.last[0] + Math.random() * (k.last[1] - k.last[0]);
      if (now) { st.v.cover = k.cover; st.v.gloom = k.gloom; st.v.wind = k.wind; st.v.fall = k.fall; } sync();
    };
    const set = (name, now = false) => { const i = cfg.kinds.findIndex(k => k.name === name); if (i < 0) throw new Error('weather kinds: ' + cfg.kinds.map(k => k.name).join(', ') + ', auto, hold'); go(i, now); };
    events.on('join', s => { c.wet.set(s.e, { v: 0 }); s.soak = 0; s.joltT = 0; s.send('weather', msg()); });

    /** nothing solid above a cell? (y = the cell itself) */
    function openSky(x, y, z) { for (let h = y + 1, top = Math.min(world.H - 1, Math.max(y + 24, terrain.height(x, z) + 60)); h <= top; h++) { const v = world.cell(x, h, z), id = cellId(v); if ((id && registry.lightOpacity[id] > 0) || cellLiquid(v)) return false; } return true; }
    const topOf = (x, z, from = 0) => { let y = Math.min(world.H - 2, Math.max(from, terrain.height(x, z) + 60)); while (y > 1 && !(registry.collision[world.id(x, y, z)] || world.liquid(x, y, z))) y--; return y; };

    // ---- lightning
    function strike(x, y, z) {
      sessions.broadcast('lightning', { x: x + .5, y: y + 1, z: z + .5 });
      const id = world.id(x, y, z); if (registry.flows[id]) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const ty = topOf(x + a, z + b); if (registry.flows[world.id(x + a, ty, z + b)] && registry.idOr('glass', 0)) world.set(x + a, ty, z + b, registry.id('glass')); }
      events.emit('lightning', x, y, z);                                       // fire, electricity and TNT listen (below)
      for (const s of sessions) { const p = sessions.pos(s), d = Math.hypot(p.x - x - .5, p.y - y, p.z - z - .5); if (d < 5) jolt(s, 1.2, (p.x - x - .5) / (d + .3) * 6, 6, (p.z - z - .5) / (d + .3) * 6); }
    }
    // metal that was built (by anybody) calls the lightning: iron roofs, towers, rods, whatever stands free under the sky
    const metal = new Map(), note = (x, y, z, id) => { const k = x + ',' + y + ',' + z; if (id && registry.conducts[id] && registry.collision[id]) { if (metal.size < 30000) metal.set(k, [x, y, z]); } else metal.delete(k); };
    events.on('blockChanged', note); events.on('columnLoaded', col => { for (const i of col.changed) { const id = cellId(col.cell(i)); if (id && registry.conducts[id]) note(col.cx * 16 + (i & 15), i >> 8, col.cz * 16 + (i >> 4 & 15), id); } });
    /** a random metal column around p that is open to a stormy sky, or null */
    function rod(p) {
      if (!metal.size) return null; const near = []; for (const q of metal.values()) if (Math.hypot(q[0] - p.x, q[2] - p.z) < 80) near.push(q);
      for (let i = 0; i < 14 && near.length; i++) { const [x, h, z] = near[Math.random() * near.length | 0]; if (!world.isLoaded(x, z) || st.local(x, p.y, z) !== 'rain') continue; const y = topOf(x, z, h + 40); if (registry.conducts[world.id(x, y, z)]) return [x, y, z]; } return null;
    }
    const due = [];   // strikes that announce themselves: the metal crackles first
    function call(p) { const q = rod(p); if (!q) return false; sessions.broadcast('crackle', { x: q[0] + .5, y: q[1] + 1, z: q[2] + .5, t: 1.7 }); due.push({ q, t: 1.7 }); return true; }
    function thunder(p = null) {
      const list = [...sessions]; if (!list.length) return; p = p || sessions.pos(list[Math.random() * list.length | 0]); if (Math.random() < .55 && call(p)) return; let best = null, bs = -1;
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * 6.283, r = 10 + Math.random() * 74, x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r); if (!world.isLoaded(x, z) || st.local(x, p.y, z) !== 'rain') continue;
        const y = topOf(x, z), sc = y + (registry.conducts[world.id(x, y, z)] ? 60 : 0) + Math.random() * 12; if (sc > bs) { bs = sc; best = [x, y, z]; }
      }
      if (best) strike(...best);
    }
    // ---- wetness and shocks
    function jolt(s, t, vx, vy, vz) { if (s.joltT > 0) return; s.joltT = 2; s.send('correct', { set: false, x: 0, y: 0, z: 0, vx, vy, vz }); s.send('jolt', { kind: 1, t }); }
    function body(s, dt) {
      const p = sessions.pos(s), x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z), W = cfg.wet; if (!world.isLoaded(x, z)) return;
      const inWater = cellLiquid(world.cell(x, Math.floor(p.y + .4), z)), biome = terrain.biome && terrain.biome(x, z); let near = false;
      if (fire.size || wind.hot.size) { const a = wind.at(p.x, p.y + 1, p.z); near = a.y > .5; if (!near) for (let i = -2; i <= 2 && !near; i++) for (let j = -2; j <= 2 && !near; j++) for (let k = -1; k <= 1; k++) if (fire.has(x + i, y + k, z + j)) { near = true; break; } }
      const hot = registry.hot[world.id(x, Math.floor(p.y - .1), z)];
      if (inWater) s.soak = Math.min(100, s.soak + 260 * dt);
      else if (!(terrain.under && terrain.under(p.x, p.y, p.z)) && st.fallAt(p.x, p.y, p.z) > .05 && ['rain', 'snow'].includes(st.local(p.x, p.y, p.z)) && openSky(x, y + 1, z)) s.soak = Math.min(100, s.soak + 100 / W.soak * st.fallAt(p.x, p.y, p.z) * (biome?.snow ? .4 : 1) * dt);
      else s.soak = Math.max(0, s.soak - 100 / W.dry * (hot ? 12 : near ? 6 : biome?.dry ? 2.5 : 1) * dt);
      const v = Math.round(s.soak / 4) * 4, w = c.wet.get(s.e); if (w && w.v !== v) w.v = v;
      s.joltT -= dt;
      if (charge.size && s.joltT <= 0) for (const [i, j, k] of [[0, 0, 0], [0, -1, 0], [0, 1, 0], ...(s.soak > 40 ? [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [1, -1, 0], [-1, -1, 0], [0, -1, 1], [0, -1, -1]] : [])]) if (charge.has(x + i, y + j, z + k)) { jolt(s, .9, (Math.random() - .5) * 5, 5.5, (Math.random() - .5) * 5); events.emit('jolted', s); break; }
    }
    // ---- snow lies down and melts
    const layer = registry.idOr('snow_layer', 0); let budget = 0;
    if (layer) randomTick.onBlock(layer, (x, y, z, v) => { if (st.v.fall < .1 && !world.isNatural(x, y, z) && terrain.biome && !terrain.biome(x, z)?.snow && y < 150) { const n = (v >>> 12 & 255) || 1; world.set(x, y, z, n > 1 ? layer : 0, n > 1 ? n - 1 : 0); } });
    function snowfall(dt) {
      budget = Math.min(12, budget + dt * 14 * st.v.fall); const list = [...sessions]; if (!list.length || !layer) return;
      while (budget >= 1) {
        budget--; const p = sessions.pos(list[Math.random() * list.length | 0]), x = Math.floor(p.x + (Math.random() - .5) * 80), z = Math.floor(p.z + (Math.random() - .5) * 80); if (!world.isLoaded(x, z) || st.local(x, terrain.height(x, z), z) !== 'snow') continue;
        const y = topOf(x, z), id = world.id(x, y, z), up = world.id(x, y + 1, z); if (world.liquid(x, y, z) || y > 200) continue;
        if (id === layer) { const n = world.state(x, y, z) || 1; if (n < 3) world.set(x, y, z, layer, n + 1); } else if (!up && registry.isOpaqueCube(id) && !registry.hot[id] && id !== registry.idOr('ice', -1)) world.set(x, y + 1, z, layer, 1);
      }
    }
    commands.register('weather', {
      usage: '/weather [kind] [now]', help: cfg.kinds.map(k => k.name).join(' | ') + ' | auto (changes by itself) | hold (stays)', op: true,
      run(s, a) { if (a[0] === 'auto') auto = true; else if (a[0] === 'hold') auto = false; else if (a[0]) { set(a[0], a[1] === 'now'); } return `Weather: ${cfg.kinds[st.v.kind].name}${auto ? '' : ' (held)'}, wind ${Math.hypot(st.air.x, st.air.z).toFixed(1)} blocks/s`; },
    });
    commands.register('lightning', { usage: '/lightning', help: 'one strike nearby', op: true, run() { thunder(); } });
    const tmp = [0, 0, 0];
    return {
      set, state: st, openSky, strike, jolt,
      wetness: s => (s.soak || 0) / 100,
      update(dt) {
        st.update(dt); tick++;
        if (auto && (left -= dt) <= 0) { const n = cfg.kinds[st.v.kind].next; let r = Math.random() * n.reduce((t, x) => t + x[1], 0); const to = n.find(x => (r -= x[1]) <= 0) || n[0]; go(cfg.kinds.findIndex(k => k.name === to[0])); }
        if ((since += dt) > 10) sync();
        if (tick % 4 === 0) for (const s of sessions) body(s, dt * 4);
        const K = cfg.kinds[st.v.kind]; if (K.bolts && st.v.fall > .5 && (bolt -= dt) <= 0) { bolt = K.bolts * (.4 + Math.random() * 1.2); thunder(); }
        for (const s of sessions) { const p = sessions.pos(s), b = terrain.biome && terrain.biome(Math.floor(p.x), Math.floor(p.z)); if (b && b.always === 'storm' && (s.bolt = (s.bolt ?? 4) - dt) <= 0) { s.bolt = 4 + Math.random() * 8; thunder(p); } }   // storms that never end
        for (let i = due.length; i--;) if ((due[i].t -= dt) <= 0) { const [x, h, z] = due.splice(i, 1)[0].q; if (world.isLoaded(x, z)) strike(x, topOf(x, z, h + 40), z); }
        // a metal building near somebody is struck again and again while the storm lasts
        for (const s of sessions) { const p = sessions.pos(s), b = terrain.biome && terrain.biome(Math.floor(p.x), Math.floor(p.z)); if (!metal.size || !(K.bolts && st.v.fall > .5 || b && b.always === 'storm')) { s.rod = Math.max(s.rod || 0, 3); continue; } if ((s.rod = (s.rod ?? 3) - dt) <= 0) s.rod = call(p) ? 7 + Math.random() * 8 : 2; }
        if (st.v.fall > .1) {
          snowfall(dt);
          if (fire.size && tick % 10 === 0) { let n = 0; for (const k of [...fire.cells.keys()]) { if (n++ > 60) break; if (Math.random() > .35 * st.v.fall) continue; cellFromKey(k, tmp); const [x, y, z] = tmp; if (['rain', 'snow'].includes(st.local(x, y, z)) && openSky(x, y, z)) fire.set(x, y, z, 0); } }
        }
        void rules;
      },
    };
  },
};
// what a bolt does to fire and electricity (a second system, so those modules exist when it is made)
const bolts = {
  name: 'bolts', order: 51, deps: ['events', 'world', 'system:fire', 'system:shock', 'registry'],
  create({ events, world, 'system:fire': fire, 'system:shock': shock }) {
    events.on('lightning', (x, y, z) => { if (!world.isLoaded(x, z)) return; shock.discharge(x + .5, y + 1, z + .5, [x, y, z], null, 0, 1); for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) for (let k = -1; k <= 1; k++) if (!i && !j || Math.random() < .5) fire.ignite(x + i, y + k, z + j, 2); });
    return {};
  },
};
export default { systems: [weather, bolts] };
