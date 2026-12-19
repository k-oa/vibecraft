// Console commands. Each: name -> { usage, help, run(args) -> text to print }.
// Debug flags live in the 'debug' service ({fly, noclip, freeze, hitbox, chunk}); systems read them every frame.
// Note for multiplayer: fly/noclip/tp are client-side today; the server will have to allow them (permissions) in
// server/anticheat/Validator.js.
import { COL } from '../../shared/world/coords.js';

export function installCommands({ console: con, debug, ecs, player, options, debugPanel, welcome, renderer, terrainRenderer, lighting }) {
  const c = ecs.c, pos = () => c.transform.get(player).pos;
  const flag = (name, label, after) => ({
    usage: '/' + name, help: label,
    run(args) { debug[name] = args[0] === 'on' ? true : args[0] === 'off' ? false : !debug[name]; if (after) after(debug[name]); return label + ': ' + (debug[name] ? 'ON' : 'OFF'); },
  });
  const cmds = {
    help: { usage: '/help', help: 'list commands', run: () => [...con.commands].map(([, v]) => v.usage.padEnd(16) + ' ' + v.help).join('\n') },
    fly: flag('fly', 'Flight with collision (double-tap jump: fly/walk; jump = up, ⤓ = down)', on => { if (on) debug.noclip = false; debug.setFlying(on); }),
    noclip: flag('noclip', 'Noclip flight through blocks (double-tap jump: fly/walk)', on => { if (on) debug.fly = false; debug.setFlying(on); }),
    freeze: flag('freeze', 'Freeze culling + LOD at the current camera', on => { if (on) terrainRenderer.freeze(renderer.cam); else terrainRenderer.freeze(null); }),
    hitbox: flag('hitbox', 'Show entity hitboxes'),
    chunk: flag('chunk', 'Show chunk borders (yellow = 16x16 server column, red = neighbours, blue = render chunk)'),
    tp: {
      usage: '/tp x y z', help: 'teleport (~ = relative, e.g. /tp ~ ~10 ~)',
      run(a) {
        if (a.length !== 3) throw new Error('usage: /tp x y z');
        const p = pos(), cur = [p.x, p.y, p.z], v = a.map((s, i) => s.startsWith('~') ? cur[i] + (+s.slice(1) || 0) : +s);
        if (v.some(Number.isNaN)) throw new Error('not a number');
        p.set(v[0], v[1], v[2]); const b = c.body.get(player); b.vx = b.vy = b.vz = 0;
        return `Teleported to ${v.map(n => n.toFixed(1)).join(' ')}`;
      },
    },
    stats: { usage: '/stats', help: 'toggle the stats panel', run() { options.values.stats = !options.values.stats; options.save(); debugPanel.apply(); return 'Stats: ' + (options.values.stats ? 'ON' : 'OFF'); } },
    pos: {
      usage: '/pos', help: 'position, column, section, facing',
      run() {
        const p = pos(), v = c.view.get(player), deg = ((-v.yaw * 180 / Math.PI) % 360 + 360) % 360, dir = ['north (-z)', 'east (+x)', 'south (+z)', 'west (-x)'][Math.round(deg / 90) % 4];
        return `x ${p.x.toFixed(2)}  y ${p.y.toFixed(2)}  z ${p.z.toFixed(2)}\ncolumn ${Math.floor(p.x / COL)}, ${Math.floor(p.z / COL)}  section ${Math.floor(p.y / 16)}  render chunk ${Math.floor(p.x / options.values.chunk)}, ${Math.floor(p.z / options.values.chunk)}\nfacing ${dir}`;
      },
    },
    seed: { usage: '/seed', help: 'world seed', run: () => 'Seed: ' + welcome.seed },
    dark: {
      usage: '/dark [on|off]', help: "switch the sun's light off/on (torches and held torches still light)",
      run(a) { lighting.setDark(a[0] === 'on' ? true : a[0] === 'off' ? false : !lighting.dark); return 'Sun light: ' + (lighting.dark ? 'OFF' : 'ON'); },
    },
    cycle: {
      usage: '/cycle [seconds]', help: 'day/night cycle: one full day in that many seconds (Minecraft: 1200); 0 = off (noon)',
      run(a) {
        if (a.length) { const v = Number(a[0]); if (Number.isNaN(v) || v < 0) throw new Error('give seconds (0 = off)'); lighting.setCycle(v); }
        if (!lighting.cycle) return 'Day/night cycle: off (noon)';
        const h = (lighting.angle * 24 + 12) % 24;
        return `Day/night cycle: ${lighting.cycle} s per day, now ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}, sky light ${(lighting.dayLight * 100).toFixed(0)} %`;
      },
    },
    sun: {
      usage: '/sun [az el]', help: 'sun direction in degrees (azimuth from +z towards +x, elevation); used with "Directional sun"',
      run(a) {
        if (a.length === 2) { const v = a.map(Number); if (v.some(Number.isNaN)) throw new Error('not a number'); lighting.setSun(v[0], v[1]); }
        const d = lighting.sunDir; return `Sun direction ${d.x.toFixed(2)} ${d.y.toFixed(2)} ${d.z.toFixed(2)}` + (options.values.dirSun ? '' : '  (turn on "Directional sun" in ⚙ to see it)');
      },
    },
    light: {
      usage: '/light', help: 'light levels where you stand (sky, block r g b) and the dynamic light job',
      run() {
        const p = pos(), l = lighting.levels(p.x, p.y + .5, p.z), s = terrainRenderer.stats();
        return `sky ${l[3]}  block ${l.slice(0, 3).map(v => +v.toFixed(1)).join(' ')}\ndynamic light: ${s.dynJobs} jobs, last ${s.dynMs.toFixed(1)} ms`;
      },
    },
  };
  for (const [n, cmd] of Object.entries(cmds)) con.register(n, cmd);
}
