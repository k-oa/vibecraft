// A piston. State bits 0-2: the face it looks at, bit 3: extended. It looks at whoever places it (up when one looks down).
// Boxes made of parts with a tile each (blocks.json "parts": body, plate, front, arm, sticky front).
import { along, faceBack, turnFace } from './common.js';
export default {
  id: 10, name: 'piston', shown: 2,
  boxes(st) { const f = (st & 7) % 6; return [along(f, 0, .75, 0, 1, 0), st & 8 ? along(f, .75, 1, .375, .625, 2) : along(f, .75, 1, 0, 1, 1)]; },
  place: ({ look }) => faceBack(look),
  turn: (st, turns) => turnFace(st & 7, turns) | st & 8,
  icon({ part, fill, def }) { part(def.partTiles[0], 0, 4, 16, 12); part(def.partTiles[1], 0, 0, 16, 4); if (def.sticky_head) fill('#7ad667', 0, 0, 16, 2); },
};
