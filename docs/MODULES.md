# Writing a module

A module is one folder in `game/` that owns a feature on both sides. This page builds a small one, **wetness**
(blocks and players get wet in water and dry over time), to show every piece. Read ARCHITECTURE.md §3 first.
(It is an exercise: the game's own player wetness is the `wet` component of `game/weather`. If you build this one, give yours other names.)

## 1. Declare it: `game/wet/module.js`

Loaded by the server and every client, so it may not import code that needs the DOM or three.js.

```js
export default {
  name: 'wet',                          // = folder name
  requires: ['core', 'player'],         // loaded first; refused with a clear error if missing
  sides: ['server', 'client'],          // which of server.js / client.js exist
  cellStates: {
    wet: { type: 'u8' },                // sparse per-cell value, replicated (0 = dry)
  },
  components: {
    // replicated to every client near the entity; 'owner' would send it only to the owning player
    soaked: { sync: 'all', persist: true, fields: { seconds: 'f32' } },
  },
  messages: {
    splash: { dir: 's2c', fields: { x: 'f32', y: 'f32', z: 'f32' } },   // a one-off event
  },
  resources: [],                        // extra shared/resources/*.json files it reads
};
```

Field types: `bool u8 u16 u32 i8 i16 i32 f32 f64 str`, typed arrays `u8[] … f64[]`, nested structs `{…}`,
`{ $list: T }`, `{ $opt: T }` (see `shared/net/codec.js`). Field names may not start with `$`.

## 2. Simulate it: `game/wet/server.js`

```js
const wet = {
  name: 'wet', order: 42,
  deps: ['world', 'cellStates', 'ecs', 'events', 'sessions', 'system:chemistry', 'system:scheduler'],
  create({ world, cellStates, ecs, events, sessions, 'system:chemistry': chemistry, 'system:scheduler': scheduler }) {
    const layer = cellStates.layer('wet'), c = ecs.c;
    events.on('block', (x, y, z, id, st, liq) => { if (liq) layer.set(x, y, z, 1); });
    layer.onChange((x, y, z, v, old) => { if (v && !old) { scheduler.schedule('dry', x, y, z, 30); chemistry.emit('wet', x, y, z); } });
    scheduler.on('dry', (x, y, z) => { if (!world.liquid(x, y, z)) layer.set(x, y, z, 0); });
    return {
      update(dt) {
        for (const [e, s] of ecs.query('soaked')) if ((s.seconds -= dt) <= 0) c.soaked.delete(e);
      },
    };
  },
};
export default { systems: [wet] };
```

Rules of thumb:
- **Write state into components and layers; never send your own sync message for state.** Replication finds what
  changed (it compares every replicated component with the previous tick) and sends it to the clients in range,
  including snapshots for late joiners. Removing a component (`c.soaked.delete(e)`) is replicated too.
- Handle client requests with `sessions.on('name', (session, msg) => …)`. Never trust `msg`: check reach and
  inventory through `validator`. Item actions: `actions.register('name', (session, msg, item) => …)`.
- Commands: `commands.register('dry', { usage, help, op: true, run(session, args) { return 'text'; } })`.
- Talk to other modules through `'system:<name>'` deps, services and events, never by importing their files.
- Delays: `scheduler.schedule(kind, x, y, z, seconds, data)`; slow random changes: `randomTick.onBlock(id, fn)`.
- Spawning things: add a prefab to `entities.json` and call `entities.spawn('name', pos, { vel, components })`.

## 3. Show it: `game/wet/client.js`

```js
const wetView = {
  name: 'wetView', order: 45, deps: ['cellStates', 'ecs', 'renderer', 'net', 'ui'],
  create({ cellStates, ecs, renderer, net, ui }) {
    cellStates.layer('wet').onChange((x, y, z, v) => { /* add or remove a darker overlay at the cell */ });
    ecs.onAdd('soaked', e => { /* drip particles on that entity (its model / rpos) */ });
    net.on('splash', m => { /* one-off effect */ });
    return { update(dt) { /* animate */ } };
  },
};
export default { systems: [wetView] };
```

Client rules: replicated components appear in the client ECS with the same names (plus `net.id` = server id and
`rpos` = smoothed position for prefab entities); the local player's own entity receives its `owner` components.
Talk to the HUD only through `ui.set(key, value)` / `ui.say(text)`. Local, view-only console commands:
`console.register(...)`. A client module may provide services: `export default { services: { name: k => value }, systems }`.

## 4. Turn it on

Add `'wet'` to `game/modules.js`. That is all: the server installs its systems, every client installs its own, the
protocol includes its messages, components and layer, and the fingerprint changes so old clients are refused.

## 5. Test it

`tools/tests/load.mjs` gives `testServer()` (a real server whose errors fail the test) and `fakeClient(server)`;
`tools/tests/multiplayer.test.mjs` shows clients built from the real client mirrors. A module is done when it works
with two clients and a late joiner, not just one: add a case there. Run `tools/check.sh`.
