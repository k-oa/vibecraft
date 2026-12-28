# Gameplay rules and ownership

Before adding a branch for an item or creature, identify the question the system actually asks.
A sword move depends on the held item's kind. Lightning depends on what conducts. A particular
gift preference can still refer to a specific item. Keep those decisions independent.

## Action lifecycle

| Stage | Responsibility | Example |
| --- | --- | --- |
| Check | Verify the actor, target and preconditions | Reject a departed session before reading its position |
| Claim | Reserve before delaying an action | Record the swimmer before the rescuer dives |
| Update | Recheck conditions that can change | Keep an existing claim only while it still belongs to this player |
| Commit | Apply the irreversible result once | Send the reward and settle the payment |
| Exit | Release unconsumed resources on every path | Return loot, clear reservations and remove ownership links |

A repeated tap must not charge a player twice. Interruptions include another character being hit,
a group fleeing, replacement by a different job, death, removal and disconnect. A seat reserved
during a jump belongs to that pending jump until the landing succeeds.

## Ownership by scope

- Store a companion's trust in the relationship between two actors. A per-session cooldown must
  not block another player's first tap. Check cooldowns before changing the current follower.
- Store permission separately from the player's active movement mode. A grant can enable flying
  while a later update to another permission preserves walking.
- Keep checkpoint progress continuous. Clear it on unsafe or unloaded ground. Apply healing to
  the simulation and replicated reading together.
- A provider can call `survival.rescue.register(name, attempt)` during setup. The callback receives
  the session and returns true while it owns the rescue. The current provider gets first refusal,
  then others run in registration order. Handle the end of your own task and release the target.
  A duplicate provider name is an error.

## Service catalogue

| what happens | who decides | the numbers |
|---|---|---|
| elements: fire, water, electricity, melting | `system:chemistry`, `system:matter` (`docs/CHEMISTRY.md`) | reactions.json, materials.json |
| somebody is hurt | `system:harm` (`vanilla/harm`) | harm.json |
| something is thrown about | `system:push` (`vanilla/push`) | critters.json `mass` |
| what somebody is under for a while: charmed, held, stunned, soothed, in silk, safe | `system:status` (`vanilla/status`) | status.json |
| a tap on a block, food held out | `system:use` (`vanilla/use`) | blocks.json `tap` |
| which block is there, in the world or on a machine | `system:places` (`vanilla/chemistry/places.js`), `matter.grids` | |
| what hangs together | `flood` (`shared/world/coords.js`) | |
| who hunts, hates, fears and likes whom | `system:relations` (`vanilla/relations`) | relations.json |
| which creatures appear, where, when, how many, how far apart | `system:spawner` (`vanilla/spawner`) | spawn.json |
| what a creature sees and hears, and how sure it is | `system:senses` (`vanilla/senses`) | senses.json, critters.json `eyes` `ears` |
| a creature with a will | `system:minds` (`vanilla/critters/minds.js`) | critters.json |
| what one sees and hears of it | `system:effects` (`vanilla/effects`) | effects.json |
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
`minds.run(kind, dt, { before, led, stunned, burning, think })` is the loop: the dead do nothing, who is charmed or held (`system:status`) does not think and is led by vanilla/critters, who is stunned waits. `minds.legs(GOBLIN)` walks (straight on, else a way, round
corners, out of what it is caught in), `minds.nearest`, `face`, `still`, `speed`, `looks`; `rnd chance pick wrap dist toward ahead` are imported. `time.night(.3)` for all. A kind that is a `person` (relations.json) is somebody a succubus wants.
Trolls have their own way of walking (they tread leaves down and heave themselves up walls).

## Senses
```js
const r = senses.sense(e, dt, { who: [player], eyes: asleep ? 0 : 1, ears: asleep ? .5 : 1 });   // every tick. r = { e, n: 0..1, x, y, z, saw, heard, why } or null
senses.noise(place, 'break', { by: player });                                                    // a new loud thing: a line in senses.json `noises` and this call
senses.tells('goblin', e => ({ state, doing, why }));                                            // what stands over its head in the debug view
```
- Nobody is noticed at once: `n` fills up (about a second at nine blocks), from `curious` on it wonders, at 1 it is sure. Hearing alone never makes sure. Never measure a distance to decide who is noticed.
- x, y, z is where it *thinks* he is: for something it only heard, not quite right. Go there, not to where the player is.
- Eyes: walls hide, glass and plants do not; crouching, darkness and high grass (while crouching) make the range shorter. A torch in the hand gives one away.
- All minds use it. `aware(e, who)`: does it know of him; `guest(e, far)`: the nearest player it knows of, with the place where it *thinks* he is; `hint(e)`: what it wonders about; `reveal(e, who)`: it knows him now (he struck it).
- Trolls turn to a noise, a hungry one goes there; hunting, it goes to where it saw him last and gives up after seven seconds. Mimes have no audience they have not noticed. A succubus sees in the dark as by day. Mermaids on their rock see almost all round, and a loud noise sends the shy ones into the water.
- To look: `/eyes`, `/ears`, `/mind` (also in the Debug menu), and `/sneak goblin` (troll, mime, succubus) for one with its back to you.

## Relations
```js
rel.of(goblin, player);                              // { feel: 'hates', from: 'kind' }: what a feels about b. from: 'self' | 'group' | 'kind'
rel.like(goblin, player); rel.turn('camp:3,4', player, 'hates', 60);      // one of them likes him, his camp does not for a minute
```
- Four feelings: `hunts`, `hates`, `fears`, `likes`. Three levels, the most personal wins: this one, its group (a camp, a rock with mermaids: `rel.join`), its kind (`relations.json`). So a goblin that likes
  you stays out of it when its camp goes for you. One direction only: a chicken fears the fox, the fox hunts the chicken, that is two lines.
- `"is"` gives words others can feel something about (`person`, `giant`, `danger`), `moods` holds lines for a mood (a hungry troll is `danger` and hunts players and all that is `small`).
- It says who, not how: what a creature does about somebody it hates is its own mind. Ask `rel.all(e, 'hunts')`, never the name of a kind.
- Players are remembered by name: who leaves and comes back is still a friend. It lasts as long as the server runs.
- To look or to try: `/relation goblin.nearest`, `/relation goblin.nearest likes`.

## Who appears where
spawn.json: `rounds` (every few seconds round every player: goblins by night and at ruins, mimes by day, trolls in their lands), `nightly` (the succubus: the dice once a night), `homes` (camps, mermaid rocks). A new
creature that appears by itself is a rule there and no code; if it needs more than its body, its module says `spawner.kind('troll', { make(spot) { ... } })`, and `home(landmark, key, rule, near)` for a place where some live.

## Effects
`effects.play('hearts', e)` or `effects.at('gift', place)` on the server, `effects.show('stomp', place)` on a client. An entry says sound, particles, rings, marks, tremble, and what the drawing of an animal does.
Only what a table cannot say is code: `effects.on('claws', (at, { e }) => ...)`. `effects.test.mjs` finds names that are missing and entries nobody uses.

## Moving a rule to a shared service

Capture the current behavior with a deterministic test. Extract the smallest common decision,
then exercise it with two independent producers. Check the old result before deliberately changing
the rule. The static checks in `tools/lib/lists.mjs` detect some direct bypasses. They cannot
verify task ownership, so keep a cancellation and two-player case in the test suite.

See [lifecycle scenarios](../tools/tests/lifecycle.test.mjs) and [the module guide](MODULES.md).

## Damage resolution

Register a modifier once during initialization with
`harm.modifier('example:mail', 'mitigation', (amount, hit) => amount - 2, 10)`.
Modifiers receive the current amount and the target, kind, source and acting session.
Return a finite number and leave the world unchanged. The phases are `source`, `target`
and `mitigation`. Lower numeric priority runs first, followed by ascending rule ID.
The built-in resistance modifier runs at priority zero in mitigation.

Use `damageApplied` for reactions to a positive result. A player with 2 HP who takes
a hit for 10 loses 2 HP. The event reports 2. A blocked hit emits no such event.
