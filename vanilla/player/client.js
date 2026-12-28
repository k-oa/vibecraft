// Client side of the player module: services (the local player entity, the hotbar, flight) and the systems that
// predict, animate and control the local player and draw the others.
import { createPlayer } from './client/avatar.js';
import { createFlight } from './client/flight.js';
import { Hotbar } from './client/Hotbar.js';
import input from './client/input.js';
import emote from './client/emote.js';
import climb from './client/climb.js';
import movement from './client/movement.js';
import outline from './client/selection.js';
import mining from './client/mining.js';
import tools from './client/tools.js';
import remotePlayers from './client/remotePlayers.js';
import character from './client/character.js';
import aim from './client/aim.js';
import camera from './client/camera.js';
import zoom from './client/zoom.js';
import viewmodel from './client/viewmodel.js';
import heldLight from './client/heldLight.js';
import life from './client/life.js';
import glider from './client/glider.js';
import face from './client/face.js';
import firstBody from './client/body.js';
import coach from './client/coach.js';

export default {
  services: {
    player: k => createPlayer(k.pick(['ecs', 'renderer', 'welcome', 'replica'])),
    hotbar: k => new Hotbar(k.pick(['items', 'events', 'ecs', 'player'])),
    flight: k => createFlight(k.pick(['ecs', 'player', 'events', 'ui'])),
  },
  systems: [input, emote, climb, movement, outline, mining, tools, remotePlayers, character, life, face, firstBody, glider, aim, camera, zoom, viewmodel, heldLight, coach],
};
