// Loads Natural Earth geometry (via the world-atlas TopoJSON package) and
// converts it to GeoJSON once. Higher-detail levels (50m, 10m) slot in here later.

import { feature, mesh } from 'topojson-client';
import { geoGraticule10 } from 'd3-geo';
import landUrl from 'world-atlas/land-110m.json?url';
import countriesUrl from 'world-atlas/countries-110m.json?url';

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return res.json();
}

export async function loadBaseData() {
  const [land, countries] = await Promise.all([fetchJson(landUrl), fetchJson(countriesUrl)]);
  return {
    land: feature(land, land.objects.land),
    // Interior borders only; coastlines come from the land outline.
    borders: mesh(countries, countries.objects.countries, (a, b) => a !== b),
    graticule: geoGraticule10(),
  };
}
