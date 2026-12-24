// rotation: things that turn, and what they drive. blocks.json "rotor": "wheel" (water wheel), "shaft", "cog", "large_cog", "gearbox", "belt" (game/belts), "crank", "windmill" (game/windmill), "generator". Wheels and shafts in one line along their axle turn
// together; cogs and gearboxes pass it on, faster, slower, round corners, the other way round (shared/world/rotors.js); a generator at the end of the line makes the metal beside it live for as long as it turns. All of it works in the world and as part of a machine.
//
// A water wheel is one block with paddles that reach a block further: the 8 cells around it, across its axle, must be free (else it is stuck). What turns it is worked
// out from the water in those cells, with no special cases for kinds of wheels:
//   - a river (service `current`) pushes the paddles that are in it. Above and below the axle it pushes opposite ways: a wheel wholly under water does not turn
//   - water that falls past the axle on one side (game/fluids tells how much really fell) turns it by its weight: a full reservoir is stored power
//   - still water holds it back
// A hand crank turns as long as somebody turns it: tap it to take hold (clockwise; crouching: the other way), tap again to let go; who walks away lets go too.
// Wheels take speed from the river: one close behind another gets less. Numbers: rules.json "rotation".
// Layer / gridState `spin`: 128 + tenths of a radian per second, around +axis (right-hand rule); absent = still.
export default {
  name: 'rotation', requires: ['core', 'player', 'physics', 'fluids', 'currents', 'electricity'], sides: ['server', 'client'],
  cellStates: { spin: { type: 'u8' } },
  messages: {
    // a hand crank: this player takes hold of it (back = the other way round) or lets go; e = its machine (0 = the world), x, y, z = its cell
    crank: { dir: 'c2s', fields: { on: 'bool', back: 'bool', e: 'u32', x: 'i32', y: 'i32', z: 'i32' } },
    crank_off: { dir: 's2c', fields: {} },   // too far away, or it is gone
  },
};
