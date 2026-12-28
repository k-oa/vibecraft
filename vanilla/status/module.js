// status: what somebody is under for a while: charmed, held, stunned, soothed, in silk, safe. One system for players and creatures; what each one does is a line in shared/resources/status.json. A cupid's
// arrow would only say status.apply(target, 'charmed', { by: shooter }).
//   server  system:status   apply(e, name, {secs, by})    the longer one counts; -> did it take?      clear(e, name), cure(e)
//                           has(e, name), left(e, name)   seconds      stops(e, 'think' | 'anger' | 'harm') -> the name of what stops it, or null
//                           captive(e)                    is he in somebody's hands ("tied": charmed, held)?
//                           leader(e)                     whom he has to follow: an entity, or null
//                           slow(e)                       how fast he still walks, 1 = as always
//           events          'status' (e, name, {secs, by, again}) every time somebody gets one (again: he had it already), 'statusOff' (e, name, why) when it is over: 'time', 'burns', 'shocked', 'fainted', 'cured', 'cleared'
//   client  system:status   has(e, name), by(e) -> who did it (an entity here)
// What is NOT a status: burning, wet, electric. Those are elements (docs/CHEMISTRY.md).
export default {
  name: 'status', requires: ['core', 'player', 'effects'], sides: ['server', 'client'], resources: ['status'],
  // on: one bit for each name in status.json (only those with "tell"); by: entity + 1 of whoever leads or holds him
  components: { status: { sync: 'all', fields: { on: 'u16', by: 'u32' } } },
};
