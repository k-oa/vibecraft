// Effects (server): says what happens where. See module.js.
import { namesOf } from './shared.js';
const effects = {
  name: 'effects', order: 6, deps: ['sessions', 'resources'],
  create({ sessions, resources }) {
    const names = namesOf(resources.effects), num = new Map(names.map((n, i) => [n, i])), of = n => { const i = num.get(n); if (i === undefined) throw new Error(`No effect "${n}" (shared/resources/effects.json)`); return i; };
    return { names, play(name, e, v = 0) { sessions.broadcast('effect', { n: of(name), id: e, v }); }, at(name, { x, y, z }, { id = 0, v = 0 } = {}) { sessions.broadcast('effect_at', { n: of(name), x, y, z, id, v }); } };
  },
};
export default { systems: [effects] };
