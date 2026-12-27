import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { entitySnapshots } from '../../server/world/entitySnapshot.js';
import { GameSchema } from '../../shared/net/Schema.js';
import { check, testServer } from './kit.mjs';
import { nodeReader } from './load.mjs';
import { loadGameResources } from '../../shared/resources/index.js';
import { bindGameContent } from '../../shared/net/compatibility.js';
import { loadModules } from '../../vanilla/modules.js';
import { moduleSource } from '../../shared/modules.js';
import { damageRules } from '../../vanilla/harm/resolution.js';
import { moveWithFrame } from '../../shared/physics/frames.js';
import { colKey } from '../../shared/world/coords.js';
import { createWebSocketServer } from '../../server/node/WebSocketServer.js';
import { Endpoint, WebSocketTransport, loopbackPair } from '../../shared/net/Transport.js';
import { CellStateMirror } from '../../client/world/CellStateMirror.js';
import { EventBus } from '../../shared/ecs/index.js';
import { CellStates } from '../../server/world/CellStates.js';

const { ok, end } = check('architecture');
const extensions = [moduleSource('demo', new URL('./fixtures/copper/', import.meta.url))];

function checkRules() {
  const rules = damageRules();
  rules.register('armor', 'mitigation', n => n - 5);
  rules.register('b', 'target', n => n * 2);
  rules.register('a', 'target', n => n + 1);
  ok(rules.resolve(9, {}) === 15, 'phase and stable rule ID determine damage');
  assert.throws(() => rules.register('armor', 'target', n => n), /Duplicate/);

  const original = [1,0,0,0, 0,1,0,0, 0,0,1,0, 10,0,0,1];
  const rotated = [0,0,-1,0, 0,1,0,0, 1,0,0,0, 20,2,0,1];
  const foot = { x: 11, y: 0, z: 0 };
  const moved = moveWithFrame(foot, original, rotated, {});
  ok(moved.x === 20 && moved.y === 2 && moved.z === -1, 'deck motion includes rotation and translation');
  assert.deepEqual(moveWithFrame(moved, rotated, original, {}), foot);
}

function checkSnapshot() {
  const pos = { persist: true, fields: { x: 'f64' } };
  const schema = components => new GameSchema([{ name: 'example', components }]);
  const record = entitySnapshots(schema({ pos })).save('example:cart', { pos: new Map([[1, { x: 3 }]]) }, 1);
  const reordered = entitySnapshots(schema({ extra: {}, pos }));
  ok(reordered.read(record).pos.x === 3, 'snapshot survives changes in numeric network IDs');
  ok(entitySnapshots(schema({})).read(record) === null, 'missing component defers restoration');
}

function checkMissingLayer() {
  const events = new EventBus();
  new CellStates({ events, schema: { layers: new Map() } });
  const column = { cx: 0, cz: 0 }, extra = {};
  events.emit('columnLoaded', column, { cellStates: { absent: [[32, 7]] } });
  events.emit('columnUnloading', column, extra);
  assert.deepEqual(extra.cellStates.absent, [[32, 7]]);
  ok(true, 'unrecognized layer data survives column eviction');
}

async function checkWithoutElectricity() {
  const modules = [];
  for (const m of (await loadModules(null)).manifests) {
    if (m.name !== 'electricity' && (m.requires ?? []).every(n => modules.includes(n))) modules.push(m.name);
  }
  const { server } = await testServer({ modules, extensions, animals: false });
  server.tick();
  ok(server.container.get('registry').id('demo:copper_block') > 0, 'copper loads without electricity or its dependents');
}

async function connect(schema, transport, name) {
  const ep = new Endpoint(transport, schema, 's2c', { onError: err => { throw err; } });
  const cells = new CellStateMirror({ net: ep, schema });
  const welcome = new Promise((resolve, reject) => {
    ep.on('welcome', resolve);
    ep.on('kick', msg => reject(new Error(msg.reason)));
    transport.onClose(() => reject(new Error('Disconnected before welcome')));
  });
  ep.send('hello', { name, fingerprint: schema.fingerprint, syncRadius: 160 });
  let timer;
  try {
    await Promise.race([welcome, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out joining as ' + name)), 10000);
    })]);
  } finally {
    clearTimeout(timer);
  }
  return cells;
}

async function checkWorld() {
  const { server } = await testServer({ extensions, biomes: true, animals: false });
  const client = await loadModules(null, undefined, extensions);
  bindGameContent(client, await loadGameResources(client, nodeReader));
  ok(client.schema.fingerprint === server.schema.fingerprint, 'independent client and server catalogs agree');
  const get = key => server.container.get(key);
  const world = get('world'), fire = get('system:fire'), shock = get('system:shock');
  const matter = get('system:matter');
  get('system:structure').enabled = false;
  const [local, peer] = loopbackPair();
  server.addClient(peer);
  const localCells = await connect(client.schema, local, 'local');
  const host = createWebSocketServer({ port: 0, host: '127.0.0.1', onConnection: t => server.addClient(t) });
  const clients = [];
  try {
    await once(host, 'listening');
    const url = 'ws://127.0.0.1:' + host.address().port;
    async function join(name) {
      const transport = new WebSocketTransport(new WebSocket(url));
      const guest = { transport };
      clients.push(guest);
      guest.cells = await connect(client.schema, transport, name);
    }
    await join('one');
    for (let i = 0; i < 40; i++) server.tick();
    const [x, , z] = server.spawn.map(Math.floor), y = 150;
    const copper = get('registry').id('demo:copper_block');
    const pos = [x, y, z], wood = get('registry').id('wood');
    world.set(...pos, copper, 0);
    ok(shock.shock(...pos), 'electricity discovers copper through material properties');
    world.set(...pos, wood, 0);
    ok(fire.ignite(...pos, 2), 'dry wood ignites');
    get('system:liquidItems').addLiquid(x, y + 1, z, get('liquids').WATER, 1);
    world.setLiquid(x, y + 1, z, 0);
    ok(!get('cellStates').layer('fire').has(...pos) && !fire.ignite(...pos, 2), 'soaking extinguishes and prevents ignition');
    ok(shock.shock(...pos), 'wet wood conducts');
    server.tick();
    await join('late');
    for (let i = 0; i < 4; i++) server.tick();
    const wet = mirror => mirror.layer('moisture').get(...pos);
    for (let i = 0; i < 100 && clients.some(t => !wet(t.cells)); i++) await delay(10);
    const value = matter.moisture.get(...pos);
    ok(value > 0 && [localCells, ...clients.map(t => t.cells)].every(m => wet(m) === value),
      'local client and two WebSocket clients agree on block moisture');
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    matter.moisture.update(5);
    const partial = matter.moisture.get(...pos);
    ok(partial < value && partial > 80, 'exact moisture decreases between replicated thresholds');
    world.unloadColumn(colKey(cx, cz));
    world.loadColumn(cx, cz);
    ok(matter.moisture.get(...pos) === partial, 'column reload restores exact block moisture');
    matter.moisture.soak(...pos);
    matter.moisture.update(4);
    matter.moisture.soak(...pos);
    matter.moisture.update(19);
    ok(matter.moisture.get(...pos) < 60 && matter.moisture.get(...pos) >= 40,
      'repeated pours reset the deadline before the ignition threshold');
    matter.moisture.update(50);
    ok(!matter.moisture.get(...pos) && fire.ignite(...pos, 2), 'drying restores ignition');
    matter.moisture.soak(...pos);
    world.set(...pos, copper, 0);
    ok(!matter.moisture.get(...pos), 'replacement block starts dry');
  } finally {
    for (const { transport } of clients) transport.close();
    local.close();
    host.close();
  }
}

checkRules();
checkSnapshot();
checkMissingLayer();
await checkWithoutElectricity();
await checkWorld();
end();
