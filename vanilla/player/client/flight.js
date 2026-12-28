// Permission is replicated. Double-tapping jump changes the local movement mode.
export function createFlight({ ecs, player, events, ui }) {
  const abilities = () => ecs.c.abilities.get(player);
  const flight = {
    flying: false,
    get noclip() { return !!abilities()?.noclip; },
    get canFly() { return !!abilities()?.fly || this.noclip; },
    get isFlying() { return this.canFly && this.flying; },
    setFlying(enabled) {
      this.flying = enabled && this.canFly;
      ui.set('flying', this.isFlying);
    },
  };

  const mode = () => flight.noclip ? 'noclip' : flight.canFly ? 'fly' : 'walk';
  let previous = mode();
  events.on('replica:abilities', entity => {
    if (entity !== player || mode() === previous) return;
    previous = mode();
    flight.setFlying(flight.canFly);
  });
  return flight;
}
