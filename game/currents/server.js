import { riverSource } from './river.js';
const currents = {
  name: 'currents', order: 4.5, deps: ['world', 'terrain', 'registry', 'liquids', 'rules', 'current'],
  create(d) { const river = riverSource(d); d.current.addSource(river.at); return { river, update: dt => river.tick(dt) }; },
};
export default { systems: [currents] };
