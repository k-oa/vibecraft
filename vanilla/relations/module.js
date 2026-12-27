// relations: who hunts, hates, fears and likes whom. Three levels, and the most personal one wins: what this one has learned about somebody, what its group (a camp, a tribe, a rock with mermaids) thinks
// of him, what all of its kind feel (shared/resources/relations.json). So a goblin that likes you stays out of it when its camp goes for you. It has one direction: a hunts b says nothing about b.
// Players are known by their name: who leaves and comes back is still a friend, or still an enemy.
//   system:relations   of(a, b)                 what a feels about b (entities): { feel: 'hunts' | 'hates' | 'fears' | 'likes' | null, from: 'self' | 'group' | 'kind' }
//                      feels(a, b)              only the word
//                      all(a, feel)             everybody a feels that about, players first: { e, s (a player's session) or m (an animal) }
//                      is(e, word)              is he a person, a giant, small, a goblin?
//                      like(who, whom, n, {most, secs})     n points of trust more -> how many there are. who, whom: an entity, or the name of a group
//                      turn(who, whom, 'hates' | 'fears', secs)   the trust is gone, and it feels this for so long
//                      points(who, whom)        points of trust; -1 while it hates or fears him for something he did
//                      forget(who, whom)        as if they had never met
//                      friend(e)                the player it likes most and who is here, or null (its session)
//                      join(e, group), group(e) which group it belongs to: any name ('camp:3,4')
//                      moods(kind, fn)          fn(entity) -> the moods it is in now
export default { name: 'relations', requires: ['core', 'player', 'critters'], sides: ['server'], resources: ['relations'] };
