// Projection-family selection rules.
//
// A "family" is which projection to use: { priority, region, level, south }.
// The browser re-centres the projection on the live map centre every frame, so
// the family carries no centre longitude/latitude (see projections.js).
//
// Levels (internal key -> name shown to the user), by share of the globe's
// circumference across the view's width (zoom 1 = 7,000 km across):
//   world     -> World                 >= 2/3   (zoom <= 0.26)
//   overview  -> Hemisphere            1/6-2/3  (zoom 0.26-1.05)
//   regional  -> Continent or smaller  < 1/6    (zoom > 1.05)
//
// Bands (latitude of the map centre): tropic < 15°, mid 15°-70°, polar >= 70°.

/** Nominal thresholds: where each band / scale starts with no hysteresis. */
export const BASE = {
  lat: { mid: 15, polar: 70 }, // |latitude| in degrees
  zoom: { overview: 0.26, regional: 1.05 },
};

/** Names shown to the user for each internal level key. */
export const LEVEL_NAMES = { world: 'world', overview: 'hemisphere', regional: 'continent' };

// Switch points at hysteresis = 1: each nominal threshold plus a margin of 3°
// of latitude or about 10% of zoom. The margin scales with `hysteresis`.
const SWITCH = {
  lat: { tropicToMid: 18, midToTropic: 12, midToPolar: 73, polarToMid: 67 },
  zoom: {
    worldToOverview: 0.29, overviewToWorld: 0.23,
    overviewToRegional: 1.16, regionalToOverview: 0.94,
  },
};
const NOMINAL = {
  lat: { tropicToMid: 15, midToTropic: 15, midToPolar: 70, polarToMid: 70 },
  zoom: {
    worldToOverview: 0.26, overviewToWorld: 0.26,
    overviewToRegional: 1.05, regionalToOverview: 1.05,
  },
};

const round9 = (x) => Math.round(x * 1e9) / 1e9;
const cache = new Map();

/**
 * Switch points for a hysteresis factor: 1 = the default margins, 0 = switch
 * exactly at the nominal thresholds, >1 = stickier.
 */
export function switchPoints(hysteresis = 1) {
  if (!cache.has(hysteresis)) {
    const scale = (group) =>
      Object.fromEntries(
        Object.entries(SWITCH[group]).map(([k, v]) => [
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
 * @param {number} hysteresis  margin factor (1 = default margins)
 *
 * Each step moves at most one band and one zoom level. A jump (search, a link)
 * can cross several thresholds at once, so the step repeats until the family
 * stops changing: zooming from world scale straight to 5x ends at continent
 * scale, not one level up at hemisphere scale.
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

  let level;
  if (prev.level === 'world') level = zoom > Z.worldToOverview ? 'overview' : 'world';
  else if (prev.level === 'overview')
    level = zoom < Z.overviewToWorld ? 'world' : zoom > Z.overviewToRegional ? 'regional' : 'overview';
  else level = zoom < Z.regionalToOverview ? 'overview' : 'regional';

  const a = Math.abs(lat);
  let region;
  if (prev.region === 'tropic') region = a >= L.tropicToMid ? 'mid' : 'tropic';
  else if (prev.region === 'mid')
    region = a < L.midToTropic ? 'tropic' : a >= L.midToPolar ? 'polar' : 'mid';
  else region = a < L.polarToMid ? 'mid' : 'polar';

  return { priority, region, level, south: lat < 0 };
}
