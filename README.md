# VibeCraft

Voxel sandbox for Android (WebView + three.js r160, plain JavaScript ES modules, no build step for the game code).
It merges two prototypes:

- **Project 1 (Voxels)**: infinite procedural terrain and the renderer optimizations (LOD quadtree, binary greedy
  meshing in workers, packed 8-byte vertices, occlusion/frustum/face-direction culling, upload budget, perf menu).
- **Project 2 (Voxel Wild)**: textures, character and animation, camera, touch controls, HUD and all gameplay: blocks,
  water and sand automaton, fire, melting ice, electricity, apples, bow, throwing, climbing, emotes, mining.

The game is an engine (`shared/`, `server/`, `client/`) plus feature modules (`game/`): fire, water, apples, the player,
the time of day... each in its own folder, declaring what it replicates. Single player runs the real server in a Web
Worker over the same binary protocol as online play, and `server/node/main.mjs` is a dedicated multiplayer server.

New in the merged game: client / server / shared split, data-driven blocks and items, slabs, stairs, snow layers,
transparent blocks (water now; glass is one JSON entry), a character creator (body size and type, eyes, expressions,
hairstyles, ears, tails, hats, outfits, chest physics; inventory › 👤 Character), cold regions with snow and frozen sea, iron ore, apples on
generated trees, water and sand simulated everywhere (no infinite sources: oceans can drain), collision against the
real block shapes, Minecraft lighting with RGB colours (sky + block light, smooth lighting, ambient occlusion,
coloured torches, held torches light the world dynamically), structural integrity (built blocks reach out only as far
as their material allows; cut a tree and it falls), water that respects slab and stair shapes and drains down slopes,
and smooth walking up and down stairs, and a paraglider (jump in the air to open it; hot air over fire lifts you).

**Physics** (Rapier, on the server): cut a tree and it topples like in Valheim, sheds its leaves and leaves a log you
can push, mine block by block, build on or burn. Apples roll and bounce; shoot one off its branch. Collapsing
buildings come down in pieces. Build machines from blocks and assemble them with the 🔧 wrench: a cart on
**wheels** with a **beam** frame, a raft (wood floats), or a hot-air **balloon** (balloon cloth over a **burner**:
light it with fire and ride it up).

**Playing together on one Wi-Fi:** start VibeCraft on one phone, then on the others. The app looks for a game on the
local network when it starts: if it finds one it joins it, otherwise it starts its own world that the next player
joins. The host's phone runs the server, so keep VibeCraft open on it while others play.

## Characters

![Characters made with the creator: maid, knight, mage, elven ranger, cozy sweater, witch, kimono, fantasy gown](docs/images/characters.png)

Inventory › 👤 Character: body type (slim or classic arms), height (8, 10 or 12 px), 12 eye shapes, expressions,
11 hairstyles with two-tone colors, cat / fox / elf / bunny ears, cat and fox tails, headwear, 10 outfits with custom
colors, and chest options with physics. Every combination uses the same animations. See ARCHITECTURE.md §12.

## Run

Desktop (Chrome): from this folder run `python3 -m http.server 8123`, then open
http://127.0.0.1:8123/client/index.html. Controls are touch-first, like Project 2; desktop mouse works as one finger
(left third of the screen = joystick, the rest = look; tap = use, hold = mine / draw the bow).

Multiplayer on a computer: `node server/node/main.mjs` (`--ops` = everyone may use /tp, /fly...; `--seed N`), then open
`client/index.html?server=ws://HOST:8124&name=alice` in each browser.

Android: `./build.sh` makes `VibeCraft.apk` (needs the Android tools listed at the top of the script).
**Placeholder textures:** `client/render/textures/placeholder_ans.js` (Actions & Stuff pack art, for local testing only)
is not in the repository and must never be committed or shared. Without it the game uses its own procedural textures.
To use it locally, generate it from your own copy of the pack with `tools/bake_ans.py`. Use
`./build.sh --no-placeholder` for any build you share.

## Check before committing

`tools/check.sh`: syntax of every module, the "comment swallowed code" check from Project 2, codec tests, server tests
(oceans draining, sand collapsing, water against slabs and stairs, slopes draining, slabs/stairs/layers placement,
shape collision, fire, melting, shock, torches), multiplayer tests (three clients: replication, privacy, late joiners,
permissions, garbage input, falling blocks), structure tests (terrain stays, trees fall, bridge spans), movement tests
(stairs up and down without leaving the ground, paraglider, updrafts over fire), physics tests (falling trees, logs
you mine and build on, apples and arrows, floating, a cart, a balloon, cost), mesher, light, shadow and stress tests.

## Where things are

| Folder | What |
|---|---|
| `game/` | **feature modules** (`game/modules.js` lists them): player, entities, chemistry, structure, fluids, fire, electricity, torches, apples, arrows, time, avatar, debug |
| `shared/` | binary protocol + codec, JSON resources, registries (blocks, items, materials, prefabs), ECS + DI, module loader, world generator, shapes, physics |
| `server/` | authoritative world, cell-state layers, entity persistence, sessions, replication, commands, anticheat hooks, Node dedicated server |
| `client/` | rendering (terrain, models, lighting), world / entity / cell-state mirrors, UI state + HUD, console |
| `platform/android/` | WebView host (Java) and manifest |
| `tools/` | checks, tests, placeholder-art baker |

Read **ARCHITECTURE.md** before adding features: it explains how the pieces talk and has a "where to change what" table.
**docs/MODULES.md** walks through writing a module; **docs/CHEMISTRY.md** explains materials, elements and reactions.
