# Writing a module

A module is one folder in `game/` that owns a feature on both sides. This page builds a small one, **mud**
(cells next to water get muddy, and whoever walks there gets dirty for a while), to show every piece. Read ARCHITECTURE.md §3 first.
(It is an exercise: this module does not exist. For elements that act on materials read docs/CHEMISTRY.md too.)

## 1. Declare it: `game/mud/module.js`

Loaded by the server and every client, so it may not import code that needs the DOM or three.js.

```js
export default {
  name: 'mud',                          // = folder name
  requires: ['core', 'player'],         // loaded first; refused with a clear error if missing
  sides: ['server', 'client'],          // which of server.js / client.js exist
  cellStates: {
    mud: { type: 'u8' },                // sparse per-cell value, replicated (0 = clean)
  },
  components: {
    // replicated to every client near the entity; 'owner' would send it only to the owning player
    dirty: { sync: 'all', persist: true, fields: { seconds: 'f32' } },
  },
  messages: {
    splat: { dir: 's2c', fields: { x: 'f32', y: 'f32', z: 'f32' } },   // a one-off event
  },
  resources: [],                        // extra shared/resources/*.json files it reads
};
```

Field types: `bool u8 u16 u32 i8 i16 i32 f32 f64 str`, typed arrays `u8[] … f64[]`, nested structs `{…}`,
`{ $list: T }`, `{ $opt: T }` (see `shared/net/codec.js`). Field names may not start with `$`.

## 2. Simulate it: `game/mud/server.js`

```js
const mud = {
  name: 'mud', order: 42,
  deps: ['world', 'cellStates', 'ecs', 'events', 'sessions', 'system:chemistry', 'system:scheduler'],
  create({ world, cellStates, ecs, events, sessions, 'system:chemistry': chemistry, 'system:scheduler': scheduler }) {
    const layer = cellStates.layer('mud'), c = ecs.c;
    events.on('block', (x, y, z, id, st, liq) => { if (liq) layer.set(x, y, z, 1); });
    layer.onChange((x, y, z, v, old) => { if (v && !old) { scheduler.schedule('dry', x, y, z, 30); chemistry.emit('mud', x, y, z); } });
    scheduler.on('dry', (x, y, z) => { if (!world.liquid(x, y, z)) layer.set(x, y, z, 0); });
    return {
      update(dt) {
        for (const [e, s] of ecs.query('dirty')) if ((s.seconds -= dt) <= 0) c.dirty.delete(e);
      },
    };
  },
};
export default { systems: [mud] };
```

Rules of thumb:
- **Write state into components and layers; never send your own sync message for state.** Replication finds what
  changed (it compares every replicated component with the previous tick) and sends it to the clients in range,
  including snapshots for late joiners. Removing a component (`c.dirty.delete(e)`) is replicated too.
- Handle client requests with `sessions.on('name', (session, msg) => …)`. Never trust `msg`: check reach and
  inventory through `validator`. Item actions: `actions.register('name', (session, msg, item) => …)`.
- Commands: `commands.register('dry', { usage, help, op: true, run(session, args) { return 'text'; } })`.
- What is hurt, thrown, tapped, or seen and heard: `docs/RULES.md` has a system and a table for each. Do not decide it in the module.
- Talk to other modules through `'system:<name>'` deps, services and events, never by importing their files.
- Delays: `scheduler.schedule(kind, x, y, z, seconds, data)`; slow random changes: `randomTick.onBlock(id, fn)`.
- Spawning things: add a prefab to `entities.json` and call `entities.spawn('name', pos, { vel, components })`.

## 3. Show it: `game/mud/client.js`

```js
const mudView = {
  name: 'mudView', order: 45, deps: ['cellStates', 'ecs', 'renderer', 'net', 'ui'],
  create({ cellStates, ecs, renderer, net, ui }) {
    cellStates.layer('mud').onChange((x, y, z, v) => { /* add or remove a darker overlay at the cell */ });
    ecs.onAdd('dirty', e => { /* drip particles on that entity (its model / rpos) */ });
    net.on('splat', m => { /* one-off effect */ });
    return { update(dt) { /* animate */ } };
  },
};
export default { systems: [mudView] };
```

Client rules: replicated components appear in the client ECS with the same names (plus `net.id` = server id and
`rpos` = smoothed position for prefab entities); the local player's own entity receives its `owner` components.
Talk to the HUD only through `ui.set(key, value)` / `ui.say(text)`. Local, view-only console commands:
`console.register(...)`. A client module may provide services: `export default { services: { name: k => value }, systems }`.

## 4. Turn it on

Add `'mud'` to `game/modules.js`. That is all: the server installs its systems, every client installs its own, the
protocol includes its messages, components and layer, and the fingerprint changes so old clients are refused.

## 5. Test it

`tools/tests/kit.mjs` gives `check('mud')` (`ok`, `end`) and `await arena()`: a real server whose errors fail the test, a fake client, and an empty stone floor to build on;
`tools/tests/multiplayer.test.mjs` shows clients built from the real client mirrors. A module is done when it works
with two clients and a late joiner, not just one: add a case there. Run `node tools/test.mjs`.
