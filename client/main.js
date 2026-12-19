// Client composition root. Builds every service once (dependency injection through a Container), installs the systems
// in dependency order, connects to the server and runs the frame loop. This is the only file that knows every module.
import { THREE } from './lib/three.js';
import { loadResources } from '../shared/resources/index.js';
import { Container, Ecs, EventBus, Scheduler, installSystems } from '../shared/ecs/index.js';
import { BlockRegistry } from '../shared/registry/BlockRegistry.js';
import { LiquidRegistry } from '../shared/registry/LiquidRegistry.js';
import { ItemRegistry } from '../shared/registry/ItemRegistry.js';
import { Shapes } from '../shared/world/shapes.js';
import { createTerrain } from '../shared/worldgen/Terrain.js';
import { VoxelPhysics } from '../shared/physics/VoxelPhysics.js';
import { createMovement } from '../shared/physics/movement.js';
import { C2S, S2C } from '../shared/protocol/messages.js';
import { connectLocal, showError } from './net/LocalServer.js';
import { Options } from './config/Options.js';
import { ClientWorld } from './world/ClientWorld.js';
import { EntityMirror } from './world/EntityMirror.js';
import { createPlayer } from './world/player.js';
import { createRenderer } from './render/Renderer.js';
import { Atlas } from './render/textures/Atlas.js';
import { TerrainRenderer } from './render/terrain/TerrainRenderer.js';
import { Lighting } from './render/lighting/Lighting.js';
import { ItemViews } from './render/models/ItemViews.js';
import { Hotbar } from './ui/Hotbar.js';
import { Hud } from './ui/Hud.js';
import { DebugPanel } from './ui/DebugPanel.js';
import { installTouchInput } from './input/TouchInput.js';
import { Console } from './debug/Console.js';
import { installCommands } from './debug/commands.js';
import { DebugState } from './debug/DebugState.js';
import emote from './systems/emote.js';
import climb from './systems/climb.js';
import movement from './systems/movement.js';
import outline from './systems/selection.js';
import mining from './systems/mining.js';
import appleView from './systems/apples.js';
import arrowView from './systems/arrows.js';
import tools from './systems/tools.js';
import fireView from './systems/fire.js';
import chargeView from './systems/charge.js';
import remotePlayers from './systems/remotePlayers.js';
import character from './systems/character.js';
import aim from './systems/aim.js';
import camera from './systems/camera.js';
import zoom from './systems/zoom.js';
import viewmodel from './systems/viewmodel.js';
import { terrainSystem, renderSystem } from './systems/render.js';
import debugDraw from './systems/debugDraw.js';
import torches from './systems/torches.js';
import lighting from './systems/lighting.js';

/** install order (a system may depend on 'system:<name>' of an earlier one); the frame order is each system's `order` */
export const CLIENT_SYSTEMS = [emote, climb, movement, outline, mining, appleView, arrowView, tools, fireView, chargeView, torches,
  remotePlayers, character, aim, camera, zoom, viewmodel, debugDraw, lighting, terrainSystem, renderSystem];

addEventListener('error', e => showError(`${e.message} (${e.filename}:${e.lineno})`));
// a lost GPU context shows as a white screen: say so instead
addEventListener('webglcontextlost', e => showError('GPU context lost (the graphics driver reset). Please report what you were doing. Reload to continue.'), true);
addEventListener('unhandledrejection', e => showError(String(e.reason && e.reason.stack || e.reason)));

async function start() {
  const resources = await loadResources();
  const options = new Options();
  const net = connectLocal();
  const entities = new EntityMirror({ net });
  net.send(C2S.HELLO, { name: 'player', syncRadius: options.syncRadius() });
  const welcome = await net.once(S2C.WELCOME);

  const k = new Container(), scheduler = new Scheduler();
  k.value('resources', resources).value('rules', resources.rules).value('serverConfig', resources.server).value('options', options)
    .value('net', net).value('entities', entities).value('debug', new DebugState()).value('welcome', welcome).value('scheduler', scheduler)
    .register('registry', () => new BlockRegistry(resources.blocks))
    .register('liquids', k => new LiquidRegistry(resources.liquids, k.get('registry')))
    .register('items', k => new ItemRegistry(resources.items, k.get('registry')))
    .register('shapes', k => new Shapes(k.get('registry')))
    .register('terrain', k => createTerrain({ ...resources.worldgen, seed: welcome.seed }, k.get('registry'), k.get('liquids')))
    .register('events', () => new EventBus())
    .register('ecs', () => new Ecs(1))
    .register('world', k => new ClientWorld({ terrain: k.get('terrain'), net }))
    .register('physics', k => new VoxelPhysics(k.get('registry'), k.get('shapes'), k.get('world')))
    .register('movement', k => createMovement(k.pick(['physics', 'shapes', 'rules'])))
    .register('renderer', () => createRenderer(options))
    .register('atlas', k => new Atlas(k.pick(['registry', 'shapes', 'events'])))
    .register('terrainRenderer', k => new TerrainRenderer({ renderer: k.get('renderer'), options, atlas: k.get('atlas'), resources, seed: welcome.seed, clientWorld: k.get('world'), registry: k.get('registry') }))
    .register('lighting', k => new Lighting({ renderer: k.get('renderer'), terrainRenderer: k.get('terrainRenderer'), options, registry: k.get('registry'), world: k.get('world') }))
    .register('player', k => createPlayer(k.pick(['ecs', 'renderer', 'welcome', 'net', 'events'])))
    .register('hotbar', k => new Hotbar(k.pick(['items', 'events'])))
    .register('itemViews', k => new ItemViews(k.pick(['atlas', 'registry'])))
    .register('debugPanel', k => new DebugPanel(k.pick(['options', 'renderer', 'terrainRenderer', 'net', 'scheduler'])));
  k.get('world');   // start listening for world edits before anything else

  installSystems(k, scheduler, CLIENT_SYSTEMS);
  const sys = n => k.get('system:' + n);
  installTouchInput({ renderer: k.get('renderer'), ecs: k.get('ecs'), player: k.get('player'), hotbar: k.get('hotbar'), debug: k.get('debug'), systems: { outline: sys('outline'), aim: sys('aim'), emote: sys('emote'), tools: sys('tools') } });
  new Hud(k.pick(['hotbar', 'items', 'itemViews', 'events', 'ecs', 'player']));
  k.get('events').emit('tool');   // equip the first item
  const con = new Console();
  installCommands({ console: con, ...k.pick(['debug', 'ecs', 'player', 'options', 'debugPanel', 'welcome', 'renderer', 'terrainRenderer', 'lighting']) });
  k.value('console', con);

  // loading screen until the ground under the player is meshed
  const loading = document.getElementById('loading'), tr = k.get('terrainRenderer'), pos = k.get('ecs').c.transform.get(k.get('player')).pos;
  let last = performance.now();
  globalThis.vibecraft = { container: k, scheduler, THREE };   // handle for debugging and automated tests
  (function frame(now) {
    // the first rAF timestamp can be earlier than `last` on Android, so dt is clamped to [0, 0.05]
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now;
    if (loading && loading.style.display !== 'none' && tr.readyAt(pos.x, pos.z)) loading.style.display = 'none';
    scheduler.update(dt);
    requestAnimationFrame(frame);
  })(last);
}
start().catch(e => showError(String(e && e.stack || e)));
