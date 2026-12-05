// Projection-family selection rules, ported from adaptive_projection_map_live_v3.py
// (band, zoom_level, proj_key, adaptive_key).
//
// A "family" is which projection to use: { priority, region, level, south }.
// Unlike the Python key, it has no quantized centre longitude/latitude. The
// browser re-centres the projection on the live map centre every frame, so
// those parameters no longer need to be cached or rounded (see projections.js).
//
// Tested against the Python originals: tests/rules.test.js.

/** Nominal thresholds: where each band / scale starts with no hysteresis. */
export const BASE = {
  lat: { mid: 25, polar: 62 }, // |latitude| in degrees
  zoom: { overview: 0.62, regional: 0.9, local: 4.0 },
};

// Switch points of the Python prototype (hysteresis = 1). Each is the nominal
// threshold plus a margin; the margin scales with the `hysteresis` argument.
const PYTHON_SWITCH = {
  lat: { tropicToMid: 28, midToTropic: 22, midToPolar: 65, polarToMid: 59 },
  zoom: {
    worldToOverview: 0.7, overviewToWorld: 0.56,
    overviewToRegional: 0.98, regionalToOverview: 0.82,
    regionalToLocal: 4.45, localToRegional: 3.55,
  },
};
const NOMINAL = {
  lat: { tropicToMid: 25, midToTropic: 25, midToPolar: 62, polarToMid: 62 },
  zoom: {
    worldToOverview: 0.62, overviewToWorld: 0.62,
    overviewToRegional: 0.9, regionalToOverview: 0.9,
    regionalToLocal: 4.0, localToRegional: 4.0,
  },
};

const round9 = (x) => Math.round(x * 1e9) / 1e9;
const cache = new Map();

/**
 * Switch points for a hysteresis factor: 1 = Python prototype, 0 = switch
 * exactly at the nominal thresholds, >1 = stickier.
 */
export function switchPoints(hysteresis = 1) {
  if (!cache.has(hysteresis)) {
    const scale = (group) =>
      Object.fromEntries(
        Object.entries(PYTHON_SWITCH[group]).map(([k, v]) => [
          k,
          round9(NOMINAL[group][k] + (v - NOMINAL[group][k]) * hysteresis),
        ]),
      );
    cache.set(hysteresis, { lat: scale('lat'), zoom: scale('zoom') });
  }
  return cache.get(hysteresis);
}

/** Latitude zone of the viewport centre. */
export function band(lat) {
  const a = Math.abs(lat);
  return a >= BASE.lat.polar ? 'polar' : a >= BASE.lat.mid ? 'mid' : 'tropic';
}

/** Which class of map suits the current viewport scale. */
export function zoomLevel(zoom) {
  if (zoom <= BASE.zoom.overview) return 'world';
  if (zoom <= BASE.zoom.regional) return 'overview';
  if (zoom >= BASE.zoom.local) return 'local';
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
 * @param {number} hysteresis  margin factor (1 = Python prototype)
 *
 * Each step moves at most one band and one zoom level, as in Python. A jump
 * (search, a link) can cross several thresholds at once, so the step repeats
 * until the family stops changing: zooming from 0.5x straight to 5x ends at
 * local scale, not one level up at continental scale. A single step, which is
 * all a drag or a scroll ever needs, gives exactly the Python result.
 */
export function selectFamily(priority, lat, zoom, prev = null, hysteresis = 1) {
  if (!prev || prev.priority !== priority) return freshFamily(priority, lat, zoom);
  let family = prev;
  for (let i = 0; i < 4; i++) {
    const next = step(priority, lat, zoom, family, hysteresis);
    if (next.region === family.region && next.level === family.level) return next;
    family = next;
  }
  return family;
}

/** One hysteresis step from `prev` (at most one band and one level). */
function step(priority, lat, zoom, prev, hysteresis) {
  const { lat: L, zoom: Z } = switchPoints(hysteresis);

  const a = Math.abs(lat);
  let region;
  if (prev.region === 'tropic') region = a >= L.tropicToMid ? 'mid' : 'tropic';
  else if (prev.region === 'mid') region = a < L.midToTropic ? 'tropic' : a >= L.midToPolar ? 'polar' : 'mid';
  else region = a < L.polarToMid ? 'mid' : 'polar';

  let level;
  if (prev.level === 'world') level = zoom > Z.worldToOverview ? 'overview' : 'world';
  else if (prev.level === 'overview')
    level = zoom < Z.overviewToWorld ? 'world' : zoom > Z.overviewToRegional ? 'regional' : 'overview';
  else if (prev.level === 'regional')
    level = zoom < Z.regionalToOverview ? 'overview' : zoom > Z.regionalToLocal ? 'local' : 'regional';
  else level = zoom < Z.localToRegional ? 'regional' : 'local';

  return { priority, region, level, south: lat < 0 };
}
