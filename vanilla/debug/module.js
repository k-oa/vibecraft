// debug: operator commands that change the game (/tp, /fly, /noclip, /who: server side, so they are checked and
// work the same online) and the client's debug tools (console commands that only change the view, hitboxes, chunk
// borders). /fly and /noclip set the player's abilities component (vanilla/player).
export default {
  name: 'debug',
  requires: ['core', 'player', 'chemistry', 'fire', 'electricity', 'critters'],
  sides: ['server', 'client'],
  // /debug is creative: the client's switch asks for it, the server grants it to operators (abilities.creative)
  messages: { creative: { dir: 'c2s', fields: { on: 'bool' } } },
};
