# Extending VibeCraft

A built-in module owns a feature from its declarations to its server rules and client presentation.
The loader reads a source tree. There is no external package installer or automatic mod download.

## Load a source pack outside vanilla

The application supplies a catalog. In `vanilla/modules.js`, pass sources to `loadModules`
on both sides, or change its default extension list for a particular distribution.
A source imports a manifest first. The loader imports only the requested implementation.
A data-only pack needs no client or server file.

The following code runs from a module at the repository root.

```js
import { moduleSource } from './shared/modules.js';
import { loadModules, MODULES } from './vanilla/modules.js';
import { loadGameResources } from './shared/resources/index.js';

const demo = moduleSource('demo', new URL('./tools/tests/fixtures/copper/', import.meta.url));
const game = await loadModules(null, MODULES, [demo]);
const resources = await loadGameResources(game);
```

The [example pack](../tools/tests/fixtures/copper/module.js) contributes a material and a
block through `definitions`. Each addition uses the module name as a namespace. Omit the numeric block ID for new content. The loader reserves explicit IDs first,
then assigns remaining names in sorted order above the base table. The current byte format
leaves 12 automatic slots (244 through 255). The yellow module uses seven, leaving five for other packs. Existing explicit IDs still work. Use
`registry.id('demo:copper_block')` at runtime. Never store that number as the block's identity. For Android,
include any external pack in the assets copied by `build.sh`. Test fixtures are excluded by default.

Use `node tools/test.mjs architecture` to run the independent copper scenario on Node 24.
The test opens an ephemeral WebSocket listener on the loopback interface.

## Choose the smallest extension

| Goal | Start with |
| --- | --- |
| A different sword that shares the moveset | Register an item with `kind: 'sword'` and its own material |
| A material interaction | Add a property and a reaction using an existing effect |
| A new source of help when air runs out | Register a rescue provider on the survival service |
| A new persistent visual state during play | Declare a replicated component or cell layer |
| A one-shot visual response | Use the effects service |
| An independent simulation | Declare a module with a server system |

Use an identity check for a specific authored object. Use a capability, item kind, material or
relationship when unrelated content should be able to participate.

## Walkthrough: add a server rule

This example adds an operator command that counts active players. It needs the existing
command and session services. It has no custom packet, client system or save data.

Create a folder named `attendance` under `vanilla/`. Put this declaration in its `module.js`.

```js
export default {
  name: 'attendance',
  requires: ['core'],
  sides: ['server'],
  simulationVersion: 1,
};
```

Add a sibling `server.js` with a named system.

```js
const attendance = {
  name: 'attendance',
  order: 5,
  deps: ['commands', 'sessions'],
  create({ commands, sessions }) {
    commands.register('attendance', {
      usage: '/attendance',
      help: 'show connected player count',
      op: true,
      run() {
        return String(sessions.size);
      },
    });
    return {};
  },
};

export default { systems: [attendance] };
```

Add `'attendance'` once to `MODULES` in `vanilla/modules.js`. Start a host and connect a guest.
Check that the command reports two players, then one after the guest leaves.
Remove the example folder and its list entry together when finished.

## Dependencies and ownership

- `requires` lists mandatory module names. Missing names, cycles and duplicate entries fail loading.
- `optional` lists modules that should load first when installed. Cycles are errors.
- `serverOnly: true` marks a behavior-only server pack. It can use existing services and
  messages. It cannot declare client code, components, packets, layers, shared tables or new
  definitions. Omitting a server pack on the client requires separate catalogs. This flag
  does not distribute code or data.
- `deps` lists services needed by the factory. Request another system as `system:name`.
- `order` defines a numeric phase. Use `before` and `after` arrays of system names for tick
  constraints or `afterIfPresent` for optional peers. Missing required systems, cycles and
  conflicts with numeric phases fail at startup. Factory dependencies remain separate.
- Unconstrained ties retain canonical installation order. Vanilla pins the built-in catalog.
  Independent sources default to name order. Reordering input lists cannot reorder ticks.
- `sides` selects entry points. A shared declaration must load without browser globals.
- `resources` lists extra JSON files by base name. Include new shared data in `sharedTables`
  if the client and server must interpret it identically.
- For optional interactions, publish a status or register a handler. Avoid requiring a species
  just because it can receive a status. A successful manifest load still needs a runtime test.

## Ownership across the connection

Use components for state attached to a network entity. Use a cell layer for sparse state at a
world position. Use messages for requests and transient information. A late joiner needs to
see lasting state even if it missed the event that originally caused it.

```js
components: {
  toolCharge: { sync: 'owner', fields: { amount: 'u16' } },
  lantern: { sync: 'all', fields: { lit: 'bool' } },
},
cellStates: {
  residue: { type: 'u8' },
},
```

The schema supports scalar types, arrays, nested structures, optional fields and lists.
See [the codec](../shared/net/codec.js) for exact encodings. Names within a registry must be unique.
Use a distinctive prefix for new declarations. The engine does not merge rival definitions.

## Compatibility at startup

The [schema](../shared/net/Schema.js) assigns protocol IDs by sorted name. The
[content check](../shared/net/compatibility.js) combines the protocol fingerprint with the game
version, shared module names, their simulation versions and selected shared tables. Both startup paths
bind this value before connecting. LAN discovery and the server handshake use the bound value.

Module list order alone does not change this value. Keep the ordering of entries inside shared
tables stable because registration order can affect numeric IDs. Documentation keys named
`_doc` are skipped. Server options such as the listening port are local.

Bump `simulationVersion` when a module changes shared behavior without changing a declaration
or a checked table. The default is 1. The check cannot infer changes in arbitrary JavaScript.
It checks compatibility, not authorship.

## Verify the integration

1. Run `node tools/test.mjs contracts codec` for loading and schema checks.
2. Add a scenario under `tools/tests/` with a name ending in `.test.mjs`.
3. Exercise two clients, a late join and a disconnect during an active action.
4. Remove an unrelated optional module and verify the same behavior with the remaining dependencies.
5. Run `node tools/test.mjs --all` and inspect any intermittent failures.
