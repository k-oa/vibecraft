# Is the code ready for a Breath of the Wild-style chemistry engine?

Short answer: **the foundation is right, the chemistry layer itself is missing.** Today fire, melting, shock and
baking are four separate hand-written systems. BotW's engine is the opposite: a small set of *elements* (fire, water,
ice, electricity, wind) acting on *materials* through a *rule table*, the same way for terrain and for objects. About
a week of refactoring (outlined at the end) turns what we have into that, without throwing anything away.

## What is already a good base

| Needed for chemistry | What we have | Where |
|---|---|---|
| One authority that runs all interactions | Server simulates everything; clients only draw and send requests | `server/` |
| Deterministic, data-driven content | Blocks, liquids, items, rules in JSON | `shared/resources/` |
| Decoupled systems | ECS + DI container + event bus; systems never import each other | `shared/ecs/` |
| Timing for reactions | Scheduled ticks (seconds), random ticks (slow), fixed steps | `server/systems/scheduler.js`, `randomTick.js` |
| Per-face / per-cell state | Fire mask per cell, liquid layer per cell | `fire.js`, `ServerWorld` |
| Liquids that interact with shapes | Liquid layer with room per block shape, displacement, flow | `fluids.js`, `shapes.js` |
| Propagation through materials | Shock wave through conductive blocks and liquids | `shock.js` |
| Budgets so reactions can't freeze the game | Automaton budget, leveling budget | `fluids.js` |
| Client effects separate from logic | Fire/charge visuals are views of server state | `client/systems/fire.js`, `charge.js` |

## What is missing (and how hard it is)

1. **No materials, no rule table (main gap).** Behaviour is ad-hoc block fields (`fire`, `conducts`, `melts`) read by
   dedicated systems, and interactions are code: `fire.js` knows water puts it out, `apples.js` knows fire bakes apples,
   `melt.js` knows fire melts ice. Chemistry needs `materials.json` (wood, grass, metal, stone, ice, meat/fruit,
   cloth...) with properties (flammability, conductivity, melting point, wetness, buoyancy) and a reactions table
   (`element × material → effect`, `element × element → element`), applied by one engine. *Medium.*
2. **Element states are not generic.** Fire is a Map inside `fire.js`; "charged" exists only as a visual on the
   client; there is no "wet", "frozen", "hot/cold" or temperature. Needed: a generic sparse **cell state store** (per
   section, like the liquid layer but sparse) for `burning`, `charged`, `wet`, `temperature`, with one sync message.
   *Medium.*
3. **Objects are second-class.** Apples and arrows are hand-coded entities with copy-pasted physics; they have no
   material and cannot burn, get wet, conduct or float. The player is simulated on the client only, so the server
   cannot set the player on fire or shock them, and there is no health/damage. Needed: server-side entity physics
   (one body system), material + element-state components on entities, and entity↔cell contact events (burning arrow
   hits a log, metal sword in water when it's shocked). *Medium–large; the biggest piece.*
4. **Protocol is per feature** (`FIRE`, `CHARGE`). Replace with generic `CELL_STATES` / `ENTITY_STATES` messages and a
   client registry of effect views keyed by state name. *Small.*
5. **No wind / heat field.** Updrafts over fire, wind carrying fire, cold areas freezing water need a coarse field
   (e.g. 4×4×4-block cells). *Small to start, can wait.*
6. **Electricity has no state or duration.** Today it is a one-shot visual wave. *Small once (2) exists.*

## Suggested order

1. `materials.json` + move `fire` / `conducts` / `melts` from blocks to materials; blocks and items reference a material.
2. Cell state store + generic sync + client effect registry; port fire (face mask), charge, wet onto it.
3. Reaction engine on scheduled ticks: reactions from JSON; port melting, extinguishing, baking, shock onto it, then
   delete the special cases from `fire.js`, `melt.js`, `apples.js`, `shock.js`.
4. Server entity physics + material/state components; apples, arrows, then player state (burning, wet, shocked, HP).
5. New elements/rules: fire arrows, metal conducting, wet blocks not burning, ice freezing water, wind/updraft.

Game-design questions to answer before step 3 (which elements exist, what burns, what damage means, rain...) will be
asked at that point.
