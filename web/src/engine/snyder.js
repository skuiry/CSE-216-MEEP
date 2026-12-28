// Spherical formulas from Snyder, Map Projections—A Working Manual (1987).
// Additional spherical projections used by the measured catalog.
import { geoProjection, geoMercatorRaw } from 'd3-geo';
import { geoBonneRaw, geoEckert4 } from 'd3-geo-projection';
import { BALANCED_ADDITIONS } from './balanced.js';

// d3's Bonne inverse assumes a positive standard parallel. Reflect its
// spherical formulas for the southern hemisphere rather than passing a
// negative parallel to that inverse (which would break drag and heatmaps).
function adaptiveBonne(c) {
  const sign = c.lat < 0 ? -1 : 1;
  const raw = geoBonneRaw(Math.max(15, Math.min(75, Math.abs(c.lat))) * Math.PI / 180);
  const reflected = (lon, lat) => {
    const [x, y] = raw(lon, sign * lat);
    return [x, sign * y];
  };
  reflected.invert = (x, y) => {
    const [lon, lat] = raw.invert(x, sign * y);
    return [lon, sign * lat];
  };
  return geoProjection(reflected).rotate([-c.lon, 0]);
}

export const SNYDER_ADDITIONS = [
  {
    id: 'transverse-mercator', name: 'Transverse Mercator', property: 'conformal', page: 48,
    priority: 'shape', maxRadius: 80,
    // Rotate the Mercator equator onto the central meridian; undo the planar
    // rotation to keep north up at the view centre. The clip excludes its far side.
    factory: c => geoProjection(geoMercatorRaw).rotate([-c.lon, -c.lat, 90]).angle(-90).clipAngle(85),
    form: 'a conformal cylinder touching the central meridian',
    good: 'North–south extended views around the central meridian.',
    watch: 'Sizes grow away from the central meridian. Automatic selection excludes views whose reference corners extend beyond 80° from the centre.',
    view: { lat: -10, lon: 179, zoom: .8 },
  },
  {
    id: 'bonne', name: 'Bonne', property: 'equal-area', page: 138,
    priority: 'area',
    // Standard parallel follows the centre, avoiding the degenerate equatorial case.
    factory: adaptiveBonne,
    form: 'an equal-area pseudoconic projection',
    good: 'Regional and broad views where preserving area and reducing angular distortion are both important.',
    watch: 'Shapes deform away from the standard parallel and central meridian. The standard parallel follows the view centre.',
    view: { lat: 35, lon: 179, zoom: .4 },
  },
  {
    id: 'eckert-iv', name: 'Eckert IV', property: 'equal-area', page: 253,
    priority: 'area',
    factory: c => geoEckert4().rotate([-c.lon, 0]),
    form: 'an equal-area pseudocylindrical world map',
    good: 'Broad, low-latitude world views that benefit from true relative areas.',
    watch: 'Angles and shapes deform toward the edges and poles.',
    view: { lat: 0, lon: 179, zoom: .32 },
  },
];

export const ADDITIONAL_PROJECTIONS = [...SNYDER_ADDITIONS, ...BALANCED_ADDITIONS];
export const snyderSpec = id => ADDITIONAL_PROJECTIONS.find(p => p.id === id);

export function snyderEligible(spec, zoomScale, width, height) {
  return !spec.maxRadius || Math.hypot(width / 2, height / 2) / zoomScale <= spec.maxRadius * Math.PI / 180;
}
