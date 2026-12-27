// Ownership and cancellation across real server ticks and two loopback clients.
import { arena, check, fakeClient } from './kit.mjs';
import { count } from '../../vanilla/player/inventory.js';
import { makeLiq, LIQ_FULL } from '../../shared/world/coords.js';

const { ok, end } = check('lifecycle');
const {
  server, get, c: components, s: alice, p: position, a: avatar, cl: client,
  ticks, world, X, Y, Z, id, status, ents: entities, floor, items,
} = await arena();
const events = get('events');
const survival = get('system:survival');
const mermaids = get('system:mermaids');
const players = get('system:players');
const mimes = get('system:mimes');
const creatures = get('system:critters');
const guest = fakeClient(server, 'second');
const bob = [...get('sessions')].find(session => session !== alice);
get('system:fluids').enabled = false;
floor({ at: [0, 0], wait: 5 });
Object.assign(components.pos.get(bob.e), position);

function checkCommands() {
  const command = line => get('commands').run(alice, line);
  ok(command('/time 00:02').text === 'Time: 00:02', 'the time command echoes the chosen minute');
  for (const input of ['12:abc', '12:90', '12:10:01', '12:00 extra']) {
    ok(!command('/time ' + input).ok, 'reject invalid time ' + input);
  }
  ok(command('/time').text === 'Time: 00:02', 'failed commands preserve the clock');
  command('/time 12:00');
  alice.v.felt = -30;
  command('/heal');
  ok(alice.v.felt === 20 && components.vitals.get(alice.e).felt === 20, 'healing resets both temperature readings');
}

function checkSurvival() {
  survival.on = true;
  status.clear(alice.e, 'safe');
  avatar.ground = false;
  alice.v.st = 2;
  alice.v.safe = null;
  const permissions = components.abilities.get(alice.e);
  permissions.fly = true;
  avatar.fly = false;
  world.setCell(X, Y + 1, Z, 0, 0, makeLiq(get('liquids').WATER, LIQ_FULL));
  ticks(5);
  ok(alice.v.st === 0 && !alice.v.safe, 'unsafe time breaks checkpoint progress');
  ok(alice.v.air < 100, 'flight permission alone does not prevent drowning');
  avatar.fly = true;
  ticks(5);
  ok(alice.v.air === 100, 'active flight restores air');
  avatar.fly = permissions.fly = false;
  avatar.ground = true;
  world.setCell(X, Y + 1, Z, 0, 0, 0);
  survival.on = false;
}

function checkEquipment() {
  items.set('test:blade', { ...items.get('sword'), name: 'test:blade' });
  avatar.held = 'test:blade';
  client.send('dodge');
  ok(alice.dodgeT > 0, 'a sword with a different ID can dodge');
  avatar.held = '';
}

function checkMimes() {
  const entity = creatures.add('mime', X + 2, Y, Z);
  const mime = mimes.adopt(entity, 0);
  const applaud = session => events.emit('critterPet', entity, session);
  applaud(alice);
  ticks(32);
  applaud(alice);
  ticks(32);
  applaud(bob);
  ok(mime.mode !== 'friend', 'two players cannot pool their applause');
  applaud(alice);
  ok(mime.mode === 'friend' && mime.fan === alice, 'each player has a separate cooldown');
  applaud(bob);
  ticks(1);
  ok(mime.fan === alice, 'another player cannot replace the current companion');

  mime.mode = 'fly';
  mime.stuck = 0;
  mime.m.ground = false;
  components.pos.get(entity).y = Y + 12;
  mimes.say(mime, 'float', 1000);
  ticks(15);
  ok(mime.mode === 'fly' && mime.m.lift === -1.7, 'descending for over 0.3 seconds keeps lift until landing');
  ticks(180);
  ok(mime.mode !== 'fly' && mime.m.lift === undefined, 'landing releases lift');
  entities.remove(entity);
}

function createPool() {
  const water = makeLiq(get('liquids').WATER, LIQ_FULL);
  for (let x = -8; x <= 8; x++) {
    for (let z = -8; z <= 8; z++) {
      const rock = Math.abs(x) < 2 && Math.abs(z) < 2;
      for (let y = -4; y <= 0; y++) {
        world.setCell(X + x, Y + y, Z + z, rock ? id('stone') : 0, 0, !rock && y < 0 ? water : 0);
      }
    }
  }
  Object.assign(position, { x: X + 4, y: Y - 3, z: Z });
  Object.assign(components.pos.get(bob.e), position);
  return mermaids.home('regression', X, Y - 1, Z);
}

function checkMermaids() {
  const home = createPool();
  const [first, second] = mermaids.people(home, 2);
  const apples = () => count(players.inventory(alice), 'apple');
  players.give(alice, 'apple', 3);
  mermaids.offer(first, alice, 'apple');
  mermaids.offer(first, alice, 'apple');
  ok(apples() === 2, 'two taps during the offer animation reserve only one apple');
  mermaids.job(first, 'rest', { d: 30 });
  ok(apples() === 3 && mermaids.trust(home, alice) === 0, 'cancelled offers refund payment without granting trust');

  // Start with an already counted theft so the group interruption is deterministic.
  mermaids.job(first, 'steal', { s: alice, step: 2, last: 22 });
  players.take(alice, 'apple');
  first.loot = { s: alice, item: 'apple', counted: true };
  alice.robbed = 'apple';
  components.robbed.set(alice.e, { item: 'apple' });
  events.emit('critterHurt', second.e, null);
  ok(apples() === 3 && !alice.robbed && !components.robbed.has(alice.e), 'group flight releases another mermaid’s loot');
  entities.remove(first.e);
  entities.remove(second.e);

  const [rescuer] = mermaids.people(home, 1);
  ok(rescuer.seat && survival.rescue.assist(bob) && rescuer.hop, 'a seated rescuer claims the swimmer before diving');
  ok(!survival.rescue.assist(alice) && bob.saver === rescuer, 'the same rescuer cannot accept two swimmers');
  guest.close();
  ticks(16);
  ok(!bob.saver && rescuer.job.s !== bob, 'disconnect cancels a pending dive and its target');
  for (const action of ['steal', 'splash']) {
    mermaids.job(rescuer, action, { s: bob, step: 0 });
    ticks(1);
    ok(rescuer.job.s !== bob, action + ' safely discards a delayed target after disconnect');
  }

  const seat = home.seats.find(candidate => !candidate.by);
  seat.by = rescuer;
  rescuer.hop = { reservedSeat: seat };
  ok(survival.rescue.assist(alice) && !seat.by, 'rescue releases an interrupted landing reservation');
  entities.remove(rescuer.e);
  ok(!alice.saver, 'removing the rescuer releases the swimmer');
}

checkCommands();
checkSurvival();
checkEquipment();
checkMimes();
checkMermaids();
end();
