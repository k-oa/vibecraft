// Fast, deterministic contracts for shared rules and client state.
import assert from 'node:assert/strict';
import { check } from './kit.mjs';
import { createFlight } from '../../vanilla/player/client/flight.js';
import { createRescueRegistry } from '../../vanilla/survival/rescue.js';
import { cyclePosition, formatClock, parseClock } from '../../vanilla/time/clock.js';
import { loadModules } from '../../vanilla/modules.js';
import { gameFingerprint, bindGameContent } from '../../shared/net/compatibility.js';

const { ok, end } = check('contracts');

function checkClock() {
  for (const cycle of [600, 1200, 37.5]) {
    for (let minute = 0; minute < 1440; minute++) {
      const input = [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, '0')).join(':');
      assert.equal(formatClock(cyclePosition(parseClock(input), cycle), cycle), input);
    }
    ok(true, 'every minute round-trips with a ' + cycle + ' second day');
  }
  for (const invalid of ['12:abc', '12:90', '12:30:45', '24:00', '12:', 'Infinity', '-1', '1.5']) {
    assert.throws(() => parseClock(invalid));
  }
  ok(parseClock('0:2') === 2 && formatClock(0, 0) === '12:00', 'short input and paused noon');
}

function checkFlight() {
  let onUpdate;
  const abilities = { fly: false, god: false };
  const flight = createFlight({
    player: 7,
    ecs: { c: { abilities: new Map([[7, abilities]]) } },
    events: { on(name, callback) { assert.equal(name, 'replica:abilities'); onUpdate = callback; } },
    ui: { set() {} },
  });
  abilities.fly = true;
  onUpdate(7);
  ok(flight.isFlying, 'a new flight grant takes effect');
  flight.setFlying(false);
  abilities.god = true;
  onUpdate(7);
  ok(!flight.isFlying, 'changing god mode preserves a decision to walk');
  flight.setFlying(true);
  abilities.fly = false;
  onUpdate(7);
  ok(!flight.flying, 'revocation lands the player');
}

function checkProviders() {
  const rescue = createRescueRegistry();
  const player = {};
  let firstAvailable = false;
  rescue.register('first', () => firstAvailable);
  rescue.register('second', () => true);
  assert.throws(() => rescue.register('first', () => false), /Duplicate/);
  ok(rescue.assist(player), 'a second provider can claim an unhandled rescue');
  let claims = 0;
  rescue.register('third', () => { claims++; return true; });
  rescue.assist(player);
  ok(claims === 0, 'a claimed rescue does not reach later providers');
}

async function checkModules() {
  const game = await loadModules(null);
  const names = game.manifests.map(module => module.name);
  await assert.rejects(loadModules(null, ['core', 'core']), /Duplicate/);
  const withoutCompanions = names.filter(name =>
    !['goblins', 'mimes', 'trolls', 'succubi', 'feel', 'zoo', 'buried'].includes(name));
  const subset = await loadModules('server', withoutCompanions);
  ok(subset.schema.modules.includes('mermaids'), 'mermaid declarations load without unrelated species');

  const resources = { rules: { gravity: 20 }, server: { port: 9001 } };
  const original = gameFingerprint(game, resources);
  resources.server.port++;
  const reversed = await loadModules(null, names.reverse());
  ok(gameFingerprint(reversed, resources) === original, 'module order and server port do not affect matching');
  bindGameContent(game, resources);
  bindGameContent(game, resources);
  ok(game.schema.fingerprint === original, 'content binding is idempotent');
  resources.rules.gravity++;
  ok(gameFingerprint(game, resources) !== original, 'changed movement rules invalidate compatibility');
}

checkClock();
checkFlight();
checkProviders();
await checkModules();
end();
