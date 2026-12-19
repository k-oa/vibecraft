// Server composition root: builds every service once, wires systems, runs the fixed-rate tick, accepts clients.
// The server never touches the DOM or three.js, so it runs in a Web Worker today (local single player) and can run in
// Node later (dedicated multiplayer server) with a different transport.
import { Container, Ecs, EventBus, Scheduler, installSystems } from '../shared/ecs/index.js';
import { BlockRegistry } from '../shared/registry/BlockRegistry.js';
import { LiquidRegistry } from '../shared/registry/LiquidRegistry.js';
import { ItemRegistry } from '../shared/registry/ItemRegistry.js';
import { Shapes } from '../shared/world/shapes.js';
import { createTerrain } from '../shared/worldgen/Terrain.js';
import { VoxelPhysics } from '../shared/physics/VoxelPhysics.js';
import { createMovement } from '../shared/physics/movement.js';
import { Endpoint } from '../shared/protocol/Transport.js';
import { C2S, S2C, PROTOCOL_VERSION } from '../shared/protocol/messages.js';
import { ServerWorld } from './world/ServerWorld.js';
import { findSpawn } from './world/spawn.js';
import { EntityTracker } from './entities/EntityTracker.js';
import { Sessions } from './net/Sessions.js';
import { Validator } from './anticheat/Validator.js';
import { createActions } from './actions/index.js';
import chunkLoader from './systems/chunkLoader.js';
import randomTick from './systems/randomTick.js';
import scheduler from './systems/scheduler.js';
import fluids from './systems/fluids.js';
import fire from './systems/fire.js';
import melt from './systems/melt.js';
import attachments from './systems/attachments.js';
import shock from './systems/shock.js';
import apples from './systems/apples.js';
import arrows from './systems/arrows.js';
import net from './net/NetSystem.js';

/** Systems in install order (a system can depend on 'system:<name>' of an earlier one). Tick order is `order`. */
export const SERVER_SYSTEMS = [chunkLoader, randomTick, scheduler, fluids, fire, melt, attachments, shock, apples, arrows, net];

export function createServer(resources, { seed } = {}) {
  const k = new Container();
  const worldgenCfg = { ...resources.worldgen, seed: seed ?? resources.worldgen.seed };
  k.value('resources', resources)
    .value('rules', resources.rules)
    .value('serverConfig', resources.server)
    .register('registry', () => new BlockRegistry(resources.blocks))
    .register('liquids', k => new LiquidRegistry(resources.liquids, k.get('registry')))
    .register('items', k => new ItemRegistry(resources.items, k.get('registry')))
    .register('shapes', k => new Shapes(k.get('registry')))
    .register('terrain', k => createTerrain(worldgenCfg, k.get('registry'), k.get('liquids')))
    .register('events', () => new EventBus())
    .register('ecs', () => new Ecs(1))
    .register('world', k => new ServerWorld(k.pick(['terrain', 'events'])))
    .register('physics', k => new VoxelPhysics(k.get('registry'), k.get('shapes'), k.get('world')))
    .register('movement', k => createMovement(k.pick(['physics', 'registry', 'shapes', 'rules'])))
    .register('tracker', k => new EntityTracker(k.get('ecs')))
    .register('sessions', k => new Sessions(k.get('ecs')))
    .register('validator', k => new Validator(k.pick(['rules'])));
  const scheduler = new Scheduler();
  installSystems(k, scheduler, SERVER_SYSTEMS);
  const actions = createActions(k.pick(['world', 'registry', 'liquids', 'items', 'shapes', 'sessions', 'validator', 'rules', 'ecs', 'movement',
    'system:fire', 'system:shock', 'system:arrows', 'system:apples']));
  const terrain = k.get('terrain'), ecs = k.get('ecs'), sessions = k.get('sessions'), validator = k.get('validator');
  const spawn = findSpawn(terrain);
  k.get('system:chunkLoader').loadAround(spawn[0], spawn[2], 2);

  function addClient(transport) {
    const ep = new Endpoint(transport);
    let session = null;
    ep.on(C2S.HELLO, m => {
      const e = ecs.spawn();
      ecs.c.transform.set(e, { x: spawn[0], y: spawn[1], z: spawn[2], yaw: 0, vx: 0, vy: 0, vz: 0, ground: true, anim: 0 });
      ecs.c.inventory.set(e, { raw: 0, baked: 0, bucket: 0 });
      session = sessions.add(ep, e);
      if (m.syncRadius) session.syncRadius = m.syncRadius;
      ep.send(S2C.WELCOME, { protocol: PROTOCOL_VERSION, playerId: session.id, seed: worldgenCfg.seed, spawn, inventory: { raw: 0, baked: 0, bucket: 0 } });
    });
    ep.on(C2S.PLAYER_STATE, m => { if (session && validator.acceptMove(session, m)) Object.assign(ecs.c.transform.get(session.e), { x: m.x, y: m.y, z: m.z, yaw: m.yaw, vx: m.vx, vy: m.vy, vz: m.vz, ground: m.ground, anim: m.anim, held: typeof m.held === 'string' ? m.held.slice(0, 32) : '' }); });
    ep.on(C2S.SYNC_RADIUS, m => { if (session) session.syncRadius = Math.max(32, Math.min(2048, +m.r || 160)); });
    ep.on(C2S.EMOTE, m => { if (session) for (const o of sessions) if (o !== session) o.send(S2C.EMOTE, { player: session.id, id: m.id }); });
    for (const type of [C2S.BREAK, C2S.PLACE, C2S.ACTION, C2S.PICK_ENTITY]) ep.on(type, m => { if (session) actions[type](session, m); });
    return {
      close() { if (!session) return; for (const o of sessions) if (o !== session) o.send(S2C.PLAYER_LEFT, { id: session.id }); ecs.destroy(session.e); sessions.remove(session); },
    };
  }
  let timer = null, last = 0;
  const dt = 1 / resources.server.tickRate;
  return {
    container: k, scheduler, addClient, spawn,
    tick: (d = dt) => scheduler.update(d),
    start() { last = performance.now(); timer = setInterval(() => { scheduler.update(dt); }, dt * 1000); },
    stop() { clearInterval(timer); },
  };
}
