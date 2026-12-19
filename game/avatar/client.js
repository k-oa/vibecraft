// Client side of the avatar module: model building, faces, secondary motion (client/models.js) and the character
// creator (client/creator.js).
import systems from './client/models.js';
import creator from './client/creator.js';
export default { systems: [...systems, creator] };
