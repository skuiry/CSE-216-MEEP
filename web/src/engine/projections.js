// Turns a projection family plus the live map centre into a configured d3
// projection, framed for the viewport. Mirrors make_projection() in the Python
// prototype, using the d3 equivalent of each cartopy CRS.

import {
  geoAzimuthalEqualArea,
  geoConicConformal,
  geoClipCircle,
  geoConicEqualArea,
  geoDistance,
  geoEqualEarth,
  geoMercator,
  geoProjection,
  geoRotation,
  geoStereographicRaw,
} from 'd3-geo';
import { geoCylindricalEqualArea, geoRobinson } from 'd3-geo-projection';
import { BASE } from './bands.js';
import { ADDITIONAL_PROJECTIONS, snyderSpec } from './snyder.js';

// d3's stereographic is drawn at half scale at its centre: its formula leaves
// out the usual factor 2, unlike every other d3 projection (all are true scale
// at their centre or standard lines). Restore it, so a given zoom shows the
// same ground in every projection and distortion is measured against the
// right reference.
const stereographicRaw = (x, y) => {
  const [px, py] = geoStereographicRaw(x, y);
  return [2 * px, 2 * py];
};
stereographicRaw.invert = (x, y) => geoStereographicRaw.invert(x / 2, y / 2);
const geoStereographic = () => geoProjection(stereographicRaw);

const EARTH_RADIUS_M = 6371000;
// At zoom 1 the viewport is 2 * 3500 km wide (same as the Python `half = 3.5e6 / zoom`).
const HALF_WIDTH_M = 3.5e6;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Static facts about a family: a stable id (changes only when the visible
 * projection type changes) and a human-readable name.
 */
export function describe(family) {
  if (family.snyder) {
    const spec = snyderSpec(family.snyder);
    return { id: `snyder/${spec.id}`, name: `${spec.name} (${spec.property})`, property: spec.property };
  }
  const { priority, region, level, south } = family;
  const shape = priority === 'shape';
  let name;
  let id;
  if (level === 'world') {
    name = shape ? 'Robinson (compromise)' : 'Equal Earth (equal-area)';
    id = `${priority}/world`;
  } else if (level === 'overview') {
    // Hemisphere scale: a plane touching the globe at the map centre.
    name = shape ? 'Stereographic (conformal)' : 'Lambert azimuthal (equal-area)';
    id = `${priority}/overview`;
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
  const property = name.match(/\(([^)]+)\)/)[1]; // 'conformal' | 'equal-area' | 'equidistant' | 'compromise'
  return { id, name, property };
}

/**
 * Every projection MEEP can choose, with a representative family, so Learn
 * mode can lock any of them. For polar entries, `south` follows the centre.
 */
export const ORIGINAL_CATALOG = [
  ['shape', 'mid', 'world'],
  ['area', 'mid', 'world'],
  ['shape', 'mid', 'overview'],
  ['area', 'mid', 'overview'],
  ['shape', 'tropic', 'regional'],
  ['area', 'tropic', 'regional'],
  ['shape', 'mid', 'regional'],
  ['area', 'mid', 'regional'],
  ['shape', 'polar', 'regional'],
  ['area', 'polar', 'regional'],
].map(([priority, region, level]) => {
  const family = { priority, region, level, south: false };
  const { id, name } = describe(family);
  return { key: id.replace(/\/[NS]$/, ''), name, family };
});

// Extra families have stable keys independent of latitude, like the original non-polar entries.
export const CATALOG = [...ORIGINAL_CATALOG, ...ADDITIONAL_PROJECTIONS.map(spec => {
  const family = { snyder: spec.id, priority: spec.priority, region: 'mid', level: 'regional', south: false };
  const { id, name } = describe(family);
  return { key: id, name, family };
})];

/** Family for a CATALOG key, oriented for the current centre latitude. */
export function catalogFamily(key, lat) {
  const entry = CATALOG.find((e) => e.key === key);
  return entry ? { ...entry.family, south: lat < 0 } : null;
}

/** Standard parallels of the mid-latitude conics: the centre latitude +/- 8 deg. */
export function standardParallels(lat) {
  const sign = lat < 0 ? -1 : 1;
  const c = clamp(Math.abs(lat), BASE.lat.mid, BASE.lat.polar) * sign;
  return [c - 8, c + 8];
}

/** An unscaled d3 projection for `family`, oriented around `center`. */
function baseProjection(family, { lat, lon }) {
  if (family.snyder) return snyderSpec(family.snyder).factory({ lat, lon });
  const { priority, region, level, south } = family;
  const shape = priority === 'shape';
  // Rotating by -lon puts the centre meridian in the middle; no 15-degree steps needed.
  const meridian = [-lon, 0];
  const onCentre = [-lon, -lat];

  if (level === 'world') return (shape ? geoRobinson() : geoEqualEarth()).rotate(meridian);
  if (level === 'overview') {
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
    return (shape ? geoConicConformal() : geoConicEqualArea()).parallels(standardParallels(lat)).rotate(meridian);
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
  return projection.translate([width / 2 - p[0], height / 2 - p[1]]).clipExtent(viewportExtent(width, height));
}

const viewportExtent = (width, height, margin = 4) => [[-margin, -margin], [width + margin, height + margin]];

// Far-side points of azimuthal projections (and Mercator's poles) project to
// infinity; clamp them so the blend stays finite. clipExtent trims them anyway.
const LIMIT = 1e6;
const finite = (v) => (Number.isFinite(v) ? clamp(v, -LIMIT, LIMIT) : v > 0 ? LIMIT : -LIMIT);

/**
 * A projection part-way between two framed projections `from` and `to`
 * (t = 0 -> from, 1 -> to), used to morph between projections.
 *
 * Each point is placed by both projections and the screen positions are
 * blended. Because both put the map centre at the middle of the viewport, the
 * centre stays fixed for the whole morph. Wrapping it in geoProjection gives the
 * blend d3's antimeridian cutting, adaptive resampling and viewport clipping,
 * so lines and fills stay intact while it animates.
 */
export function blendProjections(from, to, t, center, width, height) {
  const deg = 180 / Math.PI;
  const rotation = geoRotation([-center.lon, -center.lat]);
  const raw = (lambda, phi) => {
    // geoProjection hands us coordinates rotated to the view centre; undo that.
    const point = rotation.invert([lambda * deg, phi * deg]);
    const a = from(point);
    const b = to(point);
    const x = finite(a[0] + (b[0] - a[0]) * t);
    const y = finite(a[1] + (b[1] - a[1]) * t);
    return [x, -y]; // d3 flips y after the raw projection; pre-flip so pixels come out right
  };
  // d3 places the projection's origin (here: the view centre) at `translate`.
  const origin = raw(0, 0);
  return geoProjection(raw)
    .rotate([-center.lon, -center.lat])
    // Only project the part of the globe that can be on screen. The far side
    // (e.g. the opposite pole, which a conic sends to infinity) would otherwise
    // become a giant ring around the viewport and flood the fills.
    .clipAngle(visibleRadius([from, to], center, width, height))
    .scale(1)
    .translate([origin[0], -origin[1]])
    .clipExtent(viewportExtent(width, height));
}

/**
 * Wrap a framed projection so geometry is first clipped, on the globe, to a
 * circle around the view centre that just contains the viewport. Off-screen
 * geometry is then never projected. That matters for projections that send
 * far-away points to infinity: without it, a Lambert conformal conic spends
 * most of each frame resampling the opposite pole's huge, invisible edges
 * (90 ms/frame at 60°N, vs ~9 ms clipped).
 *
 * Returns an object geoPath can draw with ({ stream }). Falls back to the
 * projection itself when the view covers most of the globe or the projection
 * has no inverse (e.g. a morph blend, which clips itself).
 */
export function clipToView(projection, center, width, height) {
  if (!projection.invert) return projection;
  // A margin proportional to the view: a fixed 10° would pull a lot of
  // off-screen geometry into close-up views, which are only a few degrees wide.
  const radius = visibleRadius([projection], center, width, height, { margin: 0, min: 0 }) * 1.15 + 1;
  if (radius >= 120) return projection;

  const rotate = geoRotation([-center.lon, -center.lat]);
  const clip = geoClipCircle((radius * Math.PI) / 180);
  const toDeg = 180 / Math.PI;
  const toRad = Math.PI / 180;
  return {
    stream(output) {
      const project = projection.stream(output);
      // clip -> rotate back to geographic degrees -> the projection's own pipeline
      const unrotate = {
        point(x, y) {
          const p = rotate.invert([x * toDeg, y * toDeg]);
          project.point(p[0], p[1]);
        },
        lineStart: () => project.lineStart(),
        lineEnd: () => project.lineEnd(),
        polygonStart: () => project.polygonStart(),
        polygonEnd: () => project.polygonEnd(),
        sphere: () => project.sphere(),
      };
      const clipped = clip(unrotate);
      // geographic degrees -> rotated to the view centre, in radians -> clip
      return {
        point(x, y) {
          const p = rotate([x, y]);
          clipped.point(p[0] * toRad, p[1] * toRad);
        },
        lineStart: () => clipped.lineStart(),
        lineEnd: () => clipped.lineEnd(),
        polygonStart: () => clipped.polygonStart(),
        polygonEnd: () => clipped.polygonEnd(),
        sphere: () => clipped.sphere(),
      };
    },
  };
}

/**
 * Angular radius (deg) of a circle around the centre that contains every
 * viewport corner in each projection, plus a margin. Clipping uses a generous
 * margin; picking map tiles uses a tight one.
 */
export function visibleRadius(projections, center, width, height, { margin = 10, min = 30 } = {}) {
  const c = [center.lon, center.lat];
  let max = 0;
  for (const p of projections) {
    if (p.meepRadiusBound) {
      max = Math.max(max, p.meepRadiusBound(width,height));
      continue;
    }
    // Corners plus edge midpoints: in curved projections an edge can bulge
    // farther from the centre than its corners.
    for (const pt of [[0, 0], [width, 0], [0, height], [width, height], [width / 2, 0], [width / 2, height], [0, height / 2], [width, height / 2]]) {
      const g = p.invert?.(pt);
      const valid = g && Number.isFinite(g[0]) && Number.isFinite(g[1]);
      max = Math.max(max, valid ? (geoDistance(c, g) * 180) / Math.PI : 100);
    }
  }
  return clamp(max + margin, min, 170);
}
