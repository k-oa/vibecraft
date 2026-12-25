// Time of day (server). Length of a day and the starting hour: rules.json "time". Clients turn the clock into
// the sun's position (shared/atmosphere: it lingers at the horizon, so dawn and sunset last longer).
const time = {
  name: 'time', order: 3, deps: ['sessions', 'events', 'commands', 'rules'],
  create({ sessions, events, commands, rules }) {
    let cycle = rules.time.daySeconds, t = ((rules.time.startHour - 12) / 24 % 1 + 1) % 1 * cycle, sinceSync = 0;
    const msg = () => ({ t, cycle });
    const sync = () => { sinceSync = 0; sessions.broadcast('time', msg()); };
    events.on('join', s => s.send('time', msg()));
    const clock = () => { const h = ((cycle ? t / cycle : 0) * 24 + 12) % 24; return String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor(h % 1 * 60)).padStart(2, '0'); };
    commands.register('cycle', {
      usage: '/cycle [seconds]', help: 'day/night cycle: one full day in that many seconds (Minecraft: 1200); 0 = off (noon)', op: true,
      run(s, a) {
        if (a.length) { const v = Number(a[0]); if (Number.isNaN(v) || v < 0) throw new Error('give seconds (0 = off)'); if (cycle && v) t = t / cycle * v; cycle = v; if (!v) t = 0; sync(); }
        return cycle ? `Day/night cycle: ${cycle} s per day, now ${clock()}` : 'Day/night cycle: off (noon)';
      },
    });
    commands.register('time', {
      usage: '/time [hh:mm]', help: 'show or set the time of day (needs /cycle running)', op: true,
      run(s, a) {
        if (a.length) {
          if (!cycle) throw new Error('the clock is stopped: start it with /cycle 1200');
          const [h, mi] = a[0].split(':').map(Number); if (Number.isNaN(h)) throw new Error('use hh:mm');
          t = (((h + (mi || 0) / 60 - 12) / 24 % 1 + 1) % 1) * cycle; sync();
        }
        return 'Time: ' + clock();
      },
    });
    return {
      get t() { return t; }, get cycle() { return cycle; },
      /** is it night? from: the share of the day (noon = 0, midnight = .5) from which on it counts: the later, the darker it has to be */
      night: (from = .29) => !!cycle && t / cycle > from && t / cycle < 1 - from,
      update(dt) { if (cycle) t = (t + dt) % cycle; if ((sinceSync += dt) > 10) sync(); },
    };
  },
};

export default { systems: [time] };
