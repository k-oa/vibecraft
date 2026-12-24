// Windmill (client): tapping it, and a word about how it works. It is drawn with the other rotors (game/rotation/client.js), its sails like any machine (game/physics).
const windmillHand = {
  name: 'windmillHand', order: 64.6, deps: ['net', 'events', 'ui', 'ecs', 'player', 'registry'],
  create({ net, events, ui, ecs, player, registry }) {
    const c = ecs.c; let told = false;
    events.on('windmill', h => { net.send('windmill', { back: !!c.body.get(player).crouch, e: h.grid !== undefined ? c.net.get(h.grid)?.id || 0 : 0, x: h.x, y: h.y, z: h.z }); events.emit('use'); });
    events.on('placing', it => { if (told || registry.def(it.block)?.rotor !== 'windmill') return; told = true; ui.say('Attach blocks to the four turning sides, then tap the windmill without a block in your hand'); });
    return {};
  },
};
export default { systems: [windmillHand] };
