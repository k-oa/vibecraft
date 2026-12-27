// Express the point in the old frame, then map it to the current frame.
// Matrices are column-major rigid transforms. The caller owns contact lifetime.
export function moveWithFrame(point, previous, current, out) {
  const x = point.x - previous[12];
  const y = point.y - previous[13];
  const z = point.z - previous[14];
  const u = previous[0] * x + previous[1] * y + previous[2] * z;
  const v = previous[4] * x + previous[5] * y + previous[6] * z;
  const w = previous[8] * x + previous[9] * y + previous[10] * z;
  out.x = current[0] * u + current[4] * v + current[8] * w + current[12];
  out.y = current[1] * u + current[5] * v + current[9] * w + current[13];
  out.z = current[2] * u + current[6] * v + current[10] * w + current[14];
  return out;
}

// Velocity at the contact point = center velocity + angular velocity cross radius.
export function supportVelocity(point, linear, motion) {
  const x = point.x - motion.cx;
  const y = point.y - motion.cy;
  const z = point.z - motion.cz;
  return {
    x: linear.x + motion.wy * z - motion.wz * y,
    y: linear.y + motion.wz * x - motion.wx * z,
    z: linear.z + motion.wx * y - motion.wy * x,
  };
}
