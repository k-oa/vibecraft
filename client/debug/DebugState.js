// Debug flags shared by the console, input and systems.
//   fly / noclip: flight is allowed (/fly collides with blocks, /noclip passes through)
//   flying:       currently flying; double-tap jump toggles it while flight is allowed (like Minecraft creative)
//   freeze, hitbox, chunk: see client/debug/commands.js
export class DebugState {
  constructor() { this.fly = false; this.noclip = false; this.flying = false; this.freeze = false; this.hitbox = false; this.chunk = false; }
  get canFly() { return this.fly || this.noclip; }
  get isFlying() { return this.canFly && this.flying; }
  setFlying(on) { this.flying = on && this.canFly; const d = document.getElementById('down'); if (d) d.style.display = this.isFlying ? 'flex' : 'none'; }
}
