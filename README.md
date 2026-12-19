# VibeCraft

Voxel sandbox for Android (WebView + three.js r160, plain JavaScript ES modules, no build step for the game code).
It merges two prototypes:

- **Project 1 (Voxels)**: infinite procedural terrain and the renderer optimizations (LOD quadtree, binary greedy
  meshing in workers, packed 8-byte vertices, occlusion/frustum/face-direction culling, upload budget, perf menu).
- **Project 2 (Voxel Wild)**: textures, character and animation, camera, touch controls, HUD and all gameplay: blocks,
  water and sand automaton, fire, melting ice, electricity, apples, bow, throwing, climbing, emotes, mining.

New in the merged game: client / server / shared split, data-driven blocks and items, slabs, stairs, snow layers,
transparent blocks (water now; glass is one JSON entry), cold regions with snow and frozen sea, iron ore, apples on
generated trees, water and sand simulated everywhere (no infinite sources: oceans can drain), collision against the
real block shapes, Minecraft lighting with RGB colours (sky + block light, smooth lighting, ambient occlusion,
coloured torches, held torches light the world dynamically).

## Run

Desktop (Chrome): from this folder run `python3 -m http.server 8123`, then open
http://127.0.0.1:8123/client/index.html. Controls are touch-first, like Project 2; desktop mouse works as one finger
(left third of the screen = joystick, the rest = look; tap = use, hold = mine / draw the bow).

Android: `./build.sh` makes `VibeCraft.apk` (needs the Android tools listed at the top of the script).
**Placeholder textures:** `client/render/textures/placeholder_ans.js` (Actions & Stuff pack art, for local testing only)
is not in the repository and must never be committed or shared. Without it the game uses its own procedural textures.
To use it locally, generate it from your own copy of the pack with `tools/bake_ans.py`. Use
`./build.sh --no-placeholder` for any build you share.

## Check before committing

`tools/check.sh`: syntax of every module, the "comment swallowed code" check from Project 2, server tests
(oceans draining, sand collapsing, slabs/stairs/layers placement, shape collision, fire, torches), mesher tests and
light engine tests.

## Where things are

| Folder | What |
|---|---|
| `shared/` | protocol, JSON resources, registries, ECS + DI, world generator, block shapes, physics, placement rules |
| `server/` | authoritative world and simulation (fluids, fire, melt, shock, apples, arrows), actions, anticheat hooks |
| `client/` | rendering (terrain, models, effects), input, HUD, camera, animation, prediction of the player's movement |
| `platform/android/` | WebView host (Java) and manifest |
| `tools/` | checks, tests, placeholder-art baker |

Read **ARCHITECTURE.md** before adding features: it explains how the pieces talk and has a "where to change what" table.
