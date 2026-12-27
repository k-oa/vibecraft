import { tickOrder } from './schedule.js';

// ECS + events + a tiny dependency-injection container. Used by both the client and the server.
//
// Entities are numbers. Components live in stores: ecs.c.<name> is a Map<entity, data> created on first use
// (ecs.c.pos.set(e, {...})). Stores report additions and removals, so systems can react without polling:
//   ecs.onAdd('apple', (e, data) => ...)   ecs.onRemove('apple', (e, data) => ...)
//   for (const [e, pos, vel] of ecs.query('pos', 'vel')) ...      entities that have every listed component
// Voxel cells are not entities: per-cell state (burning, charged...) lives in cell-state layers (see
// server/world/CellStates.js), keyed by cellKey(x,y,z).
//
// Systems are plain objects { name, order, update(dt) }. A system *definition* says what it needs and how to make it:
//   export default { name: 'fire', order: 40, deps: ['world', 'events'], create: ({ world, events }) => ({ update(dt) {...} }) }
// installSystems() resolves deps from the Container, so systems never import each other and are easy to test or swap.

/** Map with add/remove notifications (only fired when a key appears or disappears, not on overwrite). */
export class ComponentStore extends Map {
  constructor(name) { super(); this.name = name; this.added = []; this.removed = []; }
  set(e, v) {
    const had = super.has(e); super.set(e, v);
    if (!had) for (let i = 0; i < this.added.length; i++) this.added[i](e, v);
    return this;
  }
  delete(e) {
    if (!super.has(e)) return false;
    const v = super.get(e); super.delete(e);
    for (let i = 0; i < this.removed.length; i++) this.removed[i](e, v);
    return true;
  }
}

export class Ecs {
  constructor(firstEntity = 1) {
    this.next = firstEntity;
    this.stores = new Map();
    this.alive = new Set();
    const self = this;
    this.c = new Proxy({}, { get: (_, k) => self.store(k) });
  }
  spawn() { const e = this.next++; this.alive.add(e); return e; }
  /** make sure an id from elsewhere (the server) is a live entity here */
  adopt(e) { this.alive.add(e); if (e >= this.next) this.next = e + 1; return e; }
  store(name) { let m = this.stores.get(name); if (!m) { m = new ComponentStore(name); this.stores.set(name, m); } return m; }
  has(e, name) { const m = this.stores.get(name); return !!m && m.has(e); }
  get(e, name) { const m = this.stores.get(name); return m ? m.get(e) : undefined; }
  destroy(e) { if (!this.alive.delete(e)) return; for (const m of this.stores.values()) m.delete(e); }
  onAdd(name, fn) { this.store(name).added.push(fn); }
  onRemove(name, fn) { this.store(name).removed.push(fn); }
  /** iterate [entity, ...components] for entities that have all the named components (smallest store drives) */
  *query(...names) {
    const stores = names.map(n => this.store(n));
    let drive = stores[0]; for (const s of stores) if (s.size < drive.size) drive = s;
    outer: for (const e of drive.keys()) {
      const row = new Array(names.length + 1); row[0] = e;
      for (let i = 0; i < stores.length; i++) { const v = stores[i].get(e); if (v === undefined) continue outer; row[i + 1] = v; }
      yield row;
    }
  }
}

export class EventBus {
  constructor() { this.h = new Map(); }
  on(ev, fn) { let a = this.h.get(ev); if (!a) { a = []; this.h.set(ev, a); } a.push(fn); return () => this.off(ev, fn); }
  off(ev, fn) { const a = this.h.get(ev); if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  emit(ev, ...args) { const a = this.h.get(ev); if (a) for (let i = 0; i < a.length; i++) a[i](...args); }
}

/**
 * Runs systems by `order`. A system that throws is reported through onError and the others keep running, so one
 * broken feature cannot stop the server tick (tests set onError to rethrow).
 */
export class Scheduler {
  constructor({ onError } = {}) {
    this.systems = []; this.timing = new Map(); this.profile = false; this.peak = null;   // peak: [name, ms] of the slowest system of this frame (while profiling)
    this.onError = onError || ((sys, err) => console.error('system ' + sys.name + ':', err));
  }
  add(sys) { this.systems.push(sys); this.systems.sort((a, b) => a.order - b.order); return sys; }
  get(name) { return this.systems.find(s => s.name === name); }
  update(dt) {
    const list = this.systems, prof = this.profile; if (prof) this.peak = ['', 0];
    for (let i = 0; i < list.length; i++) {
      const s = list[i]; if (!s.update) continue;
      const t0 = prof ? performance.now() : 0;
      try { s.update(dt); } catch (err) { this.onError(s, err); }
      if (prof) { const ms = performance.now() - t0; this.timing.set(s.name, (this.timing.get(s.name) || 0) * .95 + ms * .05); if (ms > this.peak[1]) this.peak = [s.name, ms]; }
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

/**
 * Create every system from its definition and add it to the scheduler. Each system is also registered as a service
 * named 'system:<name>' so others can find it without importing it. Definitions are sorted so that a system that
 * depends on 'system:<x>' is created after x (install order no longer has to be maintained by hand).
 */
export function installSystems(container, scheduler, defs) {
  const byName = new Map(), done = new Set(), out = [];
  for (const def of defs) {
    if (byName.has(def.name) || container.has('system:' + def.name)) throw new Error('Two systems named ' + def.name);
    byName.set(def.name, def);
  }
  const visit = (d, stack) => {
    if (done.has(d.name)) return;
    if (stack.includes(d.name)) throw new Error('System dependency cycle: ' + [...stack, d.name].join(' -> '));
    for (const dep of d.deps || []) if (dep.startsWith('system:')) {
      const n = dep.slice(7), dd = byName.get(n);
      if (!dd) { if (!container.has(dep)) throw new Error(`System ${d.name} needs system ${n}, which is not installed (missing module?)`); continue; }
      visit(dd, [...stack, d.name]);
    }
    done.add(d.name); out.push(d);
  };
  for (const d of defs) visit(d, []);
  const order = tickOrder(out);
  for (const def of out) {
    let sys;
    try { sys = def.create(container.pick(def.deps || []), container); } catch (e) { e.message = `creating system ${def.name}: ${e.message}`; throw e; }
    sys.name = def.name; sys.order = def.order ?? 50; sys.module = def.module;
    container.value('system:' + def.name, sys);
  }
  for (const name of order) scheduler.add(container.get('system:' + name));
}
