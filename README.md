# VibeCraft

Voxel sandbox for Android (WebView + three.js r160, plain JavaScript ES modules, no build step for the game code; the heavy
arithmetic, such as the world generator and the meshes, is Rust in `rust/`, already built in `shared/native/wasm.js`).
It merges two prototypes:

- **Project 1 (Voxels)**: infinite procedural terrain and the renderer optimizations (LOD quadtree, binary greedy
  meshing in workers, packed 8-byte vertices, occlusion/frustum/face-direction culling, upload budget, perf menu).
- **Project 2 (Voxel Wild)**: textures, character and animation, camera, touch controls, HUD and all gameplay: blocks,
  water and sand automaton, fire, melting ice, electricity, apples, bow, throwing, climbing, emotes, mining.

The game is an engine (`shared/`, `server/`, `client/`) plus feature modules (`game/`): fire, water, apples, the player,
the time of day... each in its own folder, declaring what it replicates. Single player runs the real server in a Web
Worker over the same binary protocol as online play, and `server/node/main.mjs` is a dedicated multiplayer server.

New in the merged game: client / server / shared split, data-driven blocks and items, slabs, stairs, snow layers,
transparent blocks (water now; glass is one JSON entry), a character creator (body size and type, eyes, a face with feelings,
hairstyles, ears, tails, hats, outfits, chest physics; backpack > Character), cold regions with snow and frozen sea, iron ore, apples on
generated trees, water and sand simulated everywhere (no infinite sources: oceans can drain), collision against the
real block shapes, Minecraft lighting with RGB colours (sky + block light, smooth lighting, ambient occlusion,
coloured torches, held torches and torches on machines light the world dynamically), structural integrity (built blocks reach out only as far
as their material allows; cut a tree and it falls), water that respects slab and stair shapes and drains down slopes,
and smooth walking up and down stairs, and a paraglider (jump in the air to open it; hot air over fire lifts you).

**Physics** (Rapier, on the server): cut a tree and it topples like in Valheim, sheds its leaves and leaves a log you
can push, mine block by block, build on or burn. Apples roll and bounce; shoot one off its branch. Collapsing
buildings come down in pieces. Build machines from blocks and assemble them with the wrench: a cart on
**wheels** with a **beam** frame, a raft (wood floats), or a hot-air **balloon** (balloon cloth over a **burner**:
light it with fire and ride it up).

**World:** a new one every start (`?seed=N` or `/seed` to keep one). The relief comes first: continents 5 to 20 km across, eroded
mountain ranges with gullies running down their sides, plateaus, dunes, rivers, lakes and ponds, and the biome
follows from the land (height, temperature, humidity, erosion, how far inland; the land east of mountain ranges is dry, in their rain shadow).
Real rivers: a drainage network from the mountains to the sea, joining and widening downstream, cutting valleys and gorges, running
downhill with waterfalls where the land drops, winding instead of running straight, and ending in the sea or a lake (a closed
hollow fills into a lake as big as the river that runs into it). Each lake
has its own level and a shore that holds it. The steepest mountainsides are bare rock with scree below and meadows between, some ranges break into stepped cliffs,
tilted beds of limestone and granite show in cliffs and gorges, river banks are gravel, coasts have a shallow shelf, and trees thin out
towards the tree line and grow thick along rivers. One grass and one set of leaves, coloured per biome like Minecraft (yellow savanna,
vivid jungle, olive swamp), blended smoothly over the borders; autumn maples keep their red, orange and yellow leaves.
150 biomes, all realistic or cinematic (picked from Terralith, Regions Unexplored, Biomes O' Plenty, Nature's Spirit and Wythers'
Expanded Ecosphere): oceans, reefs and trenches, rivers of every climate, lakes and salt lakes, chalk, basalt and granite cliffs, mangroves,
forests from beech and sugi to redwoods and wisteria, taiga, steppe, heath, swamps, bayous, bogs, jungles, cloud forest, karst towers, tsingy,
savannas with baobabs, dunes, hoodoo canyons, mesas, glaciers, volcanoes with crater lakes, hot springs and more. Rare landforms (volcano
cones, lone rock domes) and small ponds come from the relief. `/biome` says where you stand (the stats overlay shows it too); `/go name`
takes you to the nearest place of any biome. No floating islands for now.
Debug menu, Show, "Colour the land by": paints temperature, humidity, continentalness, erosion, weirdness, height, biome or mountains on the
terrain, with a legend. Player, "Flying speed" sets how fast `/fly` goes. The only structures are goblin camps.
12 kinds of wood, ice you slide on, slime that bounces, mud that slows, cacti that sting.

**Caves:** a second layer of world under all land: halls 20 to 50 blocks high that join into one connected space (one plain kind of cave
for now). Go down through shafts with a spiral ledge or stairways. `/go` lists every place.

**Places that push back:** a small thermometer shows how it feels. Cold and heat wear you down (slower, shivering, then you faint
and wake up at the last safe place); fire, a torch in your hand, shade, water, the right outfit, fire peppers and frost mint
help. You can drown (32 s of air), sink in quicksand (keep pressing jump), get stuck in cobwebs; fire burns, and metal in your hand draws lightning.
Every cause of death has its own way to go down.
Raptors and spiders attack (spiders avoid torches). `/survival off` turns all of it off.

**Weather that matters:** rain soaks you (heavier, worse gliding, no fire from soaked hands), puts fires out and leaves a rainbow; animals and goblins get just as wet, drip and leave trails;
thunderstorms strike high things and above all metal buildings (they crackle first), start fires and electrify water; sandstorms and gales push you around; snow
piles up in the cold, where auroras light the night. You leave footprints in snow, and in sand when you are wet.

**Moving:** double tap the stick to crouch. Sprint: while running, let go of the stick on the small runner under the thermometer. It is half as fast again and a full stamina bar lasts 10 seconds; a dodge costs half a bar. Rested you are full again in 2 seconds, but run it down completely and you stand there gasping for 5. Touching the stick, attacking, breaking, placing or opening the inventory gives control back. The target lock button is off by default (settings, Controls).

**Combat:** a sword with buffered four-hit combos, a charged spin, a jump slam, lock-on, side hops and back flips. Dodge as an enemy strikes and
it freezes: a flurry opens. Hits fill the blade; a full one turns the next spin into a whirlwind. Animals have health and are hurt by
the sword, arrows, fire, lava, explosions, lightning and falls. Goblins live in camps: they sit by the fire, eat, sleep, stroll and chat in pixel speech bubbles, dance, drum, wrestle, play ball, fish and prank each other, until they notice you (they see in a cone, not through walls, not far in the dark, and hear your steps: crouch, stay behind them, hide in high grass) and fight with spears, bows, clubs, torches, fishing rods, sticks, chicken legs, frying pans, pebbles or fists. Their weapons burn, get soaked and conduct like everything else (`/goblins` finds the nearest camp). They also roam at night. Overhead blows and arrows to the head do twice the damage of a hit on the body. Sky whales drift overhead.

**Mimes** in striped shirts never say a word and play with things that are not there, seen only as a thin outline when something happens to them: a rope that drags them along, a ladder that wobbles, an umbrella that turns inside out, a balloon that is too strong, a dog on a lead, tea that is too hot. When it rains one puts up its umbrella and keeps it up until the rain is over; at night it sleeps until morning. What it is done with is gone at once, unless another mime is near: their things belong to all of them, and one takes up a rope another has left and it becomes a tug of war (one always wins), one holds the ladder while another climbs, and one lies down in a bed somebody else made up. A while after the last of them has gone, they fade. Now and then one walks up steps nobody sees and strolls through the air. You cannot use any of it, but you can shoot the balloon he hangs on. What they build out of nothing is real, though: walk into their glass and you bump your nose, see it light up where you touched it, and have to go round (or break it: three blows, an arrow at a time, an explosion, a passing troll). The *showman* performs for whoever watches and now and then pulls a real apple out of the air. The *copycat* is your mirror image, dance and all; turn your back and it follows on your heels, look round and it is a statue. The *trickster* puts a wall where you are running and laughs without a sound. Hit one twice and it runs; chase it and it opens a door that is not there, slips through and slams it: now there is a wall. From behind it, it makes a long nose at you. Its glass takes your blows for it: whatever stands behind a wall is safe until the wall is broken, and in a fight the walls stay. Catch it and it puts you in a box for ten seconds, ropes you in and swings a mallet you cannot see. Give it a moment, and it takes out a balloon that *is* there and twists it into a dog, a rabbit, a giraffe or a bird, up to three: they lunge, leap, butt and dive at you, right through its glass, one hit pops them, the bang shoves everybody around, and without their mime the air goes out of them. To make peace, wave, dance or hold out an apple and it bows. Applaud (tap) one three times and it comes along and puts goblins that attack you into boxes. In a strong wind they blow up a balloon and fly away. By day they turn up in the open now and then; `/mime [showman|copycat|trickster|angry|friend|scared|balloons]` makes one, `/mime two [tug|catch|mirror]` a pair. The outfit, the bowler and the white face paint are in the creator too.

**The succubus** comes at night, not every night and never two at once, out of a red haze with embers: near you, near a goblin camp or a mime. She is always an enemy. She is a cat and you are the mouse: she strolls round you, slowly, with her hands behind her back and her weight rolling from one hip to the other, stops to play with a heart, giggles, stretches. When her hips wiggle, she is about to leap: onto a roof or a tree with one beat of her wings, and from there she glides down at you, paws first (she only ever sinks: a glide is no flight). Or she winks, melts into rose smoke, and there is a whisper right behind you: you have a second to run or to hit her before the claws come. And she blows a kiss: a heart that flies straight on. Step aside, dodge it or get behind a wall, or your feet walk to her by themselves for four seconds, while she goes down on her paws and creeps up to you. Then she lays her arms round you, her wings close, she rubs her cheek on yours, purrs, and drinks: you turn grey, bit by bit, and at the end you are dead. You cannot wriggle free. Somebody has to hit her, or fire or lightning has to come between you; water does not help. Goblins and mimes fare no better, and goblins come to the rescue of their own. When she has had one, or when the sun comes, the haze takes her back. Kill her and what she drank flies back to you. `/succubus [shorts|trousers] [face|dip|behind|lift] [kiss|leap|smoke|claw]` calls one. She wears shorts or trousers with one leg, in crimson, violet, midnight or wine. A corset like hers is in the creator.

**Mermaids** live on flat rocks off the shore, in the sea and in big lakes (`/go mermaid_rock`), two or three together: they sit on the edge, comb their hair before the mirror, nap, leap like dolphins and sing in two voices, and whoever hears it forgets to be angry or hungry: goblins, trolls, cross mimes, even a succubus sits down and listens. They are shy: come running, too close or with a sword and they are in the water, and later two eyes look at you from afar. Stay near and calm for a while, or hold out something from the land (a flower, fruit, a lantern: tap her with it): she dives and brings you something from the deep. Once they trust you, they play tricks. A splash with the tail soaks you and puts out your torch until you are dry. Something is snatched out of your hand: catch her or wait, you always get it back. Something pulls at your feet, and she pops up laughing. Friends swim along with you. And if your breath runs out under water, to the very last bubble, a mermaid who is near comes for you, takes your face in her hands and gives you hers; you hold on for nine seconds while she is on her way. Hit one, and it is over for a while. `/mermaid [friend|shy] [splash|steal|tug|sing]` calls one. What they like and what they bring: `game/mermaids/treasure.js`.

**Creatures:** only goblins, trolls, mimes, succubi and mermaids live in the world for now (the other animals are gone until the new biomes are in). **TNT:** light it. **Iron chunks:** an eighth of a block each, for thin wires and small parts; electricity follows exactly the pieces that touch. **Lever and button:** tap them. They send a weak red current through iron, which is harmless and moves pistons, lights electric lamps and sets off TNT; a lever keeps it on, a button for a second. No wire needed if they sit right on the thing. **Windmill:** hang any blocks on its four turning sides (up to 6 out, any shape) and tap it: the wind turns them. The lighter the blocks, the better they catch it: 128 of iron do no more than 7 of cotton. On a windy day and high up it is strong, on a calm one weak, indoors next to nothing. You can go on building while it turns. **Water wheels:** rivers run (swimmers, animals, boats and apples drift with them) and turn a water wheel, and so does water that falls past it; shafts carry the turning to a generator, which keeps the metal beside it live for as long as it turns. Water stands level: a hole at the shore fills to the brim, and a pit joined to a lake by a tunnel fills to the level of the lake. It stays finite: a dam stops the river, an empty reservoir stops the wheel. `/go river` finds one. **Cogs:** put them on shafts. Two small ones side by side turn opposite ways; a large one drives a small one diagonal to it twice as fast; two large ones at a right angle take the turning round a corner. Tap a cog's teeth to put the next one where it meshes, or any axle to go on along it. **Gearboxes:** a box with cogs on two of its sides. What goes in on one side comes out opposite the other way round, and round the corner on the other two; the flat one sends it to the four sides, the vertical one also up and down. **Belts:** tap one shaft with a belt, then another: it runs over both, up to 20 blocks, straight or at 45 degrees, turns them alike and carries whoever and whatever is on it. **Hand crank:** put it on a shaft and tap it to turn; tap again to let go, crouch to turn the other way. Cogs that would turn against each other break. **What hangs on a machine stays on it:** torches, flowers, vines and cobwebs come along when a construction becomes a machine (with the wrench or because it falls) and when it goes back into the world; torches and plants can also be put on machines. **Slimeball:** tap a side of a machine, then a side of another machine or of the world: they are pulled together and become one. Glued blocks hold on however far out they are (they shine green while a slimeball is in your hand), so what fell down can be put back: tap it, tap where it goes. Wheels, cogs and shafts can be tapped anywhere (also on their paddles, also floating on their side) and go where they work: on the free end of the axle you tap, into the teeth of a cog, or with the axle against a wall. **Surfaces:** machines glide on ice (and on runners of ice), grip on rubber and bounce on slime and mushrooms. **Pistons:** shock one (or its wire) and it pushes up to 12 blocks and whatever stands in the way: machines, animals, you; built into a machine it moves the machine's own blocks, or pushes the machine off the ground; the sticky one pulls a block back, slime sticks to its neighbours and throws. **Chemistry:** everything is made of something: machines, goblins, arrows and dropped clubs burn, conduct, get wet, float or sink by the same rules as blocks (`/chem fire`, `docs/CHEMISTRY.md`).

![Weather and places](docs/images/world.jpg)

**Sky and weather:** a day lasts 10 minutes, with long dawns and sunsets, 3D block clouds that drift and thicken, cloud
shadows, and a sun that really blinds you when you look at it. The wind is real: it carries gliders and balloons, and
airflow strings show where it goes and where hot air rises.

**Playing together on one Wi-Fi:** start VibeCraft on one phone, then on the others. The app looks for a game on the
local network when it starts: if it finds one it joins it, otherwise it starts its own world that the next player
joins. The host's phone runs the server, so keep VibeCraft open on it while others play.

## Characters

![All 25 outfits, front and back](docs/images/characters.png)

Backpack > Character: body type (slim or classic arms), height (8, 10 or 12 px), 5 eye shapes, a face that feels and looks around,
11 hairstyles with two-tone colors, cat / fox / elf / bunny ears, cat, fox and demon tails, 17 kinds of headwear, 25 outfits with custom
colors (capes and hair move in the wind), and chest options with physics. Every combination uses the same animations. See ARCHITECTURE.md §12.

## Run

Desktop (Chrome): from this folder run `python3 -m http.server 8123`, then open
http://127.0.0.1:8123/client/index.html. Controls are touch-first, like Project 2; desktop mouse works as one finger
(left third of the screen = joystick, the rest = look; tap = use, hold = mine / draw the bow).

Multiplayer on a computer: `node server/node/main.mjs` (`--ops` = everyone may use /tp, /fly...; `--seed N`), then open
`client/index.html?server=ws://HOST:8124&name=alice` in each browser.

Android: `./build.sh` makes `VibeCraft.apk` (needs the Android tools listed at the top of the script).
**Textures** are painted in code (`client/render/textures/painters.js`), so there is no art to download and nothing that
cannot be shared.

## Check before committing

`node tools/test.mjs` runs whatever a change can concern: syntax, code swallowed by a comment, lists that have to agree, and those tests that ran a changed function.
`sh tools/check.sh` runs everything (some 36 tests: water, sand, falling trees, machines, electricity, multiplayer with three clients, creatures, weather, light, ...) and the Android network layer.
`node tools/release.mjs 0.49.0` does that, sets the version, builds the APK and packs the source.

## Where things are

| Folder | What |
|---|---|
| `game/` | **feature modules** (`game/modules.js` lists them): player, entities, chemistry, structure, fluids, fire, electricity, torches, apples, arrows, time, avatar, debug |
| `shared/` | binary protocol + codec, JSON resources, registries (blocks, items, materials, prefabs), ECS + DI, module loader, world generator, shapes, physics |
| `server/` | authoritative world, cell-state layers, entity persistence, sessions, replication, commands, anticheat hooks, Node dedicated server |
| `client/` | rendering (terrain, models, lighting), world / entity / cell-state mirrors, UI state + HUD, console |
| `platform/android/` | WebView host (Java) and manifest |
| `tools/` | checks, tests, pictures, release (CLAUDE.md lists the commands) |

Read **ARCHITECTURE.md** before adding features: it explains how the pieces talk and has a "where to change what" table.
**docs/MODULES.md** walks through writing a module; **docs/CHEMISTRY.md** explains materials, elements and reactions; **docs/RULES.md** lists what is decided once for everybody
(harm, pushes, taps, minds, effects).

**Found a bug?** Settings, Help, *Report a problem* (or type `/report` in the console): the last minutes of play, what you built and how fast it ran go into one file that you can send.
**Slow?** Settings, Help, *Measure speed*: about a minute of always the same scenes, and a file with the numbers.
`node tools/dev/vc.mjs info file.json` shows what is in it, `node tools/dev/vc.mjs replay file.json` plays it again. `/debug` in the console
shows a Debug button: flying, noclip, invincible, hitboxes, time and weather, performance switches.

**Alive:** faces follow what happens, characters play with what they hold, warm their hands at fires, shake off water and wave back. Plants give way to whoever walks through them, blows crack the ground,
music turns tense near a hungry troll and to drums in a fight. The last blow of a fight runs in slow motion. First person shows your own body in every move. Voices, slow motion, the effect of
speed and phone vibration (off at first) are in the settings.

**Making friends:** hold out an apple and goblins keep the peace; feed one and it comes along; spare one that gives up and it remembers. One that likes you keeps out of it when you quarrel with its camp, and friends still know you when you leave and come back. Goblins blow a horn when a troll comes, and fight it together.
Stand on the shoulders of a friendly troll for a moment and you sit down: the stick steers it, the sword button makes it strike, jump gets up.

**The animation zoo**: `/zoo` (or Debug > Show) takes you to a hall where players, goblins, mimes, trolls, a succubus and a mermaid show every animation there is. Tap one: slower, faster, frame by frame, its bones, any animation on any body, several at once, or in first person. `/zoo` again takes you back. How they are made: `docs/ANIMATION.md`.

**Trolls** are two and a half times your size: forest, rock and frost ones. `/troll [forest|rock|frost] [hungry|neutral|playful] [stone|angry|friend]` makes one.
Speech bubbles show what kind of day it has. *Hungry*: it sees you and comes, grabs and eats you. It is faster than you run and slower than you sprint; in its hand,
tap jump to wriggle free; three apples (or a sheep) fill it. *Neutral*: leaves you alone; climb on it once and it shakes you off, twice and it is angry.
*Playful*: waves, dances, may be climbed, and only this one becomes your friend for an apple.
- **Climbing**: walk against it or jump at it. The stick climbs, jump leaps that way, stick back and jump pushes off. When it shakes, hold still; when its hand comes, move.
- **Fighting**: from the ground its hide takes little, but blows on the legs topple it. On its body, hold the attack button to raise the sword and let go to drive it in;
  in the glowing spot it goes deep. Jump over the stomp, roll away from hand and club, do not stand still far away: it throws boulders.

They walk through treetops, wade, and find their way around what they do not fit through. Wild ones are rare and turn to stone in daylight.
