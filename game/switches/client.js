// Switches (client): tapping them. They are drawn with what turns (game/rotation/client.js), their current by game/electricity/client.js (red).
const switchHand = {
  name: 'switchHand', order: 64.7, deps: ['net', 'events', 'ecs'],
  create({ net, events, ecs }) {
    const c = ecs.c; events.on('switch', h => { net.send('switch', { e: h.grid !== undefined ? c.net.get(h.grid)?.id || 0 : 0, x: h.x, y: h.y, z: h.z }); events.emit('use'); }); return {};
  },
};
export default { systems: [switchHand] };
