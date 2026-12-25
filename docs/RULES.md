# One rule for everybody

What happens to a player, an animal, a machine, a block or a thing lying about is decided once, here, and not by whoever causes it. Look into this list before writing a new feature; most of
one is then an entry in a table. `node tools/test.mjs` names the lines that go round these systems (`tools/lib/lists.mjs`, `BYPASS`).

| what happens | who decides | the numbers |
|---|---|---|
| elements: fire, water, electricity, melting | `system:chemistry`, `system:matter` (`docs/CHEMISTRY.md`) | reactions.json, materials.json |
| somebody is hurt | `system:harm` (`game/harm`) | harm.json |
| something is thrown about | `system:push` (`game/push`) | critters.json `mass` |
| what somebody is under for a while: charmed, held, stunned, soothed, in silk, safe | `system:status` (`game/status`) | status.json |
| a tap on a block, food held out | `system:use` (`game/use`) | blocks.json `tap` |
| which block is there, in the world or on a machine | `system:places` (`game/chemistry/places.js`), `matter.grids` | |
| what hangs together | `flood` (`shared/world/coords.js`) | |
| a creature with a will | `system:minds` (`game/critters/minds.js`) | critters.json |
| what one sees and hears of it | `system:effects` (`game/effects`) | effects.json |
| how a body moves | clips (`docs/ANIMATION.md`) | |
| what one types | `commands` (server/services/Commands.js) | |

## Harm
```js
harm.hurt(e, 5, { kind: 'claw', from: p, by: session, kb: 6 });                    // anybody: a goblin, a player, a pane of glass
harm.attack(e, session, { n: 2, kind: 'claw', thrown: push.away(p, q, 6, 3) });    // strikes at a player -> 'dodged' | 'missed' | 'hit'. under: { silk: 2 } = what it puts him under
```
- `kind` is a line in `harm.json`. An unknown one is an error. A new kind needs a `cause` (which way of falling clients show) and what a player reads when he wakes up.
- Explosions, lightning, fire, shocks and falls arrive by themselves at every group that has numbers in its line. **Explosions and long falls do not hurt players**: `blast.player.most` and
  `fall.player.each` are 0. `most: 12, least: 1` and `each: 0.8` would be a hard game.
- Armour is a property of what one wears, holds or is made of: `"resists": { "blow": 0.4, "fire": 1 }` in materials.json or in the `props` of an outfit, an item, an animal (0..1 is kept off; `all` = everything).
- A new sort of thing that can be hurt: `harm.group(name, { has, all, spot, take })`, and a line for it in harm.json.

## Pushes
`push.push(e, { x, y, z })` for one, `push.wave(place => velocity or null)` for all in reach. Weight counts: what throws a sheep does not move a troll. What sticks, hangs or is anchored stays. A push hurts nobody.

## Status
```js
status.apply(e, 'charmed', { by: her, secs: 4 });    // a player, a goblin, a sheep: he walks to her, hearts over his head, a player's screen turns pink, fire wakes him up
status.stops(e, 'think');                            // the name of what keeps him from it, or null. Also 'anger' and 'harm'
```
- What each one stops, how long it lasts, what frees and what is sent to clients is a line in `status.json`. Whoever charms, stuns or protects somebody only says so. A cupid's arrow, a sleeping potion or a
  frost trap would be one call and, if it does something new, one line.
- `events.on('status', (e, name, { secs, by, again }) => ...)` and `'statusOff'` (e, name, why) for what a kind of creature makes of it (a goblin that hears the mermaids forgets the fight; a succubus whose victim is freed is dazed).
- Burning, wet and electric are not here: they are elements (`docs/CHEMISTRY.md`). Neither is what only one creature does: that a succubus drinks is her own component (`drained`).
- To try one: `/status charmed 10 goblin.nearest`.

## Using
In blocks.json: `"tap": { "does": "switch", "but": ["tap"] }` (`but`: kinds of items in the hand that keep their own use). On the server:
```js
use.block('switch', { start(session, place, back) { places.put(place, place.id, place.state ^ 8); }, stop(session) {} });   // stop: it is held on to, like a crank
```
It works on machines too, and the distance has been checked. `use.food(session)` = the food he holds out, `use.feed(session)` takes it.

## Places
`places.at(machine or 0, x, y, z)`, `next`, `middle`, `put`. Remember a block by its `tag`, never by its cell: a machine that grows renumbers them (`places.find(tag)`).

## Minds
`minds.run(kind, dt, { before, led, stunned, burning, think })` is the loop: the dead do nothing, who is charmed or held (`system:status`) does not think and is led by game/critters, who is stunned waits. `minds.legs(GOBLIN)` walks (straight on, else a way, round
corners, out of what it is caught in), `minds.nearest`, `face`, `still`, `speed`, `looks`; `rnd chance pick wrap dist toward ahead` are imported. `time.night(.3)` for all. A kind with `"person": true` is somebody a succubus wants.
Trolls have their own way of walking (they tread leaves down and heave themselves up walls).

## Effects
`effects.play('hearts', e)` or `effects.at('gift', place)` on the server, `effects.show('stomp', place)` on a client. An entry says sound, particles, rings, marks, tremble, and what the drawing of an animal does.
Only what a table cannot say is code: `effects.on('claws', (at, { e }) => ...)`. `effects.test.mjs` finds names that are missing and entries nobody uses.

## Moving something scattered into one place
What worked for these, for the clips and for chemistry: first everything at the new place with the same behaviour, then the new behaviour, in two commits. With the same dice two versions of the server say
exactly the same, message for message, so the first step can be proved, not only tested.
