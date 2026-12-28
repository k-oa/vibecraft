// Windmill (client): tapping it, and a word about how it works. It is drawn with the other rotors (vanilla/rotation/client.js), its sails like any machine (vanilla/physics).
const windmillHand = {
  name: 'windmillHand', order: 64.6, deps: ['events', 'ui', 'registry'],
  create({ events, ui, registry }) {
    let told = false;
    events.on('placing', it => { if (told || registry.def(it.block)?.rotor !== 'windmill') return; told = true; ui.say('Attach blocks to the four turning sides, then tap the windmill without a block in your hand'); });
    return {};
  },
};
export default { systems: [windmillHand] };
