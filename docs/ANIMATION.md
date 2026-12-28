# Animation contracts and review

A clip maps time and pose inputs to a movement. The simulation decides whether an action succeeded.
Rendering a clip twice or skipping a frame must never award a second gift, spend another item or
change who owns a rescue. Keep timing markers shared when the view and simulation refer to the same beat.

## Choose a change

| Goal | Preferred change | Check |
| --- | --- | --- |
| Different stride for an existing body | Tune the gait | Walk and run beside another species |
| A new action | Add a reusable clip | Play it on more than one body |
| Movement during another action | Blend only the required channels | Check the idle, running and interrupted poses |
| A prop shared by actors | Place it in stage coordinates | Turn one actor and remove the other |
| A new body shape | Map the pose to its joints | Inspect hand contacts, feet and first-person view |

Open `/zoo` or Debug → Show → Animation zoo. Scrub the beginning, loop boundary and exit.
Compare two bodies at the same time. Test a cancellation halfway through the entrance and
a late join halfway through the loop. A prop should follow its owner or remain on stage according
to its declared lifetime.

Run `node tools/test.mjs clips fp zoo` before visual review. Numeric tests catch impossible joint
angles and missing mappings. Look at the rendered pose to judge balance, contact and silhouette.
Use the [contributor guide](../CLAUDE.md) for camera and comparison commands.

## Pose reference

```
who decides WHEN          says it to the Animator      a clip writes a POSE        the pose goes on a BODY
life.js, combat, goblins, a.add('run', t, {k, a})  ->  p.R(...), p.legs(...)   ->  joints of this rig, feet on
mimes, trolls, deaths     a.play('wave')               (metres and angles)         the floor, hands at their points
                                 |
                                 +-> the same clip name, the same second -> client/anim/fp.js -> the hands before one's own eyes
```

| File (`client/anim/`) | What it does |
|---|---|
| `clip.js` | The list of clips, the layers, helpers for time (`ramp`, `on`, `snap`, `bump`, `drop`, `keyed` ...) |
| `clips/*.js` | The clips: `move`, `gestures` (moods, greetings, dances, sitting), `hands` (things, sword, bow), `camp` (goblins, trolls, going down), `mime`, `succubus` (and what she does to others), `mermaid` |
| `pose.js` | The `Pen`: every word a clip can write a pose with, explained at the top of the file |
| `animator.js`, `fade.js` | Mixes clips on one body: who owns which arm, changing over |
| `body.js` | Puts a pose on a body: sizes, feet on the floor, hands at their points, nothing through head or chest |
| `fp.js` | The first-person clips and their mixer |

`vanilla/player/client/character.js` runs all of it for every entity with a `model`; trolls do it in `vanilla/trolls/client.js`. To have a say: `character.direct((e, m, t, b, dt, a) => { a.add('clip', seconds, { k, a: {...} }) })`.
Never turn a joint yourself. If a movement is missing, it is a clip.

## Channels and ownership

Clips lie in layers: `MOVE` (getting about), `STATE` (jumping, tired, crouching), `CARRY` (something in the hand), `ACT` (what one does), `HANDS` (quick things: draw, use, blows), `HIT` (jolts), `FULL` (nothing else matters: going down).

- The first three lie over each other in that order.
- From `ACT` on, **each arm and the legs have one owner**: the highest layer, and among equals the clip that began last. The others keep what is left. When it ends, the arm goes back.
- Trunk, head and the body as a whole are shared: there clips **add up** (`torso`, `head`, `tilt`, `up`). Use `trunk` and `look` only when the clip must have its own way.
- A clip that is not `full` leaves the legs to the walk while the body is on its way.
- `soft: ['armL']` = this clip likes that arm to swing along, but gives it up to anybody who needs it.

**There are no cross-fades to set up.** When the owner changes, each joint remembers how far it is from the new pose and how fast it moves, and that difference dies away along one curve (`in`, `out` seconds). The new clip counts from its first frame, so a blow is never softened.

**Inside a clip nothing is smoothed**, so a clip that suddenly is somewhere else jumps. A long act made of parts says where one ends: `cuts: [1.75, [20.8, .07]]` (the second; or the second and how long the body takes), and the body gets there by its own inertia. `clips.test.mjs` plays every clip at 60 frames a second and names each jump.

## Authoring a clip, prop or body

**A way of walking.** One line in `GAITS` (`clips/move.js`), given to the body as `m.gait`: `stride`, `swing`, `lean`, `bounce`, `roll`, `bob`, `out`. Leave out what is like the player's. Do not draw another walk: only a troll has its own (`lumber`), because it weighs a ton.

**A gesture or a dance.** One entry in `clips/gestures.js`:

```js
clip('dance.twist', { dur: 2, loop: true, group: 'dances', full: true, feel: 'happy', note: 'heels out, heels in', pose(p, t) {
  const s = Math.sin(t * Math.PI * 2);
  p.crouch(.3); p.tilt(s * .5); p.torso(.1, -s * .7); p.both(-1.1 + s * .2, -.3, -1.2); p.up(.05 * Math.abs(s));
} });
```

It is in the zoo, in the tests and on all four bodies right away, and has hands in first person (see below). For the emote wheel add a line to `EMOTES` (`vanilla/player/client/emote.js`). You do not have to keep the feet on the floor: bend the knees and the body
goes down, `pitch(-1.57)` and it lies on its back. `loop: true` must end where it begins (a test looks); `round: true` if it is a number that starts over.

**Key poses** instead of a formula: `keys: [[0, {R: [x, z, elbow], trunk: [...]}], [.12, {...}], ...]`. What a key leaves out stays as in the key before it.

**A hand that touches something** is a place, not an angle: `p.rh(x, y, z)` on the head, `p.hand(side, x, y, z)` before the body, `p.knee(...)`, `p.grip(side, point)` in the world. Angles put arms through heads.

**A first-person clip.** `fp('dance.twist', (f, t, a) => { f.both(.34, -.2, -.5); })` in `fp.js`, with the same name. Without one, `edges` lets the hands go up and down at the edges of the screen whenever the clip lifts them. That is always safe; write your own when hands *do* something.

**Wings and tails.** Not everybody has them, so they are words of the pose that a body may ignore: `p.wings(open, up, wrap)` (1 spread, -1 folded at the back; up: a beat goes from .7 to -.5; wrap 1: closed round somebody in front), `p.coil(k)` (the tail winds round what stands in front), `p.lash(a)` (it swings out straight to a side). The model wears them in `m.extra(p)`: `limbs` in `vanilla/avatar/client/parts.js` for bat wings and the demon tail, `vanilla/mermaids/client/looks.js` for the fish tail. They set where a joint rests; `secondary` swings it from there. Whoever jumps opens the wings without any clip.

**The succubus is a cat.** Hips wiggle before a leap, paws bat, the head tilts and holds still. No sharp bends: elbows under 75 and knees under 80 degrees in everything she shows for long (`clips.test.mjs` measures it). A hand at a point close to the body (`p.hand`) bends the elbow far more than it looks in the numbers: use angles for arms that should stay long.

**A body without legs.** The fish tail takes its bend from the legs of the pose: the thighs say where it starts, the knees how far it bends. Dances, sitting and swimming therefore work on a mermaid without a clip of their own.

**A prop.** A thing that belongs to an act is never a child of the body. Make its look in `vanilla/mimes/client/props.js` and say in the clip where it is **on the stage**: `p.prop('umbrella', {x, y, z, a})`. The stage is a spot in the world with a direction, so he may turn, lean and walk off, and the thing stays.
If others can use it, it is an entity: a line in `PROP` (`vanilla/mimes/shared.js`) with the places to use it from (`slots`) and which act each is for. The server finds a free place, walks the mime there and takes the thing away the moment the last one is done with it. Only if another mime is within `COMPANY` blocks it stays for `LINGER` seconds, for him to take up. Everything else is gone with the act.

**An act that lasts** has three parts. `start` (seconds) in the clip: how it begins, played once. From there to `dur`: what goes round. And a clip of its own, `<name>.end`: how it stops. The same `start` and `end` stand in `ACTS` (`vanilla/mimes/shared.js`; a test compares them).
The server begins it once and lets it go round until the reason for it is gone (`reasons` in `vanilla/mimes/server.js`: the rain stops, it is morning), then `close(g)` brings it to its end. Never give such an act a length of some seconds and start it again. When he is struck or frightened he drops it at once, without the end.
A round that is seen for minutes is long and quiet: one or two small things happen in it, not one every few seconds.

**A body.** `describe({...})` (`body.js`): its joints, the lengths of its arms, legs and trunk, how it stands at rest. `vanilla/trolls/client/model.js` is the example of a body that is nothing like a player. Then an entry in `CAST` (`vanilla/zoo/client/cast.js`) and a section in `vanilla/zoo/layout.js`.

## Before you change a movement that exists

People know these movements and like them. A new system, a new body or a cleaner formula is no reason for a clip to look different.

- Change what is wrong (in the floor, through the head, a jump) and leave the rest: pose, speed, and how long it takes.
- Compare before and after in numbers: how far the hands and feet are apart, the top speed of a hand, how deep anything is in the floor. In 0.50.0 many clips were redrawn on the way to the new system; 0.55.0 compared all 233 with 0.47.0 and brought back the ones that had been better.
- Calm things stay calm. A hand waving, clapping or scratching moves at 5 to 13 m/s, a player's blow at 25 to 45, a troll's at 60 (it is four metres tall: faster cannot be read).
- A body never bends further than it needs to be understood: stretching is slow, a sneeze does not fold anybody in half, an angry goblin bounces on its feet.

## Style guide

The game is **snappy and cartoony**: clear shapes, fast blows, held ends.

1. **One idea per clip, readable as a black shape.** If you cannot tell from the outline what it is, change the pose, not the detail. Look at it from the side (`--side 90`) and from far away.
2. **Get ready, act, hold, settle.** Wind up *away* from where it goes. For what the player starts himself the wind-up is short (about .05 to .12 s), or the button feels late; for what an enemy does to him it is long and clear, because that is his warning.
3. **Fast in the middle, still at the ends.** The blow itself takes 2 to 4 frames; the end pose stands for .15 to .25 s. `snap` goes past the end and comes back.
4. **The body leads.** Hips first, then chest, then head, arms last. If only an arm moves, it looks like a puppet. Turn the trunk by at least a third of what the arm does.
5. **Nothing stops at once.** The head comes a tenth of a second later, the free arm swings on. Two hands never do exactly the same at the same moment, except when they clap.
6. **Weight is in the hips.** Down before a jump, down after it. Heavy bodies take longer to start and to stop (trolls: twice the seconds, half the bounce).
7. **Stretch and squash, but little:** `squash(.1)` for a landing, `.15` at most. The figures are made of boxes; more looks broken.
8. **Exaggerate the pose, not the shaking.** No trembling as decoration, no movement that never rests. Standing still is a movement as well: breathe, shift the weight.
9. **Say it with the whole body, then with the face** (`feel`). A face alone cannot be seen from ten blocks away.
10. **It must work on the troll.** If a dance only looks good on the player, the poses are too fine. The troll's own acts are `big.*` (`clips/camp.js`): its right hand always holds the club, so scratching, waving and taking are for the left.

### First person

It is an own animation for an own camera, not the outside one seen from the head.

1. **The camera never moves with a clip.** No bobbing, no rolling. This is what makes people sick. Explosions reach the eye at less than a third of their strength, and the option "Camera shake" switches that off.
2. **The middle is for the world.** Hands rest in the lower corners. Only blows and throws cross the middle, low, for less than a fifth of a second (`tools/tests/fp.test.mjs` measures it).
3. **Walking moves the hand by a finger's breadth.** Weight comes from the hand being *late*: it lags behind the view, dips when one lands, and comes up by itself (`viewmodel.js`).
4. **Shorter and clearer than outside.** Pull back, strike, hold a blink, home. A new thing comes up from below and swings a little too far.
5. **The same second.** The blow lands in both views at the same moment.
6. **Body below, hands before.** Looking down one sees the own body doing what everybody else sees. Sitting, dancing and gliding begin in third person; whoever changes back to first person gets clips made for it.

## Visual verification

```
node tools/dev/vc.mjs clips dance.hop --who player,goblin,mime,troll      a row for each body
node tools/dev/vc.mjs clips move+cry+draw.sword --bones --side 90         mixed, with bones, from the side
node tools/dev/vc.mjs eye use slash:0-.4 --items sword,stone              first person, the middle marked
node tools/dev/vc.mjs anims ground use --fps                              in the running game
node tools/tests/clips.test.mjs      every clip on every body: no NaN, on the floor, no hand in the head, loops close, no jumps, any clip after any other
node tools/tests/fp.test.mjs         the rules of first person
node tools/tests/mimes.test.mjs      props are shared, stay, fade, burst
```

**The zoo** (`vanilla/zoo`): `/zoo` builds the hall and takes you there, `/zoo` again takes you back. Before the hall is a yard with things of a known size for your own body. In the panel: any clip on any body, 0.1x to 2x, pause, frame by frame, a slider, bones (right arm red, left arm blue, legs green, head yellow), `+` mixes a clip in,
"First person" shows the hands of the same clip at the same second.

## Design references

- Layers and one owner per part: Epic, *Animation in Lyra* (Unreal Engine documentation); additive poses against filtered ones: UDK documentation on additive animation.
- Changing over without cross-fades: D. Bollo, *Inertialization: High-Performance Animation Transitions in Gears of War*, GDC 2018.
- Wind-up, follow-through, overlap, exaggeration: the twelve principles of animation (F. Thomas, O. Johnston), and what games change about them: wind-ups of the player are short.
- First person: *Overwatch* animators on keeping the view clear and exaggerating for the camera; Xbox Accessibility Guideline 117 and gameaccessibilityguidelines.com on motion sickness; *Hytale* and the *Actions & Stuff* pack for the feel.
- The zoo: test halls ("zoos", "gyms") as shown at GodotFest: neutral grid, things sorted by kind, sizes written on them.
