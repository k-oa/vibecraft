// Inventory component helpers (shared by the server and the client HUD). inventory = {items: [{name, count}], bucket}.
export const count = (inv, name) => { const s = inv && inv.items.find(i => i.name === name); return s ? s.count : 0; };
export function add(inv, name, n = 1) {
  let s = inv.items.find(i => i.name === name);
  if (!s) inv.items.push(s = { name, count: 0 });
  s.count = Math.max(0, Math.min(65535, s.count + n));
  if (!s.count) inv.items.splice(inv.items.indexOf(s), 1);
  return s.count;
}
/** remove n if there are that many; false otherwise */
export function take(inv, name, n = 1) { if (count(inv, name) < n) return false; add(inv, name, -n); return true; }
