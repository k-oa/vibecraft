// Anticheat hook points. Every client request that changes the world goes through one of these methods first, so real
// checks can be added here later without touching gameplay code. Today they only keep requests inside the world
// (shared/world/coords.js inWorld: beyond it cell keys lose precision and the generator would be asked for absurd
// columns); the game rules below are still to do:
//   - acceptGlide: stamina is checked; still to check: glide speed and lift against the wind at that point
//   - acceptMove: compare with shared/physics/movement.js run on the server (speed, flying, noclip)
//   - canReach:   distance from the player's eyes to the cell vs rules.player.reach (+ latency margin)
//   - canBreak:   mining time vs block hardness (track BREAK start/finish)
//   - canUse:     item cooldowns (that he has the thing is asked: owns, set by vanilla/player)
import { inWorld } from '../../shared/world/coords.js';

export class Validator {
  constructor({ rules }) { this.rules = rules; }
  acceptMove(session, state) { return inWorld(state.x, state.y, state.z); }
  /** gliding needs stamina (counted by the server: vanilla/player/server.js); a small margin covers latency */
  acceptGlide(session, stamina) { return stamina > -.05; }
  canReach(session, x, y, z) { return inWorld(x, y, z); }
  canBreak(session, x, y, z) { return true; }
  canUse(session, item) { return !this.owns || this.owns(session, item); }
}
