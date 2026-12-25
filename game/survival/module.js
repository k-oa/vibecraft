// survival: places that push back. Heat, cold, drowning, quicksand, sparks. The server works out how warm it feels where each
// player stands, how exposed they are and how much air they have left, and brings them back to the last safe place when they
// faint. Clients show the thermometer and what the body goes through. Numbers: shared/resources/survival.json; /survival off
// turns it off. Biomes say how hot or cold they are (biomes.json temp, night, shock).
export default {
  name: 'survival', requires: ['core', 'player', 'harm', 'avatar', 'time', 'chemistry', 'fire', 'weather', 'electricity', 'ambience'], sides: ['server', 'client'], resources: ['survival'],
  components: {
    // felt = degrees, exp = exposure -100 (frozen) .. 100 (overheated), air = breath left 0..100, spark = 0..100 charge on the
    // body, buff = seconds left of an eaten plant (negative: cooling), web = stuck in spider silk (seconds * 10), hp = half hearts (10 = whole)
    vitals: { sync: 'owner', fields: { felt: 'i8', exp: 'i8', air: 'u8', spark: 'u8', buff: 'i8', web: 'u8', hp: 'u8' } },
    // what others see on a player: 1 = shivering, 2 = sweating, 3 = frozen in ice, 4 = sparks, 5 = fainted, 6 = on fire (the flames: component burning, game/chemistry);
    // d = how one died: cause + 16 * a die (client/deaths.js), 0 = alive
    plight: { sync: 'all', fields: { k: 'u8', d: 'u8' } },
  },
  messages: { faint: { dir: 's2c', fields: { kind: 'u8' } } },   // 1 cold, 2 heat, 3 drowned, 4 swallowed by quicksand, 5 caught (spider, raptor), 6 lightning, 7 fire
};
