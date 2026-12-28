# Surviving and the bag

Whoever is not in `/debug` lives on what he finds. Module: `vanilla/bag`. Rules of the slots: `vanilla/player/inventory.js`, used by both sides.

## Rules

- A broken block drops itself and hops to whoever broke it. `blocks.json` can say `"drops"`: another item, or `null`.
- Building, belts and glue use things up. Tools stay.
- 7 hotbar slots and 21 in the pockets. On the back a satchel adds 7 or a backpack 14, a pouch at the belt adds 3.
- Blocks and food lie together up to 50, tools and clothes one by one (`"stack"` in `items.json`).
- A bag that is put down keeps what is in it. Full, it can only be worn.
- What one puts down does not come back by itself until one has gone away.
- What finds no room lies at the feet. Nothing gets lost.
- Armour is only its material and `"resists"`: iron stops part of a blow and draws lightning, without a rule of its own.
- Recipes: `shared/resources/recipes.json`. A part can be a kind of things (`#planks`). There is no furnace yet, so what needs heat takes a log along.

## A new thing

Add it to `items.json` with a picture in `client/ui/icons.js`. `"wear"` names the slot it belongs to, `"room"` the slots it adds, `"hearts"` what eating it gives back. Add a recipe if it can be made.

## Not in the game yet

Hurt limbs with bandage and splint, furnace, cooking pot, anvil, wear and tear, trinkets.

Test: `node tools/test.mjs bag`. It ends with 4000 requests at random and counts whether anything was lost or doubled.
