// Zoom-to-fit: the centre and zoom that frame a country (or any polygon
// feature) in the viewport, in the projection MEEP would choose there.
//
// Far-flung territories would otherwise make every fit a world view (France
// with French Guiana, Norway with Svalbard...), so only polygons with at least
// MAIN_PART of the largest polygon's area are framed.

import { geoArea, geoCentroid, geoDistance } from 'd3-geo';
import { ZOOM_MAX, ZOOM_MIN } from '../state.js';

const MAIN_PART = 0.2;
const PADDING = 0.88; // fraction of the viewport the shape may fill
const MAX_POINTS = 2000;

/** The main polygons of a feature, as a MultiPolygon. */
export function mainPolygons(feature) {
  const g = feature.geometry ?? feature;
  const polys = g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : [];
  const areas = polys.map((p) => geoArea({ type: 'Polygon', coordinates: p }));
  const largest = Math.max(...areas);
  return { type: 'MultiPolygon', coordinates: polys.filter((_, i) => areas[i] >= largest * MAIN_PART) };
}

function samplePoints(multi) {
  const pts = multi.coordinates.flatMap((poly) => poly[0]); // outer rings are enough
  const step = Math.max(1, Math.ceil(pts.length / MAX_POINTS));
  return pts.filter((_, i) => i % step === 0);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * @param feature  GeoJSON Feature or geometry (Polygon / MultiPolygon)
 * @param state    current view state (priority, selector...); only lat/lon/zoom are replaced
 * @param viewFor  (state) => { projection } for a candidate state (see computeView)
 * @returns { lat, lon, zoom }
 */
export function fitFeature(feature, state, width, height, viewFor) {
  const shape = mainPolygons(feature);
  const points = samplePoints(shape);
  const [lon, lat] = geoCentroid(shape);

  // First guess: fit the shape's angular radius around its centroid.
  const radiusKm = Math.max(...points.map((p) => geoDistance([lon, lat], p))) * 6371;
  const halfKm = radiusKm / PADDING;
  // Viewport half-width is 3500 km / zoom (projections.js); the short side limits.
  let next = { lat, lon, zoom: clamp((3500 * Math.min(1, height / width)) / halfKm, ZOOM_MIN, ZOOM_MAX) };

  // Refine in the projection actually chosen at that view: measure the
  // shape's on-screen box, rescale and recentre. The choice can change with
  // the zoom, so repeat a few times.
  for (let i = 0; i < 4; i++) {
    const { projection } = viewFor({ ...state, ...next });
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of points) {
      const xy = projection(p);
      if (!xy || !Number.isFinite(xy[0]) || !Number.isFinite(xy[1])) continue;
      x0 = Math.min(x0, xy[0]);
      y0 = Math.min(y0, xy[1]);
      x1 = Math.max(x1, xy[0]);
      y1 = Math.max(y1, xy[1]);
    }
    if (!Number.isFinite(x0)) break;
    const scale = Math.min((width * PADDING) / Math.max(1, x1 - x0), (height * PADDING) / Math.max(1, y1 - y0));
    const centre = projection.invert?.([(x0 + x1) / 2, (y0 + y1) / 2]);
    const zoom = clamp(next.zoom * scale, ZOOM_MIN, ZOOM_MAX);
    const moved = centre && Number.isFinite(centre[0]) ? { lon: centre[0], lat: clamp(centre[1], -89, 89) } : {};
    next = { ...next, ...moved, zoom };
    if (Math.abs(scale - 1) < 0.02) break; // already fits snugly
  }
  return next;
}
