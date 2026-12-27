import assert from 'node:assert/strict';
import { Endpoint, loopbackPair } from '../../shared/net/Transport.js';
import { check, testServer, fakeClient } from './kit.mjs';
import { nodeReader } from './load.mjs';
import { devTest } from '../../games/devtest/index.js';
import { MODULES } from '../../vanilla/modules.js';
import { createServer } from '../../server/ServerApp.js';
import { bindGameContent } from '../../shared/net/compatibility.js';
import { loadGameResources } from '../../shared/resources/index.js';
import { resolveModules } from '../../shared/modules.js';
import { tickOrder } from '../../shared/ecs/schedule.js';
import { applyDefinitions } from '../../shared/registry/extensions.js';
import { saveEdits, restoreCell } from '../../server/world/palette.js';
import { packCell } from '../../shared/world/coords.js';

const { ok, end } = check('catalog');

function pack(name, options = {}) {
  return { name, manifest: () => ({ name, ...options }) };
}

async function checkDevTest() {
  let ticks = 0;
  const monitor = pack('monitor', { serverOnly: true, sides: ['server'], requires: ['core'] });
  monitor.implementation = () => ({
    systems: [{ name: 'counter', create: () => ({ update() { ticks++; } }) }],
  });
  const game = await devTest('server', [monitor]);
  const client = await devTest(null);
  bindGameContent(client, await loadGameResources(client, nodeReader));
  const server = await createServer(await loadGameResources(game, nodeReader), { game, seed: 42 });
  ok(server.schema.fingerprint === client.schema.fingerprint, 'server-only behavior needs no matching client pack');
  const [local, remote] = loopbackPair();
  const guest = new Endpoint(local, client.schema, 's2c', { onError: error => { throw error; } });
  let welcome;
  guest.on('welcome', message => { welcome = message; });
  server.addClient(remote);
  guest.send('hello', { fingerprint: client.schema.fingerprint, name: 'dev', syncRadius: 32 });
  server.tick();
  ok(welcome && ticks === 1 && !server.scheduler.get('players'),
    'DevTest accepts a peer and ticks without vanilla gameplay');
  local.close();
  await assert.rejects(devTest(null, [pack('invalid', { serverOnly: true, definitions: {} })]), /shared content/);
  const a = pack('a', { optional: ['b'] });
  await resolveModules(null, [a]);
  const both = await resolveModules(null, [a, pack('b')]);
  assert.deepEqual(both.schema.modules, ['b', 'a']);
  await assert.rejects(resolveModules(null, [a, pack('b', { requires: ['a'] })]), /cycle/);
  ok(true, 'optional dependencies order existing packs and reject cycles');
}

function checkSchedule() {
  const one = { name: 'one', order: 1 };
  const two = { name: 'two', order: 1, after: ['one'] };
  assert.deepEqual(tickOrder([two, one]), ['one', 'two']);
  assert.throws(() => tickOrder([two]), /Unknown/);
  assert.throws(() => tickOrder([one, one]), /Two systems/);
  assert.throws(() => tickOrder([two, { ...one, after: ['two'] }]), /cycle/);
  assert.throws(() => tickOrder([two, { ...one, order: 3 }]), /Contradictory/);
  ok(true, 'invalid tick constraints fail before system construction');
}

async function checkPermutations() {
  let seed = 42;
  let baseline;
  for (let pass = 0; pass < 7; pass++) {
    const modules = [...MODULES];
    if (pass === 1) modules.reverse();
    if (pass > 1) {
      for (let i = modules.length - 1; i > 0; i--) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const j = seed % (i + 1);
        [modules[i], modules[j]] = [modules[j], modules[i]];
      }
    }
    const { server } = await testServer({ modules, animals: false, seed: 42 });
    const peer = fakeClient(server);
    server.tick();
    const names = server.scheduler.systems.map(s => s.name);
    assert(names.indexOf('physicsWorld') < names.indexOf('survival'));
    assert(names.indexOf('weather') < names.indexOf('time'));
    const state = { names, fingerprint: server.schema.fingerprint, welcome: peer.last('welcome') };
    baseline ??= state;
    assert.deepEqual(state, baseline);
    peer.close();
  }
  ok(true, 'normal, reversed and five shuffled catalogs produce the same live schedule and welcome');
}

function checkPalette() {
  const base = { materials: { materials: {} }, blocks: { blocks: [{ name: 'air', id: 0 }] } };
  const copper = { name: 'demo', definitions: { blocks: [{ name: 'demo:copper' }] } };
  const other = { name: 'a', definitions: { blocks: [{ name: 'a:ore', id: 1 }] } };
  const first = applyDefinitions(base, [copper]);
  const second = applyDefinitions(base, [other, copper]);
  assert.deepEqual(second, applyDefinitions(base, [copper, other]));
  assert.equal(copper.definitions.blocks[0].id, undefined);
  const record = saveEdits({ changed: [8], cell: () => packCell(1, 31, 17) },
    { def: id => first.blocks.blocks.find(block => block.id === id) });
  const restored = restoreCell(record, record.edits.get(8),
    { id: name => second.blocks.blocks.find(block => block.name === name).id });
  ok(restored === packCell(2, 31, 17), 'name palette survives ID reassignment with state and liquid intact');
  assert.throws(() => applyDefinitions(base, [other, { name: 'x', definitions: { blocks: [{ name: 'x:y', id: 1 }] } }]), /occupied/);
}

checkSchedule();
checkPalette();
await checkDevTest();
await checkPermutations();
end();
