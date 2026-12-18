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