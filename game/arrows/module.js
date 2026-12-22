// arrows: the bow shoots `arrow` prefabs (entities.json: a sticking body with a lifetime). Client: arrow models and
// the power bar while drawing.
export default {
  name: 'arrows',
  requires: ['core', 'player', 'entities', 'fire'],
  components: { flame: { sync: 'all', fields: {} } },   // an arrow that flew through fire (or was shot from a burning bow) burns and lights what it hits
  sides: ['server', 'client'],
};
