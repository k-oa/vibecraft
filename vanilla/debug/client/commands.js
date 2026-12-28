// Client console commands: they only change this client's view (debug overlays, rendering, lighting look) or print
// what it knows. Commands that change the game (/tp, /fly, /noclip, /cycle...) run on the server (vanilla/debug/server.js,
// vanilla/time/server.js): the console forwards every name it does not know.
import { COL } from '../../../shared/world/coords.js';

export default {
  name: 'debugCommands', order: 2,
  deps: ['console', 'debug', 'ecs', 'player', 'options', 'debugPanel', 'welcome', 'renderer', 'terrainRenderer', 'lighting', 'net', 'events', 'ui'],
  create({ ui, events, console: con, debug, ecs, player, options, debugPanel, welcome, renderer, terrainRenderer, lighting, net }) {
    const c = ecs.c, pos = () => c.transform.get(player).pos;
    const sets = (key, usage, help, label) => ({ usage, help, run(a) { options.values[key] = a[0] === 'on' ? true : a[0] === 'off' ? false : !options.values[key]; options.save(); terrainRenderer.lodDirty = true; debugPanel.apply(); debugPanel.refresh(); return label + ': ' + (options.values[key] ? 'ON' : 'OFF'); } });
    const flag = (name, label, after) => ({
      usage: '/' + name, help: label,
      run(args) { debug[name] = args[0] === 'on' ? true : args[0] === 'off' ? false : !debug[name]; if (after) after(debug[name]); debugPanel.refresh(); return label + ': ' + (debug[name] ? 'ON' : 'OFF'); },
    });
    // /debug is creative mode: endless blocks and the creative bag, for whoever the server allows it
    debugPanel.onDebug = on => net.send('creative', { on });
    if (options.values.debug) debugPanel.onDebug(true);
    const cmds = {
      debug: { usage: '/debug', help: 'creative mode on or off: endless blocks, the bag with everything in it, and the Debug button', run() { const on = !options.values.debug; debugPanel.setDebug(on); return on ? 'Creative: every block without end, and the Debug button. /debug again to survive' : 'Survival: what you find is what you have'; } },
      lod: sets('showLod', '/lod', 'colour the detail levels', 'Detail colours'), greedy: sets('showGreedy', '/greedy', 'colour merged faces', 'Merged faces'),
      freeze: flag('freeze', 'Freeze culling + LOD at the current camera', on => { if (on) terrainRenderer.freeze(renderer.cam); else terrainRenderer.freeze(null); }),
      hitbox: flag('hitbox', 'Show entity hitboxes'),
      chunk: flag('chunk', 'Show chunk borders (yellow = 16x16 server column, red = neighbours, blue = render chunk)'),
      stats: { usage: '/stats', help: 'toggle the stats panel', run() { options.values.stats = !options.values.stats; options.save(); debugPanel.apply(); return 'Stats: ' + (options.values.stats ? 'ON' : 'OFF'); } },
      pos: {
        usage: '/pos', help: 'position, column, section, facing',
        run() {
          const p = pos(), v = c.view.get(player), deg = ((-v.yaw * 180 / Math.PI) % 360 + 360) % 360, dir = ['north (-z)', 'east (+x)', 'south (+z)', 'west (-x)'][Math.round(deg / 90) % 4];
          return `x ${p.x.toFixed(2)}  y ${p.y.toFixed(2)}  z ${p.z.toFixed(2)}\ncolumn ${Math.floor(p.x / COL)}, ${Math.floor(p.z / COL)}  section ${Math.floor(p.y / 16)}  render chunk ${Math.floor(p.x / options.values.chunk)}, ${Math.floor(p.z / options.values.chunk)}\nfacing ${dir}`;
        },
      },
      seed: { usage: '/seed', help: 'world seed', run: () => 'Seed: ' + welcome.seed },
      net: { usage: '/net', help: 'bytes received / sent by this client', run: () => `received ${(net.bytesIn / 1024).toFixed(0)} KB, sent ${(net.bytesOut / 1024).toFixed(0)} KB in ${net.sent} messages` },
      dark: {
        usage: '/dark [on|off]', help: "switch the sun's light off/on here (torches and held torches still light)",
        run(a) { lighting.setDark(a[0] === 'on' ? true : a[0] === 'off' ? false : !lighting.dark); debugPanel.refresh(); return 'Sun light: ' + (lighting.dark ? 'OFF' : 'ON'); },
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
    // the Debug menu (client/ui/DebugPanel.js): switches and buttons, every one of them a command
    const ab = n => () => !!c.abilities.get(player)?.[n], run = line => con.run(line), M = debugPanel;
    M.toggles('Player', [['Fly', ab('fly'), on => run('/fly ' + (on ? 'on' : 'off'))], ['Fly through blocks (noclip)', ab('noclip'), on => run('/noclip ' + (on ? 'on' : 'off'))], ['Invincible', ab('god'), on => run('/god ' + (on ? 'on' : 'off'))]]);
    M.buttons('Player', [['Heal', () => run('/heal')], ['Nearest camp', () => run('/goblin_camp')], ...['goblin', 'troll', 'mime', 'succubus'].map(k => [`Sneak up on a ${k}`, () => run('/sneak ' + k)]), ['Hungry troll', () => run('/troll hungry')], ['Neutral troll', () => run('/troll neutral')], ['Playful troll', () => run('/troll playful')], ['Mime', () => run('/mime showman')], ['Copycat mime', () => run('/mime copycat')], ['Trickster mime', () => run('/mime trickster')], ['Angry mime', () => run('/mime angry')], ['Scared mime', () => run('/mime scared')], ['Tug of war', () => run('/mime two tug')], ['Mime trap', () => run('/mime angry boxin')], ['Balloon animals', () => run('/mime balloons')], ['Flying mime', () => run('/mime showman fly')], ['Remove creatures', () => run('/clear')], ['Nearest cave', () => run('/go entrance')]]);
    M.toggles('Show', [['Hitboxes', () => debug.hitbox, on => run('/hitbox ' + (on ? 'on' : 'off'))], ['Chunk borders', () => debug.chunk, on => run('/chunk ' + (on ? 'on' : 'off'))], ['Freeze culling and detail', () => debug.freeze, on => run('/freeze ' + (on ? 'on' : 'off'))], ['Sun light off (dark)', () => lighting.dark, on => run('/dark ' + (on ? 'on' : 'off'))]]);
    { let on = 0; net.on('senses_view', m => { if (m.on !== on) { on = m.on; debugPanel.refresh(); } }); M.toggles('Show', [['eyes', 'What creatures see', 1], ['ears', 'What creatures hear', 2], ['mind', 'What creatures think', 4]].map(([n, text, bit]) => [text, () => !!(on & bit), v => run(`/${n} ${v ? 'on' : 'off'}`)])); }   // vanilla/senses
    M.buttons('Time and weather', [['Dawn', '6:20'], ['Noon', '12:00'], ['Sunset', '18:00'], ['Night', '0:00']].map(([n, t]) => [n, () => run('/time ' + t)])); M.buttons('Time and weather', ['clear', 'rain', 'storm'].map(w => [w[0].toUpperCase() + w.slice(1), () => run(`/weather ${w} now`)]).concat([['Lightning', () => run('/lightning')]]));
    net.on('command_result', r => { if (r.text && con.root.style.display !== 'flex' && options.values.debug) ui.say(r.text.split('\n')[0].slice(0, 140)); });   // pressed in the menu: the answer shows on the screen
    events.on('replica:abilities', () => debugPanel.refresh());
    return {};
  },
};
