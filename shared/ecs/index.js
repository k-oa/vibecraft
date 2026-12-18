// ECS + events + a tiny dependency-injection container. Used by both the client and the server.
//
// Entities are numbers. Components live in Maps: ecs.c.<name> is a Map<entity, data>, created on first use
// (ecs.c.transform.set(e, {...})). Voxel cells are not entities: per-cell state (burning, charged...) lives in
// Maps keyed by cellKey(x,y,z) inside the system that owns it.
//
// Systems are plain objects { name, order, update(dt) }. A system *definition* says what it needs and how to make it:
//   export default { name: 'fire', order: 40, deps: ['world', 'events'], create: ({ world, events }) => ({ update(dt) {...} }) }
// installSystems() resolves deps from the Container, so systems never import each other and are easy to test or swap.

export class Ecs {
  constructor(firstEntity = 1) {
    this.next = firstEntity;
    this.stores = new Map();
    const self = this;
    this.c = new Proxy({}, { get: (_, k) => self.store(k) });
  }
  spawn() { return this.next++; }
  store(name) { let m = this.stores.get(name); if (!m) { m = new Map(); this.stores.set(name, m); } return m; }
  destroy(e) { for (const m of this.stores.values()) m.delete(e); }
}

export class EventBus {
  constructor() { this.h = new Map(); }
  on(ev, fn) { let a = this.h.get(ev); if (!a) { a = []; this.h.set(ev, a); } a.push(fn); return () => this.off(ev, fn); }
  off(ev, fn) { const a = this.h.get(ev); if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  emit(ev, ...args) { const a = this.h.get(ev); if (a) for (let i = 0; i < a.length; i++) a[i](...args); }
}

export class Scheduler {
  constructor() { this.systems = []; this.timing = new Map(); this.profile = false; }
  add(sys) { this.systems.push(sys); this.systems.sort((a, b) => a.order - b.order); return sys; }
  get(name) { return this.systems.find(s => s.name === name); }
  update(dt) {
    const list = this.systems;
    if (!this.profile) { for (let i = 0; i < list.length; i++) list[i].update && list[i].update(dt); return; }
    for (let i = 0; i < list.length; i++) {
      const s = list[i]; if (!s.update) continue;
      const t0 = performance.now(); s.update(dt); const ms = performance.now() - t0;
      this.timing.set(s.name, (this.timing.get(s.name) || 0) * .95 + ms * .05);
    }
  }
}

/** Service container. register(name, factory) — factory receives the container and is called once, on first get(). */
export class Container {
  constructor() { this.factories = new Map(); this.instances = new Map(); this.resolving = new Set(); }
  register(name, factory) { this.factories.set(name, factory); return this; }
  value(name, v) { this.instances.set(name, v); return this; }
  has(name) { return this.instances.has(name) || this.factories.has(name); }
  get(name) {
    if (this.instances.has(name)) return this.instances.get(name);
    const f = this.factories.get(name);
    if (!f) throw new Error('Container: no service "' + name + '"');
    if (this.resolving.has(name)) throw new Error('Container: circular dependency on "' + name + '"');
    this.resolving.add(name);
    try { const v = f(this); this.instances.set(name, v); return v; } finally { this.resolving.delete(name); }
  }
  /** object with the requested services as properties */
  pick(names) { const o = {}; for (const n of names) o[n] = this.get(n); return o; }
}

/** Create every system from its definition and add it to the scheduler. Each system is also registered as a service
 * named 'system:<name>' so others can find it without importing it. */
export function installSystems(container, scheduler, defs) {
  for (const def of defs) {
    const sys = def.create(container.pick(def.deps || []), container);
    sys.name = def.name; sys.order = def.order;
    scheduler.add(sys);
    container.value('system:' + def.name, sys);
  }
}
