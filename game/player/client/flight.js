// Flight state of the local player. The server grants it (abilities {fly, noclip}, /fly and /noclip in game/debug);
// double-tap jump switches between flying and walking while it is allowed (like Minecraft creative).
//   canFly, isFlying, noclip, setFlying(on)
export function createFlight({ ecs, player, events, ui }) {
  const ab = () => ecs.c.abilities.get(player);
  const f = {
    flying: false,
    get noclip() { return ab().noclip; },
    get canFly() { const a = ab(); return a.fly || a.noclip; },
    get isFlying() { return this.canFly && this.flying; },
    setFlying(on) { this.flying = on && this.canFly; ui.set('flying', this.isFlying); },
  };
  events.on('replica:abilities', () => f.setFlying(f.canFly));   // granted: start flying; taken away: land
  return f;
}
