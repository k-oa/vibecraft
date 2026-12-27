// ambience (client only): everything that makes the world feel alive and has no effect on it: things in the air (petals,
// fireflies, embers...), falling rain, snow, sand and ash, puffs and chips when you build, footprints, splashes and wakes,
// the look under water, and all sounds. It reads the biome, the weather and what players do; remove it and nothing breaks.
export default { name: 'ambience', requires: ['core', 'player', 'weather'], sides: ['client'] };
