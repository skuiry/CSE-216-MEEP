// Country and city labels (Use mode).
//
// Countries are labelled while they are big enough on screen; cities appear
// by population as you zoom in. Labels are placed greedily (countries first,
// then cities from largest to smallest), skipping any that would overlap one
// already placed. Positions are projected after the projection is chosen, so
// text stays upright through projection changes.

import { geoArea, geoCentroid, geoDistance } from 'd3-geo';
import { mainPolygons } from '../../engine/fit.js';

const EARTH_KM2 = 4 * Math.PI * 6371 ** 2;
const MAX_LABELS = 70;
const CITY_FONT = '12px system-ui, -apple-system, "Segoe UI", sans-serif';
const COUNTRY_FONT = '600 11px system-ui, -apple-system, "Segoe UI", sans-serif';

/** Smallest population labelled at a zoom: 5M at 1×, ~1M at 2×, ~50k at 8×, 15k floor. */
export const minPopulation = (zoom) => Math.max(15000, 5e6 * zoom ** -2.2);

const countryCache = new WeakMap();
/** Label point (centroid of the main polygons) and area for each country. */
export function countryLabels(countries) {
  if (!countryCache.has(countries)) {
    const out = [];
    for (const f of countries.features) {
      const name = f.properties?.name;
      if (!name || !f.geometry) continue;
      const main = mainPolygons(f);
      if (!main.coordinates.length) continue;
      out.push({ name, point: geoCentroid(main), areaKm2: geoArea(main) * (EARTH_KM2 / (4 * Math.PI)) });
    }
    out.sort((a, b) => b.areaKm2 - a.areaKm2);
    countryCache.set(countries, out);
  }
  return countryCache.get(countries);
}

/**
 * Choose labels for a view. Pure (no drawing) so it can be tested:
 * returns [{ kind, text, x, y, box: [x0, y0, x1, y1] }].
 *
 * projection  point projection to draw with (may be a morph blend)
 * scale       the target projection's scale (pixels per Earth radius)
 * radius      angular radius (deg) of the visible circle; points beyond it are skipped
 * measure     (text, font) -> width in px
 */
export function placeLabels({ projection, scale, center, radius, width, height, zoom, cities, countries, measure }) {
  const placed = [];
  const fits = (box) =>
    box[0] >= 2 && box[1] >= 2 && box[2] <= width - 2 && box[3] <= height - 2 &&
    placed.every((p) => box[2] < p.box[0] || box[0] > p.box[2] || box[3] < p.box[1] || box[1] > p.box[3]);
  const visible = (lonLat) => geoDistance([center.lon, center.lat], lonLat) * (180 / Math.PI) < radius;
  // `scale` is the target projection's: during a morph `projection` is a blend
  // whose own scale() is meaningless.
  const pxPerKm = (scale ?? projection.scale()) / 6371;

  // Countries: while the country covers a decent patch of screen.
  if (countries && zoom < 4) {
    for (const c of countries) {
      if (placed.length >= MAX_LABELS) break;
      if (c.areaKm2 * pxPerKm * pxPerKm < 9000 || !visible(c.point)) continue;
      const xy = projection(c.point);
      if (!xy || !Number.isFinite(xy[0])) continue;
      const text = c.name.toUpperCase();
      const w = measure(text, COUNTRY_FONT) + text.length * 0.6; // letter-spacing
      const box = [xy[0] - w / 2 - 2, xy[1] - 8, xy[0] + w / 2 + 2, xy[1] + 6];
      if (fits(box)) placed.push({ kind: 'country', text, x: xy[0], y: xy[1], box });
    }
  }

  // Cities in label order (population, capitals boosted), down to the zoom's threshold.
  const minPop = minPopulation(zoom);
  for (const c of cities) {
    if ((c.labelRank ?? c.pop) < minPop || placed.length >= MAX_LABELS) break;
    if (!visible([c.lon, c.lat])) continue;
    const xy = projection([c.lon, c.lat]);
    if (!xy || !Number.isFinite(xy[0]) || xy[0] < 0 || xy[0] > width || xy[1] < 0 || xy[1] > height) continue;
    const w = measure(c.name, CITY_FONT);
    const box = [xy[0] - 3, xy[1] - 8, xy[0] + 6 + w + 2, xy[1] + 7];
    if (fits(box)) placed.push({ kind: 'city', text: c.name, x: xy[0], y: xy[1], box });
  }
  return placed;
}

const widthCache = new Map();
function measurer(ctx) {
  return (text, font) => {
    const key = `${font}|${text}`;
    if (!widthCache.has(key)) {
      ctx.font = font;
      widthCache.set(key, ctx.measureText(text).width);
    }
    return widthCache.get(key);
  };
}

export function drawLabels(ctx, args) {
  const labels = placeLabels({ ...args, measure: measurer(ctx) });
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.textBaseline = 'middle';
  for (const l of labels) {
    if (l.kind === 'country') {
      ctx.font = COUNTRY_FONT;
      ctx.letterSpacing = '0.6px';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(247, 245, 238, 0.9)';
      ctx.lineWidth = 3;
      ctx.strokeText(l.text, l.x, l.y);
      ctx.fillStyle = '#7a8689';
      ctx.fillText(l.text, l.x, l.y);
    } else {
      ctx.letterSpacing = '0px';
      ctx.beginPath();
      ctx.arc(l.x, l.y, 2.2, 0, 2 * Math.PI);
      ctx.fillStyle = '#1f2a2d';
      ctx.fill();
      ctx.font = CITY_FONT;
      ctx.textAlign = 'left';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 3;
      ctx.strokeText(l.text, l.x + 6, l.y);
      ctx.fillStyle = '#1f2a2d';
      ctx.fillText(l.text, l.x + 6, l.y);
    }
  }
  ctx.restore();
}
