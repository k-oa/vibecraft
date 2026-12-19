// Client <-> server protocol. Every message is a plain object { t: <type>, ...fields }.
// The local transport passes these objects through postMessage (typed arrays are transferred, not copied); a network
// transport would encode them (see Transport.js). Add a message: give it a type here, document its fields, handle it
// on the other side with net.on(TYPE, handler). Never reuse a number.
//
// Coordinates are world blocks (1 block = 1 m). Cells are packed as id | state << 12 | liquid << 20 (world/coords.js).
export const C2S = {
  HELLO: 1,          // {name, syncRadius}
  PLAYER_STATE: 2,   // {x,y,z, yaw, vx,vy,vz, ground, anim, held}   own movement (client-predicted), ~20/s; held = item id in hand
  SYNC_RADIUS: 3,    // {r}                                  radius (blocks) to receive world changes in
  BREAK: 4,          // {x,y,z}
  PLACE: 5,          // {item, hit:{x,y,z,face,py,prev}, look:{x,z}}
  ACTION: 6,         // {item, hit?, liquidHit?, power?, dir?:[x,y,z], target?:[x,y,z]}  item actions (ignite, shock, shoot, throw, pour, bucket)
  PICK_ENTITY: 7,    // {id}                                 tap on an apple
  EMOTE: 8,          // {id}
};
export const S2C = {
  WELCOME: 101,      // {playerId, seed, spawn:[x,y,z], inventory}
  COLUMN_EDITS: 102, // {cols: [{cx,cz, idx: Uint32Array, cells: Uint32Array}]}  every changed cell of 16x16 columns (idx = x|z<<4|y<<8)
  BLOCKS: 103,       // {xyz: Int32Array (x,y,z triples), cells: Uint32Array}  batched live changes
  ENTITY_SPAWN: 104, // {list:[{id, kind, x,y,z, data}]}
  ENTITY_MOVE: 105,  // {ids: Float64Array, xyz: Float32Array, vel: Float32Array}
  ENTITY_REMOVE: 106,// {ids: number[]}
  ENTITY_DATA: 107,  // {id, data}                            e.g. apple baked
  FIRE: 108,         // {cells: Int32Array (x,y,z,mask)...}  burning faces per cell, mask bit = face (+x,-x,+y,-y,+z,-z), 0 = out
  CHARGE: 109,       // {cells: Float32Array (x,y,z,delay)...}  shock wave
  INVENTORY: 110,    // {raw, baked, bucket}  bucket = eighths of water in the bucket (0..8)
  SAY: 111,          // {text}
  PLAYERS: 112,      // {list:[{id, x,y,z, yaw, vx,vy,vz, ground, anim, held}]}  other players
  PLAYER_LEFT: 113,  // {id}
  EMOTE: 114,        // {player, id}
};
export const PROTOCOL_VERSION = 1;
