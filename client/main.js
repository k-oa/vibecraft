// Client composition root. Loads the game modules (vanilla/modules.js), connects to the server (a Web Worker in single
// player, a WebSocket with ?server=ws://...), builds the engine services, installs the engine systems and every
// module's client systems, then runs the frame loop. It names no gameplay feature: a module adds itself.
import { THREE } from './lib/three.js';
import { loadGameResources } from '../shared/resources/index.js';
import { ready } from '../shared/native/load.js';
import { loadModules } from '../vanilla/modules.js';
import { systemsOf } from '../shared/modules.js';
import { bindGameContent } from '../shared/net/compatibility.js';
import { Container, Ecs, EventBus, Scheduler, installSystems } from '../shared/ecs/index.js';
import { registerContent } from '../shared/registry/content.js';
import { createTerrain } from '../shared/worldgen/Terrain.js';
import { VoxelPhysics } from '../shared/physics/VoxelPhysics.js';
import { createMovement } from '../shared/physics/movement.js';
import { Wind } from '../shared/physics/Wind.js';
import { Current } from '../shared/physics/Current.js';
import { Carry } from '../shared/physics/Carry.js';
import { Courses } from '../shared/physics/Courses.js';
import { connect, showError } from './net/connect.js';
import { deviceName } from './net/lan.js';
import { Options } from './config/Options.js';
import { setTheme, TAB_THEMES, candle } from './ui/themes.js';
import { ClientWorld } from './world/ClientWorld.js';
import { Replica } from './world/Replica.js';
import { CellStateMirror } from './world/CellStateMirror.js';
import { createRenderer } from './render/Renderer.js';
import { Atlas } from './render/textures/Atlas.js';
import { TerrainRenderer } from './render/terrain/TerrainRenderer.js';
import { Lighting } from './render/lighting/Lighting.js';
import { Sky } from './render/sky/Sky.js';
import { Particles } from './render/fx/Particles.js';
import { Arcs } from './render/fx/Arcs.js';
import { Decals } from './render/fx/Decals.js';
import { Splashes } from './render/fx/Splashes.js';
import { Fall } from './render/fx/Fall.js';
import { Sound } from './audio/Sound.js';
import { ItemViews } from './render/models/ItemViews.js';
import { UiState } from './ui/UiState.js';
import { Hud } from './ui/Hud.js';
import { installWidgets } from './ui/widgets.js';
import { DebugPanel } from './ui/DebugPanel.js';
import { Console } from './debug/Console.js';
import { Recorder, reportDialog, measureSpeed } from './debug/Recorder.js';
import { terrainSystem, renderSystem } from './systems/render.js';
import lighting from './systems/lighting.js';

/** engine systems, always installed; modules add theirs */
export const ENGINE_SYSTEMS = [lighting, terrainSystem, renderSystem];

addEventListener('error', e => showError(`${e.message} (${e.filename}:${e.lineno})`));
// a lost GPU context shows as a white screen: say so instead
addEventListener('webglcontextlost', () => showError('GPU context lost (the graphics driver reset). Please report what you were doing. Reload to continue.'), true);
addEventListener('unhandledrejection', e => showError(String(e.reason && e.reason.stack || e.reason)));

async function start() {
  const game = await loadModules('client');
  const resources = await loadGameResources(game); await ready();   // the world generator (Rust)
  bindGameContent(game, resources);
  const options = new Options();
  const net = await connect(game.schema);
  net.hold();   // keep messages until every system listens
  net.send('hello', { fingerprint: game.schema.fingerprint, name: new URLSearchParams(location.search).get('name') || deviceName() || 'player', syncRadius: options.syncRadius() });
  const welcome = await net.once('welcome');

  const reported = new Set();
  const dot = () => document.documentElement.style.setProperty('--d', Math.max(1, Math.round(2 * devicePixelRatio)) / devicePixelRatio + 'px'); dot(); addEventListener('resize', dot);   // one dot of the pixel art windows (style.css): 2 css px, in whole dots of the screen
  const k = new Container(), scheduler = new Scheduler({ onError: (sys, err) => { console.error(err); if (!reported.has(sys.name)) { reported.add(sys.name); showError(`System ${sys.name} (${sys.module || 'engine'}): ${err && err.stack || err}`); } } });
  registerContent(k, resources);
  k.value('options', options).value('net', net).value('welcome', welcome).value('scheduler', scheduler).value('schema', game.schema).value('game', game)
    .register('terrain', k => createTerrain({ ...resources.worldgen, seed: welcome.seed }, k.get('registry'), k.get('liquids')))
    .register('events', () => new EventBus())
    .register('ecs', () => new Ecs(1))
    .register('ui', () => new UiState())
    .register('world', k => new ClientWorld({ terrain: k.get('terrain'), net }))
    .register('replica', k => new Replica({ net, ...k.pick(['ecs', 'schema', 'events']) }))
    .register('cellStates', k => new CellStateMirror({ net, schema: game.schema }))
    .register('physics', k => new VoxelPhysics(k.get('registry'), k.get('shapes'), k.get('world')))
    .register('wind', () => new Wind())
    .register('current', () => new Current())
    .register('carry', () => new Carry())
    .register('courses', () => new Courses())
    .register('movement', k => createMovement(k.pick(['physics', 'registry', 'shapes', 'rules', 'wind', 'current', 'carry'])))
    .register('renderer', () => createRenderer(options))
    .register('atlas', k => new Atlas(k.pick(['registry', 'shapes', 'events'])))
    .register('terrainRenderer', k => new TerrainRenderer({ renderer: k.get('renderer'), options, atlas: k.get('atlas'), resources, seed: welcome.seed, clientWorld: k.get('world'), registry: k.get('registry'), net }))
    .register('sky', k => new Sky({ renderer: k.get('renderer'), options, resources, terrain: k.get('terrain') }))
    .register('lighting', k => new Lighting({ sky: k.get('sky'), renderer: k.get('renderer'), terrainRenderer: k.get('terrainRenderer'), options, registry: k.get('registry'), world: k.get('world') }))
    .register('arcs', k => new Arcs(k.pick(['renderer'])))
    .register('particles', k => new Particles(k.pick(['renderer', 'wind', 'physics', 'lighting', 'options'])))
    .register('decals', k => new Decals(k.pick(['renderer'])))
    .register('splashes', k => new Splashes(k.pick(['renderer', 'lighting', 'decals', 'options'])))
    .register('fall', k => new Fall(k.pick(['renderer', 'lighting'])))
    .register('sound', k => new Sound(k.pick(['options', 'renderer'])))
    .register('itemViews', k => new ItemViews(k.pick(['atlas', 'registry'])))
    .register('debugPanel', k => new DebugPanel(k.pick(['options', 'renderer', 'terrainRenderer', 'net', 'scheduler'])))
    .register('console', k => new Console({ net, events: k.get('events') }));
  for (const p of game.parts) for (const [name, factory] of Object.entries(p.services)) k.register(name, factory);
  for (const s of ['world', 'replica', 'cellStates']) k.get(s);   // listen to the server before anything else
  net.on('say', m => k.get('ui').say(m.text));

  installSystems(k, scheduler, [...ENGINE_SYSTEMS, ...systemsOf(game.parts)]);
  k.get('debugPanel').openConsole = () => k.get('console').toggle(true);
  installWidgets(k.get('ui'));
  if (net.mode === 'lan-host') k.get('ui').say('Hosting on your Wi-Fi: friends who start VibeCraft on the same network join your world');
  else if (net.mode === 'lan-guest') k.get('ui').say(`Joined ${net.host.name}'s world`);
  const hud = new Hud(k.pick(['hotbar', 'items', 'itemViews', 'events', 'ecs', 'player', 'ui', 'options'])); hud.survivalBag = k.has?.('system:bagWindow') === false ? null : k.get('system:bagWindow'); k.get('debugPanel').onApply = () => hud.renderBar();
  hud.onGo = go => { if (go === 'settings') k.get('debugPanel').open(); else if (go === 'report') k.get('debugPanel').openReport(); };
  const skin = tab => { const O = k.get('options').values; setTheme(O.tabThemes && TAB_THEMES[tab] || O.theme); candle(O.candle ? Math.max(0, Math.min(1, (.12 - k.get('sky').sun[1]) * 5)) : 0); }; hud.skin = skin; k.get('debugPanel').skin = skin; k.get('ui').on('creator', on => skin(on ? 'creator' : null));   // what the windows are made of, and the evening on light pages (ui/themes.js)
  hud.where = { 'lan-host': 'Friends on the same Wi-Fi can join: they only have to start VibeCraft.', 'lan-guest': `You are in ${net.host?.name}'s world.`, server: 'You are on a server.' }[net.mode] || '';
  k.get('debugPanel').hintsAgain = () => k.get('system:coach').again();
  // Android's back (platform/android Main.java): away with whatever covers the world, otherwise the menu
  globalThis.vibecraftBack = () => {
    const shown = id => { const e = document.getElementById(id); return e && getComputedStyle(e).display !== 'none' ? e : null; }, report = shown('report'), creator = shown('creator');
    if (report) report.querySelector('[data-no]').click(); else if (creator) creator.querySelector('[data-act=cancel]').click(); else if (shown('console')) k.get('console').toggle(false); else if (shown('menu')) k.get('debugPanel').close(); else if (shown('debugMenu')) shown('debugMenu').classList.remove('open'); else if (hud.isOpen) hud.close(); else hud.open('menu');
    return true;
  };
  k.value('recorder', new Recorder(k)); k.get('debugPanel').openReport = () => reportDialog(k.get('recorder'), t => k.get('ui').say(t));
  k.get('console').register('report', { usage: '/report', help: 'report a problem: the last two minutes as a file', run() { k.get('console').toggle(false); k.get('debugPanel').openReport(); } });
  k.get('debugPanel').measure = opts => measureSpeed(k, opts).catch(e => k.get('ui').say('Could not measure: ' + e.message));
  k.get('console').register('measure', { usage: '/measure [here]', help: 'about a minute of always the same (or where you stand), then a file with how fast it ran', run(a) { k.get('console').toggle(false); k.get('debugPanel').measure({ here: a[0] === 'here' }); } });
  k.get('events').emit('tool');   // equip the first item
  net.release();

  // loading screen until the ground under the player is meshed
  const loading = document.getElementById('loading'), tr = k.get('terrainRenderer'), pos = k.get('ecs').c.transform.get(k.get('player')).pos;
  let last = performance.now();
  const recorder = k.get('recorder'), V = globalThis.vibecraft = { container: k, scheduler, THREE, net, hud, paused: false };   // handle for debugging and automated tests
  if (new URLSearchParams(location.search).has('dev')) import('./debug/TestKit.js').then(m => m.installTestKit(V));   // globalThis.vc, see tools/dev
  (function frame(now) {
    // the first rAF timestamp can be earlier than `last` on Android, so dt is clamped to [0, 0.05]
    const real = now - last, dt = Math.max(0, Math.min(.05, real / 1000)) * (V.pace ?? 1); last = now;   // pace: slow motion (vanilla/feel/client/cinema.js)
    if (loading && !loading.done && tr.readyAt(pos.x, pos.z)) { loading.done = true; loading.style.opacity = 0; setTimeout(() => { loading.style.display = 'none'; }, 500); }
    if (!V.paused) { const t0 = performance.now(); scheduler.update(dt); recorder.frame(dt, real, performance.now() - t0); }
    requestAnimationFrame(frame);
  })(last);
}
start().catch(e => showError(String(e && e.stack || e)));
