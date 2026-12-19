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
| `shared/lighting/LightEngine.js` | Minecraft light (sky + RGB block light) as a whole-region flood fill, and dynamic light boxes |
| `shared/physics/` | `VoxelPhysics` (shape-aware overlap, sweep, point test, DDA raycast), `movement` (player physics) |
| `shared/protocol/` | `messages.js` (every message type and its fields), `Transport.js` (transport interface + typed `Endpoint`) |
| `server/ServerApp.js` | Server composition root: services, systems, tick loop, `addClient(transport)` |
| `server/world/` | `Column` (16×256×16, lazily allocated 16³ sections), `ServerWorld` (load/unload, edits, events), spawn |
| `server/systems/` | `chunkLoader`, `randomTick`, `scheduler`, `fluids`, `fire`, `melt`, `attachments` (torches), `shock`, `apples`, `arrows` |
| `server/net/` | `Sessions`, `NetSystem` (per-client sync of edits, fire, shocks, entities, other players) |
| `server/actions/` | Break, place (with `placement.js`), item actions by name (`ignite`, `shock`, `shoot`, `throw`, `pour`, `bucket`), tap-pick |
| `server/anticheat/` | `Validator`: the hook every request passes through (stubs today) |
| `client/main.js` | Client composition root: the only file that knows every module |
| `client/render/terrain/` | `TerrainRenderer` (Project 1 LOD, worker pool, upload budget, culling), `TerrainPass` (raw WebGL2 draw, shaders) |
| `client/render/workers/` | `mesher.worker.js` (+ `lib/greedy.js`, `lib/shapeMesher.js`, `lib/liquidMesher.js`, `lib/lighting.js`, `lib/buffers.js`), `occlusion.worker.js` |
| `client/render/lighting/` | `Lighting` (sun, settings, light at a point, entity tint), `LightField` (chunk light for entities), `DynamicLight` (held torches) |
| `client/render/textures/` | `painters.js` (Project 2 procedural tiles), `Atlas` (canvas strip + texture array, icons, block models) |
| `client/render/models/` | Steve rig, item models, torch model, `ItemViews` (icons + held models) |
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
attachments 46 → shock 50 → apples 60 → arrows 65 → net 900.

Client frame: climb 19 → movement 20 (predict + send state) → mining 25 → fireView 40 → chargeView 50 → appleView 60
→ torches 62 → tools 64 → arrowView 65 (+ power bar) → emote 66 → remotePlayers 68 → character 70 → aim 79 → camera 80
→ zoom 86 → viewmodel 87 → outline 88 → debugDraw 89 → terrain 90 → lighting 95 (sun, dynamic light, entity tint) → render 100.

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
culling. Chunks at scale 1 are rebuilt from the generator + `ClientWorld` edits; far LOD nodes are heightmap + tree
canopies (floating leaf slabs, sampled like the terrain, so forests stay visible to the horizon, as in Voxy).

**Terrain is not three.js objects.** `TerrainPass` draws it with raw WebGL2 (three.js costs main-thread time per
object). Each chunk mesh is one GL buffer of **12-byte quad records** (`x, y, z, tag, w, h` as Int16, positions in
1/8 block), expanded to a 4-vertex strip in the vertex shader from `gl_VertexID` (vertex pulling, like Voxy's per-quad
records): 2.7× less memory than 4 vertices per quad. One `drawArraysInstanced` per visible direction range, opaque
front-to-back, transparent back-to-front, camera-relative positions. Frame: clear → terrain opaque → three.js scene
(characters, apples, effects) → terrain transparent → first-person arms. The sky is the renderer's clear colour
(a `scene.background` would make three.js clear the terrain again).

**Apples are instanced**: one `InstancedMesh` per apple part (8 draws for all apples), culled by distance (96 m) and
by the culling camera's frustum (the frozen one during `/freeze`).

**LOD distances come from screen-space error** (`client/config/Options.js`): a level with `sc`-block cells is off by
about `sc/2` blocks, so it switches in at `d = sc · H / (4 · tan(fov/2) · E)` (H = screen height in CSS px, E = allowed
error in px). Presets: Ultra 1 px, High 2 px, Balanced 3 px (= the old hand-tuned distances on a phone), Low 6 px;
Custom uses the sliders. ⚙ menu shows the resulting distances.

Measured in headless Chrome (same 3 viewpoints; main-thread ms of the render step, median): before 2.9 / 3.0 / 2.3 ms
with ~360 three.js draw calls; now 0.7 / 0.9 / 0.8 ms with ~10 three.js objects; terrain memory 16–20 MB → 8–14 MB
including far trees (7.4 MB without).

Not done (yet): multi-draw (`WEBGL_multi_draw` cannot vary the per-quad buffer offset without base-instance support,
which phones lack; raw draws are already cheap), GPU-driven culling like Voxy (needs compute shaders: WebGPU),
dithered cross-fade between LOD levels (would hide popping; costs drawing both levels during the fade).

## 7b. Lighting

**The rules are Minecraft's** (`shared/lighting/LightEngine.js`). Every cell has sky light (0–15) and block light
(0–15 per colour channel r, g, b). Sky light is 15 above the ground and stays 15 going straight down through clear
cells; everything else spreads by flood fill, losing `max(1, opacity)` per step. Opacity: full opaque cubes block,
leaves and water 1 (`blocks.json` / `liquids.json` `light`), everything else 0. Shaped blocks block light only through
faces they fill completely (a bottom slab stops light going down, not sideways). Torches emit 14 like Minecraft's, on
their brightest channel (`light.emit` in blocks.json: orange 14/9/3, pink 14/5/11, green 4/14/5); the three channels
spread independently, so lights of different colours mix and a coloured light gets a little more saturated with
distance (a channel with 9 dies out after 9 blocks). This is how Hytale stores light too (4 bits each for r, g, b, sky).

**Where it is computed.** The client already rebuilds a chunk's mesh from the generator + edits, so the light is
computed there too, from scratch, for each full-detail chunk: the mesher's voxel buffer covers the chunk plus a
15-block border (light reaches 14 blocks), the engine floods sky and block light over it (~3 ms per 62×62×256 region
on a desktop core), the mesher reads the result. Nothing stores light between jobs, so there is no removal pass and no
light bug can survive a re-mesh. Ideas taken from the Minecraft optimisation mods:
- Starlight: relight whole chunks instead of Minecraft's incremental queues, sky light initialised per column from the
  top and BFS seeded only where a lit column meets a darker one, flat arrays + an int ring queue, per-cell
  opacity/face masks prepared once per region (no shape lookups in the inner loop).
- Phosphor/Lithium-style: skip work that cannot matter - the generator makes no caves, so stone below the lowest
  surface (and edit) of the region is marked solid without looking at it; nothing above the highest block is visited.
- C2ME: light runs in the mesher workers, in parallel, never on the main thread.
- Sodium's smooth-lighting pipeline (`client/render/workers/lib/lighting.js`): per-vertex light = average of the 4 cells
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
0.8), meshing a full-detail chunk 8.4 ms instead of 3.4 ms on a desktop core (in workers). "Smooth lighting" off in ⚙
uses flat per-face light without AO: almost the old quad count and faster meshing.

**Shading** (`TerrainPass` fragment shader, same formula in `Lighting.lightColor` for entities): Minecraft's lightmap
curve `f / (4 − 3f)` per channel, `sky · sun + block` (sky and block light add up, like Minecraft), the Brightness
setting (Minecraft's gamma: mix towards `1 − (1 − x)⁴`), a 4 % ambient floor, then the per-face shade and AO
(`0.4 + 0.2 · ao`, Minecraft's values, scaled by the AO strength setting). `/dark` fades the sun to 0 (sky and fog
turn night blue); `/sun az el` aims the sun for the "Directional sun" option, which shades sky light by the angle to
the sun instead of the fixed face shades (no shadows: those need a shadow-map pass, see below).
`/cycle seconds` runs a day/night cycle with Minecraft's numbers (`ClientLevel.getSkyDarken` + `LightTexture`): at
celestial angle a (0 = noon) `d = 1 − clamp(1 − (cos 2πa · 2 + 0.2))`, `d · 0.8 + 0.2`, sky factor `d · 0.95 + 0.05`
(night ≈ 24 % of noon), sky light colour `(s, s, 1)` mixed 35 % towards white (bluish moonlight). The sun turns a full
circle east → west; below the horizon the moon lights from the opposite side; sky light is shaded by that direction
while the cycle runs. `/cycle 0` = off (noon). The cycle is client-side for now (the server will own the time of day
in multiplayer).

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
sources move). Other players' held items arrive in `PLAYERS` (`held`).

**Entities** (characters, first-person arms, apples, arrows) take the light at their position from the `LightField`
and the dynamic box, through the same formula, as a colour multiplier (`tintObject` clones a mesh's material once).
Torch models and flames are fullbright.

**Torches** are blocks with `"shape": "torch"`, `"render": "model"`: no collision, standing (state 0) or on a wall
(1–4 = side of the supporting block). They are drawn by `client/systems/torches.js` with instancing (sticks, flame
heads, camera-facing glow quads: 3 draws for all torches), not by the mesher. Server rules (`server/systems/
attachments.js`, Minecraft's): placed only on a full face (top or side, never a ceiling, never into water), broken when
the supporting block goes, washed away when water flows into their cell.

Not done: light in far LOD (sky only
today; Distant Horizons stores block light in its LOD data), fire as a light source (`light.emit` on a per-face fire
needs a design decision), server-owned time of day.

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
| Culling, LOD, worker pool | `client/render/terrain/TerrainRenderer.js`, defaults and LOD presets in `client/config/Options.js` |
| Terrain shader, draw submission | `client/render/terrain/TerrainPass.js` (vertex format: `client/render/workers/lib/buffers.js`) |
| Light rules, opacity, emitters | `shared/lighting/LightEngine.js`; per block `light` in blocks.json, `lightOpacity` in liquids.json |
| Light look (curve, AO, sun) | `TerrainPass.js` fragment shader + `client/render/lighting/Lighting.js` (keep both formulas the same) |
| A new light-emitting block | blocks.json entry with `"light": {"emit": [r, g, b]}` (held in the hand it lights dynamically too) |
| Character animation, climb, emotes, first-person arms | `client/systems/character.js`, `climb.js`, `emote.js`, `viewmodel.js` |

## 9. Debugging

⌨ opens the console: `/help`, `/fly` (flight with collision), `/noclip` (double-tap jump switches flying/walking), `/freeze` (keep culling and LOD where the
camera is now, then fly around to inspect), `/tp x y z` (`~` = relative), `/stats`, `/pos`, `/seed`, `/hitbox`,
`/chunk`, `/dark` (sun light off/on), `/sun az el` (sun direction for "Directional sun"), `/cycle s` (day/night cycle), `/light` (light levels where you
stand, dynamic light timing). While flying, jump = up and ⤓ = down. ⚙ = Project 1's performance menu. Errors show in a red box.

## 10. Toward multiplayer

Already in place: server/client split, protocol, sessions, per-client sync radius and entity visibility, other players'
characters and emotes (`PLAYERS`, `EMOTE`). Still to do: a Node entry point with a WebSocket transport and a binary
codec, real checks in `Validator` (incl. permission for /fly, /noclip, /tp), world saving, login/names, client-side prediction of block placement for latency.
