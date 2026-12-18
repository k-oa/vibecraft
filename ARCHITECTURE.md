# VibeCraft architecture

## 1. The big picture

```
            client/  (browser main thread + mesher/occlusion workers)          server/  (Web Worker today, Node later)
 touch ──► input ──► components ──► systems ──► render                ┌──────────────────────────────────────────┐
                          │  predicted movement                       │ ServerWorld (columns, edits)              │
                          ▼                                           │ systems: chunkLoader, fluids, fire, melt, │
                     net Endpoint  ◄──── protocol messages ────►      │ shock, apples, arrows, net (sync)         │
                          ▲                                           │ actions (break/place/items) ─ Validator   │
                 ClientWorld = generator(seed) + edits                └──────────────────────────────────────────┘
                                         shared/  (used by both, never touches DOM or three.js)
          resources/*.json · registries · ECS + Container · Terrain generator · shapes · physics · placement · protocol
```

- **The server is the authority** for the world and everything simulated in it. The client never changes the world
  itself; it sends requests (`BREAK`, `PLACE`, `ACTION`...) and applies what the server sends back.
- **The client predicts its own player's movement** with the shared movement code and reports it (`PLAYER_STATE`).
  The server will check it later in `server/anticheat/Validator.js` (all checks pass today).
- **Terrain is never sent.** Both sides run the same deterministic generator with the same seed (`WELCOME.seed`); the
  server only sends *edits*: cells that differ from generation (`COLUMN_EDITS` when a column comes into range, `BLOCKS`
  for live changes). This is Project 1's design, and it keeps multiplayer bandwidth tiny.
- Single player today: `client/net/LocalServer.js` starts `server/main.worker.js` in a module Web Worker and talks to
  it through `postMessage`. A dedicated server = run `createServer()` in Node and give each socket a transport.

## 2. Folders

| Path | Role |
|---|---|
| `shared/resources/` | **Data.** `blocks.json`, `liquids.json`, `items.json`, `worldgen.json`, `rules.json` (gameplay numbers), `server.json` |
| `shared/registry/` | `BlockRegistry` (blocks.json → typed arrays for hot loops), `LiquidRegistry`, `ItemRegistry` (blocks + items.json) |
| `shared/ecs/` | `Ecs` (entities + component maps), `EventBus`, `Scheduler`, `Container` (DI), `installSystems` |
| `shared/world/` | `coords` (cell/column keys, packed cells), `shapes` (slab/stairs/layer/fluid boxes, face coverage, room for liquid), `placement` |
| `shared/worldgen/Terrain.js` | Project 1 terrain + temperature, ice, iron ore, tree apples. Deterministic. |
| `shared/physics/` | `VoxelPhysics` (shape-aware overlap, sweep, point test, DDA raycast), `movement` (player physics) |
| `shared/protocol/` | `messages.js` (every message type and its fields), `Transport.js` (transport interface + typed `Endpoint`) |
| `server/ServerApp.js` | Server composition root: services, systems, tick loop, `addClient(transport)` |
| `server/world/` | `Column` (16×256×16, lazily allocated 16³ sections), `ServerWorld` (load/unload, edits, events), spawn |
| `server/systems/` | `chunkLoader`, `randomTick`, `scheduler`, `fluids`, `fire`, `melt`, `shock`, `apples`, `arrows` |
| `server/net/` | `Sessions`, `NetSystem` (per-client sync of edits, fire, shocks, entities, other players) |
| `server/actions/` | Break, place (with `placement.js`), item actions by name (`ignite`, `shock`, `shoot`, `throw`, `pour`, `bucket`), tap-pick |
| `server/anticheat/` | `Validator`: the hook every request passes through (stubs today) |
| `client/main.js` | Client composition root: the only file that knows every module |
| `client/render/terrain/` | `TerrainRenderer` (Project 1 LOD, worker pool, upload budget, culling), `TerrainMaterial` (shader) |
| `client/render/workers/` | `mesher.worker.js` (+ `lib/greedy.js`, `lib/shapeMesher.js`, `lib/liquidMesher.js`, `lib/buffers.js`), `occlusion.worker.js` |
| `client/render/textures/` | `painters.js` (Project 2 procedural tiles), `Atlas` (canvas strip + texture array, icons, block models) |
| `client/render/models/` | Steve rig, item models, `ItemViews` (icons + held models) |
| `client/systems/` | One file per system (see §5) |
| `client/input/`, `client/ui/` | Touch input, HUD, hotbar, debug panel (Project 1 stats + perf menu) |
| `client/debug/` | Console (⌨) and its commands |
| `client/world/` | `ClientWorld` (generator + edits), `EntityMirror` (server entities), `player.js` |
| `platform/android/` | WebView host: serves assets at `https://app.local/`, gyro bridge, RAM stats |

## 3. Patterns used everywhere

**Data-driven.** Blocks, items, textures per face, gameplay numbers and generator settings are JSON. Code reads
flags (`flows`, `liquid`, `conducts`, `melts`, `fire`, `shape`, `render`...), never block names, except the generator.

**ECS.** Entities are numbers; components are `Map`s reached as `ecs.c.<name>`. Systems are `{name, order, update(dt)}`.
Voxel cells are not entities: per-cell state (burning, melting, charged) is a `Map` keyed by `cellKey(x,y,z)` owned by
the system that needs it. Systems talk through components and events, not by importing each other.

**Dependency injection.** Each system file exports a definition:

```js
export default {
  name: 'fire', order: 40, deps: ['world', 'registry', 'events', 'rules'],
  create({ world, registry, events, rules }) { return { ignite, update(dt) { ... } }; },
};
```

The composition root (`client/main.js`, `server/ServerApp.js`) registers services in a `Container` and calls
`installSystems`. A system can use another system's API by depending on `'system:<name>'` (it must be installed
earlier in the list). Nothing else creates services, so any of them can be swapped or mocked in a test.

**Events.** Server: `'block' (x,y,z,id,state)` after every world write, `'columnLoaded'`, `'columnUnloading'`.
Client: `'tool'` (selection changed), `'use'` (swing), `'release'` (shot/throw), `'say'`, `'inventory'`, `'atlas'`.

## 4. World data

- A cell has two layers: a **block** (id + state byte) and a **liquid** (amount + type). Packed in one unsigned 32-bit
  number: `id (12 bits) | state << 12 (8 bits) | liquid << 20 (12 bits)`, liquid = amount (0..240) `| type << 8`.
  Use the helpers in `shared/world/coords.js`, never the raw bits.
  State meaning depends on the shape: slab bit0 = top; stairs bits0-1 = facing of the tall half, bit2 = upside-down;
  layer 1–8 = height in eighths; fluid 1–8 = level.
- **Shapes** (`shared/world/shapes.js`) turn (id, state) into boxes and pre-compute, per face, which part of the cell
  boundary the shape covers. The mesher, physics, raycasts, outline, fire and shock overlays all use them, so a new
  shape only needs a case in `shapeBoxes()`.
- **Liquids are a separate layer**, not blocks (no waterlogged variants). A cell's block leaves some room for liquid
  (`Shapes.liquidFit`: air 240, bottom slab 120, stairs 60, a 2/8 snow layer 180...); the liquid surface height is
  computed from that room. So water sits on top of a snow layer, around stairs, over partial sand, with no air pockets.
  Rays (mining, picking, placing) ignore liquids like air; the bucket uses `VoxelPhysics.raycastLiquid`.
- **Fire lives on faces**: a burning cell has a 6-bit face mask (server `fire.burning`, clients get FIRE x,y,z,mask).
- **Render modes**: `opaque` (greedy-meshed when the shape is a full cube) or `transparent` (separate blended pass,
  double sided, culled only against the same block). Glass = one block entry with `"render": "transparent"`.
- Server storage: 16×256×16 columns of 16³ sections; a uniform section (all air, all stone) is not allocated.
  Columns within `simRadius` of a player are loaded and simulated. Edits of unloaded columns are kept in memory
  (`ServerWorld.saved`); saving to disk would serialize exactly that map.

## 5. Systems and frame order

Server tick (the physics process, 20 Hz, independent of the client's frame rate): chunkLoader 10 → randomTick 20 → scheduler 22 → fluids 30 → fire 40 → melt 45 →
shock 50 → apples 60 → arrows 65 → net 900.

Client frame: climb 19 → movement 20 (predict + send state) → mining 25 → fireView 40 → chargeView 50 → appleView 60
→ tools 64 → arrowView 65 (+ power bar) → emote 66 → remotePlayers 68 → character 70 → aim 79 → camera 80 → zoom 86
→ viewmodel 87 → outline 88 → debugDraw 89 → terrain 90 → render 100.

## 6. Simulation rules (server)

- **Three kinds of timing**, all on the physics tick (20/s, independent of the client's frame rate):
  - fixed steps for things that move continuously (fluids every `rules.fluids.tickSeconds`, arrows, apples)
  - **scheduled ticks** (`systems/scheduler.js`): `schedule(kind, x, y, z, seconds)` runs a handler at a cell later;
    for reactions that must happen within seconds (fire, melting, future chemistry)
  - **random ticks** (`systems/randomTick.js`): `rules.randomTick.perSection` random cells of every loaded 16³ section
    per tick (~every 26 s per cell) for slow, irregular changes (melting fallback; later grass, crops, leaf decay)
- **Automaton budget**: at most `rules.fluids.maxCellsPerStep` active cells per step, oldest first, 70% reserved for
  cells within `nearRadius` of a player (a far cascade never freezes the water next to you, and the backlog never starves),
  and `levelCellsPerStep` for lake leveling; bodies too big to level (the sea) are skipped for ~6 s. A worst case
  (generated sand slopes collapsing over a sea floor) stays around 4 ms average / 12 ms p95 per tick on a desktop CPU
  (`tools/tests/stress.test.mjs`); the backlog just drains more slowly.
- **Flowing blocks** (`flows: true`: sand): Project 2's 8-level automaton in the block layer. Sand landing in water
  displaces the water upwards, so it sinks.
- **Liquids** (water): fall into the free room below, then *communicating vessels*: water connected in a layer (up to
  1024 cells) gets one common surface at once, so ponds level instantly; bigger bodies (the sea) use a local rule
  (give a neighbour half the difference). A film of 1/8 or less does not spread (puddles stay). Volume is conserved:
  no infinite sources, oceans drain. A block placed into water pushes it up/sideways; what has no room is deleted.
- **Fire** (scheduled tick per burning cell, every ~0.75 s): a face can burn if its block is flammable, no water is in
  front, and it is not fully covered. It spreads (chances in `rules.fire.spread`) to the same block's other faces, coplanar
  faces of the neighbours, inside corners, and the touching face of the block in front. Burn progress per second =
  `0.5 + 0.5 × burning faces`; at the block's `fire.time` it is gone (grass: the fire goes out). Water puts out the faces it
  touches.
- **Melting** (scheduled after a nearby fire tick, plus random ticks): ice with a burning cell anywhere in the 3×3×3 cube
  around it becomes a full cell of water after `melts.after` seconds.
- **Shock**, **apples**, **arrows**: Project 2's rules, see the comment at the top of each file. The shock wave goes
  through conducting blocks (iron) and liquids (water), capped at `rules.shock.maxCells`.

## 7. Rendering (client)

`TerrainRenderer` keeps Project 1's pipeline: LOD quadtree around the camera (scale 1–64), jobs to the mesher pool,
results uploaded under 768 KB per frame, frustum → occlusion (worker tracing the heightmap) → per-direction face
culling. Chunks at scale 1 are rebuilt from the generator + `ClientWorld` edits; far LOD nodes are heightmap only.
Vertex format: 8 bytes, positions in 1/8 block (so partial shapes fit), tile and face in the 4th component.

## 8. Where to change what

| I want to… | Change |
|---|---|
| Add a block | `shared/resources/blocks.json` (+ a tile in `tiles` and a painter in `client/render/textures/painters.js` if it needs a new texture). It appears in the inventory automatically. |
| Add a glass-like block | blocks.json entry with `"render": "transparent"` |
| Add a liquid (lava...) | `liquids.json` entry (+ flow speed/behaviour in `server/systems/fluids.js` if it differs from water) |
| Something that changes slowly by itself | a handler on the random tick: `randomTick.onBlock(id, fn)` in a server system |
| Debug command | `client/debug/commands.js` |
| Add slab/stairs of another material | blocks.json entry with `"shape": "slab"` (+ `"fullBlock"`) or `"stairs"` |
| Change the default hotbar | `items.json` → `hotbar` |
| Add an item that does something | `items.json` entry with `"action": "x"` + a handler `x(session, msg)` in `server/actions/index.js` (+ client aim/visuals if needed) |
| Tune gameplay numbers | `shared/resources/rules.json` |
| Terrain, biomes, ores, trees | `shared/worldgen/Terrain.js` + `worldgen.json` (keep it deterministic) |
| New server simulation | new file in `server/systems/`, add it to `SERVER_SYSTEMS` in `ServerApp.js` |
| New client behaviour or visual | new file in `client/systems/`, add it to `CLIENT_SYSTEMS` in `client/main.js` |
| New message | `shared/protocol/messages.js`, then `net.on(TYPE, …)` on the receiving side |
| Anticheat | `server/anticheat/Validator.js` |
| Meshing | `client/render/workers/lib/*` |
| Culling, LOD, worker pool | `client/render/terrain/TerrainRenderer.js`, defaults in `client/config/Options.js` |
| Character animation, climb, emotes, first-person arms | `client/systems/character.js`, `climb.js`, `emote.js`, `viewmodel.js` |

## 9. Debugging

⌨ opens the console: `/help`, `/fly` (flight with collision), `/noclip` (double-tap jump switches flying/walking), `/freeze` (keep culling and LOD where the
camera is now, then fly around to inspect), `/tp x y z` (`~` = relative), `/stats`, `/pos`, `/seed`, `/hitbox`,
`/chunk`. While flying, jump = up and ⤓ = down. ⚙ = Project 1's performance menu. Errors show in a red box.

## 10. Toward multiplayer

Already in place: server/client split, protocol, sessions, per-client sync radius and entity visibility, other players'
characters and emotes (`PLAYERS`, `EMOTE`). Still to do: a Node entry point with a WebSocket transport and a binary
codec, real checks in `Validator` (incl. permission for /fly, /noclip, /tp), world saving, login/names, client-side prediction of block placement for latency.
