// senses: what a creature notices. Eyes: a cone, as far as there is light, closed by walls; who crouches, stands in high grass or in the dark is seen late or not at all. Ears: every noise has a loudness (steps,
// a broken block, a bang), walls and rain swallow some of it. Nobody is noticed at once: seeing and hearing fill up how sure it is (0..1), `curious` on the way, 1 = sure. Numbers: shared/resources/senses.json,
// and eyes / ears of each kind in critters.json.
//   server  system:senses   sense(e, dt, { who, eyes, ears, wide })   call it every tick for whoever is to notice something. who: the entities it cares about; eyes, ears: how well just now (asleep: eyes 0),
//                                                    wide: degrees more (looks round). -> what it is most sure of: { e (0: it does not know who), n, saw, heard (seconds since), x, y, z (where it
//                                                    thinks that is), why } or null
//                           noise({x, y, z}, 'step', { by, k })       somebody makes a noise (senses.json noises); k times as loud
//                           guest(e, far, {high, ok})        the nearest player it knows of: { s, q: where it thinks he is, d } or null
//                           aware(e, who), where(e, who)     does it know of him; where it thinks he is, fresh = it sees or hears him now
//                           hint(e)                          what it wonders about without being sure, or null
//                           reveal(e, who)                   it knows him now (he struck it)
//                           finds(e, who, near)              one look, at once: for what is too large to be missed
//                           forget(e, who?)           as if it had noticed nothing
//                           sees(e, p)                could it see somebody at p now, as far as walls go?
//                           tells(kind, fn(e))        what goes on in its head, for the debug view: { state, doing, why }
//   commands /eyes /ears /mind   the debug view (client.js): what they see, hear and think
export default {
  name: 'senses', requires: ['core', 'player', 'critters', 'relations', 'weather', 'time', 'fire'], sides: ['server', 'client'], resources: ['senses'],
  // only for who has the debug view on. on: 1 eyes, 2 ears, 4 mind; list: one entry for each creature near, noises: what was heard since the last message (server.js, show)
  messages: { senses_view: { dir: 's2c', fields: { on: 'u8', list: 'any', noises: 'any' } } },
};
