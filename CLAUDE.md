# Contributor guide

VibeCraft targets browsers and Android WebView. Use English for documentation, code comments
and test descriptions. Read the [engine reference](docs/ENGINE.md) section for the subsystem being changed.

## Working agreements

1. Describe the player-visible rule and its owner before adding a special case. Check the
   [rule catalogue](docs/RULES.md) and [material model](docs/CHEMISTRY.md).
2. Prefer a small data change when an existing service already implements the rule.
   Declare real dependencies. Keep optional reactions independent of unrelated species.
3. Use descriptive names for actors, targets, jobs and clocks. Reserve short names for local
   coordinates and small mathematical expressions. Use two spaces, single quotes and one
   statement per line. Prefer a named helper to a nested conditional with side effects.
4. Keep server decisions separate from rendering. Test permissions and active state independently.
   Reserve exclusive resources before delayed work. Finish each task through a cleanup path.
5. Write a failing scenario first when possible. Include the unhappy path and verify resource
   ownership after the action ends. Avoid changing balance, art or world generation by accident.

## Navigate

- `node tools/index.mjs glassBroke` traces senders and listeners.
- `node tools/index.mjs systems` lists system declarations.
- `node tools/index.mjs find 'cover' --in vanilla/mimes` searches one feature.
- Use [the module guide](docs/MODULES.md) for registration and [animation guide](docs/ANIMATION.md)
  before changing clips. A block shape belongs in `shared/world/shapes/`.
- After Rust changes, rebuild with `node tools/rust.mjs` and review the generated WebAssembly.
  Check it with `node tools/rust.mjs --check`. Only regenerate the terrain baseline with
  `node tools/tests/rust.test.mjs --write` after confirming a deliberate terrain change.

## Look at the game without clicking
`node tools/dev/vc.mjs` starts a server and a headless Chrome by itself (about 10 s) and quits. Pictures go to /tmp/vc.
```
node tools/dev/vc.mjs shot lowland 180           the player from the front in a biome
node tools/dev/vc.mjs scene lever cogs           places to look at again and again, one labelled picture. Write your own as text (tools/dev/scenes.mjs explains it): scene my.txt
node tools/dev/vc.mjs compare shapes lever       the same scenes on main and here side by side, what differs marked: after every change of drawing
node tools/dev/vc.mjs sheet plains 10,80,-20 --times 8:00,18:00 --cam 180,-.1,6     places at times of day
node tools/dev/vc.mjs at report.json 2 'script'  the camera exactly where a player's report was
node tools/dev/vc.mjs wardrobe headwear --head   sheet of hats (outfit, hair, ears, tail; --female; ids)
node tools/dev/vc.mjs faces                      every feeling (columns) on every eye shape
node tools/dev/vc.mjs clips wave wall:0-9 move+cry --who player,goblin,mime,troll   any animation on any body (--bones --side 90 --group dances)
node tools/dev/vc.mjs eye use slash --items sword,stone   the same before one's own eyes (first-person clips)
node tools/dev/vc.mjs flicker                    faces of outfits and trolls that share a plane (must be 0)
node tools/dev/vc.mjs anims idle sword --fps     films of how a player moves (idle wake ground change emotes use sword water air)
node /path/script.mjs importing tools/dev/walkers.mjs   do goblins and trolls get stuck? (world(seed, at), meter)
node tools/dev/vc.mjs deaths                     film of every way to go down
node tools/dev/vc.mjs buried --seconds 60       everybody over steps, slabs, stairs, snow: who is drawn in the ground or in a block, a picture of each (/buried in the game)
node tools/dev/vc.mjs lod                        what each quality preset costs and how much of the far land is wrong, against real chunks (after every change of far.rs or Options.js)
node tools/dev/vc.mjs info report.json           a player's problem report as text: what they did, which blocks fell, how fast it ran. Start here for a bug
node tools/dev/vc.mjs replay report.json 0       and played again
node tools/dev/vc.mjs run 'await vc.go("lowland"); await vc.select("sword"); await vc.freeze(); await film("a", 8, 1.2)'
```
`vc` = `client/debug/TestKit.js` (also in any browser with `?dev`): `cmd(line) go(biome|[x,y,z]) set(dx,dy,dz,block) select(item) wear({outfit,...})
hold({mz:-1,sprint:true}) step(seconds) freeze thaw wait(s) cam({side,pitch,dist}) hud(false) open(name) closeAll() tap(css|[x,y]) die(cause,n) state()
errors() report() replay() place(report,segment) measure() watch('troll',{side,dist,h}) orbit([x,y,z],{side,up,dist}) aim(from,at) build(text) get('any service') buried({now})`. In `run`: also `snap(label)` and `sheet(name, cols)`, `shot(name) film(name,n,seconds,{side,dist,pitch,rows,watch:'troll',look:{...}}) page(fn,arg) print()`. Names for `open`: items craft
social creator settings debug console report. **Missing something? Add it to TestKit rather than writing it again in a script.**
Console commands (`/help`; how they work: `server/services/Commands.js`), always `/verb thing`: a place says where it is (`/river /desert /goblin_camp /entrance`), a mob appears (`/goblin 3`; `/list goblin` = which there are), and all of them work wherever a
command wants a position or mobs: `/tp river /go goblin /kill goblin 20`. Sums: `/fill me me+20 stone /tp me+0,20,0 /kill mobs-troll me.y`. Pipes: `/goblin 3 + me /go river` (new ones), `/goblin.1 + me /go river` (the nearest; `.3` = the nearest three), `/list goblin /go me` (all). `/go` lists places, `/spawn` mobs. Useful: `/fly /god /time 12:00
/weather storm now /testriver /chem fire|wet|dry|shock /hitbox /eyes /ears /mind /sneak /troll forest hungry|neutral|playful|stone|angry|friend /mime showman|copycat|trickster|angry|friend|scared|balloons|two [act] /succubus shorts|trousers face|dip|behind|lift kiss|leap|smoke|claw /mermaid friend|shy splash|steal|tug|sing /go mermaid_rock /biome /zoo`. Biomes: edit the table in `tools/dev/biomes.py`, run it.

## Test a change

| Command | Scope |
| --- | --- |
| `node tools/test.mjs --list` | Show selected suites and reasons |
| `node tools/test.mjs contracts lifecycle` | Shared rules, clock, two players and task cleanup |
| `node tools/test.mjs --quick` | Smaller checks during iteration |
| `node tools/test.mjs mermaids --seeds 5` | Repeat a scenario with controlled random sequences |
| `node tools/test.mjs --all --jobs 3` | All Node suites, with physics and stress measured separately |
| `sh tools/check.sh` | Node, Rust source stamp and desktop LAN when a JDK is available |

Use `check` and `arena` from `tools/tests/kit.mjs`. Call `floor()` to place a clean test floor.
Use named scenarios with a setup, one action and observable assertions. Check the log for intermittent
failures even after a successful exit. Reproduce the original seed before changing a timing budget.

For the browser LAN check, serve the repository on port 8123 and run
`node tools/tests/browser/lan.mjs` with Playwright and Chromium installed. Set `VC_PLAYWRIGHT`
to an importable module path and `VC_CHROME` to a browser executable when using a custom installation.
The browser test uses a fake LAN bridge. The Java test exercises the transport itself.

## Review before delivery

Check the diff for accidental assets, cache files and unrelated changes. Report tests actually run,
including skipped platforms. Keep release tooling, version changes and publishing separate from
ordinary development. A release command can rewrite files and build packages.

## Implementation pitfalls
- No graphics card: a drawn frame is slow. Freeze, `vc.step` (draws only the last frame), small pictures. Thousands of drawn frames lose the GPU context.
- `Math.sin(x) ** .7` is NaN for negative sines and makes characters vanish: wrap it in `Math.max(0, ...)`.
- A `//` comment inside a shader or a long line eats the rest of the line: use `/* */` there. `tools/test.mjs` finds it and fails.
- Whole numbers in shaders: `precision highp int`, phones have 16 bits otherwise.
- Two faces in one plane flicker: use `tbox`/`pbox`/`vox` from parts.js, or give every box its own size.
- Dashed lines around cut-out textures: at the very edge of a face the texture wraps or shows its neighbour in the atlas, and antialiasing samples past the edge. Keep
  texture coordinates a hair inside (`Atlas.stripU`, `inV` in TerrainPass.js); three.js maps are `centroid` (client/lib/three.js).
- Things in the normal scene are painted over by water: use `decals.afterWater(mesh)`.
- A panel must open on click (release), not on pointerdown, or the release lands on the panel.
- In a browser film the server goes on in real time. For what the server does quickly use `film(..., {lock: true})`: it goes tick by tick with the picture (`vc.lock(true)`, `await vc.walk(seconds)`); or use a `stone` troll and set `troll.act` / `n`.
- A hand on the head is a place (`p.rh`, `p.hand`), not angles: docs/ANIMATION.md. Angles put arms through heads.
- A thing of a mime is never a child of the mime: it stands on a stage or is an entity. A direction that is `undefined` makes a thing invisible without an error.
- Whoever is sent to blocks that were built this very moment falls through them: his client has to get them first (vanilla/zoo/server.js, `due`).
- Java: anonymous classes only, no lambdas (dx cannot translate them).
- Poses are not filtered (animator.js only melts changes from clip to clip, and the `cuts` a clip names): write curves as they should look, a shaky one shows.
- Wings, a long tail and a fish tail are part of the pose (`p.wings`, `p.coil`, `p.lash`; `m.extra` of the model wears them). A mermaid's tail does what the legs of a clip do, so any clip works on her.
- One rule for everybody (`docs/RULES.md`): harm, pushes, taps, blocks on machines, minds and effects each have one system and one table. Never `hp -=`, a message to push a player, a new `_fx` message or an own walk; `tools/test.mjs` names the lines that do.
- Charmed, held, stunned, in silk, soothed, safe: `status.apply(e, name, {secs, by})` (vanilla/status, status.json), never a flag of your own. Who may not think does not: `minds.run` and vanilla/critters take care of it.
- Who notices whom: `senses.sense` and `senses.noise` (vanilla/senses, senses.json), never a distance of your own.
- Who appears where, when and how many: spawn.json (vanilla/spawner), never dice in a creature's own file.
- Who is whose enemy: `vanilla/relations` (relations.json, `rel.of`, `rel.like`, `rel.turn`), three levels: this one, its group, its kind. Never the name of a kind in an `if`.
- `m.drive` of an animal replaces the physics of vanilla/critters for it (mermaids: out of the water, onto a rock).
- Do not redraw a movement that exists while changing something else (`docs/ANIMATION.md`, "Before you change a movement that exists"). Players, goblins and mimes share one walk; they differ by `GAITS`.
- Goblins melt their parts into one mesh (`bake`, looks.js): anything that moves by itself must be in `nodes` or be skipped there, as the face is.
- Terrain must stay the same on every side: `genPacked` and `fill` agree (caves.test.mjs), and a column may follow only from the seed and its place, never from what was asked before.
- Views of WebAssembly memory (`io()`, `u8(...)`) die with the next call: read or copy first.
- Scripts and tests play in creative (endless blocks). Whatever is about surviving says so: `await vc.survive()` in a script, `arena({ survival: true })` in a test; `/give iron 5` fills the bag.
- Taking something from a player or giving it: `players.spend`, `players.take`, `players.give` (vanilla/player/server.js), never `inventory.items`.
- No emoji in the interface (pixel icons in `client/ui/icons.js`), pixelated effects, no screen shake when building.
