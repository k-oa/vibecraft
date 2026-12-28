// currents: rivers run. The generator knows where they are and which way they go (terrain.river); the water itself stays where it is, finite as ever, and this
// module says how hard it pushes (service `current`, shared/physics/Current.js). It runs only where there still is river water and where that can come and go: a
// dam across the river, or a drained bed, stops it on both sides of the place. Numbers: rules.json "current". Client: streaks on the surface.
export default { name: 'currents', requires: ['core'], sides: ['server', 'client'],
  // rivers that go downhill (shared/physics/Courses.js): the command /testriver makes one to try things out; sent to everybody who joins
  messages: { river_course: { dir: 's2c', fields: { x: 'i32', y: 'i32', z: 'i32', dir: 'u8' } } } };
