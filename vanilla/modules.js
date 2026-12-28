import { moduleSource, resolveModules } from '../shared/modules.js';

// The game = this list of modules (folders of vanilla/). The server and every client load the same list, so they agree
// on the protocol. Order does not matter: a module's "requires" are loaded first. Removing a module removes the
// feature everywhere (its systems, messages, components and cell states); nothing else has to change.
// How to write a module: docs/MODULES.md.
export const MODULES = [
  'core',          // engine protocol: world sync, entities, cell states, console
  'push',          // the one way to throw something about, whoever pushes and whatever is pushed
  'effects',       // moments one sees and hears, by name: sound, particles, trembling ground (effects.json)
  'status',        // what somebody is under for a while: charmed, stunned, in silk, soothed, safe (status.json)
  'player',        // players: movement, avatar, inventory, breaking/placing, item use, emotes
  'entities',      // physical entities: bodies, pickups, lifetimes, anchors
  'chemistry',     // materials x reactions engine (melting, cooking...)
  'use',           // what a tap does: blocks say it themselves, on the ground and on machines
  'structure',     // structural integrity: unsupported blocks fall (7 Days to Die)
  'physics',       // rigid bodies (Rapier): falling trees, machines, rolling apples, buoyancy, balloons
  'fluids',        // water and sand automaton, bucket
  'currents',      // rivers push: swimmers, things, machines, water wheels
  'fire',          // fire on block faces
  'harm',          // the one way to be hurt: blows, blasts, falls, fire, for animals, players and glass alike
  'electricity',   // shock waves through conductors
  'rotation',      // water wheels, shafts, generators
  'yellow',        // experimental power and numeric signals
  'windmill',      // blocks on a windmill are its sails: the wind turns them
  'belts',         // belts over shafts: they turn them, and carry what lies on them
  'glue',          // the slimeball: joins machines to each other and to the world
  'piston',        // pistons: electricity pushes blocks, machines and creatures
  'switches',      // levers, buttons, lamps and the weak red current
  'torches',       // attached blocks, torch models
  'apples',        // apples on trees, throwing
  'arrows',        // bow and arrows
  'time',          // server-owned time of day
  'weather',       // clouds, wind, rain, snow, storms, sandstorms, wetness
  'tnt',           // explosions
  'critters',      // ambient animals
  'relations',     // who hunts, hates, fears and likes whom: kinds, groups, single ones (relations.json)
  'senses',        // what a creature sees and hears, and how sure it is (senses.json)
  'spawner',       // which creatures appear by themselves, where and when (spawn.json)
  'ambience',      // what you see and hear around you: particles, footprints, splashes, under water, sounds
  'goblins',       // camps, spears, bows and pebbles: the goblins' minds and looks
  'trolls',        // big ones that can be climbed
  'mimes',         // silent performers; their invisible glass is solid
  'succubi',       // come at night out of a red haze: a kiss that leads you, and they drink your life
  'mermaids',      // sing on the rocks, play tricks, trade treasures, save who drowns
  'combat',        // the sword: combos, charged spins, dodges, targeting
  'survival',      // heat, cold, breath, quicksand, sparks: the thermometer
  'bag',           // survival: broken blocks drop, building uses them up, slots, bags one wears, making things by hand
  'avatar',        // character appearance, creator, expressions
  'feel',          // finishing blows, speed, vibration, voices, plants that give way (client only)
  'zoo',           // the hall where every animation is shown (/zoo)
  'buried',        // notices bodies drawn in the ground or in a block: reports, /buried, vc.buried() (client only)
  'debug',         // operator commands (/tp, /fly, /noclip) and client debug overlays
];

// External packs supply the same source interface as built-in folders.
export function loadModules(side, names = MODULES, extensions = []) {
  const sources = names.map(name => ({
    ...moduleSource(name, new URL('./' + name + '/', import.meta.url)),
    rank: MODULES.indexOf(name),
  }));
  return resolveModules(side, [...sources, ...extensions]);
}
