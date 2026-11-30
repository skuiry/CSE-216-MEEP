// Offline place index: ~34,000 cities (GeoNames, population >= 15,000; built
// by scripts/build-cities.js), the countries from Natural Earth, and the
// prototype's preset places (North Pole, McMurdo Station, ...).
// Powers search-as-you-type, "Near: ..." and city labels.

import { PLACES } from './search.js';

/** Lowercase, strip accents and unify apostrophes: "São Paulo" -> "sao paulo". */
export const fold = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’‘`]/g, "'")
    .toLowerCase()
    .trim();

const words = (s) => s.split(/[\s\-'/().]+/).filter(Boolean);

// A few common short names Natural Earth does not use.
const COUNTRY_ALIASES = {
  'United States of America': ['usa', 'us', 'united states', 'america'],
  'United Kingdom': ['uk', 'britain', 'great britain'],
  'United Arab Emirates': ['uae'],
  "Côte d'Ivoire": ['ivory coast'],
  Czechia: ['czech republic'],
  'Dem. Rep. Congo': ['drc', 'democratic republic of the congo', 'congo-kinshasa'],
  Congo: ['republic of the congo', 'congo-brazzaville'],
  'Bosnia and Herz.': ['bosnia and herzegovina', 'bosnia'],
  'Central African Rep.': ['central african republic'],
  'Dominican Rep.': ['dominican republic'],
  'S. Sudan': ['south sudan'],
  'Eq. Guinea': ['equatorial guinea'],
  'W. Sahara': ['western sahara'],
  'Solomon Is.': ['solomon islands'],
  'Falkland Is.': ['falkland islands'],
  'Fr. S. Antarctic Lands': ['french southern territories'],
  eSwatini: ['swaziland', 'eswatini'],
  'N. Cyprus': ['northern cyprus'],
};

const KIND_ORDER = { country: 0, place: 1, city: 2 };
const CAPITAL_BOOST = 4;
const MAX_RESULTS = 8;
const COORDS = /^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/;

const fmtCoord = (lat, lon) =>
  `${Math.abs(lat).toFixed(2)}°${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(2)}°${lon < 0 ? 'W' : 'E'}`;

/**
 * @param data       parsed public/data/cities.json
 * @param countries  Natural Earth countries FeatureCollection (names + shapes), optional
 */
export function createGazetteer(data, countries = null) {
  const entries = [];

  for (const [name, ascii, cc, a1, lat, lon, pop, capital = 0] of data.cities) {
    const region = a1 >= 0 ? data.admin1[a1] : null;
    const country = data.countries[cc] ?? cc;
    const keys = [fold(name)];
    if (ascii) keys.push(fold(ascii));
    entries.push({
      kind: 'city',
      name,
      detail: [region?.[0], country].filter(Boolean).join(', '),
      country,
      lat,
      lon,
      pop,
      capital: capital === 1,
      keys,
      qualifiers: [region?.[0], region?.[1], country, cc].filter(Boolean).map(fold),
    });
  }
  const cityCount = entries.length;

  if (countries) {
    for (const f of countries.features) {
      const name = f.properties?.name;
      if (!name) continue;
      entries.push({ kind: 'country', name, detail: 'Country', feature: f, pop: Infinity, keys: [fold(name), ...(COUNTRY_ALIASES[name] ?? [])] });
    }
  }

  const taken = new Set(entries.map((e) => e.keys[0]));
  for (const [name, [lat, lon]] of Object.entries(PLACES)) {
    if (!taken.has(fold(name))) entries.push({ kind: 'place', name, detail: 'Place', lat, lon, pop: 1e7, keys: [fold(name)] });
  }

  for (const e of entries) e.words = e.keys.flatMap(words);

  // 1° grid for nearest-place lookups (cities and preset places).
  const grid = new Map();
  const cellKey = (lat, lon) => `${Math.floor(lat)},${((Math.floor(lon) % 360) + 360) % 360}`;
  for (const e of entries) {
    if (e.kind === 'country') continue;
    const k = cellKey(e.lat, e.lon);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(e);
  }

  /** 0 exact, 1 prefix, 2 a word starts with it, 3 contains it, -1 no match. */
  function rank(e, q) {
    if (e.keys.includes(q)) return 0;
    if (e.keys.some((k) => k.startsWith(q))) return 1;
    if (e.words.some((w) => w.startsWith(q))) return 2;
    if (q.length >= 3 && e.keys.some((k) => k.includes(q))) return 3;
    return -1;
  }

  return {
    size: entries.length,
    cityCount,

    /**
     * Cities in label order: by population, with national capitals counted
     * as 4x (so Paris, 2.1M within city limits, is labelled as early as an 8M
     * city). Each has labelRank = that boosted population.
     */
    cities: entries
      .slice(0, cityCount)
      .map((e) => Object.assign(e, { labelRank: e.pop * (e.capital ? CAPITAL_BOOST : 1) }))
      .sort((a, b) => b.labelRank - a.labelRank),

    /**
     * Suggestions for free text, best first. Accepts "name", "name, region or
     * country" (e.g. "Springfield, IL") and "lat, lon".
     */
    search(text, limit = MAX_RESULTS) {
      const m = text.match(COORDS);
      if (m && Math.abs(Number(m[1])) <= 90 && Math.abs(Number(m[2])) <= 180) {
        const lat = Number(m[1]);
        const lon = Number(m[2]);
        return [{ kind: 'coords', name: fmtCoord(lat, lon), detail: 'Coordinates', lat, lon }];
      }
      const [head, ...rest] = text.split(',');
      const q = fold(head);
      const qual = fold(rest.join(','));
      if (!q) return [];
      const hits = [];
      for (const e of entries) {
        const r = rank(e, q);
        if (r < 0) continue;
        if (qual && !(e.qualifiers ?? []).some((k) => k.startsWith(qual))) continue;
        hits.push([r, e]);
      }
      hits.sort((a, b) => a[0] - b[0] || KIND_ORDER[a[1].kind] - KIND_ORDER[b[1].kind] || b[1].pop - a[1].pop);
      return hits.slice(0, limit).map(([, e]) => e);
    },

    /** Nearest city or preset place: { name, detail, km, lat, lon }. */
    nearest(lat, lon) {
      const rad = Math.PI / 180;
      const dist = (e) => {
        const dLat = (e.lat - lat) * rad;
        const dLon = (e.lon - lon) * rad;
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(e.lat * rad) * Math.sin(dLon / 2) ** 2;
        return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
      };
      let best = null;
      let bestKm = Infinity;
      const lat0 = Math.floor(lat);
      const lon0 = Math.floor(lon);
      for (let r = 0; r <= 180; r++) {
        // Nothing in ring r can be closer than this (longitude degrees shrink
        // toward the poles, so use the narrowest latitude the ring reaches).
        const narrowest = Math.cos(Math.min(89.9, Math.abs(lat) + r) * rad);
        if (best && (r - 1) * 111 * narrowest > bestKm) break;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; // ring only
            const y = lat0 + dy;
            if (y < -90 || y > 89) continue;
            for (const e of grid.get(cellKey(y, lon0 + dx)) ?? []) {
              const km = dist(e);
              if (km < bestKm) {
                bestKm = km;
                best = e;
              }
            }
          }
        }
      }
      return best ? { name: best.name, detail: best.detail, km: bestKm, lat: best.lat, lon: best.lon } : null;
    },
  };
}
