// apples: apples hang under leaves of generated trees (Terrain.treeApples) and fall when the leaf goes; fire cooks
// them (chemistry: touch:fire -> cook) and a cooked apple pops towards the nearest player. The Throw item throws one
// from the inventory. The apple itself is the `apple` prefab (entities.json): body, pickup, material fruit.
export default {
  name: 'apples',
  requires: ['core', 'player', 'entities', 'chemistry'],
  sides: ['server', 'client'],
};
