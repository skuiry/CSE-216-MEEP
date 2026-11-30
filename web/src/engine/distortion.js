// Measures how a projection distorts the map at one point (Tissot's
// indicatrix), numerically, so it works for any d3 projection.
//
// A tiny circle on the ground becomes an ellipse on screen with semi-axes
// a >= b (the largest and smallest scale factors at that point):
//   - area factor  = a * b                       (1 = true area)
//   - angle error  = 2 * asin((a - b) / (a + b))  (0 deg = shapes/angles true)
// Scale factors are relative to the map's nominal scale, so on an equal-area
// projection the area factor is 1 everywhere and on a conformal one the angle
// error is 0 everywhere.

const EARTH_RADIUS_KM = 6371;
const KM_PER_DEG = (Math.PI / 180) * EARTH_RADIUS_KM;
const H = 1e-3; // finite-difference step in degrees (~110 m)

export function distortionAt(projection, lon, lat) {
  const phi = Math.max(-89.9, Math.min(89.9, lat));
  const e0 = projection([lon - H, phi]);
  const e1 = projection([lon + H, phi]);
  const n0 = projection([lon, phi - H]);
  const n1 = projection([lon, phi + H]);
  if (![e0, e1, n0, n1].every((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return null;

  // Jacobian: screen pixels per ground km, east and north, divided by the
  // nominal pixels per km so 1 means "true scale".
  const nominal = projection.scale() / EARTH_RADIUS_KM;
  const kmEast = 2 * H * KM_PER_DEG * Math.cos((phi * Math.PI) / 180);
  const kmNorth = 2 * H * KM_PER_DEG;
  const j11 = (e1[0] - e0[0]) / kmEast / nominal;
  const j21 = (e1[1] - e0[1]) / kmEast / nominal;
  const j12 = (n1[0] - n0[0]) / kmNorth / nominal;
  const j22 = (n1[1] - n0[1]) / kmNorth / nominal;

  // Singular values of the 2x2 Jacobian.
  const sum = j11 * j11 + j12 * j12 + j21 * j21 + j22 * j22;
  const det = Math.abs(j11 * j22 - j12 * j21);
  const root = Math.sqrt(Math.max(0, sum * sum - 4 * det * det));
  const a = Math.sqrt((sum + root) / 2);
  const b = Math.sqrt(Math.max(0, (sum - root) / 2));
  const angle = (2 * Math.asin(Math.min(1, (a - b) / (a + b))) * 180) / Math.PI;
  return { a, b, area: a * b, angle };
}
