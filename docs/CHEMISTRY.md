# Chemistry

Breath of the Wild's chemistry engine is a small set of **elements** acting on **materials** through **rules**, the
same way for terrain and for objects. VibeCraft now has that structure; the existing interactions (fire spreading
and burning out, water putting fire out, ice melting, apples cooking, shock waves through iron and water) run on it.
No new gameplay was added yet: the design questions at the end come first.

## The pieces

| Piece | Where | What it is |
|---|---|---|
| Materials | `shared/resources/materials.json` | What things are made of: `flammable`, `conducts`, `extinguishes`, `melts`, `cooks`. Blocks, liquids and entity prefabs name a material; a block can override single properties (`"props"`: wood slabs burn faster). Code reads `registry.props(id)`, `liquids.def(t).props`, `entities.props(e)`. |
| Elements | one module each: `game/fire`, `game/electricity` | Element state lives in a **cell-state layer** (`fire` = burning face mask, `charge` = electrified), replicated to clients. The element's own system decides how it spreads and ends, and reports to chemistry (`chemistry.emit('fire', x, y, z)` every fire tick, `'charge'` when a cell becomes live). |
| Reactions | `shared/resources/reactions.json` | When `on` happens, for every target `around` it whose material has the property `if`, run effect `do` (after `after` seconds, if `require` still holds). |
| Effects | code, registered by name | `chemistry.effect('melt', fn)`. Built in (`game/chemistry`): `melt` (block → its `melts.liquid`), `cook` (entity gets `cooked`). Modules add more. |
| Engine | `game/chemistry/server.js` | Runs reactions for cell events, random ticks, and entity touches. |

### Triggers

- `<event>` (e.g. `fire`, `charge`): emitted by an element at a cell. Targets are cells `around` it (`self`, `faces`,
  `cube`); a cell matches through its block's material, or else its liquid's material.
- `randomTick`: every loaded cell whose block material matches `if`, slowly and irregularly (~every 26 s per cell).
- `touch:<layer>`: an entity with a material (from its prefab) overlapping a cell where that layer is set. Checked
  every tick, only while the layer has cells.

### Today's reactions

```json
{ "on": "fire", "around": "cube", "if": "melts", "after": "melts.after", "require": { "layer": "fire", "around": "cube" }, "do": "melt" }
{ "on": "randomTick", "if": "melts", "require": { "layer": "fire", "around": "cube" }, "do": "melt" }
{ "on": "touch:fire", "if": "cooks", "require": { "not": ["cooked", "anchor"] }, "do": "cook" }
```

Fire's own rules (what burns, how it spreads, water putting it out, burning out) stay in `game/fire/server.js` because
they are how the element behaves; they read material properties (`flammable`, `extinguishes`), never block names.

## Adding things

- **Make something burn / conduct / melt:** give it the property in its material, or a `props` override on the block.
- **A new interaction:** a line in `reactions.json`; if it needs a new effect, register it in a server system:
  `chemistry.effect('freeze', t => world.setCell(t.x, t.y, t.z, registry.id('ice'), 0, 0))`.
- **A new element** (wet, cold, heat, wind): a module with a `cellStates` layer (see `docs/MODULES.md`, whose example
  is exactly "wet"), a server system that sets and clears it and calls `chemistry.emit(name, x, y, z)`, and a client
  view drawing from the layer. Entities react through `touch:<layer>` reactions.
- **Objects:** an entity prefab with a `material` takes part automatically (touches). Arrows are already `wood`.

## Not built yet (the next steps)

1. **Entity element state.** Entities can be `cooked`; burning / wet / shocked entities (and the player) need the
   same as components (`burning {seconds}`...), damage and health. Players are server entities now, so the server can
   set these and replicate them.
2. **Fields.** Wind, updrafts and temperature want a coarse field (e.g. 4×4×4-block cells), probably one more kind of
   layer.
3. **Entity → world.** A burning arrow lighting the block it hits: an event from the bodies system (`'hit'`) and a
   reaction trigger for it.

## Design questions to answer before building more

- Which elements exist (fire, water/wet, cold/ice, electricity, wind, explosions...)? Which combine (fire + wet =
  steam? cold + water = ice)?
- What burns, and does fire spread through grass fields like BotW (updrafts)? Does rain exist?
- What do players take from elements: damage, status effects, a health system?
- Does metal held by a player attract lightning or conduct a shock to them?
- How much of this is deterministic (puzzles) versus random (fire spreading chances)?
