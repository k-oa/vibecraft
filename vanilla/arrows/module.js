// arrows: the bow shoots `arrow` prefabs (entities.json: a sticking body with a lifetime). Client: arrow models and
// the power bar while drawing.
export default {
  name: 'arrows',
  requires: ['core', 'player', 'entities', 'fire'],
  sides: ['server', 'client'],
};
