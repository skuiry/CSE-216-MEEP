// Projection-family selection rules, ported from adaptive_projection_map_live_v3.py
// (band, zoom_level, proj_key, adaptive_key).
//
// A "family" is which projection to use: { priority, region, level, south }.
// Unlike the Python key, it has no quantized centre longitude/latitude. The
// browser re-centres the projection on the live map centre every frame, so
// those parameters no longer need to be cached or rounded (see projections.js).
//
// Tested against the Python originals: tests/rules.test.js.

/** Latitude zone of the viewport centre. */
export function band(lat) {
  const a = Math.abs(lat);
  return a >= 62 ? 'polar' : a >= 25 ? 'mid' : 'tropic';
}

/** Which class of map suits the current viewport scale. */
export function zoomLevel(zoom) {
  if (zoom <= 0.62) return 'world';
  if (zoom <= 0.9) return 'overview';
  if (zoom >= 4.0) return 'local';
  return 'regional';
}

function freshFamily(priority, lat, zoom) {
  return { priority, region: band(lat), level: zoomLevel(zoom), south: lat < 0 };
}

/**
 * Pick the projection family, with latitude and zoom hysteresis so the map
 * does not flicker between projections when the centre sits near a threshold.
 *
 * @param {'shape'|'area'} priority
 * @param {number} lat   viewport-centre latitude in degrees
 * @param {number} zoom  1 = ~7000 km across the viewport
 * @param {object|null} prev  family returned by the previous call, if any
 */
export function selectFamily(priority, lat, zoom, prev = null) {
  if (!prev || prev.priority !== priority) return freshFamily(priority, lat, zoom);

  const a = Math.abs(lat);
  let region;
  if (prev.region === 'tropic') region = a >= 28 ? 'mid' : 'tropic';
  else if (prev.region === 'mid') region = a < 22 ? 'tropic' : a >= 65 ? 'polar' : 'mid';
  else region = a < 59 ? 'mid' : 'polar';

  let level;
  if (prev.level === 'world') level = zoom > 0.7 ? 'overview' : 'world';
  else if (prev.level === 'overview') level = zoom < 0.56 ? 'world' : zoom > 0.98 ? 'regional' : 'overview';
  else if (prev.level === 'regional') level = zoom < 0.82 ? 'overview' : zoom > 4.45 ? 'local' : 'regional';
  else level = zoom < 3.55 ? 'regional' : 'local';

  return { priority, region, level, south: lat < 0 };
}
