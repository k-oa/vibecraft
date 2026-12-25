// weather: clouds, natural wind, rain, snow, storms, sandstorms (what gets wet and what goes out in the rain: game/chemistry, which asks here how hard it rains). The server owns the state (kind, clock,
// drift) and moves it on by itself; clients advance it locally between syncs, like the time of day. Wind is a source of
// the shared Wind service, so it pushes gliders and walkers (predicted) and balloons (server) alike.
export default {
  name: 'weather',
  requires: ['core', 'push', 'player', 'chemistry', 'fire', 'electricity'],
  sides: ['server', 'client'],
  resources: ['weather'],
  messages: {
    // t = weather clock (s), kind = index into weather.json kinds, cover / gloom / wind / fall / rainbow = current (easing) values, ox/oz = cloud drift
    weather: { dir: 's2c', fields: { t: 'f64', kind: 'u8', cover: 'f32', gloom: 'f32', wind: 'f32', fall: 'f32', rainbow: 'f32', ox: 'f32', oz: 'f32' } },
    lightning: { dir: 's2c', fields: { x: 'f32', y: 'f32', z: 'f32' } },
    crackle: { dir: 's2c', fields: { x: 'f32', y: 'f32', z: 'f32', t: 'f32' } },   // metal that is about to be struck
    // something happened to the player's body: kind 1 = electric shock (stunned for `t` seconds)
    jolt: { dir: 's2c', fields: { kind: 'u8', t: 'f32' } },
  },
};
