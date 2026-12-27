// piston: Minecraft's piston, driven by electricity. While it is live (layer `charge`, or `weak` from a lever) its head is out; it pushes the blocks in front of it (at most
// rules.piston.limit), and everything that stands in the way: creatures, players, dropped things, machines and logs. When the current ends it goes back; a sticky
// one brings the block along. Slime blocks stick to their neighbours and fling what they hit. What cannot be moved: blocks.json push: "never", the bedrock,
// pistons that are out. What breaks: plants, torches, leaves, thin snow.
// Part of a machine (vanilla/physics) it moves the blocks of the machine, and pushes the machine away from what is in front (component gridMoves).
// In the world a push takes a moment: until then the cells it goes through hold `moving_block`, and `piston` tells the clients what to draw and to push the player with.
export default {
  name: 'piston', requires: ['core', 'player', 'entities', 'electricity', 'switches', 'structure', 'physics', 'ambience'], sides: ['server', 'client'],
  // from the piston at x y z, looking at face f. out: it pushes (else it goes back). xyz + cells = what moves with the head, from where; broke = what is crushed
  messages: { piston: { dir: 's2c', fields: { x: 'i32', y: 'i32', z: 'i32', f: 'u8', out: 'bool', sticky: 'bool', fling: 'bool', t: 'f32', xyz: 'i32[]', cells: 'u32[]', broke: 'i32[]' } } },
};
