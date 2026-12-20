// Additional candidates to balance the four distortion-property classes.
// Each uses the same nominal spherical scale as the original catalog.
import { geoAzimuthalEquidistant, geoConicEquidistant, geoMercatorRaw, geoProjection, geoRotation } from 'd3-geo';
import { geoMiller, geoVanDerGrinten, geoWinkel3, geoNaturalEarth2, geoKavrayskiy7, geoTwoPointEquidistant } from 'd3-geo-projection';
const rad = Math.PI / 180;
const clamp = (v, l, h) => Math.max(l, Math.min(h,v));
const meridian = factory => c => factory().rotate([-c.lon,0]);
const azimuth = factory => c => factory().rotate([-c.lon,-c.lat]);

function equidistantCylindrical(c) {
  const k = Math.cos(clamp(Math.abs(c.lat), 0, 85) * rad);
  const raw = (lon,lat) => [k*lon,lat];
  raw.invert = (x,y) => [x/k,y];
  const projection = geoProjection(raw).rotate([-c.lon,0]);
  // A corner outside the projected world can invert across a pole or seam.
  // Bound the visible distance via a path along the centre parallel and then
  // a meridian, avoiding an underestimated radius from wrapped inverses.
  projection.meepRadiusBound = (width,height) => {
    const dx = Math.min(Math.PI, (width/2 + 4)/(projection.scale()*k));
    const dy = Math.min(Math.PI, (height/2 + 4)/projection.scale());
    return Math.min(180, (dx*Math.cos(c.lat*rad)+dy)/rad);
  };
  return projection;
}
function equidistantConic(c) {
  const sign = c.lat < 0 ? -1 : 1;
  const lat = clamp(Math.abs(c.lat), 15, 75);
  return geoConicEquidistant().parallels([sign*(lat-8),sign*(lat+8)]).rotate([-c.lon,0]);
}
function cassini(c) {
  const raw = (lon,lat) => [Math.asin(clamp(Math.cos(lat)*Math.sin(lon),-1,1)), Math.atan2(Math.tan(lat),Math.cos(lon))];
  raw.invert = (x,y) => [Math.atan2(Math.tan(x),Math.cos(y)),Math.asin(clamp(Math.sin(y)*Math.cos(x),-1,1))];
  // Centre on the central meridian with a north-up transverse orientation.
  return geoProjection(raw).rotate([-c.lon,-c.lat]).clipAngle(85);
}
function twoPoint(c) {
  // Two foci 20° east and west of the view centre on its east-west great circle.
  const rotation = geoRotation([-c.lon,-c.lat]);
  const a = rotation.invert([-20,0]), b = rotation.invert([20,0]);
  return geoTwoPointEquidistant(a,b).clipAngle(150);
}
const world = {lat:0,lon:10,zoom:.25};
const regional = {lat:35,lon:10,zoom:1.5};
export const BALANCED_ADDITIONS = [
  {id:'oblique-mercator',name:'Oblique Mercator',property:'conformal',priority:'shape',page:66,maxRadius:80,
    factory:c=>geoProjection(geoMercatorRaw).rotate([-c.lon,-c.lat,45]).angle(-45).clipAngle(85),
    form:'a conformal oblique cylinder',good:'Regions extended diagonally across the globe.',watch:'Area distortion increases away from its oblique great circle. This implementation uses a 45° aspect.',view:regional},
  {id:'equidistant-cylindrical',name:'Equidistant Cylindrical',property:'equidistant',priority:'shape',page:90,
    factory:equidistantCylindrical,form:'an equidistant cylinder',good:'True distances along meridians and the standard parallels, which follow the view latitude.',watch:'Other distances, shapes and areas are not necessarily true.',view:regional},
  {id:'cassini',name:'Cassini',property:'equidistant',priority:'shape',page:92,maxRadius:80,
    factory:cassini,form:'a transverse equidistant cylinder',good:'True distances along the central meridian and perpendicular geodesic offsets from it.',watch:'Distortion grows east and west of the central meridian; limited to regional views for automatic selection.',view:regional},
  {id:'equidistant-conic',name:'Equidistant Conic',property:'equidistant',priority:'shape',page:111,
    factory:equidistantConic,form:'an equidistant cone',good:'True distances along meridians and the two standard parallels.',watch:'Other distances, shapes and areas are distorted; parallels adapt to latitude.',view:regional},
  {id:'azimuthal-equidistant',name:'Azimuthal Equidistant',property:'equidistant',priority:'shape',page:191,maxRadius:170,
    factory:azimuth(geoAzimuthalEquidistant),form:'a plane preserving radial distances',good:'True distances and directions from the map centre.',watch:'Other distances and shapes distort away from the centre.',view:{lat:25,lon:20,zoom:.45}},
  {id:'two-point-equidistant',name:'Two-Point Equidistant',property:'equidistant',priority:'shape',page:192,maxRadius:140,
    factory:twoPoint,form:'a map preserving distances from two foci',good:'True distances from either of two control points.',watch:'Control points follow the centre, 20° to either side on its east-west great circle; other distances and shapes can distort.',view:regional},
  {id:'miller',name:'Miller Cylindrical',property:'compromise',priority:'shape',page:86,
    factory:meridian(geoMiller),form:'a modified cylindrical world map',good:'A rectangular world view with less polar exaggeration than Mercator.',watch:'Neither areas nor angles are preserved.',view:world},
  {id:'van-der-grinten',name:'Van der Grinten',property:'compromise',priority:'shape',page:239,
    factory:meridian(geoVanDerGrinten),form:'a circular compromise world map',good:'A circular world outline.',watch:'High-latitude areas can still be heavily enlarged.',view:world},
  {id:'winkel-tripel',name:'Winkel Tripel',property:'compromise',priority:'shape',
    factory:meridian(geoWinkel3),form:'a compromise world map',good:'General-purpose world maps balancing several distortions.',watch:'Neither areas, angles nor distances are exactly preserved.',view:world},
  {id:'natural-earth-ii',name:'Natural Earth II',property:'compromise',priority:'shape',
    factory:meridian(geoNaturalEarth2),form:'a pseudocylindrical compromise world map',good:'General-purpose world maps with rounded outlines.',watch:'Neither area nor local angles are preserved.',view:world},
  {id:'kavrayskiy-vii',name:'Kavrayskiy VII',property:'compromise',priority:'shape',
    factory:meridian(geoKavrayskiy7),form:'a pseudocylindrical compromise world map',good:'General-purpose world maps with gently curved meridians.',watch:'Areas, angles and most distances distort.',view:world},
];
