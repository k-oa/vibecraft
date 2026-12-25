// spawner: the one place that decides which creatures appear by themselves, where, when, how many and how far apart. The rules are data: shared/resources/spawn.json. A creature's own module only says what
// it makes of the place it is given.
//   system:spawner   kind(name, { make, home })
//                      make(spot, rule)          instead of just putting the animal there: spot = { x, y, z, yaw (towards the player), variant, cave } -> the entity or null
//                      home(L, key, rule, near)  a landmark where they live is close to a player: see to it that somebody is in. near = { d: how far the player is, dt: seconds since the last time }
//                    round(name)                 one round right now, whatever the clock says
//                    come(rule, session)         one of this kind comes to a player now (nightly); true when there was room
//                    people(rule)                how many live in a home: the dice
//                    session.due[kind]           seconds until one comes to him this night, or null
export default { name: 'spawner', requires: ['core', 'critters', 'relations', 'survival', 'time'], sides: ['server'], resources: ['spawn'] };
