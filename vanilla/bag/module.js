// bag: surviving with what one finds. Broken blocks drop, building uses them up, things are made by hand, and there is only so much room: hotbar,
// pockets, and what a satchel, a backpack and a belt pouch add. The rules of the slots: vanilla/player/inventory.js. The window: client/BagWindow.js.
// Creative players (/debug: vanilla/debug) are left out of all this: their blocks never end and drop nothing.
export default {
  name: 'bag',
  requires: ['core', 'player', 'entities', 'chemistry', 'survival', 'physics'],
  sides: ['server', 'client'],
  resources: ['recipes'],
  components: {
    // a thing on the ground (prefab "drop"); inside = what is still in a bag that was put down
    drop: {
      sync: 'all',
      persist: true,
      fields: {
        name: 'str',
        count: 'u16',
        inside: { $opt: { $list: { name: 'str', count: 'u16', at: 'u8' } } },
      },
    },
  },
  messages: {
    // n = 0: all of it
    bag_move: { dir: 'c2s', fields: { from: 'u8', to: 'u8', n: 'u16' } },
    bag_drop: { dir: 'c2s', fields: { from: 'u8', n: 'u16' } },
    // something from the ground; to = 255: wherever there is room
    bag_take: { dir: 'c2s', fields: { id: 'u32', to: 'u8' } },
    bag_eat: { dir: 'c2s', fields: { from: 'u8' } },
    // it was looked at: no longer marked as new
    bag_seen: { dir: 'c2s', fields: { at: 'u8' } },
    craft: { dir: 'c2s', fields: { id: 'u16', times: 'u8' } },
  },
};
