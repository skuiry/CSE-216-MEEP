// Place lookup: the fixed city list from the Python prototype, "lat, lon"
// parsing, and nearest-city labelling. A full gazetteer comes in a later step.

export const PLACES = {
  Reykjavik: [64.1, -21.9], Anchorage: [61.2, -149.9], Murmansk: [69.0, 33.1],
  Svalbard: [78.2, 15.6], Greenland: [72.0, -40.0], 'North Pole': [89.0, 0.0],
  Antarctica: [-82.0, 0.0], Ushuaia: [-54.8, -68.3], 'McMurdo Station': [-77.8, 166.7],
  London: [51.5, -0.1], Paris: [48.9, 2.35], Moscow: [55.75, 37.6],
  Rome: [41.9, 12.5], 'New York': [40.7, -74.0], 'San Diego': [32.7, -117.2],
  Chicago: [41.9, -87.6], 'Mexico City': [19.4, -99.1], Beijing: [39.9, 116.4],
  Tokyo: [35.7, 139.7], Delhi: [28.6, 77.2], Sydney: [-33.9, 151.2],
  'Cape Town': [-33.9, 18.4], 'Buenos Aires': [-34.6, -58.4], Auckland: [-36.85, 174.8],
  Singapore: [1.35, 103.8], Nairobi: [-1.3, 36.8], Quito: [-0.2, -78.5],
  Lagos: [6.5, 3.4], Jakarta: [-6.2, 106.8], Manaus: [-3.1, -60.0],
  Honolulu: [21.3, -157.9], Cairo: [30.0, 31.2],
};

export const CITY_NAMES = Object.keys(PLACES).sort();

const COORDS = /^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/;

/**
 * Resolve free text to a place: "lat, lon", an exact city name, a prefix,
 * or a substring (in that order). Returns { lat, lon, label } or null.
 */
export function resolvePlace(text) {
  const query = text.trim().toLowerCase();
  if (!query) return null;

  const m = query.match(COORDS);
  if (m) {
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { lat, lon, label: `${lat}, ${lon}` };
  }

  const names = CITY_NAMES.map((n) => [n.toLowerCase(), n]);
  const hit =
    names.find(([k]) => k === query) ??
    names.find(([k]) => k.startsWith(query)) ??
    names.find(([k]) => k.includes(query));
  if (!hit) return null;
  const [lat, lon] = PLACES[hit[1]];
  return { lat, lon, label: hit[1] };
}

/** Listed city closest to (lat, lon) by great-circle distance, in km. */
export function closestCity(lat, lon) {
  const rad = Math.PI / 180;
  const phi1 = lat * rad;
  let best = { name: null, km: Infinity };
  for (const [name, [cLat, cLon]] of Object.entries(PLACES)) {
    const phi2 = cLat * rad;
    const dLat = phi2 - phi1;
    const dLon = ((((cLon - lon + 180) % 360) + 360) % 360 - 180) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLon / 2) ** 2;
    const km = 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
    if (km < best.km) best = { name, km };
  }
  return best;
}
