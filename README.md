# VibeCraft

VibeCraft is a voxel sandbox for Android and desktop browsers. Build a machine, put it on a raft,
and find out which rules still work as it moves. The design goal is a world where a player can
predict an unfamiliar interaction from familiar properties.

![Landscapes and weather](docs/images/world.jpg)

## Play locally

From the repository root, serve the files with a static HTTP server.

```sh
python3 -m http.server 8123
```

Open [the game](http://127.0.0.1:8123/client/index.html) in Chrome. The left third of the screen
controls movement. Drag elsewhere to look around. Tap to use something or hold to mine or draw a bow.
On desktop the mouse acts as one finger. Use `?seed=42` to revisit terrain generated from the same seed.
A seed recreates terrain. It does not restore a previous session's structures or relationships.

For Android, see the toolchain requirements in [build.sh](build.sh). Running `./build.sh` produces
`VibeCraft.apk`. The app can discover a compatible host on the same Wi-Fi network. Keep the host open.

## Try yellow electricity

[Build a test circuit](docs/YELLOW.md) with a battery, a lamp and a variable-speed motor.
The same yellow cable supplies power and displays a signal from 0 to 15.

## Play together

Keep the HTTP server running and start the dedicated simulation in another terminal.

```sh
node server/node/main.mjs --seed 42
```

Open [a local multiplayer client](http://127.0.0.1:8123/client/index.html?server=ws://127.0.0.1:8124&name=alice).
On other machines, replace both loopback addresses with the host address and choose different names.
The optional `--ops` flag grants operator commands to everyone.

Single player runs the same server inside a worker. Both modes exchange encoded messages and use
the same replication system. Update both ends together when changing game rules. A mismatch may
come from shared data even if the message layout has stayed the same.

## Experiments to try

| Question | Experiment |
| --- | --- |
| What determines conduction? | Compare a metal tool, wet clothing and an insulating outfit near a live circuit. |
| Where does power come from? | Put a water wheel in a current, connect a shaft and generator, then divert the water. |
| Which rules follow a machine? | Attach a torch or a lever to a construction, assemble it with a wrench and use it again. |
| What can a guard sense? | Approach a camp walking and crouching. Use `/eyes` and `/ears` to inspect perception. |
| Who remembers a friend? | Have two players applaud the same mime. Each needs three accepted taps of their own. |
| How does a rescue work? | Visit `/go mermaid_rock`. A nearby friendly or neutral mermaid may help when air runs out. |

Operator tools include `/time 00:02`, `/cycle 600`, `/weather storm now`, `/heal` and `/fly`.
Double-tapping jump switches between walking and flying while permission is granted.
Changing god mode preserves that choice. Use `/zoo` to inspect character animations.

![Character outfits](docs/images/characters.png)

## Develop a feature

The game uses JavaScript ES modules and three.js. Rust builds the bundled WebAssembly used by terrain,
lighting and meshing. Editing the JavaScript rules normally requires no compilation.

| Start here | Use it for |
| --- | --- |
| [Architecture](ARCHITECTURE.md) | Ten design decisions and the limits of the prototype |
| [Engine reference](docs/ENGINE.md) | Simulation order, network boundaries and engine internals |
| [Contributor guide](CLAUDE.md) | Coding standards, tests, profiling and visual checks |
| [Modules](docs/MODULES.md) | Declaring a feature and checking compatibility |
| [Gameplay rules](docs/RULES.md) | Actions, effects, relationships and cleanup |
| [Chemistry](docs/CHEMISTRY.md) | Materials, reactions and their current limits |
| [Animation](docs/ANIMATION.md) | Reusable clips and the animation zoo |

Built-in features live in `vanilla/` and are composed through `vanilla/modules.js`. External source packs can use the same catalog API. Independent mod installation, automatic distribution and persistent
world migrations remain design goals. A module can already register behavior through shared services.

## Check a change

```sh
node tools/test.mjs architecture contracts lifecycle
node tools/test.mjs --all --jobs 3
node tools/rust.mjs --check
```

Use `sh tools/check.sh` for the combined checks, including the desktop LAN test when `javac` is present.
Run the browser LAN test separately following the [contributor guide](CLAUDE.md).
For a bug report use Settings → Help → Report a problem or `/report`. Inspect the exported file
with `node tools/dev/vc.mjs info report.json`.
