# VibeCraft architecture

This JavaScript prototype tests design choices for the Rust rewrite. The [engine reference](docs/ENGINE.md) covers the existing implementation in detail.

## 1. Keep four boundaries

`client/` presents the world. `server/` simulates it. `shared/` defines common protocols, registries and algorithms. `vanilla/` groups gameplay by feature. A change to mermaids belongs in one folder. The syntax check rejects static imports from shared into other layers and direct imports between client and server.

## 2. Load vanilla through the module API

[The catalog](vanilla/modules.js) supplies sources to [the resolver](shared/modules.js). Each source declares dependencies, definitions and any side-specific systems. The resolver can load an independent [copper pack](tools/tests/fixtures/copper/module.js) without a special case. [DevTest](games/devtest/index.js) boots the same engine protocol without registering vanilla gameplay systems. Existing base tables and some presentation code still live in the engine.

## 3. Use one simulation

A local worker and a dedicated host both run [ServerApp](server/ServerApp.js). They use the same packet codecs and fixed tick. The server resolves world edits and damage. Movement still uses client-reported positions with server validation. Full server-side input replay remains future work.

## 4. Let properties drive interactions

Systems read material properties and components. A splash changes wetness. A held light checks its own `extinguishAt` threshold. Rain can therefore suppress the same light without importing mermaid code.

## 5. Separate definitions and state

Registries hold shared material and block definitions. Each instance stores changing state separately. Soaking one log leaves every other log dry. Inventory stacks still share a name and count.

## 6. Choose storage by density

Chunks store ordinary voxels compactly. Sparse layers track exceptional states. Entities use ECS components. The chemistry effect `soak` addresses both blocks and entities. Only wet blocks consume moisture entries.

## 7. Resolve actions before publishing results

[Damage rules](vanilla/harm/resolution.js) run in source, target and mitigation phases. Priority and stable rule ID break ties. The receiver commits the result before `damageApplied` fires, so damage-based reactions can use the amount accepted by the receiver.

## 8. Separate support from attachment

[Frame transforms](shared/physics/frames.js) carry a player's feet with the deck. When contact ends, movement inherits the deck velocity at the foot point, including rotation. A stuck arrow uses an attachment instead. This prototype covers player movement, not arbitrary passengers.

## 9. Protect compatibility and state

Give blocks stable names. The registry assigns free numeric IDs, and each unloaded column keeps a [name palette](server/world/palette.js). A missing name stops restoration before the stored edits are discarded. Server-only behavior can opt out of client matching if it declares no shared data. [Column snapshots](server/world/entitySnapshot.js) identify components by name, owner and layout. Unknown entity records and cell layers stay dormant across column reloads. Storage is in memory. General disk migrations and missing-block placeholders remain open.

## 10. Test independent combinations

[Tick order](shared/ecs/schedule.js) uses numeric phases and explicit ordering edges. The catalog test compares the live server schedule and welcome packet across seven input orders. Optional dependencies participate only when installed.

Run `node tools/test.mjs catalog architecture movement harm` on Node 24. The architecture scenario uses a local peer and two WebSocket guests, including a late joiner. It checks copper with and without electricity, wet wood, ignition and column reload. Run `node tools/test.mjs --all --jobs 3` for the full suite.

See [module authoring](docs/MODULES.md), [chemistry](docs/CHEMISTRY.md), [rules](docs/RULES.md) and [animation](docs/ANIMATION.md).
