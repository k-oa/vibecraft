// buried: notices bodies that are drawn in the ground (or in a block): players, goblins, mimes, trolls and animals. Four times a second every body near the
// camera is measured against the real block shapes; one that stays too deep is written into the problem report, can be marked with /buried, and is
// listed by vc.buried() in tests (tools/dev/vc.mjs buried runs everybody over awkward ground). Client only: it only looks.
export default { name: 'buried', requires: ['core', 'player', 'critters', 'goblins', 'trolls', 'mimes', 'debug'], sides: ['client'] };
