// Appearance (server): every player starts with the default look; its client sends the saved one right after joining
// and whenever it is changed in the character creator. The server only checks it (appearance.js sanitize).
import { defaults, sanitize } from './appearance.js';

const appearance = {
  name: 'appearance', order: 6, deps: ['ecs', 'events', 'sessions', 'resources', 'materials', 'system:matter'],
  create({ ecs, events, sessions, resources, materials, 'system:matter': matter }) {
    const opts = resources.appearance, c = ecs.c;
    // knights wear metal, a rubber suit would keep shocks out (appearance.json outfits: material, props)
    const cloth = opts.outfits.map(o => o.material || o.props ? materials.props(o) : null); matter.wears(e => { const a = c.appearance.get(e); return a ? [cloth[a.outfit]] : null; });
    events.on('join', s => c.appearance.set(s.e, defaults(opts)));
    sessions.on('set_appearance', (s, m) => Object.assign(c.appearance.get(s.e), sanitize(m, opts)));
    return {};
  },
};
export default { systems: [appearance] };
