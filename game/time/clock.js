const MINUTES_PER_DAY = 24 * 60;
const NOON = MINUTES_PER_DAY / 2;

// Accept H:M as well as HH:MM. Existing scripts send unpadded times.
export function parseClock(input) {
  if (!/^\d{1,2}(:\d{1,2})?$/.test(input)) throw new Error('use hh:mm');
  const [hours, minutes = 0] = input.split(':').map(Number);
  if (hours > 23 || minutes > 59) throw new Error('time must be between 00:00 and 23:59');
  return hours * 60 + minutes;
}

export function cyclePosition(minutes, cycle) {
  return ((minutes + NOON) % MINUTES_PER_DAY) * cycle / MINUTES_PER_DAY;
}

export function formatClock(position, cycle) {
  const elapsed = cycle ? position / cycle * MINUTES_PER_DAY : 0;
  // Correct roundoff at exact minute boundaries without rounding live time up.
  const minute = (Math.floor(elapsed + 1e-9) + NOON) % MINUTES_PER_DAY;
  return [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, '0')).join(':');
}
