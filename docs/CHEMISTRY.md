# Materials and reactions

A physical rule should keep working when an object changes its name, owner or location.
First identify the target representation. Then inspect its material, overrides, equipment and
current state. Finally check that the source actually touches the target.

## Worked example: why a character conducts

1. Start with the body material and the properties of the equipped items.
2. Treat insulation as a veto. A conductive tool cannot override an insulating outfit.
3. Otherwise a conductive material, sufficiently wet body or conductive equipment can carry current.
4. Electrical contact determines whether current reaches the body. Damage and status systems
   decide the consequences. Conductivity alone does not imply a hit.

Read [matter](../vanilla/chemistry/matter.js) for the predicates. Compare two objects made from the
same material and a third with one override. Exercise dry, wet and insulated conditions separately.

## Find the definition

| What | Where its material is written |
|---|---|
| blocks, in the world and on machines, logs and falling trees | `blocks.json` `material` |
| liquids | `liquids.json` |
| arrows, apples, dropped and thrown things, TNT, the player's body | `entities.json` prefab `material` |
| animals and goblins | `critters.json` `material` (default flesh) |
| what one holds | `items.json` `material` (a block in the hand: the block's) |
| what one wears | `appearance.json` outfits `material` |
| goblin weapons | `WEAPONS` in `vanilla/goblins/shared.js` |

Each of them can override single properties with `"props"` (merged over the material; `null` removes one). `materials.json` lists the properties.

## Extend through data

- **A wooden door**: a block with `"material": "wood"`. The material supplies flammability and density on a wall or a machine. A pour can wet a world block.
- **An electric eel**: a kind in `critters.json` with `"props": { "electric": { "every": 3, "reach": 5 } }`. It is flesh, so it conducts, burns, gets
  wet; `electric` makes it shock what comes near, through the water it swims in.
- **Rubber armor**: an outfit with `"material": "rubber"`. `insulates` beats everything: being wet, metal in the hand, even lightning.
- **Dynamite, a sausage, a snowman**: `explosive`, `meat`, `snow`.

`tools/tests/chemistry.test.mjs` adds the first three as data only and checks that they behave. In the game, `/chem fire|wet|dry|shock [radius]`
does it to everything around you.

## Services and storage

| Piece | Where | What it is |
|---|---|---|
| Matter | `vanilla/chemistry/matter.js` (`system:matter`) | What a thing is made of, what it carries, how wet it is, what it touches. One question for every kind of thing. |
| Reactions | `reactions.json`, run by `vanilla/chemistry/server.js` | When `on` happens, for every target `around` it whose material has the property `if`, run effect `do` (after `after` seconds, if `require` still holds). |
| Fire | `vanilla/fire` | `server.js`: faces of world blocks. `things.js`: blocks of machines, things, creatures. |
| Electricity | `vanilla/electricity` | Waves through everything that conducts and touches; bolts; shocked bodies. |
| Looks | `vanilla/chemistry/client.js` | Flames, drips, wet spots, arcs on every entity that is burning, wet or live. Blocks: the element's own client. |

### Three kinds of targets

An effect gets a target and need not care which kind it is:

- `{kind: 'block' | 'liquid', x, y, z, props}`: a cell of the world
- `{kind: 'grid', e, k, id, state, props, x, y, z}`: a block of a machine, log or falling tree (`vanilla/physics`)
- `{kind: 'entity', e, props}`: a thing or creature

`chemistry.turn(target, blockId, state, liquid)` replaces any of them (0 = gone), `chemistry.where(target)` is its middle.

### Where the state of an element lives

| | world blocks | blocks of machines | things and creatures |
|---|---|---|---|
| fire | layer `fire` (burning faces) | `gridState` `fire` | component `burning` |
| electricity | layer `charge` (number of the wave) | `gridState` `charge` | component `charged` |
| wet | sparse moisture layer 0..100 | - | component `wet` 0..100 |

A module declares an element once and `matter` finds it everywhere:

```js
matter.element('fire', { layer: 'fire', body: 'burning', level: 3, max: 3, min: 2, stays: true, cell: (v, under) => ... });
matter.touching(e, 'fire')          // does this entity touch any: cells, machine blocks, other bodies?
matter.near('fire', x, y, z, r)     // is there any around a point?
```

`cell` = other blocks that count as it (magma is fire). `stays` = it goes along when a block comes loose, floats away or breaks off.

### Triggers

- `fire`: a fire tick (~1.5 s) of anything that burns, wherever it is. `charge`: something becomes live. `lightning`: a strike.
- `heat`, `embers`: a hot block and one that minds it have just become neighbours, or a machine stands on one. Heat comes in levels
  (`BlockRegistry` `HEAT`): FLAME (torch: lights and cooks what is in it, nothing else), STOVE (a lit burner: also melts around it), EMBERS (magma, `hot`: also
  sets blocks on fire and burns who stands on it). A burner does not light the balloon above it.
- `wet`: an entity gets soaked, or a liquid reaches a cell (only looked for if a reaction asks for it).
- `touch:<element>`: an entity is in contact with the element (five times a second).
- `randomTick`: every loaded cell whose block material matches, about every 26 s.

### Events for whoever knows about health, looks or minds

`caughtFire` (e), `burns` (e, seconds): creatures, every half second; `burntOut` (e), `quenched` (e), `soaked` (e), `shocked` (e, {by, power}),
`cooked` (e). `vanilla/survival` and `vanilla/critters` turn them into damage, `vanilla/goblins` drops its weapon.

## Interaction reference

- **Fire.** World blocks burn by faces (`rules.fire`). Things burn for `flammable.time` × `fire.things.scale` seconds and are gone if `consumed`; creatures
  burn for `flammable.time` seconds after the last contact and are hurt. All pass it on by touch, light the ground now and then, and go out in water, in hard rain or
  when soaked; what is wet above `rules.wet.noFire` does not catch fire.
- **Electricity.** An entity conducts when its material does, when it is wet, or when it carries something that does; never when anything on it
  `insulates`. A shocked body passes the wave on to what it touches. A wave never visits the same place twice, so nothing feeds itself.
- **Small blocks** (shape `chunks`, `shared/world/pieces.js`): eight pieces to a cell. Electricity runs through pieces that touch by a face and nothing else: two wires in
  one cell are two wires, TNT and animals feel only the pieces they touch. Water in the cell joins them all. Fire, melting and the like still act on the whole cell.
- **Wet.** Entities get wet in rain and water and dry faster near fire. Pouring a liquid with `soaks` wets adjacent world blocks. They dry over `rules.wet.dry` seconds.
- **Weight.** `density` decides what floats: machines, single blocks that fall into water, arrows, dropped weapons.

## Adding a new element (cold, poison, wind...)

1. A module with a `cellStates` layer and, for bodies, a replicated component.
2. In its server system: `matter.element(name, { layer, body, max: 1 })`, how it spreads and ends, `chemistry.emit(name, x, y, z)` when it acts.
3. What it does to materials: lines in `reactions.json` (`"on": "touch:cold"`, `"if": "freezes"`), effects with `chemistry.effect(...)`.
4. A client view for its cells; for bodies, a few lines in `vanilla/chemistry/client.js`.

## Boundaries and future extensions

- Rain does not allocate moisture across terrain. Moving grids do not transfer the moisture layer.
- Temperature is a player matter (`vanilla/survival`); animals do not freeze.
- Water does not freeze, and steam does not exist.


A poured liquid affects the six face neighbors. The sparse layer prevents ignition at
`rules.wet.noFire`, clears fire at `rules.wet.out` and allows strong shocks at
`rules.wet.conducts` unless the block insulates. Replacing a block removes stale moisture.
The server computes current moisture from a drying deadline. Clients receive the latest
threshold reading, including on late join. Unloading stores the exact integer moisture.
Drying pauses while the column is unloaded. See `tools/tests/architecture.test.mjs`.

## Regression checks

Run `node tools/test.mjs chemistry harm water`. Compare a placed block, the same block aboard
a grid and a loose object. Record which responses are shared and which rely on the representation.
For a delayed reaction remove the heat source before the deadline. Check the re-evaluated condition
and verify the target was changed at most once.
