// Anticheat hook points. Today every check passes (single player, local server). Every client request that changes the
// world goes through one of these methods first, so real checks can be added here later without touching gameplay code:
//   - acceptMove: compare with shared/physics/movement.js run on the server (speed, flying, noclip)
//   - canReach:   distance from the player's eyes to the cell vs rules.player.reach (+ latency margin)
//   - canBreak:   mining time vs block hardness (track BREAK start/finish)
//   - canUse:     item cooldowns, inventory
export class Validator {
  constructor({ rules }) { this.rules = rules; }
  acceptMove(session, state) { return true; }
  canReach(session, x, y, z) { return true; }
  canBreak(session, x, y, z) { return true; }
  canUse(session, item) { return true; }
}
