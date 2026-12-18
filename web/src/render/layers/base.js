// Base map layer: ocean (the sphere), graticule, land, borders, coastline.
// Colours follow the Python prototype.

import { geoPath } from 'd3-geo';

const SPHERE = { type: 'Sphere' };

export const COLORS = {
  outside: '#eef1f1',
  ocean: '#dfe9ec',
  land: '#f7f5ee',
  coast: '#6f878c',
  borders: '#8a9a9f',
  graticule: 'rgba(138, 160, 165, 0.6)',
  sphereEdge: '#a9b8bc',
};

/**
 * view.projection          for the ocean outline and graticule: clipped to the
 *                          view, since they run through the far side of the globe
 * view.geometryProjection  for land, coast and borders, which are already culled
 *                          to the view's tiles (see data/tiles.js)
 */
export function drawBase(ctx, view, data, layers, overlay = null) {
  const path = geoPath(view.projection, ctx);
  const geometry = geoPath(view.geometryProjection ?? view.projection, ctx);

  ctx.fillStyle = COLORS.outside;
  ctx.fillRect(0, 0, view.width, view.height);

  ctx.beginPath();
  path(SPHERE);
  ctx.fillStyle = COLORS.ocean;
  ctx.fill();

  if (!data) { overlay?.(); return; } // geometry still loading

  if (layers.graticule) {
    ctx.beginPath();
    path(data.graticule);
    ctx.strokeStyle = COLORS.graticule;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  ctx.beginPath();
  geometry(data.land);
  ctx.fillStyle = COLORS.land;
  ctx.fill();

  overlay?.();

  if (layers.borders) {
    ctx.beginPath();
    geometry(data.borders);
    ctx.strokeStyle = COLORS.borders;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  // Coastline: the tiles' coast lines (their land outlines also include the
  // cuts along tile edges, which aren't coast).
  ctx.beginPath();
  geometry(data.coast ?? data.land);
  ctx.strokeStyle = COLORS.coast;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.beginPath();
  path(SPHERE);
  ctx.strokeStyle = COLORS.sphereEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
}
