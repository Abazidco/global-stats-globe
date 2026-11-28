/**
 * Camera altitude (in globe radii above the surface) that fits the whole globe on screen with a margin.
 * A tall phone screen is narrower than the vertical field of view, so the width decides there.
 */
export function fitAltitude(aspect, fovDeg, margin = 0.85) {
  const half = Math.atan(Math.min(aspect, 1) * Math.tan((fovDeg * Math.PI) / 360));
  return Math.max(2.5, 1 / (Math.sin(half) * margin) - 1); // 2.5 is globe.gl's own default
}
