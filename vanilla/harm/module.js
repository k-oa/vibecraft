// harm: everything that costs health goes through here, whoever deals it and whoever it hits. One table says what each kind of harm does to whom (shared/resources/harm.json);
// animals, players and a mime's glass each say once how they take it (harm.group) and are then hurt by everything there is, also by what is added later.
//   system:harm    hurt(e, n, {kind, from, by, ...})      n harm to an entity of any group -> what it cost
//                  attack(who, session, {n, kind, thrown})  somebody strikes at a player: dodged, missed or hit is decided here and nowhere else
//                  fell(e, speed)                         it landed that fast
//                  group(name, {...})                     a new kind of thing that can be hurt (server.js)
export default { name: 'harm', requires: ['core', 'status', 'push', 'effects', 'player', 'chemistry', 'fire'], sides: ['server'], resources: ['harm'] };
