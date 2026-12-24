// switches: levers, buttons, electric lamps, and the weak current. There is one kind of wire (whatever conducts) and two strengths of electricity in it:
//   - strong: shocks, lightning, generators (game/electricity, layer `charge`). It hurts whoever touches it
//   - weak: from a lever that is down and a button that is pressed (layer `weak`). Harmless, drawn red. It is no wave: it is there exactly as long as the lever is down, everywhere at once,
//     through everything solid that conducts and touches (not through water or bodies), on machines and from machine to machine too
// Both switch the same things: pistons, TNT (reactions.json "weak"), lamps. What follows a wire is on while its wire is live, so nothing gets out of step.
// A lever feeds all metal that touches its cell; it needs none: sitting on a piston or beside a lamp is enough.
export default {
  name: 'switches', requires: ['core', 'player', 'electricity'], sides: ['server', 'client'],
  messages: { switch: { dir: 'c2s', fields: { e: 'u32', x: 'i32', y: 'i32', z: 'i32' } } },   // somebody taps it; e = its machine (0 = the world), x, y, z = its cell
  cellStates: { weak: { type: 'u16' } },   // 1 | live pieces of small blocks << 8 (0 = the whole cell), as in `charge`
};
