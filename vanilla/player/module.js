// player: everything a player does. Server: the player entity's components, movement reports, breaking, placing,
// item use (dispatched to the handler of the item's "action"), tapping entities, emotes. Client: prediction of the
// own movement, camera, character animation, first-person view, picking, mining, tools, remote players.
const hit = { x: 'i32', y: 'i32', z: 'i32', face: 'u8', px: 'f32', py: 'f32', pz: 'f32', prev: 'i32[]', sub: 'u8' };   // sub = the small piece of the cell under the finger (pieces.js)
export default {
  name: 'player',
  requires: ['core', 'push'],
  sides: ['server', 'client'],
  messages: {
    // own movement, predicted by the client (~20/s); the server validates it (server/anticheat/Validator.js)
    player_state: { dir: 'c2s', fields: { x: 'f64', y: 'f64', z: 'f64', yaw: 'f32', vx: 'f32', vy: 'f32', vz: 'f32', ground: 'bool', anim: 'i8', held: 'str', slot: 'u8', face: 'u8', glide: 'bool', crouch: 'bool', fly: 'bool', sprint: 'bool', tired: 'bool', cling: 'bool' } },
    break: { dir: 'c2s', fields: { x: 'i32', y: 'i32', z: 'i32', sub: 'u8' } },
    place: { dir: 'c2s', fields: { item: 'u16', hit, look: { x: 'f32', y: 'f32', z: 'f32' } } },
    // item actions (items.json "action"): fire, shock, bow, throw, bucket...
    action: { dir: 'c2s', fields: { item: 'u16', hit: { $opt: hit }, liquidHit: { $opt: { x: 'i32', y: 'i32', z: 'i32' } }, power: 'f32', dir: { $opt: 'f32[]' }, target: { $opt: 'f32[]' } } },
    // tap on an entity (apples...): handled by whichever module gives the entity an `interact` behaviour
    interact: { dir: 'c2s', fields: { id: 'u32' } },
    emote: { dir: 'c2s', fields: { id: 'u8' } },
    emote_play: { dir: 's2c', fields: { entity: 'u32', id: 'u8' } },
    // the server moves the player (teleport, knockback, wind later): set = replace position/velocity, else add velocity
    correct: { dir: 's2c', fields: { set: 'bool', x: 'f64', y: 'f64', z: 'f64', vx: 'f32', vy: 'f32', vz: 'f32' } },
  },
  components: {
    player: { sync: 'all', fields: { name: 'str' } },
    // what other clients need to draw a player (its owner predicts it, so the owner does not receive it)
    // face = feeling: row of appearance.json expressions + SHUT, WINK (client/render/models/face.js)
    avatar: { sync: 'all', fields: { yaw: 'f32', ground: 'bool', anim: 'i8', held: 'str', face: 'u8', glide: 'bool', crouch: 'bool', fly: 'bool', sprint: 'bool', tired: 'bool', cling: 'bool' } },
    // what one carries, slot by slot (inventory.js) + water in the bucket (1/240ths of a cell); only its owner sees it
    inventory: {
      sync: 'owner',
      fields: {
        items: {
          $list: {
            name: 'str',
            count: 'u16',
            at: 'u8',
            fresh: 'bool',
            inside: { $opt: { $list: { name: 'str', count: 'u16', at: 'u8' } } },
          },
        },
        bucket: 'u16',
      },
    },
    // what the server allows this player (flight: /fly, /noclip, endless blocks: /debug, all in vanilla/debug); its own client reads it
    abilities: { sync: 'owner', fields: { fly: 'bool', noclip: 'bool', god: 'bool', creative: 'bool' } },
  },
};
