// avatar: what characters look like. The appearance record (appearance.js, options in shared/resources/appearance.json)
// is a replicated component, set by its owner through 'set_appearance' and validated by the server. Clients build
// each character's model from it (painted skin + extra parts: hair, ears, tail, hats, skirts, breasts), animate faces
// (expressions, blinking) and secondary motion, and offer the character creator (inventory > Character).
import { FIELDS } from './appearance.js';
export default {
  name: 'avatar',
  requires: ['core', 'player', 'chemistry'],
  sides: ['server', 'client'],
  resources: ['appearance'],
  components: {
    appearance: { sync: 'all', fields: FIELDS },
  },
  messages: {
    set_appearance: { dir: 'c2s', fields: FIELDS },
  },
};
