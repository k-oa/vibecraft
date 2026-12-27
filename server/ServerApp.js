// Server composition root: builds the engine services, installs the engine systems and every module's server systems
// (vanilla/modules.js), runs the fixed-rate tick and accepts clients. It names no gameplay feature: a module adds itself.
// The server never touches the DOM or three.js, so it runs in a Web Worker (single player) and in Node (dedicated
// server, server/node/main.mjs) with the same code; only the transport differs.
import { Container, Ecs, EventBus, Scheduler, installSystems } from '../shared/ecs/index.js';
import { registerContent } from '../shared/registry/content.js';
import { createTerrain } from '../shared/worldgen/Terrain.js';
import { VoxelPhysics } from '../shared/physics/VoxelPhysics.js';
import { createMovement } from '../shared/physics/movement.js';
import { Wind } from '../shared/physics/Wind.js';
import { Current } from '../shared/physics/Current.js';
import { Carry } from '../shared/physics/Carry.js';
import { Courses } from '../shared/physics/Courses.js';
import { systemsOf } from '../shared/modules.js';
import { bindGameContent } from '../shared/net/compatibility.js';
import { ServerWorld } from './world/ServerWorld.js';
import { Generator } from './world/Generator.js';
import { TileShare } from '../shared/worldgen/TileShare.js';
import { compiled } from '../shared/native/native.js';
import '../shared/native/load.js';
import { CellStates } from './world/CellStates.js';
import { Entities } from './world/Entities.js';
import { findSpawn } from './world/spawn.js';
import { Session, Sessions } from './net/Sessions.js';
import { Commands } from './services/Commands.js';
import { Actions } from './services/Actions.js';
import { Validator } from './anticheat/Validator.js';
import chunkLoader from './systems/chunkLoader.js';
import randomTick from './systems/randomTick.js';
import scheduler from './systems/scheduler.js';
import replication from './net/Replication.js';

/** engine systems, always installed; modules add theirs */
export const ENGINE_SYSTEMS = [chunkLoader, randomTick, scheduler, replication];

/** a random world seed */
export const newSeed = () => (Math.random() * 4294967296 | 0) || 1;

/**
 * resources: loadResources() result. options.game: loadModules('server') result,
 * options.helper(init): starts a helper thread that makes land (world/gen.worker.js) and returns it, or null,
 * options.onPerf({ avg, worst }): how long the last hundred ticks took, in ms (problem reports). options.seed, options.onError(where, err): where errors go (default: console; tests rethrow).
 */
export async function createServer(resources, { seed, game, onError, onPerf, helper } = {}) {
  if (!game) throw new Error('A server module set is required');
  bindGameContent(game, resources);
  const report = onError || ((where, err) => console.error(where + ':', err));
  const k = new Container(), schema = game.schema;
  const worldgenCfg = { ...resources.worldgen, seed: seed ?? resources.worldgen.seed };
  registerContent(k, resources);
  k.value('schema', schema).value('game', game)
    .register('terrain', k => createTerrain(worldgenCfg, k.get('registry'), k.get('liquids')))
    .register('events', () => new EventBus())
    .register('ecs', () => new Ecs(1))
    .register('tiles', k => new TileShare(k.get('terrain')))   // rivers worked out by one thread for all
    .register('generator', k => new Generator({ terrain: k.get('terrain'), tiles: k.get('tiles'), onError: report, worker: helper ? helper({ type: 'init', blocks: resources.blocks, liquids: resources.liquids, worldgen: resources.worldgen, seed: worldgenCfg.seed, native: compiled() }) : null }))
    .register('world', k => new ServerWorld(k.pick(['terrain', 'events', 'registry'])))
    .register('cellStates', k => new CellStates(k.pick(['schema', 'events'])))
    .register('entities', k => new Entities(k.pick(['ecs', 'prefabs', 'schema', 'events'])))
    .register('physics', k => new VoxelPhysics(k.get('registry'), k.get('shapes'), k.get('world')))
    .register('wind', () => new Wind())
    .register('current', () => new Current())
    .register('carry', () => new Carry())
    .register('courses', () => new Courses())
    .register('movement', k => createMovement(k.pick(['physics', 'registry', 'shapes', 'rules', 'wind', 'current', 'carry'])))
    .register('sessions', k => new Sessions({ ...k.pick(['ecs', 'schema', 'events']), onError: (err, m) => report('message ' + (m ? m.$type : '(undecodable)'), err) }))
    .register('commands', () => new Commands())
    .register('actions', () => new Actions())
    .register('validator', k => new Validator(k.pick(['rules'])));
  for (const p of game.parts) for (const [name, factory] of Object.entries(p.services)) k.register(name, factory);
  const terrain = k.get('terrain'), ecs = k.get('ecs'), sessions = k.get('sessions'), events = k.get('events'), cfg = resources.server;
  const spawn = findSpawn(terrain);
  k.value('spawn', spawn); k.value('seed', worldgenCfg.seed);
  for (const s of ['cellStates', 'entities']) k.get(s);   // listen to column events before any system does
  const tickScheduler = new Scheduler({ onError: (sys, err) => report('system ' + sys.name, err) });
  installSystems(k, tickScheduler, [...ENGINE_SYSTEMS, ...systemsOf(game.parts)]);
  k.get('system:chunkLoader').loadAround(spawn[0], spawn[2], 2);

  // engine messages: sync radius, console commands
  sessions.on('sync_radius', (s, m) => { s.syncRadius = Math.max(32, Math.min(2048, m.r || 160)); });
  const commands = k.get('commands');
  commands.register('help', { usage: '/help', help: 'list commands', run: s => commands.list(s).map(c => (c.usage || '/' + c.name).padEnd(16) + ' ' + (c.help || '')).join('\n') + (s.op ? '\n' + commands.names('mob').map(n => commands.things.get(n)).filter(t => t.usage).map(t => t.usage + ' ' + t.help).join('\n') + '\n\nA place says where it is (/river, /desert, /goblin_camp), a mob appears (/goblin 3). They work wherever a command wants a position or mobs: /tp river, /go goblin, /kill goblin 20. /go lists the places, /spawn the mobs.\nCalculating: me+20, me+0,20,0, river.y*2, (me+river)/2, /kill mobs-troll, goblin.nearest, goblin.count.\nOne after the other: /goblin + me /go river (a new goblin and you), /goblin.1 + me /go river (the nearest one; .3 = the nearest three), /list goblin /go me (all)' : '') });
  sessions.on('command', (s, m) => { const r = commands.run(s, m.line); s.send('command_result', r); });

  let nextSession = 1;
  function onHello(ep, m) {
    if (m.fingerprint !== schema.fingerprint) {
      ep.send('kick', { reason: `Client and server differ (game data or protocol ${m.fingerprint} vs ${schema.fingerprint}): update the game or check vanilla/modules.js.` });
      return null;
    }
    const id = nextSession++, e = ecs.spawn(), c = ecs.c;
    c.pos.set(e, { x: spawn[0], y: spawn[1], z: spawn[2] }); c.vel.set(e, { x: 0, y: 0, z: 0 });
    c.owner.set(e, { session: id, predicts: [] });
    const s = new Session(id, ep, e, String(m.name || 'player').slice(0, 24));
    s.syncRadius = Math.max(32, Math.min(2048, m.syncRadius || cfg.syncRadius));
    s.op = !!cfg.opsByDefault || id === 1 && !!cfg.firstPlayerIsOp;
    ep.send('welcome', { session: id, entity: e, seed: worldgenCfg.seed, spawn: { x: spawn[0], y: spawn[1], z: spawn[2] } });
    return s;
  }
  function addClient(transport) {
    const conn = sessions.accept(transport, onHello);
    return { close: () => conn.close(), get session() { return conn.session; } };
  }
  let timer = null;
  const dt = 1 / cfg.tickRate;
  return {
    container: k, scheduler: tickScheduler, addClient, spawn, schema, tiles: k.get('tiles'),
    tick: (d = dt) => tickScheduler.update(d),
    start() { let n = 0, sum = 0, worst = 0; timer = setInterval(() => { if (!onPerf) return tickScheduler.update(dt); const t = performance.now(); tickScheduler.update(dt); const ms = performance.now() - t; sum += ms; worst = Math.max(worst, ms); if (++n === 100) { onPerf({ avg: Math.round(sum) / 100, worst: Math.round(worst * 10) / 10 }); n = sum = worst = 0; } }, dt * 1000); },
    stop() { clearInterval(timer); },
  };
}
