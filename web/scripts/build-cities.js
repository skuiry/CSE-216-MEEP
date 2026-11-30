// Builds public/data/cities.json, the offline city list used by search,
// "Near: ..." and map labels, from the GeoNames dump files.
//
// Data: GeoNames (https://www.geonames.org), CC BY 4.0. Every city with a
// population of at least 15,000 (cities15000).
//
// 1. Download into an empty folder of your choice, outside the repo:
//      https://download.geonames.org/export/dump/cities15000.zip  (unzip it)
//      https://download.geonames.org/export/dump/admin1CodesASCII.txt
//      https://download.geonames.org/export/dump/countryInfo.txt
// 2. node scripts/build-cities.js <that folder>      (or: npm run build:cities -- <folder>)
//
// Output format (compact, ~1.7 MB, ~0.75 MB gzipped):
//   { source, countries: { CC: name }, admin1: [[name, code], ...]   (code e.g. "IL"),
//     cities: [[name, asciiName|0, CC, admin1Index|-1, lat, lon, population, capital 1|0], ...] }
// sorted by population, largest first. asciiName is only stored when the name
// does not already fold to it (e.g. "Łódź" -> "Lodz"; "São Paulo" folds itself).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.argv[2];
if (!dir) {
  console.error('Usage: node scripts/build-cities.js <folder with cities15000.txt, admin1CodesASCII.txt, countryInfo.txt>');
  process.exit(1);
}
const OUT = resolve(fileURLToPath(import.meta.url), '../../public/data/cities.json');

const lines = (file) =>
  readFileSync(join(dir, file), 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#'));

export const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// countryInfo.txt: ISO, ISO3, ISO-Numeric, fips, Country, ...
const countries = {};
for (const l of lines('countryInfo.txt')) {
  const c = l.split('\t');
  if (c[0] && c[4]) countries[c[0]] = c[4];
}

// admin1CodesASCII.txt: "US.IL", name, asciiname, geonameid
const admin1Names = [];
const admin1Index = new Map();
for (const l of lines('admin1CodesASCII.txt')) {
  const [code, name] = l.split('\t');
  if (!code || !name) continue;
  admin1Index.set(code, admin1Names.length);
  admin1Names.push([name, code.split('.')[1] ?? '']);
}

// cities15000.txt (geoname table): id, name, asciiname, alternatenames, lat, lon,
// feature class, feature code, country, cc2, admin1, admin2, admin3, admin4, population, ...
// Skipped feature codes: sections of a city (Paris's arrondissements are listed
// as places of their own), and historical, abandoned or destroyed places.
const SKIP = new Set(['PPLX', 'PPLH', 'PPLQ', 'PPLW']);
const cities = [];
for (const l of lines('cities15000.txt')) {
  const c = l.split('\t');
  if (SKIP.has(c[7])) continue;
  const [name, ascii, , lat, lon] = [c[1], c[2], c[3], Number(c[4]), Number(c[5])];
  const cc = c[8];
  const population = Number(c[14]) || 0;
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  const asciiName = ascii && fold(name) !== ascii.toLowerCase() ? ascii : 0;
  const a1 = admin1Index.has(`${cc}.${c[10]}`) ? admin1Index.get(`${cc}.${c[10]}`) : -1;
  const capital = c[7] === 'PPLC' ? 1 : 0; // national capital
  cities.push([name, asciiName, cc, a1, Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4, population, capital]);
}
// City districts listed as ordinary places, e.g. "Paris 04 Hôtel-de-Ville",
// "Lyon 03", "Marseille 08": a numbered name whose base is itself a city in
// the same country. They would crowd out the city in labels and "Near ...".
const names = new Set(cities.map((c) => `${c[2]}|${c[0]}`));
const isDistrict = (c) => {
  const m = c[0].match(/^(.+?) \d{1,2}(?: .*)?$/);
  return m !== null && names.has(`${c[2]}|${m[1]}`);
};
const before = cities.length;
cities.splice(0, cities.length, ...cities.filter((c) => !isDistrict(c)));
console.log(`Dropped ${before - cities.length} numbered city districts`);
cities.sort((a, b) => b[6] - a[6]);

// Keep only the admin1 names that are used, re-indexed.
const used = new Map();
const admin1 = [];
for (const city of cities) {
  if (city[3] < 0) continue;
  if (!used.has(city[3])) {
    used.set(city[3], admin1.length);
    admin1.push(admin1Names[city[3]]);
  }
  city[3] = used.get(city[3]);
}

mkdirSync(resolve(OUT, '..'), { recursive: true });
const json = JSON.stringify({ source: 'GeoNames (geonames.org), CC BY 4.0: cities with population >= 15,000', countries, admin1, cities });
writeFileSync(OUT, json);
console.log(`Wrote ${cities.length} cities, ${admin1.length} regions, ${Object.keys(countries).length} countries to ${OUT} (${(json.length / 1e6).toFixed(2)} MB)`);
