# VibeCraft architecture

The game is an **engine** (`shared/`, `server/`, `client/`) plus **game modules** (`game/<feature>/`). The engine
knows voxels, entities, networking and rendering, but no gameplay: fire, water, apples, the player, the time of day
are modules. A module declares what it replicates and the engine syncs it, so **single player is multiplayer with
one client**: the server runs in a Web Worker and talks to the client through the same binary protocol a dedicated
server uses (`server/node/main.mjs`). Anything that would break online breaks in single player first.

## 1. The big picture

```
 game/modules.js ── the list of all features (what each is: node tools/index.mjs modules)
        │  each game/<m>/module.js declares messages, replicated components, cell-state layers
        ▼
   GameSchema (shared/net/Schema.js): message ids, component ids, layer ids, protocol fingerprint (same on both sides)

  client/  (browser main thread + workers)                          server/  (Web Worker in single player, Node online)
 ┌─────────────────────────────────────────────┐   binary codec    ┌────────────────────────────────────────────────┐
 │ engine: renderer, terrain, lighting, UI      │ ◄──────────────► │ engine: ServerWorld, CellStates, Entities,       │
 │ mirrors: ClientWorld (blocks), Replica       │  same bytes in    │ Sessions, Replication (diffs every tick),        │
 │ (entities → client ECS), CellStateMirror     │  single player    │ chunkLoader, randomTick, scheduler, commands     │
 │ module client systems: input, prediction,    │  and online       │ module server systems: players, fluids, fire,    │
 │ views (flames, apples, arrows, players)      │                   │ chemistry, bodies, pickups, time...              │
 └─────────────────────────────────────────────┘                   └────────────────────────────────────────────────┘
                 shared/: ECS + DI, codec, registries (blocks, liquids, items, materials, prefabs), worldgen,
                          shapes, physics, lighting rules — never touches the DOM or three.js
```

- **The server is the authority** for the world and everything simulated in it. The client never changes the world
  itself; it sends requests (`break`, `place`, `action`, `interact`...) and draws what the server replicates.
- **The client predicts its own player's movement** with the shared movement code and reports it (`player_state`).
  The server checks it in `server/anticheat/Validator.js` (world bounds today) and can move the player itself
  (`correct`: `/tp` today; knockback, wind and moving platforms later).
- **Terrain is never sent.** Both sides run the same deterministic generator with the same seed (`welcome.seed`); the
  server only sends *edits*: `column_edits` when a column comes into range, `blocks` for live changes.
- **Replication is declarative.** Modules declare which ECS components and cell-state layers are replicated
  (`module.js`). `server/net/Replication.js` compares them with the last tick and sends what changed near each
  client; nothing has to be marked dirty and no feature writes its own sync message.
- Transports (`shared/net/Transport.js`): `PortTransport` (Web Worker, single player), `WebSocketTransport` (browser ↔
  `server/node/main.mjs`), `loopbackPair()` (tests). All carry the same encoded `ArrayBuffer`s.

## 2. Folders

| Path | Role |
|---|---|
| `game/modules.js` | **The list of modules = the game.** Server and clients load the same list. |
| `game/<m>/module.js` | Shared declarations: `requires`, `sides`, `messages`, `components`, `cellStates`, `resources` |
| `game/<m>/server.js`, `client.js` | `{ systems: [...] }` (+ `services` on the client). Bigger modules keep files in a folder (`game/player/client/`) |
| `shared/resources/` | **Data.** `blocks.json`, `liquids.json`, `items.json`, `materials.json`, `reactions.json`, `entities.json` (prefabs), `appearance.json` (character options), `biomes.json`, `critters.json` (what a creature is), `spawn.json` (who appears where and when), `relations.json` (who hunts, hates, fears, likes whom), `status.json` (charmed, stunned, safe...), `weather.json`, `sky.json`, `worldgen.json`, `rules.json`, `server.json` |
| `shared/registry/` | `BlockRegistry` (typed arrays for hot loops + resolved material props), `LiquidRegistry`, `ItemRegistry`, `MaterialRegistry`, `PrefabRegistry`, `content.js` (registers all of them) |
| `shared/ecs/` | `Ecs` (component stores with add/remove hooks, `query`), `EventBus`, `Scheduler` (errors isolated per system), `Container` (DI), `installSystems` (dependency-sorted) |
| `shared/net/` | `codec.js` (schema-driven binary encoding), `Schema.js` (GameSchema from the modules), `Transport.js` (transports, `Endpoint`) |
| `shared/modules.js` | `loadModules(side)`: imports the manifests and one side's files, builds the GameSchema |
| `shared/world/` | `coords` (cell/column keys, packed cells, world bounds), `shapes`, `placement` |
| `rust/`, `shared/native/` | **The heavy arithmetic, in Rust** (§7a): world generator, light, meshes, shadows, culling; `wasm.js` is built from it and committed, `native.js` makes instances |
| `shared/worldgen/`, `shared/lighting/`, `shared/physics/` | `Terrain.js` (the generator as everybody else sees it), trees and camps, `TileShare.js` (rivers handed between threads); the light engine for machines; `VoxelPhysics` + player `movement` (walking, swimming, gliding) + `Wind` |
| `server/ServerApp.js` | Server composition root: engine services + engine systems + every module's server systems |
| `server/world/` | `Generator` (land from a helper thread, `gen.worker.js`), `Column`, `ServerWorld` (load/unload, edits, events), `CellStates` (sparse element layers), `Entities` (prefab spawning, persistence), spawn |
| `server/net/` | `Sessions` (connections, `sessions.on(msg, (session, m) => …)`, join/leave), `Replication` |
| `server/services/` | `Commands` (console commands with permissions), `Actions` (item action handlers by name) |
| `server/systems/` | Engine systems: `chunkLoader`, `randomTick`, `scheduler` |
| `server/anticheat/` | `Validator`: the hook every request passes through |
| `server/node/` | Dedicated server: `main.mjs`, dependency-free `WebSocketServer.js` |
| `client/main.js` | Client composition root: engine services + engine systems + every module's client systems |
| `client/world/` | `ClientWorld` (generator + edits), `Replica` (server entities → client ECS), `CellStateMirror` |
| `client/net/connect.js` | Worker (single player), WebSocket (`?server=ws://…`), or local network play (`lan.js`: join a host on the Wi-Fi, or host) |
| `client/ui/` | `UiState` (the only bridge between systems and the HUD), `widgets.js`, `Hud`, `DebugPanel` |
| `client/debug/Console.js` | Console UI; local commands + forwarding to the server |
| `client/systems/` | Engine client systems: `lighting` (sun, dynamic lights, model tint), `terrain`, `render` |
| `shared/atmosphere/` | The sun's path, the breeze and the cloud map: pure functions of replicated numbers, the same on both sides (§7c) |
| `client/render/` | Terrain renderer, mesher/occlusion/shadow workers, lighting, sky (`sky/`, §7c), textures, models |
| `platform/android/` | WebView host (`Main.java`) and the local network layer (`Lan.java`: UDP discovery, TCP connections) |
| `tools/dev/vc.mjs` | plays the game from the terminal: scripts, pictures, films, outfits, flicker finder, replay of problem reports (CLAUDE.md) |
| `client/debug/` | `Console`, `Recorder` (flight recorder and problem reports), `TestKit` (`globalThis.vc`, loaded with `?dev`) |
| `tools/test.mjs` | the test runner: which tests a change can concern (V8 tells which functions each test ran: `tools/lib/touched.mjs`, remembered in `.cache/`), two at a time, all failures at the end, a second look with other dice at whatever fails |
| `tools/tests/` | the tests, one file for each part of the game. `kit.mjs` = `check`, `arena` (server, player, stone floor), `pace`; `seed.mjs` = the same dice every time; `load.mjs` = server and fake client |
| `tools/lib/lists.mjs` | lists that have to agree (versions, modules, messages, blocks, shapes, files named in the docs), checked before the tests |
| `tools/index.mjs` | who sends and who hears an event or message, what a component holds, commands, systems; `find` for these long lines |
| `tools/dev/scenes.mjs`, `tools/dev/compare.mjs` | places to look at again and again, as text; the same before and after |
| `tools/release.mjs` | version, checks, build, pack; `merge` |

## 3. Patterns used everywhere

**Modules.** A feature is one folder in `game/`. It never imports another module's files; it talks to the rest
through services, systems (`'system:<name>'` dependencies), events, components and cell-state layers. Removing a
module from `game/modules.js` removes the feature on both sides (a module that `requires` it refuses to load).
How to write one: `docs/MODULES.md`.

**Data-driven.** Blocks, items, materials, reactions, entity prefabs, textures, gameplay numbers and generator settings
are JSON. Code reads properties (`flows`, `shape`, `render`, material `flammable`, `conducts`, `melts`, prefab
`phys`, `pickup`...), never block or prefab names (except the generator and the apples module, which generates apples).

**ECS.** Entities are numbers; components are stores reached as `ecs.c.<name>` (`Map`s that report additions and
removals: `ecs.onAdd`, `ecs.onRemove`). `ecs.query('pos', 'vel')` iterates entities that have all of them. Systems
are `{name, order, update(dt)}`. The same entity id exists on the server and, mirrored by `Replica`, on clients (the
client keeps the server id in `net.id`).

**Replicated components** (module.js `components`): `{ sync: 'all' | 'owner', persist?, fields: schema }`.
`'owner'` = only the client whose player entity it is (inventory, abilities). The owner never receives what its client
predicts itself (`owner.predicts` on the server entity: `pos`, `vel`, `avatar` for players). `persist: true` = saved
with the entity when its column unloads. Components without `sync` need no declaration: they stay server-side
(`phys`, `pickup`, `anchor`, `lifetime`, `owner`, `transient`).

**Cell-state layers** (module.js `cellStates`): sparse per-cell numbers (`fire` = burning face mask, `charge`). The
server writes `cellStates.layer('fire').set(x, y, z, v)`, clients read `cellStates.layer('fire')` and draw from its
`onChange`. Replication sends changes near each client and a snapshot of every column that comes into range, so a
late joiner sees the current state.

**Messages** (module.js `messages`): `{ dir: 'c2s' | 's2c', fields: schema }`, sent by name (`net.send('place', …)`,
server `session.send('say', …)`), handled by name (client `net.on('time', m => …)`, server
`sessions.on('place', (session, m) => …)`). Decoded messages are `{$type, ...fields}`. Use a message for one-off
events (emotes, corrections, time); use components and layers for state.

**Dependency injection.** System definitions list their deps; `installSystems` resolves them from the `Container` and
sorts systems so that `'system:x'` dependencies are created first. Client modules can also provide services
(`game/player/client.js`: `player`, `hotbar`, `flight`).

**Errors stay local.** A system that throws is reported and the others keep running (`Scheduler`); a message that
fails to decode or whose handler throws is dropped and reported (`Endpoint`, `Sessions`). Tests turn both into
failures. The client shows the first error of each system in the red box, naming its module.

**UI is a separate layer.** Systems write `ui.set(key, value)` / `ui.say(text)` (`client/ui/UiState.js`); widgets in
`client/ui/` render them. No game system touches the DOM, except the touch controls (`game/player/client/input.js`).

**How bodies move** is one system for everybody: `client/anim/`, explained in `docs/ANIMATION.md` (how to add a clip, a dance, a prop, a body; the style). In short: a *clip* is one movement that knows nobody; a body has an
`Animator`, and whoever has something to say calls `a.add(name, seconds, {k, a})` every frame, in `character.direct((e, m, t, b, dt, a) => ...)`. Arms and legs have one owner at a time, trunk and head add up, changes die away by inertia.
Players, goblins and mimes walk and run with the same clip, told apart by a few numbers (`GAITS`, `m.gait`). Nothing outside `client/anim/body.js` turns a joint. The same clip name has a first-person clip (`client/anim/fp.js`). Everything can be looked at in the zoo (`/zoo`, `game/zoo`).
**What a body does by itself** is `game/player/client/life.js`: swimming, flying, jumping, landing, skidding, edges, walls, idle fidgets.
It decides *when*; how it looks is a clip each (`client/anim/clips`). `character.js` measures what the clips are told: speed, steps (`m.phase`), seconds since take-off, landing and coming to a halt (`m.tk`, `m.lt`, `m.st`; how strong: `m.tkK`, `m.ll`, `m.stK`),
and `m.busy` = how much the legs are needed for getting about.
**Faces** change by themselves (`game/player/client/face.js`: the first line that is true wins; others ask with `events.emit('face', name, seconds)`).
**The camera** (`camera.js`) is a box of .2 blocks, not a point: it stops at terrain and at everything in `physics.extraBoxes` (rafts, wheels, pistons), and next to a wall its near plane
moves closer. Whatever asks "is there ground?" for a player uses `physics.solidAt` (terrain and moving things); `pointSolid` knows only the terrain.

**A block on its way to its place** (`client/render/models/blockTwin.js`, `game/ambience/client/building.js`) looks exactly like the one the terrain will draw: texture layout and random turn, corner
light, corner shading and glow follow `TerrainPass.js` and `rust/src/mesh.rs` (`face_light`). Change one of them and change the other.

**Things in the hand** (`client/render/models/ItemViews.js`, `viewmodel.js`): blocks are held in front of the fist, plants and torches by the stalk; a tool without a model of its own
is its icon with thickness (`buildPixels`, grip and size in `PIXELS`).

**First person** has its own animations. `viewmodel.js` shows the hands (`client/render/models/hands.js`: the arms of the character itself, in a scene of their own) playing the first-person clip of whatever the body plays, and adds weight: they lag behind the view and dip on landing.
`body.js` hangs the own body under the eye, without head and arms, for whoever looks down. The camera is never moved by an animation; it only goes down when one sits (`view.low`). Sitting, dancing and gliding begin in third person, but one may change back. Deaths and waking up (`game/survival/deaths.js`) are always seen from outside.
**Wardrobe** (`game/avatar/client/parts.js`): `tbox`/`pbox` boxes (each a hair bigger than the last, so no two faces share a plane) and `vox`
shapes drawn as rows of characters. After a change: `node tools/dev/vc.mjs flicker` and `... wardrobe headwear --head`.
**Going down** is `game/survival/deaths.js`: one table entry per cause (`WAYS`), started by `plight.d` = cause + 16 * a die, so everybody sees the same
fall; its clip (layer `FULL`) leaves nothing to the others, and `m.dead` tells the other systems to stay out. `m.soot` (0..1) blackens a character, `m.flash` whitens it.
**Sitting**: `sitting.js` finds the ledge, the clips `sit.*` do the rest. `view.calm` (0..1) while seated: music and
drifting petals thicken; camera and HUD stay as they are.

**Events.** Server: `'block' (x,y,z,id,state,liq)` after every world write, `'blockChanged' (x,y,z,id,oldId)` when the block itself changed, `'columnLoaded'`, `'columnUnloading'`,
`'join'`, `'leave'`, `'unanchored'`, `'pickedUp'`, `'cooked'`, `'entitySpawned'`. Client: `'tool'` (selection changed),
`'use'` (swing), `'release'` (shot/throw), `'atlas'`, `'replica:spawn'`, `'replica:remove'`, `'replica:<component>'`.

## 4. World data

- A cell has two layers: a **block** (id + state byte) and a **liquid** (amount + type). Packed in one unsigned 32-bit
  number: `id (12 bits) | state << 12 (8 bits) | liquid << 20 (12 bits)`, liquid = amount (0..240) `| type << 8`.
  Use the helpers in `shared/world/coords.js`, never the raw bits.
  State meaning depends on the shape: slab bit0 = top; stairs bits0-1 = facing of the tall half, bit2 = upside-down;
  layer 1–8 = height in eighths; fluid 1–8 = level. chunks (small blocks, 2×2×2 to a cell) = one bit per piece
  (`shared/world/pieces.js`; 0 = all): placed and mined one by one (`hit.sub`), all of one block, the eighth makes `fullBlock`. A small version of another block
  = one entry in `blocks.json` with `"shape": "chunks"`. piston bits 0–2 = the face it looks at (VoxelPhysics `FACE_N`), bit 3 = out;
  piston_head the same, bit 3 = sticky. Their boxes carry a part number and `parts` in `blocks.json` gives each a tile (`registry.boxTile`).

**Pistons** (`game/piston/`, after Minecraft's; numbers in `rules.json` "piston"). Out while the layer `charge` is set on their cell. `plan()` collects
what goes along (limit 12, `push: "never"` stops it, plants, leaves and thin layers break, `glue` blocks bring their neighbours), `start()` puts `moving_block` into
the cells for the 3 ticks of the push, `finish()` puts the blocks down. In between the head and the blocks are boxes that travel: a kinematic
body for machines and rolling things (`physicsWorld.pusher`), `shove()` for animals and dropped things, and the same `shove()` on the client for the own player,
who moves by prediction. `physics.extraBoxes` makes them solid on both sides; `world.quiet` keeps building dust and noise away. 
*On a machine* the same `plan()` runs in the machine's own cells. The blocks change place in `grid.cells` at once and for a moment form a body of their own on a
prismatic joint with a speed motor (`physicsWorld.slideCells / drive / endSlide`, "slides"), so what they press against presses back: the ground lifts the machine, a wall sends it
off. Anchor such joints at the blocks, not at the machine's origin (a slight twist far away reads as movement). No room: the blocks go back and it tries again. Clients get the
component `gridMoves` and draw the way there. A machine that must grow below its local origin renumbers its cells (`grow`, `grid.shift`): whoever keeps a cell key over time
adds the difference of `shift`. World blocks are never taken along by a machine's piston.
- **Shapes**: one file each in `shared/world/shapes/` with all rules of the shape: boxes by state, how it is placed and grows, what it hangs on, how it turns, whether light passes,
  its icon (`index.js` explains the fields). `shared/world/shapes.js` computes from the boxes, per face, which part of the cell boundary is covered. The mesher, physics, raycasts,
  outline, fire and shock overlays all use that. A new shape = a file, a line in `shapes/index.js`, a block in `blocks.json`; only what is drawn by itself (`"render": "model"`) needs a view.
- **Liquids are a separate layer**, not blocks (no waterlogged variants). A cell's block leaves some room for liquid
  (`Shapes.liquidFit`: air 240, bottom slab 120, stairs 60, a 2/8 snow layer 180...); the liquid surface height is
  computed from that room. So water sits on top of a snow layer, around stairs, over partial sand, with no air pockets.
  Rays (mining, picking, placing) ignore liquids like air; the bucket uses `VoxelPhysics.raycastLiquid`.
- **Element state lives in cell-state layers** (§3): fire is a 6-bit face mask per cell in the `fire` layer, electricity
  the `charge` layer. They are sparse (only cells that have something) and replicated like blocks.
- **Render modes**: `opaque` (greedy-meshed when the shape is a full cube), `transparent` (separate blended pass,
  double sided, culled only against the same block; glass = one block entry with `"render": "transparent"`) or
  `cutout` (opaque pass, texels with alpha < .5 are holes: leaves, plants). Cutout cubes get their own greedy pass
  that only opaque cubes hide, so faces between two leaf blocks stay (Minecraft's fancy leaves); with ⚙ *See-through
  leaves* off they mesh as opaque cubes and the holes are drawn as a darker leaf colour. Shape `cross` = two diagonal
  planes (tall grass: generated in patches by worldgen.json `grass`, no collision, washed away by water, breaks with
  the block under it).
- **Tile flags** (blocks.json `tileFlags`): `rotate` (grass top, dirt, sand, snow, stone) turns each block's face by a
  random multiple of 90° and maybe mirrors it, `mirror` (grass side) only flips it left/right. The terrain shader does
  it per pixel from a hash of the block's world cell, so a greedy rectangle still shows a different turn in every block
  and merging is not affected (`textureGrad` keeps the mip level, so block edges have no seams). ⚙ *Varied textures*.
- Server storage: 16×256×16 columns of 16³ sections; a uniform section (all air, all stone) is not allocated.
  Columns within `simRadius` of a player are loaded and simulated. Edits of unloaded columns are kept in memory
  (`ServerWorld.saved`); saving to disk would serialize exactly that map.

## 5. Systems and frame order

Server tick (20 Hz, independent of any client's frame rate), engine systems in **bold**:
time 3 → weather 3 → debugCommands 4 → physicsCommands 4 → currents 4.5 → players 5 → appearance 6 → **chunkLoader 10** → **randomTick 20** → **scheduler 22** → fluids 30 →
liquidItems 31 → matter 34 → places 34.5 → chemistry 35 → (push, effects, harm, use: no tick of their own) → updraft 41 → attachments 46 → structure 48 → glue 51.9 → physicsWorld 52 → tnt 53 → anchors 54 → bodies 55 → fire 55.5 → rotation 55.55 → shock 55.6 → lifetimes 56 →
minds 56.9 → goblins 57 → pickups 57 → mimes, trolls 57.5 → succubi 57.7 → mermaids 57.8 → critters 58 → apples 60 → bow 65 → **replication 900**.

Client frame: input 1 → debugCommands 2 → sky 3 → weather 3 → creator 4 → currents 17 → grids 18 → climb 19 → movement 20 (predict + send state) → mining 25 →
entityMotion 30 → entityPicker 31 → fireView 40 → updraft 41 → chargeView 50 → appleView 60 → fallingBlockView 61 → gridView 61 → wheelBlocks 61 → rotorView 61.5 → torches 62 → tntView 62 → critterView 62 → lightning 63 → tools 64 →
arrowView 65 → emote 66 → mimeView 67.2 → remotePlayers 68 → avatars 69 → life 69.5 → character 70 → faces 71 → secondary 72 → glider 72.5 → goblinThings 73 → aim 79 → camera 80 → airflow 82 → building 84 → feet 85 → waterFx 85.5 → drifting 85.7 → air 86 → zoom 86 → viewmodel 87 →
outline 88 → sounds 89 → debugDraw 89 → **terrain 90** → heldLight 94 → **lighting 95** → **render 100**.

Protocol (the core and the first modules; the others declare theirs in module.js):
`hello` `welcome` `kick` (handshake, fixed ids) · core: `sync_radius` `command` `command_result` `say` `column_edits`
`blocks` `cell_states` `entities` · player: `player_state` `break` `place` `action` `interact` `emote` `emote_play`
`correct` · time: `time` · weather: `weather` `lightning` `jolt` `crackle` · tnt: `explosion` · effects: `effect` `effect_at` · use: `use_block` · avatar: `set_appearance` · physics: `grid_break` `grid_place` `grid_use`. Components: `prefab` `pos` `vel` (core), `player` `avatar`
`inventory` `abilities` (player), `stuck` (entities), `cooked` `wet` `burning` `charged` (chemistry), `fallingBlock` (structure), `rot` `grid` `gridState` `wheels` (physics), `appearance` (avatar), `primed` (tnt), `critter` (critters). Layers: `fire`, `charge`, `weak`.

## 6. Simulation rules (server)

- **One rule for everybody** (`docs/RULES.md`): who is hurt (`game/harm`), thrown (`game/push`), what he is under for a while: charmed, stunned, safe (`game/status`), tapped (`game/use`), which block is where (`system:places`), who thinks (`system:minds`) and what is seen of it (`game/effects`), who hunts, hates, fears and likes whom (`game/relations`), who appears where and when (`game/spawner`)
  is decided in one place each, with its numbers in shared/resources. Whoever causes something only says what.
- **Three kinds of timing**, all on the physics tick (20/s, independent of the client's frame rate):
  - fixed steps for things that move continuously (fluids every `rules.fluids.tickSeconds`, arrows, apples)
  - **scheduled ticks** (`server/systems/scheduler.js`): `schedule(kind, x, y, z, seconds)` runs a handler at a cell later;
    for reactions that must happen within seconds (fire, melting, chemistry `after` delays)
  - **random ticks** (`server/systems/randomTick.js`): `rules.randomTick.perSection` random cells of every loaded 16³ section
    per tick (~every 26 s per cell) for slow, irregular changes (snow; later grass, crops, leaf decay)
- **Automaton budget**: at most `rules.fluids.maxCellsPerStep` active cells per step, oldest first, 70% reserved for
  cells within `nearRadius` of a player (a far cascade never freezes the water next to you, and the backlog never starves),
  and `levelCellsPerStep` for lake leveling. Large water (the sea) is levelled in parts around the disturbance, 1024 and then 4096 cells (`REGIONS`, three parts a step at most, small ponds always),
  only where that layer is its surface: deeper cells fill from above. Water rises too (`rise`): a pit joined to a lake below its surface fills to the level of the lake. Test: `water.test.mjs`. A worst case
  (generated sand slopes collapsing over a sea floor) stays around 4 ms average / 12 ms p95 per tick on a desktop CPU
  (`tools/tests/stress.test.mjs`); the backlog just drains more slowly.
- **Flowing blocks** (`flows: true`: sand): Project 2's 8-level automaton in the block layer. Sand landing in water
  displaces the water upwards, so it sinks.
- **Liquids** (water): fall into the free room below, then *communicating vessels*: water connected in a layer (up to
  1024 cells) gets one common surface at once, so ponds level instantly; bigger bodies (the sea) are levelled in parts
  around the disturbance (see the automaton budget above), with a local rule in between (give a neighbour half the difference). A film of 1/8 or less does not spread (puddles stay) unless there is a way
  down within `DRAIN_R` (5) cells along the floor: then it runs towards it, so slopes and stairs drain completely
  instead of keeping a film on every terrace. **Shape-aware openings**: each block shape has a per-face mask of which
  1/8-height rows are open (`shapes.info().open`); water only passes a side face through rows open on both sides,
  and only once its surface is above the lowest shared open row (the sill). So a bottom slab is a dam with a 1/2-block
  sill, a top slab lets water pass underneath, stairs block their tall side and spill over their low side, and water
  pours off a slab's edge instead of leaking through it. Volume is conserved:
  no infinite sources, oceans drain. A block placed into water pushes it up/sideways; what has no room is deleted.
- **Fire** (`game/fire`; scheduled tick per burning cell, every ~0.75 s; the face mask is the `fire` cell-state layer): a face can burn if its block is flammable, no water is in
  front, and it is not fully covered. It spreads (chances in `rules.fire.spread`) to the same block's other faces, coplanar
  faces of the neighbours, inside corners, and the touching face of the block in front. Burn progress per second =
  `0.5 + 0.5 × burning faces`; at the material's `flammable.time` it is gone (grass: the fire goes out). Water puts out the faces it
  touches.
- **Everything is made of something** (`docs/CHEMISTRY.md`): `system:matter` knows the material of blocks in the world, blocks of machines (`matter.grids`, offered by
  `game/physics`), things and creatures (component `matter`, made by `Entities.spawn`), and what they hold and wear. Fire, electricity, wetness and reactions ask it and treat all of them alike.
- **Fire on things** (`game/fire/things.js`): blocks of machines burn one by one, things burn up, creatures burn for a while and are hurt (`burns`
  event). They light, melt, cook and set off TNT like world fire, and keep burning when a block comes loose, falls or lands.
- **Melting** is a reaction, not code (`reactions.json`, run by `game/chemistry`): every fire tick, ice and snow in the 3×3×3 cube around what burns (or next
  to magma) turn into water after their material's `melts.after` seconds, if something hot is still there.
- **Cooking**: an entity whose material `cooks` (apples) touching a burning cell gets the `cooked` component
  (reaction `touch:fire`); `game/apples` makes a cooked apple pop towards the nearest player.
- **Discharge** (`shock.discharge`): the shock item and lightning are the same thing. It charges the conductor it hits or the nearest within
  `rules.shock.jump`, tells everybody (`zap` message, `'zap'` event) and leaps to bodies within `chain`. Cells are not tinted: arcs
  (service `arcs`, `client/render/fx/Arcs.js`) crawl along their open faces.
- **Shock** (`game/electricity`): a breadth-first wave through whatever conducts and touches: world cells, blocks of machines and, by contact,
  bodies (flesh, wet things, metal carried; never through `insulates`). At most `rules.shock.maxCells`; each cell is live for `glowSeconds`; a wave never visits a place
  twice. `shocked` (e) tells `game/weather` (players are thrown) and `game/critters`.
- **Bodies** (`game/entities`): apples bounce, arrows stick; parameters per prefab in `entities.json`.
- **Rivers** (`game/currents`, service `current`, `shared/physics/Current.js`, both sides; `rules.json` "current"): the water of a river does not move (it is finite and has
  settled), but it pushes. The direction and strength come from the river's course (`terrain.course`, rivers.rs), so the flow follows every bend. It counts only in cells that still hold water and where a walk through the river water gets `reach` blocks
  both up- and downstream, looked up again every `look` seconds: a dam or a closed gate stops it. Players, animals, bodies, machines and water wheels ask the service.
- **What hangs on a machine** (`game/physics/server.js`): `hung` = blocks.json "attached" (torches, plants: one block holds them, and they go with it), `loose` = no collision and not attached (vines, cobwebs: they
  cling to anything and hold nothing). `gridFromWorld` takes along what hangs on the blocks it gets (`hanging`), whoever asks for a machine; `intoWorld` sets what holds before what hangs. Neither has weight, a
  collider or buoyancy; what "breaksInLiquid" goes when its machine sinks. Test: `hanging.test.mjs`.
- **Slimeball** (`game/glue`; `rules.json` "glue"; after the merging glue of Create Aeronautics): two tapped sides (`join.js`: how the one has to stand against the other, upright, in quarter turns), then the
  lighter machine is carried over in `time` seconds as a ghost (`physicsWorld.ghost/put`: it touches nothing on the way) and becomes part of the heavier one (`intoGrid`) or of the world (`intoWorld`). In the world its
  blocks are in the persistent cell layer `glue`: `game/structure` (hook `sticky`) lets them hang on anything that is held, without counting how far out. The glue goes when its block does.
  If one of the two is something that turns, `smart.js` lists the ways they can work together (axle to axle, teeth into teeth, axle against a block; all 24 orientations when no block has to stay upright, `rotQ`),
  the least movement first, and the server takes the first with room in which every wheel can still turn. Picking: an item with `"wide"` (items.json) also hits the whole disc of a wheel or cog (`outline.addWide`)
  and machines a finger's width beside the touch.
- **Cogs** (`shared/world/rotors.js`, used by the server, the drawing, building and support): `mesh(kind, axis, kind, axis, d)` says whether one drives the other, how fast, and where
  their teeth touch; `network(first, beside)` walks everything that turns together and gives each rotor its ratio `r` and its angle `f` when the first is at 0 (so teeth go into gaps); `culprit` finds the
  youngest one in a ring that cannot turn (the server breaks it); `rotorPlace` is where a rotor goes when another one is tapped; `toothed` = cogs that hold each other although their blocks do not
  touch (structure, wrench, machines). The rules are those of the Create mod; code and models are our own (Create's models are not free to use). Speeds above 12.7 rad/s do not fit in the `spin` layer:
  the client takes the speed from a slower rotor of the same network. `client/render/models/rotors.js`: boxes with block textures.
- **Gearbox** (blocks `gearbox` and `vertical_gearbox`, one rotor): one node in the network, four axles in a ring. `axleAt(kind, axis, side)` = the speed and angle of the axle that comes out of a side, null when
  closed; `mesh` joins any two axles that meet with it. Opposite sides turn against each other. A solid box; two of its cogs are to be seen, on sides next to each other (they mesh over the edge), the other two
  axles just come out. State = axis across the ring + 3 x which two sides (`boxSides`, `boxOf`; turned with a machine by `rotState`). The two blocks only differ in how they are put (`boxState`: whatever lets most
  axles beside it in; else flat, or `"upright"`; the cogs on top and towards the player). Drawn as a box that stands with two `gear` and two `stub` models (`BOXES`). Test: `gearbox.test.mjs`.
- **Rivers that go downhill** (every river of the world, through `courses.gen` = `terrain.course`; the command `/testriver` makes a test one; `shared/physics/Courses.js`, service `courses`): a course says for every column which way the river runs and how high it stands. Their water rests
  against that height (`river` in fluids.js; a connected stretch shares what is missing), so it costs nothing until it is touched. A waterfall is the liquid `falling_water`: no volume, it stands below an edge while the river
  arrives there (`current.reach` blocks are looked at; all columns of one edge, `fall.key`, start and stop together), pushes down (`current.fall`) and turns water wheels.
  Ordinary water that falls is the same liquid on its way (`streams`, `pour` in fluids.js): the volume goes straight on to where it lands, `falling_water` stands in between as long as more comes and counts as air for everything else.
  Where water streams (more than `RUSH` difference under the surface) the whole layer gives, so depth pushes; only the last bit is levelled exactly.
  When a river's fall stops, the water left at the edge is let out and runs down (`opens`). Test: `river.test.mjs`.
- **Belts** (`game/belts`; shape and states `shared/world/belts.js`; `rules.json` "belts"; after the Create mod): the item `belt` (action `belt`) runs from one tapped shaft to another; every cell is a block `belt`,
  state = axis + 3 x line + 12 x part (start, middle, end, an axle in the middle). In the network its cells drive each other at ratio 1 (`beltLinked`); its ends and axles are axles, its middle is not. A cell that misses one it
  needs (`beltNeeds`) turns into its shaft or air, and so on along the belt. It hangs between its axles however long it is (`tied` in game/structure).
  **What it carries** asks the service `carry` (`shared/physics/Carry.js`, the source is `game/belts/shared.js`, the same on both sides, from the layer `spin`): players (movement.js, `b.carried`), animals, entities with `phys`, and
  Rapier bodies: for those a run of belt cells is one smooth collider without friction, and `carried` pushes them towards the speed of the band. Sloping belts have boxes that reach into the cell above (`VoxelPhysics.tall`).
  On a machine a belt carries players only. Test: `belts.test.mjs`.
- **Levers, buttons, weak current** (`game/switches`): the same metal carries two strengths. Strong = `charge` (waves, shocks). Weak = layer `weak`, same number format: worked out afresh from all switches
  that are on when a switch, a conductor or a machine near them changes, so it is a state and ends at once. It uses `shock.around(place, fn, dry)`, the contact rules of the strong one, without water and bodies; it never
  hurts. Pistons, `electric_lamp` (swaps with `electric_lamp_on`, blocks.json "lamp") and TNT (reaction event `weak`) take either. Something new that reacts: ask `cellStates.layer('weak')` as well as `charge`, on machines
  `grids.get(e, 'weak', k)`. Drawn red where there is no strong current (`chargeView`, arcs `hot`). Shape `switch`: state bits 0-2 = the face it sits on, 8 = on, 16 = lies along x. "tap" in blocks.json = what a tap does (`game/use`). Test: `switches.test.mjs`.
- **Windmill** (`game/windmill`, rotor `windmill`): whatever blocks hang on its four turning sides, up to 6 out in its plane (168 at most), are its sails; the shape is not checked. Tapped (with anything but a
  block or the wrench) they become a grid with one block more, `windmill_hub`, which keeps them together and is drawn as the four sides. In the world that grid is kinematic and turned by the server (`hinge`; it
  looks where the edge of the sails goes and stops before it hits something); on a machine it hangs on a joint with a motor. `rotation.drives` asks it for its torque. Every
  block has a worth from the density of its material (`catches`, 1 = cotton, planks .5, iron .05): the sum n gives Create's 1 turn a minute for 8 and 16 for 128, times the wind (1 = fresh); strength goes with n and
  the wind too, so power grows with its square. Closed rooms leave `indoors`. Blocks can be attached while it turns (`ph.placing` asks; the hub's cell is kept without the grid's `shift`). Tapped again it turns upright and its blocks go back (`finish`). `ghost` in blocks.json: no collider, cannot be tapped. Test: `windmill.test.mjs`.
- **Hand crank** (rotor `crank`, `crankHand` in game/rotation/client.js): `tap` in blocks.json, message `use_block` (`game/use`) = this player holds on (until they tap it again, attack or are further away than `crank.reach`). It pulls towards a speed like a motor.
- **Rotation** (`game/rotation`; `rules.json` "rotation"): blocks with `"rotor"`. What turns together (cogs, above) has one speed: torques count r times, masses and loads r x r. The torque of a wheel is the sum over the 8
  cells around its axle: water there drags the paddle towards its own speed (`current`), and what the automaton moved from such a cell into the one below
  (`system:fluids`.`fell`, counted only for cells that ask) pushes by its weight. Overshot, undershot, stuck or drowned wheels follow from that. Generators call `shock.feed` again
  before the last wave has faded, which is a steady current; the faster they turn, the more blocks they reach. Same code for machines (`matter.grids`). Layer / gridState `spin`.
- **Wind** (`shared/physics/Wind.js`, service `wind` on both sides): the air's velocity at a point, summed from sources
  modules register (`wind.addSource((x, y, z, out) => …)`). It is computed on demand from replicated state, so client
  prediction and the server agree. Sources: the **breeze** (`game/weather`: turns and swells over minutes, 0.5x at the sea to
  1.5x at the clouds; numbers in `weather.json`) and **updrafts** (`game/fire/updraft.js`): hot air rises above every
  burning cell, `rules.fire.updraft.speed` right above it, fading to 0 at `height` blocks, in a 5×5 column; a solid
  block in between (a roof) stops it; more burning cells around make it stronger. Heat aboard a machine (lit burners,
  burning blocks) is listed in `wind.hot` by `game/physics` on both sides and makes exactly the same column.
- **Paraglider** (`shared/physics/movement.js`, numbers in `rules.glider`): in the air a jump press opens it (after the
  ledge-climb try; not within `minOpenHeight` of the ground), another closes it; landing, water or empty stamina close
  it. Gliding sinks at `sink` blocks/s, the stick steers at up to `speed` (no stick: a slow drift forward), and the
  wind carries the body (it climbs in an updraft, up to `maxRise`, and drifts with `windShare` of the breeze). Stamina (`body.stamina`) lasts `staminaSeconds` of
  gliding. The client predicts it; the server counts stamina from the
  replicated `avatar.glide` flag (`Validator.acceptGlide`) and pulls down a player who glides longer than that.
- **Stamina** (`body.stamina` 0..1, `movement.spend/recover`, numbers in `rules.player`): one bar for sprinting (`intent.sprint`, `sprintSeconds`), gliding
  and dodging (`DODGE.cost`). `body.rest` = wait before it fills (`regenSeconds`); at 0 the body is `tired`: only walking until the bar is full
  (`emptySeconds`). `avatar.sprint` and `avatar.tired` show it to the others.
- **Rigid-body physics** (`game/physics`, Rapier 0.21 in `shared/lib/rapier`, server only; clients draw and collide):
  - **Grids**: a set of blocks moving as one body (`grid.cells` in local coordinates, `pos` = local origin, `rot`).
    Collapses (`game/structure`) of 2+ connected blocks become grids instead of falling blocks; single blocks still fall
    and land. A felled tree tips over away from the nearest player (`treeTip`), its leaves (brittle) do not touch the
    terrain so the canopy never props it up, and once it has tipped and slowed down the leaves come off: the log stays
    a body (Valheim). Every block of a grid can be mined (`grid_break`), built on (`grid_place`, growing below the
    origin shifts it) and used (`grid_use`: fire lights it, the wrench takes a resting level machine back into the
    world); a grid that falls apart splits into several bodies. Colliders: hard blocks greedy-merged into cuboids
    (a log is one box), real shapes for beams/slabs/stairs, leaves as a voxel shape that only meets players and
    small things; one collider set per density, so mass follows the blocks (`materials.json` `density`).
  - A block lighter than water that falls into it floats as a grid of one (`structure.onFloat`); arrows and dropped things float or sink by density too
    (`game/entities` bodies). Buoyancy counts the volume a block really has (slab, beam). Colliders are `SKIN` smaller than their cells: flush with a terrain
    voxel, Rapier shoved machines aside. Animals, goblins and thrown things collide with grids (`physics.extraBoxes`, `movingSolid`, server too).
  - **Rigid entities** (prefab `rigid`: apples): a ball body (a capsule with no middle: a Rapier ball panics against
    voxel shapes). An arrow knocks them (even a hanging apple off its branch) and sticks in grids (riding with them).
  - **Terrain**: voxel colliders per 16³ section around awake bodies (shaped blocks as cuboids merged in runs; loose
    sand full or nothing), `sectionBudget` built per tick, rebuilt when a block in them changes, dropped after 10 s
    unused. A body whose ground is not built yet waits (disabled), so nothing falls through the world.
  - **Players** are kinematic capsules that push bodies; standing on a grid they stop colliding with grids (a rider does
    not pin a balloon). On the client, `physics.extraBoxes` gives the player's sweep a box around every grid block and
    the `grids` system carries a player standing on a moving one.
  - **Machines**: the wrench (`assemble`) turns the connected placed blocks it taps into a grid. `wheel` blocks become
    cylinders on revolute joints (axle from the block's axis state); `balloon` cloth fills with rising hot air
    from ANY source, through the same `Wind` that lifts gliders: its own lit `burner` (fire toggles it), a campfire below,
    a burning roof (`balloonFill` = updraft speed that fills it). Lift eases off with height and climb speed; the breeze
    carries it at `windPush` of the wind's speed. Water: every cell pushes up by the share of it under water (continuous, so floating bodies
    settle) and adds drag: wood floats, stone sinks.
  - Contacts: terrain is one set of voxel shapes per 16³ section: full blocks, and one per layer for what covers its cell (slabs, snow), split by how the surface feels.
    Shapes that touch are joined (`combineVoxelStates`: within a section and with its neighbours), or whatever slides across trips over an edge nobody sees. A block that changes at
    a section's edge rebuilds the neighbour too. Friction and bounce come from the block (`slip`, `bounce` in `blocks.json`, the ones players feel) and the material (`friction`):
    ice decides alone (Min), springy blocks too (Max), the rest is averaged; the same for blocks of machines. `solverIterations` keeps heavy loads on light towers standing.
    `tools/tests/contacts.test.mjs`.
  - Cost: Rapier steps `substeps` times per tick; bodies sleep; 20 tumbling logs add ~0.3 ms per tick on a desktop
    (`tools/tests/physics.test.mjs`). No CCD (Rapier panics on voxel time-of-impact); substeps prevent tunnelling.
- **Structural integrity** (`game/structure`, after 7 Days to Die's overhangs): blocks must be held. Natural ground
  (generated cells of a `ground` material: earth, stone, snow, sand, ice) is fixed to the world as long as it is part of the earth: a clump of fewer than 400 blocks
  that was dug free on all sides is no support and falls (small islands that the generator made floating stay); everything built (and
  generated trees) is held by resting on something held (stability = the material's `support` + 1) or by a held
  neighbour beside or above it (stability − 1, at most its own `support`). Blocks left with no stability become
  `fallingBlock` entities that land as blocks again (`brittle` materials, leaves, break, and a falling block crashes
  through leaves). `weak` materials (leaves) only hold their own material, so a log can't hang from a canopy and a cut
  tree comes down whole. The check runs after each block change on the connected structure around it (at most 4096
  cells, then it is assumed held; 6 checks per tick); spans: stone 8, wood 6, foliage 5, metal 12, earth 2, snow 1.
  Contraptions (flying machines) will be their own grids, not part of the world's structures.

## 7. Rendering (client)

`TerrainRenderer` keeps Project 1's pipeline: LOD quadtree around the camera (scale 1–64), jobs to the mesher pool,
results uploaded under 768 KB per frame, frustum → occlusion (worker tracing the heightmap) → per-direction face
culling. Close by, the section graph comes first (`Reach.js`, after Minecraft's and Sodium's "cave culling"): the mesher tells which faces of each section are connected through open
cells, and what no straight way from the eye leads to is not drawn: caves under the feet, the land above a cave, a closed cellar, creatures there too (`onlySeen`). It knows what players build
and dig, which the sight lines over the generated heights do not. `leafDepth` 2 (Options): inside a crown a leaf's face is left out when the next two blocks that way are leaves too (12 % fewer quads). Chunks at scale 1 are rebuilt from the generator + `ClientWorld` edits; far LOD nodes are heightmap + tree
canopies (floating leaf slabs, sampled like the terrain, so forests stay visible to the horizon, as in Voxy).

**Terrain is not three.js objects.** `TerrainPass` draws it with raw WebGL2 (three.js costs main-thread time per
object). Each chunk mesh is one GL buffer of **12-byte quad records** (`x, y, z, tag, w, h` as Int16, positions in
1/8 block), expanded to a 4-vertex strip in the vertex shader from `gl_VertexID` (vertex pulling, like Voxy's per-quad
records): 2.7× less memory than 4 vertices per quad. One `drawArraysInstanced` per visible direction range, opaque
front-to-back, transparent back-to-front, camera-relative positions. Frame: clear → terrain opaque → three.js scene
(characters, apples, effects, clouds, sky dome) → sun visibility queries → terrain transparent → `renderer.overlays`
(first-person arms) → sun glare. The sky is a mesh at the far plane (§7c), not `scene.background` (three.js would clear the
terrain again).

**Apples are instanced**: one `InstancedMesh` per apple part (8 draws for all apples), culled by distance (96 m) and
by the culling camera's frustum (the frozen one during `/freeze`).

**LOD distances** (`client/config/Options.js`). Real chunks (scale 1) are nearly all of the cost, so a preset says how far they go; beyond them a cell may be so many pixels wrong: scale `sc` takes over at
`d = sc · H / (4 · tan(fov/2) · E)` (H = screen height in CSS px, E = allowed error in px). A preset sets more than distances; changing one of its settings by hand makes it Custom.

| | Real chunks to | E | Draw distance | Pixel ratio | Antialiasing | Turned tiles |
|---|---|---|---|---|---|---|
| Flagship | 192 | 1 px | 5000 | 2 | on | on |
| Midrange (default) | 128 | 2 px | 5000 | 1.5 | on | on |
| Budget | 80 | 3 px | 3000 | 1 | off | off |

Each node then takes a share of that distance (`Options.need`): land without trees .75 of it, a wood all; between far levels quads count too; what no sight line reaches 40 %. Measured on 1569 nodes: trees make
far land look wrong about twice as soon, **how rough the ground is makes no difference**, because a far cell stands exactly as high as one of its columns.

**Far land is the real land made smaller** (`rust/src/far.rs`), after the idea of Voxy's mips. Every cell looks at 2 x 2 real columns, stands as high as their middle one and shows the block most of them show. Trees and camps are put
in block by block and a cell is there when enough of it is filled, just so many that all together hold as many blocks as the real things (a wood keeps its density, a crown its shape); trunks stay as thin as they are up to
scale 4. From scale 16 on a crown is part of the ground. Cells of 8 blocks and more stand in steps of a quarter cell, so neighbours merge. What players build and dig is there up to scale 16 (`TerrainRenderer.stale`: made again 2.5 s after a change).
Coordinates are whole blocks, so the three lowest bits of each number of a quad are free: they tell the shader which edges get corner shade, how thick plants stand (it paints them on) and how dark it is under trees (`Marks`).
Every face reaches under a pixel past its edges, or the sky shines through where a long one lies against several short ones.
**Walls**: for every height of the side of a cell `far.rs` asks which of the real columns one would see there from outside, and shows what that column has there: its top block at its top, then soil or rock, then the beds in the rock
(`Gen::below`). Grass from the rim of a cliff to its foot was what came of looking only at the two columns on the border of a cell. Posts (bamboo: less than half a block wide, `Blocks::thin`) are drawn as every other one of them a block wide,
which covers as much; and something flat on a solid cell (the leaves on a karst tower) is never dropped (`Crowns::choose`).

**What a hill hides** (`Sight` in far.rs, `occlusion.worker.js`): 720 directions around the eye, each walked outwards over ground and crowns; what no line meets is not drawn, and not made finer either. Asked again every 4 blocks
(20–40 ms in its worker on the build machine), but never for more than a sixth of one core; when the eye is 24 blocks away from the last answer everything is drawn. What it knows of the land is kept in cells as wide as a step of the line (3 % of the distance), seven levels of
256 x 256 around the eye that share their corners: a step to the side only adds a rim. (The first version took finer cells far apart, met others every time, and needed 170–600 ms on a phone.) It is asked once the rivers of the land are known (`known`), first for 700 blocks.
What was in sight within the last 8 s keeps its detail (`need`), or land along a ridge is made again and again. The answer is one bit per node (`sees`). Nodes are chosen anew at most ten times a second when only meshes or answers came (`lodSoon`); each remembers its four parts (`kids`).

**Cost and picture, before and after** (`node tools/dev/vc.mjs lod`; means of 6 views, 5 km, 900 x 410 at ratio 1.5, two mesh workers; "wrong" = pixels of the land up to 1400 blocks that visibly differ from real chunks, 5 views):

| | Quads drawn | Mesh memory | Mesh work | Wrong |
|---|---|---|---|---|
| Ultra → Flagship | 473k → 288k | 59 → 25 MB | 14.0 → 16.1 s | 13 → 8 % |
| Balanced → Midrange | 188k → 157k | 17.8 → 13.0 MB | 5.4 → 7.5 s | 29 → 14 % |
| Low → Budget (3 km) | 99k → 87k | 7.5 → 6.9 MB | 2.6 → 3.9 s | 37 → 20 % |

**What the looks cost** (frame time of the software renderer, so only a hint for a phone's GPU; picture = pixels that visibly change without it, wood / hills): antialiasing 61 % for < 1 % (edges count little in this measure; tile based
GPUs do it much cheaper), clouds 8–17 % for 1 / 12 %, trees far away 14 % for 1 / 10 %, smooth light 6 % for 4 / 12 %, see-through leaves 6 % for 11 / 2 %, turned tiles 5 % for 7 / 0 %, sun shadows 4 % for 45 / 5 %.

Measured in headless Chrome (same 3 viewpoints; main-thread ms of the render step, median): before 2.9 / 3.0 / 2.3 ms
with ~360 three.js draw calls; now 0.7 / 0.9 / 0.8 ms with ~10 three.js objects; terrain memory 16–20 MB → 8–14 MB
including far trees (7.4 MB without).

Cost of the looks, measured on the same 24 full-detail chunks (Node, one core): grass + see-through leaves raise
triangles from 120k to 240k (leaves ~+80k, grass ~+40k; each plant is 4 quads: 2 planes × 2 sides, the opaque pass
culls back faces). Greedy meshing still saves ~10 %; flat lighting halves the count. Texture turning costs no
triangles (a hash and `textureGrad` per pixel on flagged tiles).

Not done (yet): multi-draw (`WEBGL_multi_draw` cannot vary the per-quad buffer offset without base-instance support,
which phones lack; raw draws are already cheap), GPU-driven culling like Voxy (needs compute shaders: WebGPU)).

**Hiding the change of LOD.** A far node asks the generator for what one would really see (`under`): bare rock where the land falls at once, grass sides one above the other on a slope. Near and far level have the same corner shade, so both look alike where they meet, and nodes
cross-fade in half a second, pixel by pixel (`TerrainRenderer.swap/fading`, uniform `fade`, a Bayer pattern). `settle()` ends all fades: `vc.step` calls it, since a frozen game has no time for them.

**Water surfaces** of different height are blended in `rust/src/mesh.rs` (`liquids`): neighbours less than .65 apart share the heights of their corners (`corners`, `slant`), bigger steps keep a side, level water stays
flat merged pieces. The pattern on a surface comes from the place and the smooth current map only, never from one block's own slope (that is a seam at every block); `ripple` fades from still to running.
**Foam** of falling water: `game/currents/client.js` finds the feet of all falls near the camera and keeps them in `FoamMap.js` (distance to the nearest foot, water height there, height of the fall);
`foamAt` in TerrainPass.js draws it from that: lace and rings on the pool, threads and froth on the fall, the white edge at the top. Drops and mist are particles (`spray`). Anything that moves with
the current must go through `ripple`: velocity times time tears the pattern apart after a few minutes.

**Water** is drawn in the shader (`net`, `ripple` in `TerrainPass.js`): a net of light lines that is a function of the place in the world alone, so it has no seams. A river carries it along
by a smooth map of the current around the camera (`FlowMap.js`, filled by `game/currents/client.js`); water that runs down a slope has its direction in the 8 corner-shading bits of the quad
(`mesh.rs`, `flow`). Never rotate the pattern by a direction: far from the origin the smallest difference is another picture.

**Plants** lean away from the eight nearest bodies (`air.bodies`, uniform `bodies`, filled by `game/feel/client/plants.js`).

Shaders use `precision highp int`: with 16 bit integers (many phones) the hash that turns textures per block gives the same number everywhere.

## 7a. The Rust part, and threads

World generator, light, meshes, held light, shadow maps and sight lines are Rust (`rust/src`, no dependencies), compiled to WebAssembly by `node tools/rust.mjs` into
`shared/native/wasm.js`, **which is committed**: whoever does not touch Rust needs none, the APK and Node read the same file. `tools/check.sh` fails when it is not made from the
sources that are there. Everything else stays JavaScript: rules, numbers, names, how trees are drawn. So tuning a JSON or adding a block, tree or biome needs no Rust.

| File | What |
|---|---|
| `relief.rs`, `rivers.rs`, `terrain.rs`, `caves.rs`, `noise.rs` | the world (§7d) |
| `mesh.rs`, `far.rs`, `quads.rs`, `light.rs`, `blocks.rs` | chunks, far land + shadow maps + sight lines, the record of a quad, light, what is known about blocks |
| `feature.rs`, `json.rs`, `js.rs` | trees and camps (drawn by JavaScript when Rust asks for one: `env.feature`), the settings, JavaScript's rounding and hypot to the last bit |
| `lib.rs` | all that JavaScript can call |

**One instance = one world.** The module is compiled once (`shared/native/load.js`), its workers get it with their `init` message. `createTerrain` makes an instance and passes questions on;
`client/render/workers/native.js` adds meshes and light to it. Numbers come out in one array (`io`); views of the memory live until the next call, since it may grow.

**The same world as ever.** The generator took over from a JavaScript one, compared cell by cell (100 million cells, 8 seeds). `tools/tests/world.json` holds a fingerprint of it: a test fails when the
world changes; when that is meant, `node tools/tests/rust.test.mjs --write`. A column may only follow from the seed and its own place. (The old one broke this rule: it took the biome from numbers that a
question about a neighbour had overwritten, so now and then the server and the page saw another block.)

**Threads.** `SharedArrayBuffer` does not exist in Android's WebView, so threads share by handing over. The rivers of a tile (2 km) take 20,000 heights, and everybody needs them: `shared/worldgen/TileShare.js`
lets one thread work a tile out and gives it to the rest (50 KB). The page's share (`TerrainRenderer.tiles`) knows the mesher pool, the workers for shadows, culling, held light and colours, the page itself
and the server; `pump` gives a mesh to a worker only when its rivers are there, and has missing tiles made by different workers at the same time. Whoever lacks one works it out alone: nothing depends on it.
The server has a helper thread (`server/world/Generator.js`, `gen.worker.js`; Node: `server/node/gen.mjs`) which makes columns ahead, so a tick only puts them in place. Tests run without it.

**What it brought** (0.51.1 against 0.54.0, one core of the build machine unless told otherwise; the game in headless Chrome with a view of 5 km and two workers on two cores):

| | 0.51.1 | 0.54.0 | |
|---|---|---|---|
| Whole view built / playable after | 62–71 s / 15–16 s | 18–20 s / 9–10 s | 3.5× / 1.6× |
| Work of the mesh workers for it (two of them; with six) | 106–122 s (333–365 s) | 22–23 s (71–74 s) | 5× |
| First column of a new world (its rivers included) | 440–510 ms | 130–140 ms | 3.7× |
| Full-detail chunk, median | 73–85 ms | 17–22 ms | 4–5× |
| Far land, 25 nodes at scale 2 / 8 / 64 | 0.7 / 2.4 / 15 s | 0.09 / 0.4 / 3.4 s | 8× / 6× / 4.5× |
| Shadow map, 512² cells of 1 / 4 blocks | 4.8 / 17 s | 0.5 / 1.5 s | 10× / 12× |
| Sight lines of 1600 meshes, first / moving on | 5.3 / 1.5 s | 0.7 / 0.09 s | 7× / 17× |
| Light of a held torch, one step | 0.9 ms | 0.6 ms | hardly |
| Server, one player flying 60 blocks/s over new land: mean tick / worst / ticks over 50 ms in a minute | 15.5 ms / 213 ms / 123 | 2.1 ms / 58 ms / 2 | |

## 7b. Lighting

**The rules are Minecraft's** (`rust/src/light.rs` for the land; `shared/lighting/LightEngine.js` for the blocks of machines: `rust.test.mjs` checks that both say the same). Every cell has sky light (0–15) and block light
(0–15 per colour channel r, g, b). Sky light is 15 above the ground and stays 15 going straight down through clear
cells; everything else spreads by flood fill, losing `max(1, opacity)` per step. Opacity: full opaque cubes block,
leaves and water 1 (`blocks.json` / `liquids.json` `light`), everything else 0. Shaped blocks block light only through
faces they fill completely (a bottom slab stops light going down, not sideways). Torches emit 14 like Minecraft's, on
their brightest channel (`light.emit` in blocks.json: orange 14/9/3, pink 14/5/11, green 4/14/5); the three channels
spread independently, so lights of different colours mix and a coloured light gets a little more saturated with
distance (a channel with 9 dies out after 9 blocks). This is how Hytale stores light too (4 bits each for r, g, b, sky).

**Where it is computed.** The client already rebuilds a chunk's mesh from the generator + edits, so the light is
computed there too, from scratch, for each full-detail chunk: the mesher's voxel buffer covers the chunk plus a
15-block border (light reaches 14 blocks), the engine floods sky and block light over it, the mesher reads the result. Nothing stores light between jobs, so there is no removal pass and no
light bug can survive a re-mesh. Ideas taken from the Minecraft optimisation mods:
- Starlight: relight whole chunks instead of Minecraft's incremental queues, sky light initialised per column from the
  top and BFS seeded only where a lit column meets a darker one, flat arrays + an int ring queue, per-cell
  opacity/face masks prepared once per region (no shape lookups in the inner loop).
- Phosphor/Lithium-style: skip work that cannot matter - stone below the lowest
  cave floor, surface or edit of the region is marked solid without looking at it; nothing above the highest block is visited.
- C2ME: light runs in the mesher workers, in parallel, never on the main thread.
- Sodium's smooth-lighting pipeline (`rust/src/mesh.rs` `face_light`): per-vertex light = average of the 4 cells
  in front of the face around the corner (opaque cells skipped, the diagonal skipped when both sides are solid),
  AO = the classic 0fps rule from the same cells, the triangle diagonal flipped when that makes the shading symmetric.

An edit re-meshes the chunks within 15 blocks only when it can change light: the block/state or liquid presence changed
**and** there is light around it (the main thread keeps each chunk's light in a `LightField`) or it is an emitter. Sand
avalanches on a dark sea floor therefore re-mesh one chunk, not four.

**Vertex format.** Full-detail chunks use lit quad records, 24 bytes: the 12-byte position record + per corner block
light r, g, b and sky light in half levels (5 bits each) + 2-bit AO per corner + the diagonal flip bit. Greedy meshing
still merges faces whose 4 corners are equal (open ground in daylight, walls in the dark); faces with a gradient stay
single. Far LOD keeps 12-byte flat records and open sky light. Cost measured on the 3 benchmark views: terrain memory
9.6 / 15.1 / 17.4 MB (was 8.2 / 12.7 / 13.6), triangles +5–10 %, main-thread render 0.9 / 0.9 / 1.0 ms (was 0.7 / 0.9 /
0.8). "Smooth lighting" off in ⚙
uses flat per-face light without AO: almost the old quad count and faster meshing.

**Shading** (`TerrainPass` fragment shader, same formula in `Lighting.lightColor` for entities): Minecraft's lightmap
curve `f / (4 − 3f)` per channel, `sky · (ambient colour + sun or moon colour · angle · shadow) + block` (sky and block light add up, like Minecraft), the Brightness
setting (Minecraft's gamma: mix towards `1 − (1 − x)⁴`), a 4 % ambient floor, then the per-face shade and AO
(`0.4 + 0.2 · ao`, Minecraft's values, scaled by the AO strength setting). `/dark` fades the sun to 0 (sky and fog
turn night blue); `/sun az el` aims the sun for the "Directional sun" option, which shades sky light by the angle to
the sun instead of the fixed face shades (no shadows: those need a shadow-map pass, see below).
The day/night cycle runs by default (`rules.time`: 600 s per day, a new world starts at 08:30; `/cycle seconds` changes it);
the ambient and sun colours of each moment come from `sky.json` (§7c). The sun turns a full
circle east → west; below the horizon the moon lights from the opposite side; sky light is shaded by that direction
while the cycle runs. `/cycle 0` = off (noon; then `/sun az el` aims the sun and the sky takes the colours of that height). The time of day belongs to the server (`game/time`: `/cycle`, `/time hh:mm`); clients get it
on joining, on every change and every 10 s, and advance it locally in between.

**Sun shadows** (`client/render/workers/shadow.worker.js`, `client/render/lighting/SunShadows.js`): a horizon map. For
every column of a heightmap around the camera the worker computes S, the height above which a point sees the sun, in
one sweep from the sun's side: `S(p) = max(top(p), S(p + one step towards the sun) − step · tan(elevation))`. A
mountain's shadow reaches as far as it is tall, a tree casts a tree-sized one, and the shader tests a pixel with ONE
texel fetch (half a block in front of the face: lit when above S). Two levels: 512 × 512 columns of 1 block around the
camera (trees, buildings, edits) inside 512 × 512 cells of 4 blocks (mountains ~1 km away); the fine level continues
the coarse level's shadows at its border. Heightmaps are rebuilt when the camera moved 96 / 384 blocks or (debounced)
after edits; the sweep (~10–20 ms in the worker for both levels) reruns when the light moved 0.25°, at most 10×/s.
Shadowed sky light keeps the 45 % ambient part of directional shading. Entities use the CPU copy.
Why not ray tracing through an octree: a sparse voxel octree / 3D DDA per pixel would give exact 3D shadows (light
under a canopy, overhangs), but needs the world on the GPU and dozens of dependent fetches per pixel - too much for
phone GPUs in WebGL2. The horizon map is the 2.5D equivalent with the work done once per sun step instead of per
pixel; its limit is that anything under the top of a column (under a tree, under an overhang) counts as shadowed by it.
A small 3D occupancy box near the player (like the dynamic-light box) could add exact close-range shadows later.
The sun/moon's directional term fades out over the last ~11° above the horizon, so dusk and dawn have no jump.

Shaped blocks that fill all 6 faces (full sand, 8 snow layers) count as opaque cubes for light, so smooth lighting never
averages in their dark inside.

**Dynamic light** (held torches, `client/render/lighting/DynamicLight.js`). LambDynamicLights and OptiFine raise light
levels around a moving source and re-mesh the chunk sections it touches (chunk rebuilds while you walk); shader packs
light per pixel by distance, which shines through walls. Here a worker floods light from every held torch through a
32³ box around the camera with the same rules as the light engine, in 1/16 levels seeded from the exact hand position
(so it moves smoothly), and the terrain shader samples the box with linear filtering, half a block in front of each
face (stored as a 2D texture of 32 stacked slices, mixed between two slices in the shader: a real 3D texture lost the
GL context on a phone) (Canvas's colored-lights mod samples its light data the same way). Walls block it, it goes round
corners and through doors, and no chunk is re-meshed. A new box is computed when a source moves 1/4 block, the camera
leaves the middle of the box or an edit touches it (~1–3 ms in the worker; the voxel data is reused while only the
sources move). Other players' held items arrive in their replicated `avatar` component (`held`); sources are added
per frame through `system:lighting.addSource` (`game/player/client/heldLight.js`).

**Machines** (`game/physics/gridLight.js`, `gridView` in `game/physics/client.js`). Torches (and whatever else lights the world) work on a machine in two ways.
Whenever its blocks change, the world's light engine runs over the machine's own cells and the result is baked into its mesh (attribute `glow`: smooth
light and corner shading per vertex, like the terrain's), so its walls block the light and it turns with the machine; the light of the place it is in is one value for all of it (uniforms,
`Lighting.parts` / `mix`). On the world around it shines as dynamic light, like a held torch: `light.addSource(x, y, z, emit, machine)` every frame, at most 16 per
machine. With machines around the box is 48³ instead of 32³. The machine leaves its own sources out when it asks for the dynamic light it stands in
(`light.others`), or they would count twice. Not done: a machine's walls do not stop the light it throws on the world.
Server (`game/physics/server.js`): a torch is linked only to the block it hangs on (`holds`), goes with it, comes along with the wrench both ways, and water puts it out.

**Entities** (characters, first-person arms, apples, arrows) take the light at their position from the `LightField`
and the dynamic box, through the same formula, as a colour multiplier (`tintObject` clones a mesh's material once).
Torch models and flames are fullbright.

**Torches** are blocks with `"shape": "torch"`, `"render": "model"`: no collision, standing (state 0) or on a wall
(1–4 = side of the supporting block). They are drawn by `game/torches/torchView.js` with instancing (sticks, flame
heads, camera-facing glow quads: 3 draws for all torches), not by the mesher. Server rules (`game/torches/
attachments.js`, Minecraft's): placed only on a full face (top or side, never a ceiling, never into water), broken when
the supporting block goes, washed away when water flows into their cell.

Not done: light in far LOD (sky only
today; Distant Horizons stores block light in its LOD data), fire as a light source (`light.emit` on a per-face fire
needs a design decision).

## 7c. Sky, clouds, weather, glare

**State.** `game/time` owns the clock, `game/weather` the weather: `{t, kind, cover, gloom, wind, fall, rainbow, ox, oz}` in one message
(on joining, on change, every 10 s), advanced locally by the same `WeatherState` in between. Kinds (`weather.json`): clear,
cloudy, rain, storm; each says how long it lasts and what follows, so the weather changes by itself. `/weather kind [now] | auto |
hold`, `/lightning`. What it does to the world and to players: §7d.

**Sun path** (`shared/atmosphere/atmosphere.js` `sunAngle`): slows down near the horizon, so dawn and sunset last ~1.8x longer.

**Colours** (`sky.json`, `client/render/sky/SkyPalette.js`): keys along the sun's path give gradient, glow around the sun,
ambient and sun light, cloud colours and stars. Everything reads the same record, so sky, haze, clouds, light and glare always
agree. **Biomes**: profiles (own keys, or `extends` + `tint`) blend by weight over `blendSeconds`. The generator's
`biomeAt(x, z)` → `[[name, weight], ...]` picks them through `biomes` in `sky.json`, and the sky
follows the camera (`biomes` maps the placeholder biomes to `default` and `frost`). `/sky blossom | mystic | ashen` previews one.

**Drawing** (`client/render/sky/`): `SkyDome` (gradient, pixel sun, two moons, turning stars, high streaky clouds, dithered),
`Clouds` (3D blocks: a tiling 256² map of 12-block cells, rank-equalised so cover is exact; 64 meshes reused for every repeat,
re-meshed a few per frame when the cover changes; opaque, so they hide the sun; mist when the camera is inside), `skyShader.js`
(`skyAt(dir)` in GLSL, shared: far terrain and clouds fade into the sky behind them, water mirrors it). Cloud shadows on the ground
sample the same map in `TerrainPass`.

**Sun glare** (`SunGlare.js`) is a gameplay obstacle: 12 occlusion queries over the sun's disc measure how much of it terrain,
leaves, characters and clouds leave visible; the last overlay washes the screen out around it. No off switch, only the rays and
lens ghosts are optional.

**Airflow strings** (`game/weather/airflow.js`): up to 58 ribbons in one draw call, moved by the `Wind` service itself. Number, speed
and opacity follow the wind's speed; updrafts are warm coloured; natural wind only shows under open sky. A string asks for the wind ten times a second, not every frame: each question looks for fire below, block by block. Hair, capes and
skirts feel the same wind (`secondary` in `game/avatar/client/models.js`). Models with `m.soft` (the succubus) have chest and hair on weights that hang in the world (`game/avatar/client/soft.js`): every bend, turn and leap of a clip moves them, no clip has to say so.

## 7d. Biomes, weather in the world, ambience

**The shape of the land decides everything** (worldgen v2: `rust/src/relief.rs`, used by `terrain.rs`; numbers in `worldgen.json` `relief`).
Slow maps on a cached 16-block grid, in bent coordinates: continentalness `c` (scale `continent`, 6000: continents of 5 to 20 km, as in
Tectonic), erosion `e`, weirdness `w`, temperature `t` and humidity `m`. Height = sea level + coast curve over `c` (`coast`) + hills scaled by
erosion + mountains + plateaus. Mountains grow where erosion is low and the land is far enough inland (`mountainErosion`, `mountainCoast`): a
ridged multifractal with soft crests whose octaves are damped by the slope of the ones before (`erode`, from noise derivatives), then a gully
filter that cuts small valleys down the slope (stripes across it on a jittered grid, two octaves). Plateaus where `w` is high; a soft cap above 200.
`roof()` puts a second layer of ground over some columns (floating islands, and rock bridges over mountains): `T.roofAt(x, z)`.

**Water**: the sea at `SEA`; lakes, one per `lakeCell` at most, a bowl under their own level with the rim raised to level + 1 so the lake
is closed; ponds the same, small. **Rivers** (`rust/src/rivers.rs`, `worldgen.json` relief.rivers) are a drainage network on a grid of
jittered nodes (`grid` blocks): every node runs to its lowest neighbour on land smoothed over 5 x 5 nodes, out of a hollow straight to the
nearest lower node within `escape` (a gorge through the rim), and where there is none the river ends in a pool: a lake of its own,
as big as the river that fills it (`pool`: smallest, largest, per block of width); inside it the pool's level wins over the rivers running in.
Every piece meanders (`meander`: whole waves across the curve, zero at both ends and the middle where side rivers join, bigger on
long pieces), so no river runs straight. A piece is built in every tile its curve reaches.
Rain gathers downstream (Kahn order); at `min` a node is a river, as wide as the square root of what it carries. The surface stands
`incision` below the ground and never rises downstream; each node owns a curved piece with its own slope, and where the drop is more than
`slope` x length + `fall` the piece ends in a waterfall (and a new stretch, `part`). Worked out in tiles of `tile` nodes with a `margin`
from local land only, so rivers agree across tile edges. relief.rs carves the bed, valley walls (`wall`) and sloping banks where the
land dips below the river (`levee`, no walls). `T.dry()` is what `/go` searches (all but river biomes), then it checks the real world. `T.course(x, z)` = {direction, top, part, fall, pool, ...}; `T.courseFalls(x, z, r)` the
columns under fall edges. River water is real water at the river's own height (the top cell partly full), `falling_water` under falls;
Courses.js reads the generator (`courses.gen`, `genFalls`), so currents, wheels and dams work on every river (see "Rivers that go
downhill"). `T.waterAt(x, z)` = the column's water level, 0 if dry. `fill`, `genPacked`, the far mesher (`far.rs`) and
the liquids all go by it. `T.dry()` is the same world without rivers (fast for looking far and wide: `/go`). `worldgen.test.mjs` checks
that lakes are level and closed, rivers never rise downstream, end in the sea, a lake or a pool, hold in their banks, agree across tiles,
and have falls.
**Ground by slope** (biomes.json `ground`, `strata`, `treeLine`): over a lattice slope (`fieldsAt().ground`; mountains have a median
of 0.4) of `rock`, wandering by `patchy`, the top is the biome's cliff block
(`snowRock` in snow: snow does not stay on steep faces), scree gravel below that, gravel bars on river banks; beds of rock (limestone,
granite) at heights that tilt from place to place, down to `depth` below the surface; trees thin out over `fade` blocks below the tree
line and stand thicker along rivers. In relief.rs: stepped cliffs in some mountain ranges (`terrace`), a shallow coastal shelf (`coast`),
and a rain shadow (`shadow`: humidity drops east of ranges, the wind is from the west, worked out on the slow 16-block maps).
**Grass and leaves are tinted per biome** (biomes.json `grass`, `leaves`, from tools/dev/biomes.py `GRASS` by temperature and humidity, with
overrides): one grass block and plain leaves; `TintView.js` has `field.worker.js` paint a fine and a coarse colour map around the
camera (biome colour per texel, blurred, water left out) and the terrain shader multiplies tinted tiles by it (texture units 9 and 10;
which tiles are grass, grass-side green or leaves is a lookup on unit 11 from `tintKinds`). Other leaves (maple, cherry, birch...) keep
their own colours. **Biome borders** wobble: `looks(x, z)` takes a neighbour's blocks, trees and plants from a point up to about 11 blocks away, moved by a
smooth noise (never a random point per block, which speckles). **Biome size**: biomes go by the land's broad height (about
24 blocks) for temperature and classes, and by the broad slope (about 32 blocks; both `steepness` in terrain.rs) for steep and cliff-coast land, so a bump
or one steep step does not make a new biome; the open land (biomes.json `landFamily`) shares one choice.

**Biomes are chosen by the relief, never the other way round** (`biomes.json` `list`, written by `tools/dev/biomes.py`; `make` and
`choose` in terrain.rs). 150 realistic and cinematic biomes, picked from Terralith, Regions Unexplored, Biomes O' Plenty, Nature's Spirit,
Wythers' Expanded Ecosphere and Minecraft. First the land says what kind of place a column is: deep sea, sea, river, lake, crater lake, beach,
cliff coast, island, wetland (ponds), lowland, hills, highland, plateau, steep, mountain, peak, volcano, the ash land around one, or a lone rock dome.
Slope for this comes from heights on a cached 8-block lattice, so classes do not speckle. Of the biomes that list the class, those whose
`at` ranges fit (`t` lowered by `lapse` per 100 blocks of height, `m`, and optionally `c`, `e`, `w`, `alt`) share it: bent cells of
`relief.biomeCell` blocks rank all biomes at random by `weight`, and the best ranked that fits wins, so a biome keeps its ground across
hills and valleys. If none fits, the nearest in temperature and humidity. A biome gives blocks (top, soil, body, cliff, bed under water,
crater floor), trees, plants, sky, weather and temperature; it does not change the height.
**Landforms in the relief** (`relief.rs`): ponds (small lakes with one level each) in low wet flat land, dunes in hot dry low land, and rare
spots (`spotCell`, `spotChance`): volcano cones with a crater (magma, or a crater lake for calderas) and lone domes of rock on flat dry land.
`T.spots(x, z, r)` lists them (`/go` uses it). Floating islands and rock bridges are off (`relief.sky`).
`T.fieldsAt(x, z)` gives all of these numbers for a column, with its class; `/biome` prints them and the stats overlay shows the biome; debug menu, Show, "Colour the land by" paints them on the terrain
(`client/render/workers/field.worker.js` paints two maps, `FieldView.js` hands them to the shader on texture units 7 and 8, colours in
`fieldColours.js`). `worldgen.biomes = null` gives the classic terrain (the mechanics tests use it).
Limits: block ids < 255 (the mesher packs them in a byte, 255 = far water) and 256 tiles.

**Tree and building shapes**: `features.js` (first set), `flora.js` (every species as a `FAMILY` of shapes, props, hanging things) and
`structures.js` (only the goblin camp is left). `features(defs, packOf)` builds a shape's variants the first time it is asked for; `name~` is the same
under snow, which snow biomes ask for by themselves. No tree may reach further than 9 blocks, no landmark further than 17.
The seed is random on every start (`newSeed`), `?seed=N` / `--seed N` fixes it; tests use seed 0.

**Combat** (`game/combat`): `shared.js` holds the moves (timing, arc, reach, damage, hit-stop, trail). The client starts a move in the frame of the press,
buffers early presses, finds the hits itself and shows them at once; the server checks weapon, timing and distance, then calls
`harm.hurt(entity, damage, {from, kb, up, by, kind})`, the one way to hurt anybody (`docs/RULES.md`). `harm.attack` is the moment somebody hits a player: one
whose `dodgeT` runs is missed and gets `perfect`. Hearts: `vitals.hp` in game/survival. There is no screen shake in combat on purpose.

**Glow**: tiles of blocks that emit light 6 or more get tile flag 8 (BlockRegistry) and their bright pixels ignore darkness in the terrain shader.

**Sand layers are off** (`blocks.json` `layeredSand: false`): sand is a plain cube; the automaton, shapes and tests are kept, the switch brings them back.

**What may stand in a landscape.** Under the open sky a biome lists only what makes the view better: trees, a rare grand old tree (`*_grand`), a
boulder. The only structure is the goblin camp (`landmarks.camps`). `flora.js` `OPEN` drops stumps, fallen logs, dead and half-grown trees
there; caves still use the full `FAMILY`. `grove()` gathers trees in groves with glades between; `plantOf` gives every flower its own broad drifts.

**Caves** (`rust/src/caves.rs`, `biomes.json` `caves`, one plain kind for now: the cave biomes are gone): a second world of columns: each has a floor and a ceiling (nothing where they meet) from 2D
noise that opens up around the middle of every cave biome cell, so the halls are large and joined and generating them is cheap.
`T.caves.at(x, z)` → `{f, k, b}`, `T.under(x, y, z)` → cave biome or null, `T.zone(x, y, z)` → the biome of a point on either layer. Entrances
(`entrance(ci, cj)`): one per 190-block cell at most, kept inside it, so a column only asks its own cell.
Drawing: the mesher marks sections that lie wholly under the ground (`cave`); `TerrainRenderer.otherLayer` skips them from above unless close
or near an entrance, and skips the surface from below. The occlusion worker only knows the surface, so it is not asked underground.
`sky.air.cave` = the biome's faint light (terrain shader, `Lighting.lightColor`); `sky.hidden` = no daylight reaches the eye.

**Survival** (`game/survival`, `survival.json`): the server works out the felt temperature (biome, height, hour, weather, wetness, shade, fire, held
light, outfit, eaten plants), exposure, breath, sparks → component `vitals` (owner only) and `plight` (everyone: shivering, ice, sparks).
Faint → `faint` message → 3.5 s of falling over (deaths.js) → back to the last safe place. Lightning hurts by distance, flames and hot blocks set
you alight (`V.burn`, half a heart per second). What costs hearts comes through `system:harm`; survival says what a player makes of it (`harm.group('player', ...)`).
Movement (`movement.js`): `sticky` and `mire` blocks, `b.slowed` (status, e.g. silk), `b.weak`, `b.grav` (low gravity).

**Ground feel** (`blocks.json` `slip`, `bounce`, `slow`, `hot`, `thorns` → typed arrays in BlockRegistry → `movement.js`): predicted, no server work. Bodies feel `slip` and `bounce` too (game/physics).

**Weather in the world** (`game/weather/server.js`): `WeatherState.local(x, y, z)` says what falls at a place (rain, snow, sand, ash) from biome and
height. Rain soaks (`wet` 0..100 on everybody and everything: heavier, faster stamina loss, no fire above 60, shocks from further away) and puts
fires out; snow lays layers; lightning picks high places, and `metal` (every conducting block somebody placed) draws it: `call()` sends `crackle` and strikes 1.7 s later. It emits `lightning` (fire, shock and TNT listen; sand becomes
glass); a sandstorm is an extra gust in the wind source, and `movement.js` lets wind above `rules.player.gale` shove walkers.

**TNT** (`game/tnt`): `prime` turns the block into a body with a `primed` fuse, `explode` removes blocks by distance and hardness, chains, burns,
throws. Tuning: `rules.tnt`.

**Animals** (`game/critters`; the world has only goblins and trolls for now, the old animals live on in `tools/tests/animals.json` as test bodies): `critters.json` says how each kind moves; `server.js` is the brain (4 thoughts a second, staggered) and spawns by biome
around players; `models.js` holds the shapes as boxes; `client.js` draws every box of every animal as instances of one cube: two draw calls.
Idle acts per kind (`DOES`), blinking, breathing, sleeping and young ones are client only. `hunt`, `guard`, `bite`, `fears` in critters.json make a hunter.

**Ambience** (`game/ambience`, client only; remove it and nothing breaks): `air` (fog, precipitation, wet ground, aurora, rainbow, lens, light shafts),
`waterFx`, `feet`, `building`, `drifting` (biome particles), `volcano`, `sounds`. Services it shares: `particles` and `decals`, `fall`
(`client/render/fx/`: one instanced draw call each), `sound` (`client/audio/Sound.js`: everything is synthesised, no files).
Events any module may emit: `shake` (0..1), `flash` ([r,g,b], amount, fade), `kick` (small camera nod).

**Frame** (`client/render/Frame.js`): the world is drawn into an own framebuffer when antialiasing or a screen effect needs it, so antialiasing is a live
setting. Effects are plain numbers in `renderer.frame.fx`; with none active and antialiasing off there is no extra pass.

### Goblins (`game/goblins`)
- **Body and mind are apart.** Health, collisions and being hurt belong to the animal (`game/critters`, kind `goblin`). `game/goblins/server.js`
  adopts every goblin (`m.own`), so critters skips its own brain and only moves the body. Modes: idle (one job at a time: sit, eat, sleep,
  stroll, dance, chat in pairs), alert, fight. Component `goblin {look, weapon, act, say}` is all a client needs.
- **Camps** (which landmark, how many live there, when a lost one is replaced: spawn.json `homes`) are the landmark `goblin_camp` (`shared/worldgen/goblincamp.js`: the blocks, and the beds, seats and fire the server uses).
  `Terrain.goblinCamp` picks the flattest of five places in a cell; `biomes.json` `landmarks.camps` is how many cells try.
  The stash is an entity (`stash {items}`, a count per weapon kind); a dead goblin's weapon is an entity too (`loot`).
- **Looks** come from the seed `look` (odd = female): an ordinary appearance record on the players' character model, so hair, skirts and chest
  use the same springs. `looks.js` `bake()` melts the small boxes into about 18 meshes per goblin.
- **Damage** (`game/combat/shared.js`): `BODY` .5 and `HEAD` 1 multiply every sword blow and arrow. `critters.json` `head` = [forward, height,
  radius]. Arrows hit the head by geometry, the sword by moves with `over` (chop and slam: they come from above).
- **What it does** is one byte, `act`: an ACT, or GEST + a gesture, + SITTING. **What it holds** is one byte, `weapon`: kind + STOWED, LIT, DONE.
  Kinds and numbers are the `WEAPONS` table in `shared.js` (a new weapon = a row there, a model in `client/things.js`, a stance in `client.js`).
- **Weapons obey chemistry** (twice a second): wood catches fire from flames, embers and lava, burns down and is gone; rain and water put it
  out; a burning weapon sets you alight; metal (the pan) draws a shock; a shock makes a goblin drop what it holds; a chicken leg roasts.
- **Getting about** (server.js `go`, `drift`, over `minds.legs`): straight on where that is possible, else along a way that is searched for (`game/critters/path.js`, measures
  `GOBLIN`: one block wide, vaults two up; fire costs extra). `go` = to a place, `drift` = roughly that way (circling, fleeing) but only where there is ground. No way at all sets `noway`: then
  they throw stones and jeer, or do something else. Never set `m.sp` with a bare `m.yaw` against the world: that is how they got stuck. Check with `tools/dev/walkers.mjs` (`meter`) and `walk.test.mjs`.
- `PLANS` (`goblincamp.js`): four kinds (hides, war,
  shaman, trappers) turned four ways; the landmark's variant is the plan's number, and the `stash` component tells it to clients.
- **Fear**: below 38% health those with `brave` < .45 run (`panic`), often dropping their weapon, and stay `scared` for a while.
- **Room and heat** (`server.js`): `apart` pushes goblins off each other (whoever has a seat or bed keeps it), `spare`/`clear` pick free places,
  `wary` steers around flames, hot blocks and burning weapons; about one in twelve is `clumsy` and does not look.
- **Sword moves**: the clips of group `sword` (`client/anim/clips/hands.js`); `game/combat/poses.js` says which one and which second, and draws the ghosts behind it.
**Friendship** (`bonds.js`): gifts and mercy count up trust per player and camp (`game/relations`: the camp is the group `camp:<key>`, one that likes you itself stays out of its camp's fights) (peace while an apple is in the hand, one that follows, a welcome in the camp), a blow ends it. It also holds
what goblins feel about each other (comfort, joining a dance, waving back) and what they do about a troll (horn, all together or run).

## 8. Where to change what

| I want to… | Change |
|---|---|
| Add a feature / system | a module: `game/<name>/module.js` + `server.js` and/or `client.js`, one line in `game/modules.js` (`docs/MODULES.md`) |
| Add a block | `shared/resources/blocks.json` with a `material` (+ a tile in `tiles` and a painter in `client/render/textures/painters.js` for a new texture). It appears in the inventory automatically. |
| Change what hurts, how much, add armour | `shared/resources/harm.json`, material property `resists` (`docs/RULES.md`) |
| Make a block do something when tapped | `tap` in blocks.json and `use.block(name, ...)` in a server system (`docs/RULES.md`) |
| Change a sound or particles of a moment | `shared/resources/effects.json` |
| Add a block shape | a file in `shared/world/shapes/` and a line in its `index.js` |
| How far a slimeball reaches, how fast it pulls | `rules.json` "glue" |
| Which cogs mesh, where a tapped one goes | `shared/world/rotors.js` |
| Belts: where they can run, their shape | `shared/world/belts.js` (numbers: `rules.json` "belts") |
| How long a button stays pressed, how far weak current runs | `rules.json` "switches" |
| How strong rivers, water wheels, windmills and generators are | `rules.json` "current", "rotation" |
| Whether a piston can move a block, sticky blocks | `blocks.json`: `"push": "never"`, `"glue": true` |
| A small (1/8) version of a block | `blocks.json`: `"shape": "chunks"`, the same `material` and textures, `fullBlock` |
| Make something burn, conduct, melt, cook | its material in `materials.json` (or a block's `props` override) |
| A new interaction between an element and a material | an entry in `reactions.json`; a new effect = `chemistry.effect(name, fn)` in a server system (`docs/CHEMISTRY.md`) |
| A new element (cold, poison…) | a module with a `cellStates` layer and a body component, `matter.element(...)`, a client view (`docs/CHEMISTRY.md`) |
| What an animal, item, outfit or weapon is made of | `material` / `props` in `critters.json`, `items.json`, `appearance.json`, `game/goblins/shared.js` |
| Try chemistry on whatever is around | `/chem fire\|wet\|dry\|shock [radius]` |
| A new kind of thrown / dropped / flying thing | a prefab in `entities.json` (`phys`, `pickup`, `lifetime`, `material`) + a client view if it needs a model |
| State the clients must see | a replicated component (`components` with `sync`) or a cell-state layer, never a custom sync message |
| A one-off event for clients | a message in the module's `messages` |
| An item that does something | `items.json` entry with `"action": "x"` + `actions.register('x', (session, msg, item) => …)` in a server system |
| A console command that changes the game | `commands.register(...)` in a server system (`op: true` for operators only) |
| A console command that only changes this client's view | `console.register(...)` in a client system (`game/debug/client/commands.js`) |
| Something that changes slowly by itself | `randomTick.onBlock(id, fn)` in a server system, or a `randomTick` reaction |
| Gameplay numbers | `rules.json`; per entity kind: `entities.json`; per material: `materials.json` |
| What a troll walks right through | `crumples` in `materials.json` |
| How far a material can overhang / whether it is ground | `support`, `ground`, `brittle`, `weak` in `materials.json` (`game/structure`) |
| Glider feel, updraft strength | `rules.glider`, `rules.fire.updraft` |
| Physics feel (gravity, drag, buoyancy, balloons, wheels, tree tipping, limits) | `rules.physics`; mass per material: `density` in `materials.json` |
| A block that does something in a machine | `machine` in `blocks.json` (wheel, lift, burner) + its handling in `game/physics/server.js` (`gridColliders`, `forces`) |
| Something that pushes or lifts things in the air | a wind source: `wind.addSource(fn)` in a system on both sides (like `game/fire/updraft.js`) |
| How water passes a block shape | `open` masks in `shared/world/shapes.js` (computed from the shape's boxes; nothing to set by hand) |
| HUD / widgets | `client/ui/` (read `UiState` keys; systems never touch the DOM) |
| Move the player from the server | `system:players`.`teleport(session, x, y, z)` / `push(session, vx, vy, vz)` |
| Anticheat | `server/anticheat/Validator.js` |
| Server settings, operators | `shared/resources/server.json` (`opsByDefault`, `firstPlayerIsOp`, `port`) |
| Sky colours, sunsets, a biome's sky | `shared/resources/sky.json` (§7c) |
| Weather kinds, wind strength, cloud cover | `shared/resources/weather.json` |
| A biome (above or below), its trees, plants, animals, air | `shared/resources/biomes.json`, shapes in `shared/worldgen/features.js`, `flora.js`, `structures.js` (§7d) |
| Heat, cold, breath, what outfits are worth | `shared/resources/survival.json` (§7d) |
| An animal | `shared/resources/critters.json` + its boxes in `game/critters/models.js` |
| How strong TNT is | `rules.tnt` |
| A sound | a case in `client/audio/Sound.js` `play()` |
| Length of a day | `rules.time` |
| An icon | a 16x16 grid in `client/ui/icons.js` (or a PNG in `client/ui/icons/`) |
| Base terrain, rivers, ores | `worldgen.json` first; else `rust/src/` (relief, rivers, terrain, caves), then `node tools/rust.mjs` (keep it deterministic, §7a) |
| How many rivers, how wide, waterfalls, banks | `worldgen.json` relief.rivers (`rust/src/rivers.rs`) |
| Grass and leaf colour of a biome | `tools/dev/biomes.py` (`GRASS`, per-biome `grass=` / `leaves=`), run it |
| Bare rock, scree, beds of rock, tree line | `biomes.json` `ground`, `strata`, `treeLine` |
| Stepped cliffs, coastal shelf, rain shadow | `worldgen.json` relief.terrace, relief.coast, relief.shadow |
| Meshing, light rules, shadows, sight lines | `rust/src/` (mesh, far, light, quads), then `node tools/rust.mjs` (§7a, §7b) |
| What is drawn, LOD, shaders | `client/render/terrain/` (§7) |
| How something moves | its clip in `client/anim/clips/` (first person: `client/anim/fp.js`); guide and style: `docs/ANIMATION.md`; look: `/zoo`, `vc.mjs clips`, `vc.mjs eye` |
| When a player moves how, climbing, emotes, first person | `game/player/client/character.js`, `life.js`, `climb.js`, `emote.js`, `face.js`, `body.js`, `viewmodel.js`; films: `vc.mjs anims` |
| Slow motion, speed, vibration, voices, ground marks, plants | `game/feel/client/` (nothing there changes the rules) |
| Music | `Sound.js` `score()` (calm, tense, fight), chosen in `game/ambience/client/sounds.js` |
| A feeling, an eye shape | numbers in `appearance.json` (`expressions`, `eyes`); how they move and are drawn: `client/render/models/face.js`; who feels what: `game/player/client/face.js`, `mood` in goblins/client.js, trolls/client.js |
| A hairstyle, outfit, ear, tail, hat | an entry in `appearance.json` + its painter in `game/avatar/client/paint.js` and/or its 3D part in `parts.js` (§12) |

## 9. Debugging

⌨ opens the console. Local (view) commands: `/help`, `/freeze` (keep culling and LOD where the camera is now, then
fly around to inspect), `/hitbox`, `/chunk`, `/stats`, `/pos`, `/seed`, `/net` (bytes in/out), `/dark`, `/sun az el`,
`/light`. Server commands (forwarded; operators only where marked): `/fly`*, `/noclip`* (flight is an ability the
server grants; double-tap jump switches flying/walking), `/tp position`* = `/go`*, `/cycle s`*, `/time hh:mm`*,
`/fill position position block [state]`* (up to 32768 cells), `/water position [position] [eighths]`*, `/spawn /list /kill /clear mobs`*, `/who`. While flying, jump = up and ⤓ = down. ⚙ = Project 1's performance menu (with per-system timings).
**Things and arguments** (`server/services/Commands.js`; places: `game/debug/places.js`, mobs: `game/critters/server.js`). Always `/verb thing`; places, mobs and players are things. A thing alone does its usual verb: a place `position`, a mob `spawn`, a
list `list`. A command says what it takes in `args` (`position mobs thing number word rest`, `?` = optional), so all read them alike. A position is `x y z` or one word: the nearest place, mob or player, or a sum (`shared/expression.js`: `me+20`, `me+0,20,0`,
`(me+river)/2`, `me.x river.y+5 ~`); mobs are added and taken away (`goblin+me`, `mobs-goblin.1`, `goblin.3` = the three nearest). At the beginning of a line the name of a mob makes a new one (`/sheep + me`, `/sheep 3 + me`); all that are there: `/list sheep + me`. A slash after a space starts the next command, which gets the list of the one before (`/sheep + me /go river`): `run` returns `{text, list}`, and a command takes
one as its `mobs` or with `subject: true`. Mobs are carried by `system:critters`.`place` (event `mobPlaced`; `m.keep`: not forgotten until the players have arrived). New thing: `commands.thing(name, {kind, find | list + make})`. Test: `commands.test.mjs`.
⚙ › Debug views: *Colour LOD levels* tints terrain by chunk scale (1x green, 2x cyan, 4x blue, 8x violet, 16x magenta,
32x orange, 64x red); *Colour greedy-meshed quads* gives every merged quad its own colour and single-block faces grey,
with dark quad edges (both on: LOD colours, singles darker). Only the terrain pass: entities and physics grids are not tinted.
Errors show in a red box naming the system and module. `globalThis.vibecraft` = `{container, scheduler, net}`.

**Local network play (one Wi-Fi, the Android app).** `client/net/lan.js` over the native `window.Lan`
(`platform/android/java/app/vibecraft/Lan.java`, plain Java, tested on a desktop JVM by `tools/tests/java/LanTest.java`):
- On start the page broadcasts `VCQ1` on UDP port 8125 for about a second (three probes; the app holds a Wi-Fi
  multicast lock so broadcasts are received). Hosts answer `VCH1 <port> <fingerprint> <name>`. The page joins the
  first host with its own protocol fingerprint (same game version); a host with another version is ignored.
- **Guest**: the host connection (TCP, 4-byte length + encoded message, the same bytes as every transport) is a
  `NativeTransport` in place of the server worker. If the host goes away the guest is told so.
- **Host**: starts the server worker as in single player, listens on TCP 8124 (or any free port) and answers
  discovery. Each player who connects gets a `MessageChannel` to the worker (`{lan: 'open', id}` + port;
  `server/main.worker.js` adds it as one more client) and the page relays bytes between the socket and the channel.
  The host is the first player, so it is the operator.
- The page polls native events every 8 ms (`o <id> <ip>`, `m <id> <base64>`, `c <id>`); native calls only enqueue, so a
  slow phone never blocks the game. Players joining and leaving are announced to everyone (`say`).
- Limits: the host must keep the app open (a backgrounded WebView throttles its timers); no NAT traversal (one
  local network only); `?lan=0` turns it off. `tools/tests/browser/lan.mjs` plays host, guest and a host leaving in
  two pages of one browser with a fake LAN layer (`fakeLan.js`).

Multiplayer locally: `node server/node/main.mjs` (add `--ops` to make everyone an operator), then open
`client/index.html?server=ws://127.0.0.1:8124&name=alice` in two tabs.

## 10. Multiplayer guarantees

- Single player and online use **the same server code, the same protocol bytes and the same handshake**. The worker
  transport carries encoded buffers, so nothing can rely on postMessage cloning objects.
- **Every client-visible state is replicated generically** (components, layers, block edits) with late-join snapshots,
  so a module cannot forget to sync a newly connected player.
- **The schema is shared**: ids come from the module declarations, and the handshake compares a fingerprint; a client
  with different modules is refused with a readable reason (`kick`).
- **The server never trusts input**: the codec clamps numbers to their types and turns NaN/Infinity into 0; decoding
  failures and handler exceptions drop the message; the Validator keeps requests inside the world; owner-only data
  never leaves the server for other clients.
- `tools/tests/multiplayer.test.mjs` runs three clients built from the real client mirrors against one server and
  checks replication, privacy, late joining, permissions, leaving, protocol mismatch, and 3000 garbage messages.
  `tools/check.sh` runs it before every build.

Still to do: real game checks in the Validator (reach, mining time, movement speed), login/names, world saving (the
saved columns and entity records are already encoded bytes), client-side prediction of block placement for latency,
binary-size tuning of `entities` (it sends whole components).

## 11. Seams for what comes next

**Chemistry (BotW).** One system for blocks, machines, things and creatures (`docs/CHEMISTRY.md`). New
elements are modules; new interactions are JSON. Open design questions are listed in that doc.

**Physics and transport (Create Aeronautics).** Done: grids (moving block structures), wheels on joints, balloons,
buoyancy, riding (§6). Next: powered parts (a crank or engine driving wheels, propellers pushing along their axis:
a force at the block in `forces`), steering (a seat that turns wheels), ropes (Rapier rope joints between bodies),
damage from heavy fast bodies, and meshing big grids in the mesher worker (today: one simple mesh per grid on the main
thread, rebuilt when its blocks change).

**UI.** Rule: show what is of use now, answer every touch, explain nothing that explains itself. Two kinds of parts: what one plays with (class `ctl`) is smooth and round; every window (bag, menu, settings, creator, report) is pixel art with square corners, one dot size (`--d`, set by `client/main.js` in whole dots of the screen) ; being read comes before style, so the text is Nunito, and the pixel letter is an option (`pixelFont`, off): `client/ui/fonts/pixel.woff2`, built from `tools/dev/pixelfont.txt` by `python3 tools/dev/pixelfont.py` (Latin only so far; other letters fall back to Nunito). A row of the settings is one bar and lights up as a whole (`.hot`). Colours are based on Resurrect 64, not bound to it. `client/ui/themes.js` holds the looks of the windows (option `theme`: colours and one small pattern each), `client/ui/papers.js` those that change more than colours (papers, brass, the wardrobe; all drawn in code). Settings, bag and character creator are neutral (`dusk`, white signs: `Options.js`), the base every container builds on. A container (book, furnace, chest) looks like the thing it is: it gets its material there (`TAB_THEMES`; option `tabThemes`, off, shows it on the bag). Light pages get candle light at night (option `candle`); `tools/test.mjs` fails when words in a theme have less than 4.5 : 1 contrast. Neutral dark glass, signs in four styles that can be changed while playing (`client/ui/glyphs.js`; on the buttons one plays with, class `ctl`, always pixels on smooth round buttons without a border), things in their own colours
(`icons.js`), one yellow for "chosen" and "here", red for danger; tokens at the top of `client/style.css`, Nunito embedded (OFL). Systems talk to it only through `UiState` keys and events.
Right thumb: jump keeps its corner whatever is in the hand and shows what a press does now (ui `jumpDoes`: jump, up, glide, fold); the big button (`#attack`) is the sword's, and with the option `handButton` (off) everything else's
and can be dragged to look; the low move (sneak, dodge) is above. Hotbar: seven slots (items.json `hotbar`), everything else in the bag. Bag and menu: `Hud.js`; settings: `DebugPanel.js` (`page`, `more`): every one has the name other games use and a small line that says what one sees of it.
`game/player/client/coach.js`: signs on what one can use (`tap.verb` in blocks.json) and one-time hints (a ghost thumb; learned ones are kept in localStorage; off with `?dev`, on with `&hints`).
Camera: only the player's finger turns it (the owner's rule: nothing takes the view or the buttons away, also not while sitting). Third person has one distance; pinching there is kept free for the map.
Stick: appears where the thumb comes down and stays; the runner (sprint lock) stands 74 px above its ring, only while one pushes straight forward, and turns yellow when the thumb is on it: letting go there counts at once. The corner button (`Hud.corner`): a tap opens the menu; held or pulled, it shows the emotes on a quarter of a circle, the same ones at the same places as around the menu's X (`Hud.arc`). Signs in the world (`coach.js`) are left out where they would cover the player, another one or a creature.
Android's back closes the open window or opens the menu (`vibecraftBack`, client/main.js; Main.java). `SIDE=ui sh build.sh` builds a second app beside the installed one.
Jump: a tap counts for 1/8 s (input.js) and .12 s after running off an edge (`rules.player.lateJump`, movement.js).

**Player model.** Done: see §12.

## 11b. Movement on steps

Walking up a slab or stair step moves the body up at once and walking down keeps the feet on the ground (step-down
snap, so there is no tiny fall per step); collision stays exact (`shared/physics/movement.js`). Each snap is added to
`body.stepped`; the client turns it into `transform.stepOffset`, which the camera and the character model add to the
position and which eases back to 0 in about a tenth of a second (`game/player/client/movement.js`). Remote players are
already smoothed by their position lerp. Covered by `tools/tests/movement.test.mjs`.

## 11c. Paraglider look

`game/player/client/glider.js`: for every character whose body glides (the local player, or a remote player whose
`avatar.glide` is set) a hanging pose (arms up on the bar, legs dangling) and the glider: a curved wing of cream and
rust panels on cords above the hands, unfolding as it opens, tilting with turns and rocking more in an updraft. While
the glider is open the camera goes to third person, like an emote or the bow, and returns to first person when it
closes (`game/player/client/movement.js`). The stamina wheel (UiState key `stamina`) shows beside the player while
gliding, sprinting and while it refills; it turns red and throbs when one is tired.

## 12. Characters

**Rig** (`client/render/models/character.js`): one parametric Minecraft-style rig for everyone. Arm width 3 px
(female) or 4 px (male), limbs and body 8, 10 or 12 px tall, head 8³. Limbs are split at elbows and knees. The rig only
exposes joints; lengths live in `model.dims` (segment length, hip and shoulder height, eye height), and
`client/anim/body.js` takes them from there, so every clip works for every body. Textures use the standard
Minecraft 64×64 skin layout with the outer layer (a real Minecraft skin, slim or classic, would map too).
The collision box is the same for every size (fair gameplay); the camera eye height follows `dims.eye`.

**Appearance** (`game/avatar`): a flat record of choices (indexes into `appearance.json` lists), colours and 0–100
sliders, replicated as the `appearance` component. The owner sends it (`set_appearance`) after joining and from the
creator; the server only validates it (`appearance.js` `sanitize`). It is saved in the browser (`localStorage`).

**Building a character** (`game/avatar/client/`): `paint.js` paints the skin (skin → outfit → hair → face) with
original pixel art (no random pixels: flat shapes with one placed shadow and light tone). 25 outfits; `OUTFIT_STYLE` lists each
one's 3D pieces (skirts, capes, coat tails, shoulder pads, wings, scarf, animal hood...). Textured parts are built with `tbox`: one
texture pixel is one model pixel on every face, so parts never mix pixel sizes with the skin. An outfit can bring its own
`headwear` / `tail` (put on in the creator) and be `tall` (tallest body only, enforced by `sanitize`); `parts.js` adds 3D parts on the rig's attach points (`attach.head / body / hips`): hair volume
(ponytail, twin tails, long back hair, bun, braid, side locks, spikes), ears (cat, fox, elf, bunny), tails (cat,
fox), headwear (witch hat, flower crown, maid headband, ribbon, beret, circlet, hood), skirts (short / knee / long /
gown, tapered, with `legSwing` < 1 so long dresses take smaller steps), kimono sleeves, and the chest (female only,
after Wildfire's Female Gender mod: size, separation, height, lift; physics on/off, bounce, floppiness; the boxes show
the torso's own front pixels so clothes continue on them). `models.js` systems: `avatars` (rebuild a model when its
appearance changes), `faces` (feelings, blinking, where the eyes look), `secondary` (springs for
hair, ears, tails, skirts, sleeves and chest, pushed by the body's motion and vertical acceleration).

**Faces** (`client/render/models/face.js`, people, goblins and trolls). `Feel` turns a feeling into numbers over time: brows and lids go there within a tenth of a second and a little too
far, everything lets go slowly; it blinks and moves the eyes (`m.lookAt`, `m.glance`, turning, else they wander). `Face` draws the numbers on an 8 x 8 head in one small mesh in front of the skin: whites and
irises cut off by the lids, cheeks, sweat, and one line per eye: lash and brow in one, in the brow's colour, on the edge of the upper lid (a straight line that tilts smoothly, never steps). A feeling can bring
its own eye (`expressions[].eye`: big and wet when sad, wide when surprised, none at all when happy, only the bent brow line: `bare`), the shape glides over; an eye can refuse or change that (`eyes[].sad: false`, `surprised: {...}`). A white glint only when sad, a mouth only when
surprised (whole pixels; a troll also opens it to roar and eat). `Mark`: the anger mark beside the head, a sprite made on first use. A troll's `face(n, lid)` (trolls/client/model.js) moves its boxes by the
same numbers. Six feelings: neutral, happy, sad, angry, surprised, tired (pain = eyes shut) (`appearance.json` `expressions`, all numbers; `eyes` too). One byte on the wire (`player_state.face` -> `avatar.face`,
or component `expression {id, t}`): the row, plus SHUT, WINK. Who feels what: `game/player/client/face.js` (`choose`, `GEST`: may change during a gesture), `mood` in goblins/client.js and trolls/client.js. Sheet: `vc.mjs faces`.
The emote wheel has three entries: Hi, Dance, Sit (`emotes.addRadial` adds more).

**Creator** (`creator.js`): the hanger button, and automatically on the first start. The world is replaced by a
studio (`renderer.stage`, no second WebGL context); the preview is a real character entity (component `studio`: not
tinted by world light) animated by the normal systems: idle / walk / run / wave buttons, expression buttons, drag to
turn, double-tap to zoom on the face. Thumbnails are the player's own character in 3D, rendered a few per frame and cached.

Not done: importing a Minecraft skin file, per-outfit sleeve shapes for slim arms beyond the 3-px painting, hair physics on the outer layer (only the extra hair pieces swing).

## Debugging, reports and splashes

- **/debug** shows the Debug button (option `debug`). The menu lives in `client/ui/DebugPanel.js`: `toggles(section, [[label, get, set]])` and
  `buttons(section, [[label, fn]])`; the entries come from `game/debug/client/commands.js` and are all console commands. A new cheat or overlay =
  a command there plus one line for the menu. `/god` is an ability (`abilities.god`): the survival module and stamina ask for it.
- **Problem reports** (`client/debug/Recorder.js`): 20 s segments, each a snapshot (player, items, weather, edited blocks around) and then frame
  lengths, touches and console commands; plus a log. Beside them `acts` (every request to the server, every block that changed near the player, every machine that came or went) and
  `pulse` (every 5 s frames, main thread, workers, server, memory: `Measure.js`), both for some ten minutes. `/measure` = about a minute of always the same (plains at noon: looking
  round, running, flying over new land, a crowd, a storm) with numbers for each part, then `card`: the game stands still and the same view is drawn as fast as it goes, with antialiasing, pixel ratio, clouds... changed one at a time (the screen's 60 pictures a second hide all that otherwise; each look is timed between two pictures as they are set, because a phone changes the speed of its card all the time; `the same again` tells the error), in a report file. The screen stays on meanwhile (`Droid.awake`). The log says `held up` with the script when something blocked the page. `vc.mjs info` prints all of it. Kept in memory, written only when the player asks (settings, `/report`, or the
  button on an error box). Android: `Droid.share` -> `Reports.java`. Not recorded: what the server decides by chance, so a replay repeats what
  the player did, not every goblin. Any system can add a line to the log: `events.emit('note', kind, text)`.
- **Bodies in the ground** (`game/buried`, client only): four times a second every body within 64 blocks (players, goblins, mimes, trolls; animals by
  the corners of their feet) is measured against the real block shapes (`depth.js`: from a point inside a solid up to the top of its shape). A part
  more than 0.2 below the surface it stands on ("in the ground"), or 0.35 into a wall or ceiling ("in a block"), for 0.75 s is a case: a line in the
  report with who, where, how deep, which part, in which block, and the clips that played. Going down and climbing are left alone. `/buried` marks
  them with red boxes, `vc.buried()` lists them, `vc.mjs buried` runs everybody over a field of steps, slabs, stairs, snow and a low roof with a
  picture of each case; `buried.test.mjs` checks the measuring.
- **Marks** (`Decals.js` kinds 3 scorch, 5 cracks): `events.emit('crack', x, y, z, size)`.
- **Splashes** (`client/render/fx/Splashes.js`): drawn after the water (`decals.afterWater`), because water is painted over everything before it.

## Trolls (`game/trolls`)

Bodies are animals of kind `troll` (health, collisions, falling; `climbs` = walks up steps, `turn` = how fast it turns, `wades` = how deep before it swims); the module adopts
them like goblins (`m.own`; `m.sure` = its mind looks where it goes, `m.guard(n, opt)` = how much of a blow gets through).
- `shared.js`: `ACT` with length and moment of the blow. `troll.act` + `troll.n` start one on every client; a new act = a line there, a pose in `DO` (client.js),
  its sounds and dust in `cues`, and what it does in `strike` (server.js). `TEMPER` (hungry, neutral, playful: what it wants) and `MOOD` (calm, angry, friend: how things stand now).
  `troll.say` = speech bubble (`TSAY`, pictures in `client/render/models/bubble.js`, shared with goblins).
- `server.js`: `hunt` (hungry), `fight`, `calm`, `ridden`. In its hand: `take` / `drop`, `troll.held`; `troll_wriggle` counts up to `WRIGGLE`. Boulders (`hurl`, `flyRocks`) fly by the same
  numbers on both sides (`ROCK`). Blows from the ground add up in `T.leg` until it topples (`LEGS`). Stabs: `troll_stab`; the client says which glowing spot it hit, the server checks who, how often and which one shows.
- `game/critters/path.js`: finding a way for a body 3 wide and 4 high. A* over places where the whole body fits; every column is one 32-bit number, so a hopeless search takes about 5 ms; at most one search a tick.
  `walk` goes straight where it can, cuts corners, and `unstick` looks again, backs out sideways, then moves to the nearest free place. `trample` removes what it walks through (material property `crumples`).
- `client/model.js`: joints, each one merged mesh of boxes with a colour per pixel. `solids` are the boxes one can climb: big masses only, no hair. `spots` are the glowing places.
- `client/ride.js`: climbing. The solids form one smooth distance field; the climber is a point on it, remembered in the space of a body part, so any pose carries
  it along. Hands and feet each hold a real spot (`limbs`) and are put there with the sitting poses' `bodyOf`; the body is a pendulum that hangs from the hands (`r.a` sideways, `r.c` away from the hide),
  driven by how the hold is accelerated. `b.ride` switches the normal movement off; `avatar.cling` shows it to the others, whose holds are found on this side too.
  `view.soft` (camera follows softly) and `view.solid` (the camera does not go into a troll) are read by camera.js. Being shaken off is worked out by the client.
- A friend can be steered: `driving` in ride.js sends `troll_steer`, `T.steered` in server.js walks and strikes. Trolls also fight goblins (`T.prey`, `opt.src`).
- Weight decides about knockback (`game/critters/server.js`, `push.kind('creature')`): a push is divided by `mass`, and one too weak for the body does nothing. A move's `push` says up to which mass it throws freely.
- Wild ones appear rarely in forests, mountains and snow (spawn.json); daylight makes them stone (status `safe`: cannot be hurt) until dusk. `/troll` makes ones that stay awake.

## Mimes (`game/mimes`)

Bodies are animals of kind `mime`, adopted like goblins (`m.own`; `m.look` = faces another way than it walks). Component `mime {look, act, n, who}` is all a client needs; `who` = network id + 1 of whom it plays with or copies.
- `shared.js`: `ACTS` (seconds, or loop; numbers are sent, add at the end), `BEAT` (when something happens in an act: the server does it, the client shows it), and the **glass**: `panes(glass, place)` are its boxes,
  `solidGlass(physics, c, at)` puts them on top of `physics.extraBoxes`, so players (client) and everything the server moves are stopped by the same boxes. `through` = first pane on a line. The camera ignores glass (`b.glass`).
- Glass is an entity `mime_glass` with component `glass {k (0 wall, 1 box, 2 a door that is open: solid only once it is shut and becomes 0), q (quarter turns), hp}`; `M.put` makes one. It is axis-aligned, stops nobody who already stands in it, goes away by itself, and breaks by
  `strike`: swords (event `blow`, from game/combat), arrows (`shots`), explosions, bodies with `mass` of 4 or more (`heavy`). Event `glassBroke`. How long each kind stands: `LIFE` (shared.js).
- **Glass is cover**: `system:critters`.`cover(a, b)` (set by the mimes module) says whether a pane is between two points. Sword blows, blows of goblins and animals and the mime's own mallet ask it and then hurt nobody behind it; the pane takes the blow. Only balloon animals pass: `m.noGlass` makes the critters' `step` set `physics.noGlass` while it moves them, and `solidGlass` then adds nothing.
- `balloons.js`: the balloon animals, the only things a mime makes that can be seen. Act `twist` (`cross` chooses it while its target is boxed, behind glass, high up or far away) makes one at `BEAT.twist`; `petOf(look, n)` tells server and client which. Bodies are animals `balloon_*` (critters.json: 1 hp, rubber),
  adopted (`m.own`); `WAYS` says how each fights (warning, reach, blow), at most `MOST` for a mime. `critterDied` -> `pop` (pushes players, light animals and things); mime gone, calm or survival off -> `letGo`. Effects: `balloon.out`, `balloon.pop`.
  They are square, see-through boxes without a face: boxes with 8th number 2 go to the mesh `rubber` (critters/client.js), sorted from far to near every frame; in the mime's hands the same boxes are single meshes (`solid`, props.js).
- `server.js`: `idle` (numbers, `pairUp`/`join`/`together`), `copy` (mirror, shadow, statue), `trick`/`building`, `cross` (with `flee` -> `doorway` -> `leaving`), `takeOff`/`flying` (wind above 6.1 blocks/s; `m.lift` = it rises at that speed instead of falling), `friend`. `say(g, name)` begins an act or a gesture (`GEST + index`).
- The pantomime is clips like any other (`client/anim/clips/mime.js`, group `pantomime`). A new act = a line in `ACTS`, a clip, its sounds and sparks in `effects` (client.js).
- **Things belong to nobody.** An act takes place on a *stage* (`Stage`, client/props.js): a spot in the world with a direction, on which the clip puts its things (`p.prop`). He may turn or fall over; they stay. Rope, ladder, bed, chair, counter and the floor in the air are entities (`mime_prop`, component `mimeprop {k, q, left}`): `PROP` (shared.js) has
  the places to use each from (`slots`). The server (`perform` -> `vacancy`/`conjure` -> `use` -> `toPlace`) sends a mime to a free place, others join in (`joinIn`: a rope with one mime becomes a tug of war, a ladder gets somebody who holds it) and share walls and boxes (`visiting`). `LINGER` seconds after the last one has left it is gone. Players cannot use them; only the balloon can be shot (`balloonAt`, `burst` -> act `plop`, in the wind `float`).
- `client/props.js`: outlines of the things (umbrella, rope, door, ...), rods of light (`g.solid` = real and coloured: the balloon and the animal in its hands).
- `client/glass.js`: a pane is drawn only while something touches it (`touch`) or when it has cracks; one shader, pixels of 1/16. `against` in client.js finds who is at a pane (sound, light, the player's own hands on it).
- They are silent: no voice, no speech bubbles. The things that are not there may make a sound.
- White paint (`cheeks`: mime, tear) is painted by `whiten` (paint.js); lids and brows then take the colour of the paint (`WHITED`, models.js).

## Succubi (`game/succubi`)
- One mind with modes: `arrive idle hunt leap perch glide smoke lure drain sated leave` (`server.js`, described at its top). Numbers: `shared.js`. She is an animal of kind `succubus`.
- **Charm** is the status `charmed` (`game/status`, status.json) with her as `by`: who is under it has no will of his own and walks to her, whatever he is; creatures are led by `led` in game/critters/server.js, a player by his client (`game/status/client.js`: `body.led`, an intent that replaces his own; the heart-shaped picture). When she has him it is the status `held`, and the component `drained {by, grey}` says who drinks and how much is gone: `grey` takes the colour out of the model (`greyObject` in `Lighting.js`); `by` 0 = she is done with him. What frees him stands in status.json (`ends`); she hears of it by `statusOff`.
- **How she looks doing it**: `STYLES` (`suc.flirt` always, `suc.hunter` in the mode `lure`: her kiss has caught him, she creeps up to him) and `HOLDS` (how she holds a victim: her act, his clip, how far apart, back or front) in `shared.js`. The first hold is what she does by herself, the others are there for the command.
- What frees a victim: `critterHurt` on her (not by the one she holds), fire on either, lightning near by. What she drank from players is given back when she dies.
- `goblins.bonds.rally(of, foe)`: the goblins near by go at whoever holds one of them.

## Mermaids (`game/mermaids`)
- **Rocks** are the landmark `mermaid_rock` (`make_rock` in `rust/src/terrain.rs` finds open water 4 to 13 deep, `shared/worldgen/mermaidrock.js` has the blocks, `biomes.json` `landmarks.rocks` how many). Seats are looked for in the world (`edges`), so a rock somebody built works too.
- A **home** (one rock) holds who lives there and how far they trust each player: below 3 shy, from 3 curious, from 6 friends (points of the group `rock:<key>` in `game/relations`); they fear whoever has struck one for two minutes. **Rescue**: survival asks `survival.lifeline(s)` every tick once `air` is 0 and lets the player drown only if it says false; it says true while a mermaid has the job `save` for him (`s.saver`), for `HOLD` = 9 s at most. What a mermaid is doing is her `job`.
- They swim by their own physics (`drive`, called through `m.drive`), sit on a seat, or fly along a curve (`hop`).
- What they like and bring: `treasure.js`. Stolen things: component `robbed` on the player (not in his hand just now); counted things really leave the inventory and always come back. `doused`: his torch is out until he is dry.
- The song puts every creature in reach under the status `soothed`: goblins, trolls, mimes, animals and succubi each say what they do then (event `status`).

## Arms and joints (`client/render/models/arms.js`, `character.js`)

- A hand on the head, before the body, on a knee or on a thing is a **point** (`p.rh`, `p.hand`, `p.knee`, `p.grip`: docs/ANIMATION.md), never angles. `to` bends the arm there, `clear` pushes forearms, hands and elbows out of the boxes of head and chest whatever a clip asked for. `tools/tests/clips.test.mjs` measures it for every clip on every body.
- Elbows and knees: both halves are cut along the plane between them (`updateJoint`, `userData.cut`), so no two faces lie in each other; the texture goes with the cut, and a wedge closes the blunt outer corner of a sharp bend.

## The zoo (`game/zoo`)

- `layout.js`: who stands where and which blocks the hall is made of; `server.js` builds it once on flat land near by (`/zoo`; again: back) and says where it is (`zoo_place`). `client/stand.js`: one figure and its clips; `client/panel.js`: the panel; `client/cast.js`: how each kind of body is made; `client/gear.js`: what it holds; `client/bones.js`.
- The figures exist only on the screen. A tap is asked for first with the event `tap` (`{ray, t, used}`, player/client/tools.js). `tools/tests/zoo.test.mjs` makes sure that every clip stands somewhere.
