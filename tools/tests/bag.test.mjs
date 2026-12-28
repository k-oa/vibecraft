// The survival bag: what is broken drops, building uses it up, slots, bags one wears, things on the ground, recipes; and creative (/debug) without all that.
import { check, arena } from './kit.mjs';
import * as Inv from '../../vanilla/player/inventory.js';
import { have, times } from '../../vanilla/bag/recipes.js';

const { ok, end } = check('bag');
const A = await arena({ survival: true });
const { get, c, world, id, ticks, s, p, X, Y, Z, cl, floor, put, items: byName } = A;
const inv = () => c.inventory.get(s.e), items = get('items'), bag = get('system:bag'), players = get('system:players');
const n = name => Inv.count(inv(), name), at = name => inv().items.find(q => q.name === name)?.at;
const send = (name, m) => {
  cl.send(name, m);
  ticks(2);
};
const clear = () => {
  inv().items.length = 0;
};
const breakAt = (x, y, z) => send('break', { x: X + x, y: Y + y, z: Z + z, sub: 0 });
const look = { x: 0, y: -1, z: 0 };
const placeOn = (x, z, name) => send('place', {
  item: byName.get(name).id,
  hit: { x: X + x, y: Y - 1, z: Z + z, face: 2, px: X + x + .5, py: Y, pz: Z + z + .5, prev: new Int32Array([X + x, Y, Z + z]), sub: 0 },
  look,
});

floor({ at: [0, 0] });
clear();

// ---- finding and building
put(3, 0, 0, 'wood');
breakAt(3, 0, 0);
ok(world.id(X + 3, Y, Z) === 0 && c.drop.size === 1, 'a broken block lies there as a thing');
ticks(40);
ok(n('wood') === 1 && at('wood') === 0 && c.drop.size === 0, 'it comes to whoever broke it, into the first slot of the hotbar');
ok(inv().items[0].fresh, 'and is marked as new');
placeOn(4, 0, 'wood');
ok(world.id(X + 4, Y, Z) === id('wood') && n('wood') === 0, 'building uses it up');
placeOn(5, 0, 'wood');
ok(world.id(X + 5, Y, Z) === 0, 'nobody builds with what he has not got');
send('action', { item: byName.get('fire').id, hit: { x: X + 4, y: Y, z: Z, face: 2, px: 0, py: 0, pz: 0, prev: new Int32Array(3), sub: 0 }, power: 1 });
ticks(20);
ok(world.id(X + 4, Y, Z) === id('wood') && !get('cellStates').layer('fire').get(X + 4, Y, Z), 'fire from nowhere is for creative players');
put(3, 0, 2, 'snow_layer', 3);
breakAt(3, 0, 2);
ticks(40);
ok(n('snow_layer') === 3, 'three layers of snow are three');

// ---- slots
clear();
players.give(s, 'stone', 120);
ok(inv().items.map(q => q.count).join() === '50,50,20' && inv().items.map(q => q.at).join() === '0,1,2', '120 stones fill two slots and a part of the third');
send('bag_move', { from: 0, to: 2, n: 0 });
ok(n('stone') === 120 && Inv.stackAt(inv(), 2).count === 50 && Inv.stackAt(inv(), 0).count === 20, 'onto the same thing: as many as fit, the rest stays');
players.give(s, 'apple', 1);
send('bag_move', { from: at('apple'), to: 1, n: 0 });
ok(at('apple') === 1 && Inv.stackAt(inv(), 3).name === 'stone', 'onto something else: they change places');
send('bag_move', { from: 2, to: 10, n: 25 });
ok(Inv.stackAt(inv(), 2).count === 25 && Inv.stackAt(inv(), 10).count === 25, 'half of it into another slot');
send('bag_move', { from: 1, to: 30, n: 0 });
ok(at('apple') === 1, 'without a bag on the back there are no more slots');

// ---- bags one wears
clear();
players.give(s, 'satchel');
send('bag_move', { from: at('satchel'), to: Inv.WORN.head, n: 0 });
ok(at('satchel') === 7, 'a satchel is no hat, and goes into the pockets, not into the hotbar');
send('bag_move', { from: 7, to: Inv.WORN.back, n: 0 });
ok(Inv.openSlots(inv(), items).length === 35, 'a satchel adds seven slots');
players.give(s, 'sand', 3);
send('bag_move', { from: at('sand'), to: 34, n: 0 });
players.give(s, 'backpack');
send('bag_move', { from: at('backpack'), to: Inv.WORN.back, n: 0 });
ok(Inv.openSlots(inv(), items).length === 42 && at('sand') === 34 && at('satchel') < 28, 'a backpack takes over what is in the satchel');
send('bag_move', { from: Inv.WORN.back, to: 5, n: 0 });
ok(at('backpack') === Inv.WORN.back, 'a full bag cannot be taken off into itself');
send('bag_drop', { from: Inv.WORN.back, n: 0 });
ok(n('sand') === 0 && [...c.drop.values()][0].inside.length === 1, 'dropped, it keeps what is in it');
ticks(60);
ok(c.drop.size === 1, 'what one has put down is not picked up again at once');
send('bag_take', { id: [...c.drop.keys()][0], to: Inv.WORN.back });
ok(at('sand') === 34 && c.drop.size === 0, 'put on from the ground, everything is where it was');
players.give(s, 'belt_pouch');
send('bag_move', { from: at('belt_pouch'), to: Inv.WORN.belt, n: 0 });
ok(Inv.openSlots(inv(), items).length === 45, 'the belt pouch adds three');

// ---- full, and the ground
for (const slot of Inv.openSlots(inv(), items)) if (!Inv.stackAt(inv(), slot)) inv().items.push({ name: 'dirt', count: 50, at: slot });
players.give(s, 'glass', 2);
ok(n('glass') === 0 && [...c.drop.values()].some(d => d.name === 'glass' && d.count === 2), 'what has no room lies at the feet');
const total = () => n('glass') + [...c.drop.values()].filter(d => d.name === 'glass').reduce((a, d) => a + d.count, 0);
send('bag_take', { id: [...c.drop].find(([, d]) => d.name === 'glass')[0], to: 8 });
ok(at('glass') === 8 && total() === 2 && [...c.drop.values()].some(d => d.name === 'dirt'), 'dragged onto a thing, the two change places');
const far = [...c.drop.keys()][0];
Object.assign(p, { x: X + 12 });
send('bag_take', { id: far, to: 255 });
ok(c.drop.has(far), 'nothing can be taken from far away');
Object.assign(p, { x: X });

// ---- making things
clear();
for (const e of [...c.drop.keys()]) A.ents.remove(e);
const recipe = name => bag.recipes.find(r => r.name === name);
players.give(s, 'spruce_log', 2);
send('craft', { id: recipe('spruce_planks').id, times: 1 });
ok(n('spruce_planks') === 4 && n('spruce_log') === 1, 'a log gives four planks');
players.give(s, 'oak_planks', 1);
players.give(s, 'tall_grass', 1);
const torch = recipe('torch_orange');
ok(times(inv(), torch) === 1 && have(inv(), torch.parts[0]) === 5, 'any planks will do');
send('craft', { id: torch.id, times: 9 });
ok(n('torch_orange') === 4 && n('spruce_planks') === 3 && n('oak_planks') === 1, 'only as often as there are parts, from what one has most of');
inv().items.forEach(q => { q.fresh = false; });
send('craft', { id: recipe('spruce_planks').id, times: 1 });
ok(inv().items.find(q => q.name === 'spruce_planks').fresh, 'what was made is marked, also where it joins others');
send('bag_seen', { at: at('spruce_planks') });
ok(!inv().items.find(q => q.name === 'spruce_planks').fresh, 'until one looks at it');
send('craft', { id: 60000, times: 1 });
const made = new Set(bag.recipes.map(r => r.name)), grown = new Set();
ok(bag.recipes.every(r => r.parts.every(q => q.names.length)), `${made.size} things can be made`);

// ---- eating and armour
get('system:survival').on = true;
s.v.hp = 4;
players.give(s, 'apple', 2);
send('bag_eat', { from: at('apple') });
ok(s.v.hp >= 6 && s.v.hp < 7 && n('apple') === 1, `an apple gives a heart back (${s.v.hp}, ${n('apple')} left)`);
const harm = get('system:harm'), bare = harm.through(s.e, 'blow');
players.give(s, 'iron_chestplate');
send('bag_move', { from: at('iron_chestplate'), to: Inv.WORN.body, n: 0 });
ok(bare === 1 && Math.abs(harm.through(s.e, 'blow') - .8) < 1e-6, 'a chestplate stops a fifth of a blow');
ok(get('system:matter').metal(s.e), 'and it is metal: lightning likes it');

// ---- creative
clear();
cl.send('creative', { on: true });
ticks(2);
ok(c.abilities.get(s.e).creative, '/debug makes an operator creative');
placeOn(-3, 0, 'marble');
ok(world.id(X - 3, Y, Z) === id('marble') && inv().items.length === 0, 'then blocks never end');
const lying = c.drop.size;
breakAt(-3, 0, 0);
ok(c.drop.size === lying, 'and drop nothing');
s.op = false;
c.abilities.get(s.e).creative = false;
cl.send('creative', { on: true });
ticks(2);
ok(!c.abilities.get(s.e).creative, 'a guest who is no operator cannot do that');

// ---- anything a client may send
let seed = 7;
const dice = k => (seed = Math.imul(seed, 48271) + 11 & 0x7fffffff) % k;
players.give(s, 'backpack');
players.give(s, 'belt_pouch');
players.give(s, 'satchel');
players.give(s, 'stone', 75);
const weigh = () => {
  let sum = 0;
  const one = q => {
    sum += q.count;
    for (const i of q.inside || []) one(i);
  };
  inv().items.forEach(one);
  c.drop.forEach(one);
  return sum;
};
const before = weigh();
let wrong = null;
for (let i = 0; i < 4000 && !wrong; i++) {
  const drops = [...c.drop.keys()], kind = dice(5);
  if (kind < 3) cl.send('bag_move', { from: dice(56), to: dice(56), n: dice(4) ? 0 : dice(60) });
  else if (kind === 3) cl.send('bag_drop', { from: dice(56), n: dice(3) ? 0 : dice(9) });
  else if (drops.length) cl.send('bag_take', { id: drops[dice(drops.length)], to: dice(4) ? dice(56) : 255 });
  Object.assign(p, { x: X, y: Y, z: Z });
  ticks(1);
  const slots = inv().items.map(q => q.at), open = new Set([...Inv.openSlots(inv(), items), ...Object.values(Inv.WORN)]);
  if (new Set(slots).size !== slots.length) wrong = `two things in one slot (${i})`;
  else if (slots.some(q => !open.has(q))) wrong = `a thing where there is no slot (${i})`;
  else if (inv().items.some(q => !(q.count > 0) || q.count > Inv.stackSize(byName.get(q.name)))) wrong = `a wrong number (${i})`;
  else if (weigh() !== before) wrong = `${before} things became ${weigh()} (${i})`;
}
ok(!wrong, wrong || '4000 requests at random: nothing lost, nothing doubled');
end();
