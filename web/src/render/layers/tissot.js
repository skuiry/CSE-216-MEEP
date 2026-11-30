// Distortion circles (Tissot's indicatrices): identical circles on the ground,
// laid on a fixed latitude/longitude grid. On screen, a stretched circle means
// shapes are distorted there; a grown or shrunk one means areas are.
//
// The grid spacing adapts to the zoom so a handful of circles is always in
// view (the Python prototype used a fixed 30-degree grid, so none were visible
// when zoomed in). Circles stay anchored to the ground while panning.

import { geoCircle, geoPath } from 'd3-geo';

const NICE_SPACING = [30, 15, 10, 5, 2.5, 1, 0.5, 0.25]; // degrees
const RADIUS_FRACTION = 0.18; // circle radius as a fraction of the spacing
const KM_PER_DEG = 111.195;
const MAX_CIRCLES = 700;

/** Grid spacing and circle radius (degrees) for the current zoom. */
export function tissotGrid(zoom) {
  const viewKm = 7000 / zoom; // viewport width on the ground (see projections.js)
  const target = viewKm / KM_PER_DEG / 5; // about five circles across the view
  const spacing = NICE_SPACING.reduce((best, s) =>
    Math.abs(Math.log(s / target)) < Math.abs(Math.log(best / target)) ? s : best,
  );
  const radius = spacing * RADIUS_FRACTION;
  return { spacing, radius, radiusKm: radius * KM_PER_DEG };
}

/** Circles near the centre, as one MultiPolygon so they draw in a single pass. */
export function tissotGeometry(lat, lon, zoom) {
  const { spacing, radius } = tissotGrid(zoom);
  // precision is the angular step around the circle: 10 deg -> 36 points each.
  const circle = geoCircle().radius(radius).precision(10);
  // Window around the centre: a bit more than half the viewport width (the
  // widest dimension), plus one grid step so edge circles never pop in late.
  const span = Math.min(180, (7000 / zoom / KM_PER_DEG / 2) * 1.3 + spacing);
  const polygons = [];
  const lat0 = Math.ceil(Math.max(-85, lat - span) / spacing) * spacing;
  for (let y = lat0; y <= Math.min(85, lat + span); y += spacing) {
    const lonSpan = span >= 180 ? 180 : Math.min(180, span / Math.max(0.05, Math.cos((y * Math.PI) / 180)));
    const lon0 = lonSpan >= 180 ? -180 : Math.ceil((lon - lonSpan) / spacing) * spacing;
    const lon1 = lonSpan >= 180 ? 180 - spacing / 2 : lon + lonSpan;
    for (let x = lon0; x <= lon1; x += spacing) {
      polygons.push(circle.center([x, y])().coordinates);
      if (polygons.length >= MAX_CIRCLES) break;
    }
    if (polygons.length >= MAX_CIRCLES) break;
  }
  return { type: 'MultiPolygon', coordinates: polygons };
}

export function drawTissot(ctx, projection, state) {
  const path = geoPath(projection, ctx);
  ctx.beginPath();
  path(tissotGeometry(state.lat, state.lon, state.zoom));
  ctx.fillStyle = 'rgba(196, 84, 42, 0.28)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(196, 84, 42, 0.9)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}
