// time: the time of day belongs to the server (every player sees the same sun). /cycle and /time are server
// commands; clients receive 'time' when they join, when it changes and every 10 s, and advance it locally between.
export default {
  name: 'time',
  requires: ['core'],
  sides: ['server', 'client'],
  messages: {
    // t = seconds into the day (0 = noon), cycle = seconds per day (0 = the clock is stopped at noon)
    time: { dir: 's2c', fields: { t: 'f32', cycle: 'f32' } },
  },
};
