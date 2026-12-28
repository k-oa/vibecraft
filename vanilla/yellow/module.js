function device(role, label, options = {}) {
  return {
    name: 'yellow:' + role, label: 'Yellow ' + label, yellow: role,
    cat: 'machine', material: 'metal', hardness: 1.2,
    props: { conducts: false, insulates: true },
    textures: { all: 'yellow_' + role },
    tap: { does: 'yellow', but: ['block'] },
    ...options,
  };
}

export default {
  name: 'yellow',
  requires: ['rotation', 'time', 'use'],
  sides: ['server', 'client'],
  // Zero means disconnected. A live circuit carrying zero is encoded as one.
  cellStates: { yellow: { type: 'u8' } },
  definitions: {
    blocks: [
      device('battery', 'Battery'),
      device('cable', 'Cable'),
      device('dial', 'Dial'),
      device('solar', 'Solar Generator'),
      device('motor', 'Motor', { rotor: 'yellowMotor', axis: true }),
      device('lamp', 'Lamp'),
      device('lamp_on', 'Lamp', { yellow: 'lamp', drops: 'yellow:lamp', hidden: true, light: { emit: [15, 12, 2] } }),
    ],
  },
};
