// fire: fire lives on block FACES. Cell-state layer `fire` = 6-bit mask of burning faces (+x,-x,+y,-y,+z,-z).
// Server: spreading, burning out, water putting it out, the fire item. Client: flames per burning face.
// Every fire tick is reported to chemistry as the 'fire' event (reactions.json: ice melts, ...); entities touching a
// burning cell trigger touch:fire (apples cook). Machines, falling trees, dropped things and creatures burn by the same rules (things.js). Hot air rises above fire: an updraft wind source (updraft.js) the
// paraglider rides.
export default {
  name: 'fire',
  requires: ['core', 'chemistry', 'player'],
  sides: ['server', 'client'],
  cellStates: { fire: { type: 'u8' } },
};
