// The server's time of day drives the sky and the sun (client/render/lighting/Lighting.js advances it between syncs).
const sky = {
  name: 'sky', order: 3, deps: ['net', 'lighting'],
  create({ net, lighting }) { net.on('time', m => lighting.setTime(m.t, m.cycle)); return {}; },
};
export default { systems: [sky] };
