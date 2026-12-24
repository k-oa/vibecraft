// The animation zoo: a hall one walks through, with everybody who can move on a stand (/zoo, or Debug > Animation zoo). Every stand plays the clips of one group; tap it for the panel: any clip on any
// body, slower, faster, stopped, step by step, with its bones, mixed with others, or before one's own eyes. The server builds the hall out of blocks, the figures exist only on the screen.
// How animations work: docs/ANIMATION.md.
export default {
  name: 'zoo', requires: ['core', 'player', 'structure', 'goblins', 'trolls', 'mimes', 'combat', 'avatar', 'debug'], sides: ['server', 'client'],
  messages: { zoo_place: { dir: 's2c', fields: { x: 'i32', y: 'i32', z: 'i32' } } },   // the corner of the hall (layout.js)
};
