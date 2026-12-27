// Using things (client): a tap on a block that does something (vanilla/player/client/tools.js decides whether the tap is meant for it). Which block on which machine: worked out here for all of them.
const use = {
  name: 'use', order: 64.4, deps: ['net', 'events', 'ecs', 'player'],
  create({ net, events, ecs, player }) {
    const c = ecs.c, own = new Map();
    /** hit = {grid: machine (client entity) or undefined, x, y, z} */
    const send = (h, on = true, back = !!c.body.get(player).crouch) => net.send('use_block', { on, back, e: h.grid !== undefined ? c.net.get(h.grid)?.id || 0 : 0, x: h.x, y: h.y, z: h.z });
    events.on('useBlock', (h, does) => { if (own.has(does)) return own.get(does)(h); send(h); events.emit('use'); });
    return { own, send };
  },
};
export default { systems: [use] };
