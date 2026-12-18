// Console commands. Each: name -> { usage, help, run(args) -> text to print }.
// Debug flags live in the 'debug' service ({fly, noclip, freeze, hitbox, chunk}); systems read them every frame.
// Note for multiplayer: fly/noclip/tp are client-side today; the server will have to allow them (permissions) in
// server/anticheat/Validator.js.
import { COL } from '../../shared/world/coords.js';

export function installCommands({ console: con, debug, ecs, player, options, debugPanel, welcome, renderer, terrainRenderer }) {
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
  };
  for (const [n, cmd] of Object.entries(cmds)) con.register(n, cmd);
}
