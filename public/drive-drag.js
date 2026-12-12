// Integrated acceleration time for dv/dt = thrust - drag * velocity.
export function effectiveThrustTime(drag, dt) {
  return drag === 0 ? dt : -Math.expm1(-drag * dt) / drag;
}

// Remove only the velocity into a surface. Keep lateral motion so the rider can steer away.
export function slideAlongContact(rider, normalX, normalZ) {
  const inward = rider._vx * normalX + rider._vz * normalZ;
  if (inward >= 0) return;
  rider._vx -= inward * normalX;
  rider._vz -= inward * normalZ;
}
