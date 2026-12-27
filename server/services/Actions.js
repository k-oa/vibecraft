// Item actions. An item in items.json with "action": "x" calls the handler registered under "x" when the client uses it
// (message 'action'). Modules register handlers in their server systems:
//   actions.register('ignite', (session, msg, item) => { ... })
// msg: {item, hit?, liquidHit?, power?, dir?, target?} (see vanilla/player/module.js). Never trust msg: check reach and
// inventory (validator) before changing the world.
export class Actions {
  constructor() { this.map = new Map(); }
  register(name, fn) { if (this.map.has(name)) throw new Error('Two item actions named ' + name); this.map.set(name, fn); }
  get(name) { return this.map.get(name); }
}
