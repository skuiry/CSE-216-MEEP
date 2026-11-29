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

export function drawBase(ctx, view, data, layers) {
  const path = geoPath(view.projection, ctx);

  ctx.fillStyle = COLORS.outside;
  ctx.fillRect(0, 0, view.width, view.height);

  ctx.beginPath();
  path(SPHERE);
  ctx.fillStyle = COLORS.ocean;
  ctx.fill();

  if (!data) return; // geometry still loading: show the ocean only

  if (layers.graticule) {
    ctx.beginPath();
    path(data.graticule);
    ctx.strokeStyle = COLORS.graticule;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  ctx.beginPath();
  path(data.land);
  ctx.fillStyle = COLORS.land;
  ctx.fill();

  if (layers.borders) {
    ctx.beginPath();
    path(data.borders);
    ctx.strokeStyle = COLORS.borders;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  // Coastline = the land outline (re-uses the path just filled).
  ctx.beginPath();
  path(data.land);
  ctx.strokeStyle = COLORS.coast;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.beginPath();
  path(SPHERE);
  ctx.strokeStyle = COLORS.sphereEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
}
