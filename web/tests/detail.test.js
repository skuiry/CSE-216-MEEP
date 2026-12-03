// Step 4: detail levels, 10m tiles, the offline place index, zoom-to-fit, labels.

import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { geoArea, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import { clipToView, visibleRadius } from '../src/engine/projections.js';
import { computeView } from '../src/engine/view.js';
import { coastFromRings, createTileLevel, decodeTile, mergePoleCorners, tilesForCircle } from '../src/data/tiles.js';
import { DETAIL_LEVELS, detailLevel } from '../src/data/loader.js';
import { createGazetteer, fold } from '../src/data/gazetteer.js';
import { fitFeature, mainPolygons } from '../src/engine/fit.js';
import { countryLabels, minPopulation, placeLabels } from '../src/render/layers/labels.js';

const require = createRequire(import.meta.url);
const atlas = (name) => JSON.parse(readFileSync(require.resolve(`world-atlas/${name}`), 'utf8'));
const TILES = new URL('../public/data/tiles/', import.meta.url);
const read = (rel) => JSON.parse(readFileSync(new URL(rel, TILES), 'utf8'));
const index10 = read('10m/index.json');
const citiesData = JSON.parse(readFileSync(new URL('../public/data/cities.json', import.meta.url), 'utf8'));
const countries50 = (() => {
  const t = atlas('countries-50m.json');
  return feature(t, t.objects.countries);
})();
const gazetteer = createGazetteer(citiesData, countries50);

const W = 1280;
const H = 760;
const view = (lat, lon, zoom, priority = 'shape') => ({ lat, lon, zoom, priority, selector: 'rules' });

// The three levels, loaded from public/data/tiles/ exactly as the app does.
const fetchJson = async (url) => read(url);
const LEVELS = {
  '110m': createTileLevel('110m.json', { bundled: true, fetchJson }),
  '50m': createTileLevel('50m.json', { bundled: true, fetchJson }),
  '10m': createTileLevel('10m/', { bundled: false, fetchJson }),
};
async function geometry(level, center, radius) {
  for (let i = 0; i < 100; i++) {
    const g = LEVELS[level].get(center, radius);
    if (g) return g;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error(`${level} tiles did not load`);
}
const radiusOf = (v, center) => visibleRadius([v.projection], center, W, H, { margin: 1, min: 0 });

/** The full world-atlas land file, minus a few zero-area islets (Maldives) that d3 reads as inside-out. */
function fullLand(res) {
  const t = atlas(`land-${res}.json`);
  const f = feature(t, t.objects.land);
  const geom = f.features ? f.features[0].geometry : f.geometry;
  const polys = (geom.type === 'MultiPolygon' ? geom.coordinates : [geom.coordinates]).filter(
    (p) => geoArea({ type: 'Polygon', coordinates: p }) < 2 * Math.PI,
  );
  return { type: 'MultiPolygon', coordinates: polys };
}

describe('detail levels', () => {
  it('switch by zoom, with hysteresis', () => {
    expect(detailLevel(1)).toBe('110m');
    expect(detailLevel(4)).toBe('50m');
    expect(detailLevel(10)).toBe('10m');
    expect(detailLevel(2.8, '50m')).toBe('50m'); // stays until 2.7
    expect(detailLevel(2.8, '110m')).toBe('110m');
    expect(detailLevel(8.5, '10m')).toBe('10m'); // stays until 8.3
    expect(detailLevel(8.5, '50m')).toBe('50m');
    expect(DETAIL_LEVELS['10m'].enter).toBeGreaterThan(DETAIL_LEVELS['50m'].enter);
  });
});

describe('tiles', () => {
  it('cover every viewport point of a view', () => {
    for (const [lat, lon, zoom] of [[60, 5, 6], [-54, -68, 8], [0, 179, 5], [78, 15, 10], [35, 139, 12]]) {
      const v = computeView(view(lat, lon, zoom), null, W, H);
      const keys = new Set(tilesForCircle({ lat, lon }, radiusOf(v, { lat, lon })));
      for (let x = 0; x <= W; x += W / 8) {
        for (let y = 0; y <= H; y += H / 8) {
          const [plon, plat] = v.projection.invert([x, y]);
          const key = `${Math.floor((((plon + 180) % 360) + 360) % 360 / 10)}_${Math.min(17, Math.floor((plat + 90) / 10))}`;
          expect(keys.has(key), `${lat},${lon} z${zoom}: point ${plon.toFixed(1)},${plat.toFixed(1)}`).toBe(true);
        }
      }
    }
  });

  // Each level is drawn as the app draws it (culled pieces; the 110m level
  // clipped to the view) and compared with the full file, clipped.
  const VIEWS = {
    '110m': [[20, 0, 0.5], [60, 20, 1.5], [-35, 150, 1], [70, -40, 2.5], [-75, 0, 1]],
    '50m': [[60, 5, 4], [-54, -68, 6], [1.3, 103.8, 3.5], [64, -20, 8], [-77, 166, 5], [65, 179, 4]],
    '10m': [[60, 5, 10], [-54, -68, 9], [1.3, 103.8, 12], [64, -20, 10], [-77, 166, 9], [65.5, -170, 9]],
  };
  it.each(Object.keys(VIEWS))('%s tiles draw the same land as the full file', async (res) => {
    const full = fullLand(res);
    for (const [lat, lon, zoom] of VIEWS[res]) {
      const center = { lat, lon };
      const v = computeView(view(lat, lon, zoom), null, W, H);
      const clipped = clipToView(v.projection, center, W, H);
      const g = await geometry(res, center, radiusOf(v, center));
      // As the app draws them: 110m clipped point by point, finer levels without resampling.
      const tiled = geoPath(res === '110m' ? clipped : v.detailProjection).area(g.land) / (W * H);
      const whole = geoPath(clipped).area(full) / (W * H);
      expect(Math.abs(tiled - whole), `${res} ${lat},${lon} z${zoom}`).toBeLessThan(0.004);
    }
  });

  it.each(['110m', '50m', '10m'])('%s tiles are all right side out and add up to the full land area', (res) => {
    const full = fullLand(res).coordinates.reduce((s, p) => s + geoArea({ type: 'Polygon', coordinates: p }), 0);
    const bundle = res === '10m' ? null : read(`${res}.json`);
    const meta = bundle ?? index10;
    let total = 0;
    for (const key of Object.keys(meta.tiles)) {
      for (const { coords } of decodeTile(key, bundle ? bundle.tiles[key] : read(`10m/${key}.json`), meta).land) {
        const a = geoArea({ type: 'Polygon', coordinates: coords });
        expect(a, `${res} tile ${key}`).toBeLessThan(2 * Math.PI); // an inside-out ring covers > half the globe
        total += a;
      }
    }
    expect(Math.abs(total / full - 1)).toBeLessThan(0.005);
  });

  // Draw time follows the number of points per frame; a point budget is a
  // steadier test than milliseconds on a shared CI machine. Budgets: measured
  // worst cases (Canadian Arctic, zoomed-out Norway) plus a little headroom;
  // ~40,000 points is ~20 ms of path work.
  const BUDGET = { '110m': 20000, '50m': 26000, '10m': 45000 };
  const ZOOMS = { '110m': [0.5, 1, 2, 2.9], '50m': [2.7, 4, 6, 9], '10m': [8.3, 10, 12] };
  it.each(Object.keys(BUDGET))('%s stays within its point budget on the densest coasts', async (res) => {
    for (const [lat, lon] of [[61, 6], [-47, -74], [72, -90], [-2, 120], [48, 10], [58, -135]]) {
      for (const zoom of ZOOMS[res]) {
        const center = { lat, lon };
        const v = computeView(view(lat, lon, zoom), null, W, H);
        const g = await geometry(res, center, radiusOf(v, center));
        const points = g.land.coordinates.flat(2).length + g.coast.coordinates.flat().length + g.borders.coordinates.flat().length;
        expect(points, `${res} ${lat},${lon} z${zoom}`).toBeLessThan(BUDGET[res]);
      }
    }
  });

  it('coastlines skip the cuts along cell edges', () => {
    // A square island cut by a cell edge (x = 100 on a 100-unit grid): the cut is not coast.
    const ring = [[80, 10], [100, 10], [100, 30], [80, 30], [80, 10]];
    const lines = coastFromRings([ring], 100);
    const segments = lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b]));
    expect(segments).toHaveLength(3);
    expect(segments.some(([a, b]) => a[0] === 100 && b[0] === 100)).toBe(false);
  });

  it('a split level loads tiles on demand, caches them, and is not ready until all are in', async () => {
    const fetched = [];
    const level = createTileLevel('10m/', {
      bundled: false,
      fetchJson: async (url) => {
        fetched.push(url);
        return read(url);
      },
    });
    const center = { lat: 60, lon: 5 };
    expect(level.get(center, 3)).toBeNull(); // index not loaded yet
    await new Promise((r) => setTimeout(r, 10));
    expect(level.get(center, 3)).toBeNull(); // tiles requested
    await new Promise((r) => setTimeout(r, 20));
    expect(level.get(center, 3).land.coordinates.length).toBeGreaterThan(0);
    level.get(center, 3);
    expect(new Set(fetched).size).toBe(fetched.length); // nothing fetched twice
  });
});

describe('gazetteer search', () => {
  const top = (q) => gazetteer.search(q)[0];

  it('knows ~34,000 cities plus countries and preset places', () => {
    expect(gazetteer.cityCount).toBeGreaterThan(30000);
    expect(gazetteer.search('mcmurdo')[0].name).toBe('McMurdo Station');
  });

  it('ranks exact names first, then prefixes, bigger places first', () => {
    expect(top('paris')).toMatchObject({ name: 'Paris', country: 'France' });
    expect(top('san die').name).toBe('San Diego');
    expect(gazetteer.search('springfield').slice(0, 3).map((r) => r.detail)).toEqual([
      'Missouri, United States',
      'Massachusetts, United States',
      'Illinois, United States',
    ]);
  });

  it('narrows by region or country after a comma, by name or code', () => {
    expect(top('springfield, illinois').detail).toBe('Illinois, United States');
    expect(top('springfield, IL').detail).toBe('Illinois, United States');
    expect(top('portland, me').detail).toMatch(/^Maine/);
    expect(top('london, ca').country).toBe('Canada');
  });

  it('ignores accents and handles alternative spellings', () => {
    expect(top('sao paulo').name).toBe('São Paulo');
    expect(top('lodz').name).toBe('Łódź');
    expect(fold('Xi’an')).toBe("xi'an");
    expect(top("xi'an").name).toBe('Xi’an');
  });

  it('puts countries first for their own name, with common aliases', () => {
    expect(top('brazil')).toMatchObject({ kind: 'country', name: 'Brazil' });
    expect(top('usa')).toMatchObject({ kind: 'country', name: 'United States of America' });
    expect(top('mexico')).toMatchObject({ kind: 'country', name: 'Mexico' });
    expect(gazetteer.search('mexico').some((r) => r.name === 'Mexico City')).toBe(true);
  });

  it('parses coordinates and returns nothing for gibberish', () => {
    expect(top('32.7, -117.2')).toMatchObject({ kind: 'coords', lat: 32.7, lon: -117.2 });
    expect(gazetteer.search('qxzqxz')).toEqual([]);
  });

  it('is fast enough to run on every keystroke', () => {
    const t0 = performance.now();
    for (const q of ['s', 'sa', 'san', 'san d', 'san di', 'new', 'york', 'lon', 'spring']) gazetteer.search(q);
    // ~3 ms per query locally; generous so a slow CI machine does not flake.
    expect((performance.now() - t0) / 9).toBeLessThan(50);
  });
});

describe('nearest place', () => {
  it('finds the closest city anywhere', () => {
    expect(gazetteer.nearest(32.72, -117.16)).toMatchObject({ name: 'San Diego' });
    expect(gazetteer.nearest(48.86, 2.35).name).toBe('Paris');
    expect(gazetteer.nearest(-77.85, 166.67).name).toBe('McMurdo Station');
    const ocean = gazetteer.nearest(-30, -130); // South Pacific
    expect(ocean.km).toBeGreaterThan(300);
  });

  it('agrees with a brute-force search', () => {
    const rad = Math.PI / 180;
    for (const [lat, lon] of [[10, 10], [-45, 170], [70, -150], [0.5, -179.9], [55, 90]]) {
      let best = Infinity;
      for (const c of gazetteer.cities) {
        const a = Math.sin(((c.lat - lat) * rad) / 2) ** 2 + Math.cos(lat * rad) * Math.cos(c.lat * rad) * Math.sin(((c.lon - lon) * rad) / 2) ** 2;
        best = Math.min(best, 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a))));
      }
      expect(gazetteer.nearest(lat, lon).km).toBeLessThanOrEqual(best + 1e-6);
    }
  });
});

describe('zoom to fit', () => {
  const byName = (name) => countries50.features.find((f) => f.properties.name === name);

  it.each(['Brazil', 'Chile', 'Russia', 'Japan', 'Italy', 'United States of America', 'Indonesia', 'New Zealand', 'Norway'])(
    '%s fits fully and snugly in the projection MEEP chooses',
    (name) => {
      const f = byName(name);
      const viewFor = (s) => computeView(s, null, W, H);
      const fit = fitFeature(f, view(0, 0, 1), W, H, viewFor);
      const { projection } = viewFor({ ...view(0, 0, 1), ...fit });
      const pts = mainPolygons(f).coordinates.flatMap((p) => p[0]).map((pt) => projection(pt));
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const zoomedOutFully = fit.zoom <= 0.5 + 1e-9;
      if (!zoomedOutFully) {
        expect(x0).toBeGreaterThanOrEqual(-1);
        expect(y0).toBeGreaterThanOrEqual(-1);
        expect(x1).toBeLessThanOrEqual(W + 1);
        expect(y1).toBeLessThanOrEqual(H + 1);
        expect(Math.max((x1 - x0) / W, (y1 - y0) / H)).toBeGreaterThan(0.6); // snug, not tiny
      }
    },
  );

  it('ignores far-flung territories (France frames Europe, not French Guiana)', () => {
    const main = mainPolygons(byName('France'));
    const lons = main.coordinates.flatMap((p) => p[0].map((pt) => pt[0]));
    expect(Math.min(...lons)).toBeGreaterThan(-10);
  });
});

describe('labels', () => {
  const measure = (text) => text.length * 7;
  const place = (lat, lon, zoom) => {
    const center = { lat, lon };
    const v = computeView(view(lat, lon, zoom), null, W, H);
    return placeLabels({
      projection: v.projection,
      scale: v.projection.scale(),
      center,
      radius: visibleRadius([v.projection], center, W, H, { margin: 1, min: 0 }),
      width: W,
      height: H,
      zoom,
      cities: gazetteer.cities,
      countries: countryLabels(countries50),
      measure,
    });
  };

  it('never overlap and stay on screen', () => {
    for (const [lat, lon, zoom] of [[48, 10, 1], [35, 135, 3], [40, -100, 2], [52, 0, 8]]) {
      const labels = place(lat, lon, zoom);
      expect(labels.length).toBeGreaterThan(3);
      for (const [i, a] of labels.entries()) {
        expect(a.box[0] >= 0 && a.box[2] <= W && a.box[1] >= 0 && a.box[3] <= H).toBe(true);
        for (const b of labels.slice(i + 1)) {
          const overlap = !(a.box[2] < b.box[0] || a.box[0] > b.box[2] || a.box[3] < b.box[1] || a.box[1] > b.box[3]);
          expect(overlap, `${a.text} / ${b.text}`).toBe(false);
        }
      }
    }
  });

  it('show countries when zoomed out and more cities as you zoom in', () => {
    const europe = place(48, 10, 1);
    expect(europe.some((l) => l.kind === 'country')).toBe(true);
    expect(europe.map((l) => l.text)).toContain('Paris'); // a capital: labelled early (2.1M within city limits)
    const close = place(51.5, -0.1, 8);
    expect(close.every((l) => l.kind === 'city')).toBe(true);
    expect(close.map((l) => l.text)).toContain('London');
    expect(minPopulation(1)).toBeGreaterThan(minPopulation(4));
    expect(minPopulation(4)).toBeGreaterThan(minPopulation(12));
    expect(minPopulation(20)).toBe(15000); // the city list's own floor
  });

  it('build files exist (run npm run build:tiles / build:cities if not)', () => {
    for (const f of ['110m.json', '50m.json', '10m/index.json']) expect(existsSync(new URL(f, TILES)), f).toBe(true);
    expect(citiesData.source).toMatch(/GeoNames/);
  });
});

describe('South Pole tile corners', () => {
  // Records the screen polygons geoPath draws, and tests a pixel the way
  // canvas fill() does (nonzero winding).
  function drawn(projection, geometry) {
    const rings = [];
    geoPath(projection, {
      moveTo: (x, y) => rings.push([[x, y]]),
      lineTo: (x, y) => rings.at(-1).push([x, y]),
      closePath() {},
      arc() {},
    })(geometry);
    return (px, py) => {
      let w = 0;
      for (const r of rings) {
        for (let i = 0; i < r.length; i++) {
          const [x1, y1] = r[i];
          const [x2, y2] = r[(i + 1) % r.length];
          const side = (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1);
          if (y1 <= py) {
            if (y2 > py && side > 0) w++;
          } else if (y2 <= py && side < 0) w--;
        }
      }
      return w !== 0;
    };
  }

  it('merges a ring’s repeated corners at a pole into one', () => {
    const cell = [[-140, -90], [-140, -80], [-130, -80], [-130, -90], [-140, -90]];
    expect(mergePoleCorners(cell)).toEqual([[-140, -80], [-130, -80], [-130, -90], [-140, -80]]);
    const plain = [[0, 0], [10, 0], [10, 10], [0, 0]];
    expect(mergePoleCorners(plain)).toBe(plain);
  });

  it('does not fill the screen with land over the Southern Ocean (61.2°S 47.6°E, zoom 1.16)', async () => {
    // Reported view: the whole map turned to land at a 1512 x 770 map size.
    const center = { lat: -61.198384273344836, lon: 47.595517893445454 };
    const [w, h] = [1512, 770];
    const v = computeView({ ...center, zoom: 1.1577001343051438, priority: 'shape', selector: 'rules' }, null, w, h);
    const g = await geometry('110m', center, visibleRadius([v.projection], center, w, h, { margin: 1, min: 0 }));
    expect(drawn(clipToView(v.projection, center, w, h), g.land)(w / 2, h / 2)).toBe(false);
  });

  it('no southern view draws inside-out land', async () => {
    let seed = 3;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 400; k++) {
      const [w, h] = [Math.round(600 + rnd() * 1500), Math.round(400 + rnd() * 800)];
      const center = { lat: -50 - rnd() * 40, lon: -180 + rnd() * 360 };
      const state = { ...center, zoom: 0.9 + rnd() * 2.1, priority: rnd() < 0.5 ? 'shape' : 'area', selector: 'rules' };
      const v = computeView(state, null, w, h);
      const g = await geometry('110m', center, visibleRadius([v.projection], center, w, h, { margin: 1, min: 0 }));
      const inLand = drawn(clipToView(v.projection, center, w, h), g.land);
      // Inside-out land covers the centre and all four corners at once. Only
      // count it where the centre is ocean on the ground (north of Antarctica).
      const all = [[w / 2, h / 2], [3, 3], [w - 3, 3], [3, h - 3], [w - 3, h - 3]].every(([x, y]) => inLand(x, y));
      if (v.projection.invert([w / 2, h / 2])[1] > -70) expect(all, JSON.stringify(state)).toBe(false);
    }
  });
});
