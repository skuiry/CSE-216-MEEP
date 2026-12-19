// Trial spherical projections from Snyder (1987), using the existing d3 libraries.
import { geoAzimuthalEquidistant, geoConicEquidistant, geoGnomonic, geoOrthographic, geoProjection, geoMercatorRaw } from 'd3-geo';
import { geoBonne, geoEckert4, geoEckert6, geoMiller, geoMollweide, geoPolyconic, geoSatellite, geoSinusoidal, geoVanDerGrinten } from 'd3-geo-projection';
import { SNYDER_ADDITIONS } from '../src/engine/snyder.js';
import { scaleFor, standardParallels } from '../src/engine/projections.js';
const rad = Math.PI / 180;
function equidistantCylindrical(lat) {
  const k = Math.cos(Math.min(85, Math.abs(lat))*rad);
  const raw = (x,y) => [k*x,y];
  raw.invert = (x,y) => [x/k,y];
  return geoProjection(raw);
}
function cassini() {
  const raw = (x,y) => [Math.asin(Math.cos(y)*Math.sin(x)), Math.atan2(Math.tan(y), Math.cos(x))];
  raw.invert = (x,y) => [Math.atan2(Math.tan(x),Math.cos(y)), Math.asin(Math.sin(y)*Math.cos(x))];
  return geoProjection(raw);
}
const meridian = (factory) => c => factory().rotate([-c.lon,0]);
const azimuth = (factory) => c => factory().rotate([-c.lon,-c.lat]);
const oblique = angle => c => geoProjection(geoMercatorRaw).rotate([-c.lon,-c.lat,angle]).angle(-angle).clipAngle(85);
export const TRIALS = [
 ['transverse-mercator', 'Transverse Mercator', 'conformal', 48, oblique(90), 80],
 ['oblique-mercator', 'Oblique Mercator (45° aspect)', 'conformal', 66, oblique(45), 80],
 ['miller', 'Miller cylindrical', 'compromise', 86, meridian(geoMiller)],
 ['equidistant-cylindrical', 'Equidistant cylindrical', 'compromise', 90, c=>equidistantCylindrical(c.lat).rotate([-c.lon,0])],
 ['cassini', 'Cassini', 'compromise', 92, meridian(cassini), 55],
 ['equidistant-conic', 'Equidistant conic', 'compromise', 111, c=>geoConicEquidistant().parallels(standardParallels(c.lat)).rotate([-c.lon,0])],
 ['polyconic', 'Polyconic', 'compromise', 124, meridian(geoPolyconic)],
 ['bonne', 'Bonne', 'equal-area', 138, c=>geoBonne().parallel(Math.max(15,Math.min(75,Math.abs(c.lat)))*(c.lat<0?-1:1)).rotate([-c.lon,0])],
 ['orthographic', 'Orthographic', 'compromise', 145, azimuth(geoOrthographic), 80],
 ['gnomonic', 'Gnomonic', 'compromise', 164, c=>geoGnomonic().rotate([-c.lon,-c.lat]).clipAngle(80), 75],
 ['vertical-perspective', 'Vertical perspective', 'compromise', 169, c=>geoSatellite().distance(6.6).rotate([-c.lon,-c.lat]), 70],
 ['azimuthal-equidistant', 'Azimuthal equidistant', 'compromise', 191, azimuth(geoAzimuthalEquidistant), 170],
 ['van-der-grinten', 'Van der Grinten', 'compromise', 239, meridian(geoVanDerGrinten)],
 ['sinusoidal', 'Sinusoidal', 'equal-area', 243, meridian(geoSinusoidal)],
 ['mollweide', 'Mollweide', 'equal-area', 249, meridian(geoMollweide)],
 ['eckert-iv', 'Eckert IV', 'equal-area', 253, meridian(geoEckert4)],
 ['eckert-vi', 'Eckert VI', 'equal-area', 253, meridian(geoEckert6)],
].map(([id,name,property,page,factory,maxRadius])=>({id,name,property,page,factory,maxRadius,...SNYDER_ADDITIONS.find(t=>t.id===id)}));
export function eligible(trial, state, width, height) {
  // Restrict projections with a limited domain to views whose neutral corners
  // lie inside that domain. Cassini also needs a longitude restriction.
  const r = Math.hypot(width/2,height/2)/scaleFor(state.zoom,width)/rad;
  if(trial.maxRadius && r > trial.maxRadius) return false;
  if(trial.id==='cassini' && Math.abs(state.lat)+r>=80) return false;
  return true;
}
export function trialProjection(trial, s, w,h) {
  const p = trial.factory(s).scale(scaleFor(s.zoom,w)).translate([0,0]);
  const [x,y] = p([s.lon,s.lat]);
  return p.translate([w/2-x,h/2-y]).clipExtent([[-4,-4],[w+4,h+4]]);
}
