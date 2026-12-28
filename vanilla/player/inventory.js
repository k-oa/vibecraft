// What a player carries: { items: [{ name, count, at, fresh, inside }], bucket }. Shared by the server, which changes it, and the client, which shows it.
//   at      the slot: 0-6 hotbar, 7-27 pockets, 28-41 what a satchel or backpack adds, 42-44 the belt pouch, 50-54 worn
//   fresh   nobody has touched it yet: the bag marks it
//   inside  what is still in a satchel, backpack or pouch that is not worn: [{ name, count, at }], at counted from 0
// Rules of an item (items.json): stack (how many lie together), wear (the slot it belongs to), room (slots it adds while worn).
export const HOTBAR = 7;
export const RANGES = { hot: [0, 7], pockets: [7, 21], back: [28, 14], belt: [42, 3] };
export const WORN = { head: 50, body: 51, legs: 52, back: 53, belt: 54 };
const PLACE_OF = Object.fromEntries(Object.entries(WORN).map(([place, at]) => [at, place]));
const STACK = 50;

export const wornPlace = at => PLACE_OF[at] || null;
export const stackAt = (inv, at) => inv.items.find(s => s.at === at) || null;
export const isFull = s => !!s?.inside?.length;

/** how many of it lie in one slot */
export function stackSize(def) {
  if (!def) return STACK;
  return def.stack ?? (def.kind === 'block' || def.kind === 'food' ? STACK : 1);
}

/** how many slots what is worn on the back or the belt adds */
export function roomOf(inv, items, place) {
  const worn = stackAt(inv, WORN[place]);
  return worn ? Math.min(RANGES[place][1], items.byName.get(worn.name)?.room || 0) : 0;
}

/** every slot one can put things into now, in the order new things fill them */
export function openSlots(inv, items) {
  const list = [];
  for (const [name, [first, size]] of Object.entries(RANGES)) {
    const n = name === 'back' || name === 'belt' ? roomOf(inv, items, name) : size;
    for (let i = 0; i < n; i++) list.push(first + i);
  }
  return list;
}

export function freeSlot(inv, items, order = openSlots(inv, items)) {
  return order.find(at => !stackAt(inv, at)) ?? -1;
}

/** how many of a thing somebody has at hand: not what he wears, nor what lies in a bag inside the bag */
export function count(inv, name) {
  let n = 0;
  for (const s of inv?.items || []) if (s.name === name && !wornPlace(s.at)) n += s.count;
  return n;
}

function remove(inv, stack) {
  inv.items.splice(inv.items.indexOf(stack), 1);
}

const joins = (a, name) => a.name === name && !isFull(a) && !wornPlace(a.at);

/** puts n of it in: onto the same things first, then into free slots. made: marked even where it joins others. Returns how many found no room */
export function add(inv, items, name, n = 1, { made = false } = {}) {
  const size = stackSize(items.byName.get(name));
  for (const s of inv.items) {
    if (!n) return 0;
    if (!joins(s, name) || s.count >= size) continue;
    const k = Math.min(size - s.count, n);
    s.count += k;
    n -= k;
    if (made) s.fresh = true;
  }
  // what one wears has no business in the hotbar
  const wear = !!items.byName.get(name)?.wear;
  while (n > 0) {
    const open = openSlots(inv, items), bag = wear ? open.filter(at => at >= HOTBAR) : open;
    let at = freeSlot(inv, items, bag);
    if (at < 0) at = freeSlot(inv, items, open);
    if (at < 0) return n;
    const k = Math.min(size, n);
    inv.items.push({ name, count: k, at, fresh: true });
    n -= k;
  }
  return 0;
}

/** is there room for one more? */
export function hasRoom(inv, items, name) {
  const size = stackSize(items.byName.get(name));
  return inv.items.some(s => joins(s, name) && s.count < size) || freeSlot(inv, items) >= 0;
}

/** takes n of it away if there are that many, from slot `first` before any other; false otherwise */
export function take(inv, name, n = 1, first = -1) {
  if (count(inv, name) < n) return false;
  const list = inv.items.filter(s => s.name === name && !wornPlace(s.at));
  list.sort((a, b) => (b.at === first) - (a.at === first) || a.at - b.at);
  for (const s of list) {
    const k = Math.min(s.count, n);
    s.count -= k;
    n -= k;
    if (!s.count) remove(inv, s);
  }
  return true;
}

/** what is in the bag that is worn there, as the bag keeps it when it is taken off */
function contents(inv, place) {
  const [first, size] = RANGES[place];
  return inv.items.filter(s => s.at >= first && s.at < first + size);
}

/** takes a stack (or n of it) out of the inventory. A worn bag takes along what is in it */
export function pull(inv, at, n = 0) {
  const s = stackAt(inv, at);
  if (!s) return null;
  if (n > 0 && n < s.count) {
    s.count -= n;
    return { name: s.name, count: n };
  }
  const place = wornPlace(at), out = { name: s.name, count: s.count };
  if (isFull(s)) out.inside = s.inside;
  if (RANGES[place]) {
    const list = contents(inv, place);
    if (list.length) out.inside = list.map(q => ({ name: q.name, count: q.count, at: q.at - RANGES[place][0] }));
    for (const q of list) remove(inv, q);
  }
  remove(inv, s);
  return out;
}

/** why this cannot be worn there, or null */
function wearing(items, name, place) {
  return items.byName.get(name)?.wear === place ? null : 'That does not go there';
}

/**
 * Puts a loose stack on. What was worn comes back as `out` (without a slot); what was in the old bag moves into the new one,
 * and what has no room there into the pockets. `keep` = a slot that has to stay free (the old thing goes there).
 */
export function putOn(inv, items, stack, place, keep = -1) {
  const why = wearing(items, stack.name, place);
  if (why) return { why };
  const old = stackAt(inv, WORN[place]), range = RANGES[place];
  let loose = [];
  if (range) {
    const [first] = range, room = Math.min(range[1], items.byName.get(stack.name).room || 0), here = contents(inv, place);
    loose = [...(stack.inside || []).map(q => ({ name: q.name, count: q.count, at: first + q.at })), ...here];
    const pockets = Array.from({ length: RANGES.pockets[1] }, (_, i) => RANGES.pockets[0] + i)
      .filter(at => at !== keep && !stackAt(inv, at));
    const inBag = Array.from({ length: room }, (_, i) => first + i), taken = new Set(), spots = [];
    for (const q of loose) {
      const at = [q.at, ...inBag, ...pockets].find(a => (inBag.includes(a) || pockets.includes(a)) && !taken.has(a));
      if (at === undefined) return { why: 'No room for what is in it' };
      taken.add(at);
      spots.push(at);
    }
    for (const q of here) remove(inv, q);
    loose = loose.map((q, i) => ({ name: q.name, count: q.count, at: spots[i], fresh: q.fresh }));
  }
  if (old) remove(inv, old);
  inv.items.push({ name: stack.name, count: 1, at: WORN[place] }, ...loose);
  return { out: old ? { name: old.name, count: 1 } : null };
}

/** a thing goes from one slot to another: onto the same things, into a free slot, or both change places. Returns why not, or null */
export function move(inv, items, from, to, n = 0) {
  const s = stackAt(inv, from), target = wornPlace(to);
  if (!s || from === to) return null;
  const source = wornPlace(from), there = stackAt(inv, to);
  if (target) {
    if (source) return 'That does not go there';
    const why = wearing(items, s.name, target);
    if (why) return why;
    const index = inv.items.indexOf(s);
    inv.items.splice(index, 1);
    const q = putOn(inv, items, s, target, from);
    if (q.why) {
      inv.items.splice(index, 0, s);
      return q.why;
    }
    if (q.out) inv.items.push({ ...q.out, at: from });
    return null;
  }
  if (!openSlots(inv, items).includes(to)) return 'That does not go there';
  if (isFull(s)) return 'It is full. Wear it to take it along';
  if (RANGES[source] && contents(inv, source).length) return 'Empty it first, or drop it with everything in it';
  // the slots a bag adds are gone with it
  if (RANGES[source] && to >= RANGES[source][0] && to < RANGES[source][0] + RANGES[source][1]) return 'That does not go there';
  const k = n > 0 ? Math.min(n, s.count) : s.count;
  if (there && !source && there.name === s.name && stackSize(items.byName.get(s.name)) > 1) {
    const add = Math.min(k, stackSize(items.byName.get(s.name)) - there.count);
    if (!add) return null;
    there.count += add;
    s.count -= add;
    if (!s.count) remove(inv, s);
    return null;
  }
  if (there) {
    if (source) return items.byName.get(there.name)?.wear === source ? move(inv, items, to, from) : 'There is something already';
    if (k < s.count) return 'There is something already';
    there.at = from;
    s.at = to;
  } else if (k < s.count) {
    s.count -= k;
    inv.items.push({ name: s.name, count: k, at: to });
  } else {
    s.at = to;
  }
  s.fresh = false;
  return null;
}
