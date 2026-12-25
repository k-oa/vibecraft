// push: the one way to throw something about: a blow, a blast, a balloon that pops, a mermaid's splash. Players, animals, machines and loose things each say once how they take a push (their
// weight, what they are fixed to), so whatever pushes, pushes everybody.
//   system:push    push(e, {x, y, z}, opt)      a push in blocks a second to one entity of any kind -> did it budge?
//                  away(p, q, speed, up)        the push that throws what stands at q away from p
//                  wave(field, opt)             to all there are: field(place, kind) -> a push or null (out of reach)
//                  kind(name, {...})            a new kind of thing that can be pushed (server.js)
export default { name: 'push', requires: ['core'], sides: ['server'] };
