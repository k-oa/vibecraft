# Yellow electricity

Yellow devices carry power and one number through the same connection. The original
red switches and blue discharges still use their own conductors.

## Build a test circuit

1. In the machine category, take a Yellow Battery, Cable, Lamp, Dial, Motor and Solar Generator.
   Also take an ordinary Shaft.
2. Place the battery, cable and lamp in a row on the ground. Blocks connect through
   shared faces. The cable should read **15** and the lamp should glow.
3. Place the dial beside the cable. The cable now reads **0**. The lamp stays on.
4. Place the motor on the ground beside the lamp. Put the shaft on top of the motor.
   The motor axis follows the face you placed it against.
5. Select a tool instead of a block. Tap the dial to increase its setting. Crouch and
   tap to decrease it. Both directions wrap. Watch the shaft speed change.
6. Tap the battery to check its charge. Put the solar generator next to the battery
   under open sky during the day. Cover it with a block to switch back to battery power.
7. Break the cable. A blank cable has no supply. A visible **0** means it has power.

## Prototype rules

- Each connected group takes the highest dial setting, or 15 without a dial.
  Every yellow device can pass the signal onward.
- A lamp consumes nothing. An empty battery alone cannot light it.
- A newly placed battery starts with 100 units. Its spent units survive column unloading.
  Mining and placing a new battery resets the charge in this demo.
- Every mechanical step (0.3 seconds by default), an exposed daytime generator supplies
  two units. Any block above the panel shades it. Excess power charges batteries.
- Each motor requests one unit per step at any nonzero setting, even when stalled.
  Its target speed in radians per second follows the signal. Load and friction affect
  actual speed. If the group cannot power all motors, all release their shafts.
  A shaft can coast or be turned by another drive.
- Only loaded, stationary blocks participate. Moving grids have no yellow network.

## Implementation

The server settles circuits on the rotation system's `beforeRotationStep` event.
Topology changes trigger a new face-connected flood. Each step reads dial settings,
checks sunlight, balances generation and demand, and supplies torque through the
existing rotation drive API. The synchronized `yellow` cell layer encodes offline as
0 and live signals as 1–16. Clients draw the decoded value on cable faces.

Run `node tools/test.mjs yellow` for the circuit, inventory and multiplayer checks.
