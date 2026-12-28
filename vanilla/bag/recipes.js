// Recipes (shared/resources/recipes.json) as both sides use them. A part is a thing by its name, or a kind of things (#planks = any planks).
import { count, take } from '../player/inventory.js';

const matches = (rule, name) => rule.startsWith('_') ? name.endsWith(rule) : name === rule;

/** [{ id, name, n, parts: [{ names, n, label }], quiet }]; quiet = one of many alike, shown only to whoever has something for it */
export function readRecipes(json, items) {
  const names = [...items.byName.keys()], kinds = {}, list = [];
  for (const [kind, { label, of }] of Object.entries(json.kinds)) {
    kinds[kind] = { label, names: names.filter(name => of.some(rule => matches(rule, name))) };
  }
  const part = ([key, n]) => {
    if (key[0] === '#') {
      if (!kinds[key.slice(1)]) throw new Error('No kind of things called ' + key);
      return { ...kinds[key.slice(1)], n };
    }
    return { names: [items.get(items.id(key)).name], label: items.byName.get(key).label, n };
  };
  const push = (name, n, from, quiet) => {
    items.id(name);
    list.push({ id: list.length, name, n, parts: Object.entries(from).map(part), quiet });
  };
  for (const r of json.recipes) push(r.make, r.n || 1, r.from, false);
  // every wood has its planks, and all planks their slabs and stairs
  for (const f of json.families) {
    for (const name of names) {
      if (!name.endsWith(f.from)) continue;
      const make = f.names?.[name] || name.slice(0, -f.from.length) + f.make;
      if (items.byName.has(make)) push(make, f.n, { [name]: f.each || 1 }, true);
    }
  }
  return list;
}

export const have = (inv, part) => part.names.reduce((sum, name) => sum + count(inv, name), 0);

/** how many times it can be made from what one carries */
export const times = (inv, recipe) => Math.min(...recipe.parts.map(p => Math.floor(have(inv, p) / p.n)));

/** takes the parts away for `k` times; of a kind, what one has most of goes first */
export function spend(inv, recipe, k) {
  for (const p of recipe.parts) {
    let n = p.n * k;
    const names = [...p.names].sort((a, b) => count(inv, b) - count(inv, a));
    for (const name of names) {
      const m = Math.min(n, count(inv, name));
      if (m > 0) take(inv, name, m);
      n -= m;
    }
  }
}
