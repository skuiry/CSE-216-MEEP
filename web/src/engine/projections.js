// Turns a projection family plus the live map centre into a configured d3
// projection, framed for the viewport. Mirrors make_projection() in the Python
// prototype, using the d3 equivalent of each cartopy CRS.

import {
  geoAzimuthalEqualArea,
  geoConicConformal,
  geoConicEqualArea,
  geoEqualEarth,
  geoMercator,
  geoStereographic,
  geoTransverseMercator,
} from 'd3-geo';
import { geoCylindricalEqualArea, geoMiller, geoMollweide, geoRobinson } from 'd3-geo-projection';

const EARTH_RADIUS_M = 6371000;
// At zoom 1 the viewport is 2 * 3500 km wide (same as the Python `half = 3.5e6 / zoom`).
const HALF_WIDTH_M = 3.5e6;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Static facts about a family: a stable id (changes only when the visible
 * projection type changes) and a human-readable name.
 */
export function describe(family) {
  const { priority, region, level, south } = family;
  const shape = priority === 'shape';
  let name;
  let id;
  if (level === 'world') {
    name = shape ? 'Robinson (compromise)' : 'Equal Earth (equal-area)';
    id = `${priority}/world`;
  } else if (level === 'overview') {
    name = shape ? 'Miller cylindrical (compromise)' : 'Mollweide (equal-area)';
    id = `${priority}/overview`;
  } else if (level === 'local') {
    if (shape) name = region === 'tropic' ? 'Transverse Mercator (conformal)' : 'Stereographic (conformal)';
    else name = 'Local Lambert azimuthal (equal-area)';
    id = `${priority}/local/${shape && region === 'tropic' ? 'tm' : 'azimuthal'}`;
  } else if (region === 'polar') {
    name = shape ? 'Polar stereographic (conformal)' : 'Polar Lambert azimuthal (equal-area)';
    id = `${priority}/polar/${south ? 'S' : 'N'}`;
  } else if (region === 'mid') {
    name = shape ? 'Lambert conformal conic (conformal)' : 'Albers conic (equal-area)';
    id = `${priority}/mid`;
  } else {
    name = shape ? 'Mercator (conformal)' : 'Lambert cylindrical (equal-area)';
    id = `${priority}/tropic`;
  }
  return { id, name };
}

/** An unscaled d3 projection for `family`, oriented around `center`. */
function baseProjection(family, { lat, lon }) {
  const { priority, region, level, south } = family;
  const shape = priority === 'shape';
  // Rotating by -lon puts the centre meridian in the middle; no 15-degree steps needed.
  const meridian = [-lon, 0];
  const onCentre = [-lon, -lat];

  if (level === 'world') return (shape ? geoRobinson() : geoEqualEarth()).rotate(meridian);
  if (level === 'overview') return (shape ? geoMiller() : geoMollweide()).rotate(meridian);

  if (level === 'local') {
    if (shape && region === 'tropic') return geoTransverseMercator().rotate(onCentre);
    if (shape) return geoStereographic().rotate(onCentre).clipAngle(150);
    return geoAzimuthalEqualArea().rotate(onCentre).clipAngle(179.9);
  }

  if (region === 'polar') {
    const onPole = [-lon, south ? 90 : -90];
    if (shape) return geoStereographic().rotate(onPole).clipAngle(150);
    return geoAzimuthalEqualArea().rotate(onPole).clipAngle(179.9);
  }

  if (region === 'mid') {
    // Standard parallels follow the live centre (+/- 8 deg), so the conic stays
    // tuned to the latitude in view. Clamped to the mid band so the cone never
    // degenerates (parallels symmetric about the equator).
    const sign = lat < 0 ? -1 : 1;
    const c = clamp(Math.abs(lat), 25, 62) * sign;
    const parallels = [c - 8, c + 8];
    return (shape ? geoConicConformal() : geoConicEqualArea()).parallels(parallels).rotate(meridian);
  }

  return (shape ? geoMercator() : geoCylindricalEqualArea().parallel(0)).rotate(meridian);
}

/** Pixels per Earth radius for a viewport `width` px wide at `zoom`. */
export function scaleFor(zoom, width) {
  return (EARTH_RADIUS_M * zoom * (width / 2)) / HALF_WIDTH_M;
}

/**
 * Build the projection for `family`, centred on `center` and framed for a
 * `width` x `height` viewport at `zoom`. The centre always lands at the middle
 * of the viewport.
 */
export function buildProjection(family, center, zoom, width, height) {
  const projection = baseProjection(family, center).scale(scaleFor(zoom, width)).translate([0, 0]);
  const p = projection([center.lon, center.lat]) ?? [0, 0];
  const margin = 4;
  return projection
    .translate([width / 2 - p[0], height / 2 - p[1]])
    .clipExtent([[-margin, -margin], [width + margin, height + margin]]);
}
