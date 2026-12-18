// Place lookup: the fixed continent list, and "lat, lon" parsing.

export const PLACES = {
  'North America': [47.4, -92.7, 0.33],
  'South America': [-21.9, -58.2, 0.38],
  'Africa':        [1.3, 17.1, 0.36],
  'Europe':        [53.2, 17.0, 0.73],
  'Asia':          [41.0, 82.0, 0.26],
  'Oceania':       [-27.1, 146.8, 0.63],
  'Antarctica':    [-89, -89, 0.56],
};

export const CITY_NAMES = Object.keys(PLACES).sort();

const SIGNED = /^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/;
const HEMI = /^\s*(\d+(?:\.\d+)?)\s*°?\s*([nsew])\s*[,\s]?\s*(\d+(?:\.\d+)?)\s*°?\s*([nsew])\s*$/i;

export function parseCoords(text) {
  let lat, lon, m;
  if ((m = text.match(SIGNED))){ // Signed version of lon/lat
    lat = Number(m[1]);
    lon = Number(m[2]);
  } else if ((m = text.match(HEMI))) {
    for (const [num, h] of [[m[1], m[2]], [m[3], m[4]]]) {
      const v = Number(num);
      const H = h.toUpperCase();
      if (H === 'N' || H === 'S') {
        if (lat !== undefined) return null; //two latitudes
        lat = H === 'S' ? -v : v;
      } else {
        if (lon !== undefined) return null;
        lon = H === 'W' ? -v : v;
      }
    }
  } else{
    return null;
  }
  if ( Math.abs(lat) > 90 || Math.abs(lon) > 180 ) return null;
  return { lat, lon };
}

/**
 * Resolve free text to a place: "lat, lon", an exact continent name, a prefix,
 * or a substring (in that order). Returns { lat, lon, label } or null.
 */
export function resolvePlace(text) {
  const query = text.trim().toLowerCase();
  if (!query) return null;

  const m = parseCoords(query);
  if (m) return { lat: m.lat, lon: m.lon, label: `${m.lat}, ${m.lon}` };

  const names = CITY_NAMES.map((n) => [n.toLowerCase(), n]);
  const hit =
    names.find(([k]) => k === query) ??
    names.find(([k]) => k.startsWith(query)) ??
    names.find(([k]) => k.includes(query));
  if (!hit) return null;
  const [lat, lon, zoom] = PLACES[hit[1]];
  return { lat, lon, zoom, label: hit[1] };
}
