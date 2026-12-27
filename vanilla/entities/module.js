// entities: behaviour shared by every physical entity, configured per prefab (shared/resources/entities.json).
//   phys      body: gravity, collision probes, bounce / stick (server: bodies system)
//   anchor    {x,y,z,id}: held in place while that block is there (apples on leaves); falls when it changes
//   lifetime  removed after `seconds` (`stuckSeconds` once stuck)
//   pickup    taken by walking close or tapping: gives `item` (or `cookedItem` once cooked)
// Replicated: stuck (an arrow in a wall). Positions and velocities replicate through core's pos / vel; the client
// extrapolates them between updates (client.js).
export default {
  name: 'entities',
  requires: ['core', 'player'],
  sides: ['server', 'client'],
  components: {
    stuck: { sync: 'all', fields: {} },
  },
};
