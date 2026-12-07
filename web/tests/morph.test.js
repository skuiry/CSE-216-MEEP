// Mid-morph frames must look like a blend of the two ends. Regression test for
// a bug where the far pole (at infinity in a conic) made land fill the screen.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { geoGraticule10, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import { CATALOG, blendProjections, buildProjection, clipToView } from '../src/engine/projections.js';

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve('world-atlas/land-110m.json'), 'utf8'));
const land = feature(topo, topo.objects.land);
const W = 1280;
const H = 760;
const fam = (priority, region, level, lat) => ({ priority, region, level, south: lat < 0 });

// [label, centre, zoom, from family, to family], each at a real switch location.
const PAIRS = [];
for (const priority of ['shape', 'area']) {
  PAIRS.push(
    [`${priority} tropic->mid`, { lat: 26.6, lon: -20 }, 2, ['tropic', 'regional'], ['mid', 'regional']],
    [`${priority} mid->polar (N)`, { lat: 63.6, lon: 30 }, 2, ['mid', 'regional'], ['polar', 'regional']],
    [`${priority} mid->polar (S)`, { lat: -63.6, lon: 150 }, 1.5, ['mid', 'regional'], ['polar', 'regional']],
    [`${priority} overview->regional (mid)`, { lat: 40, lon: -100 }, 1.1, ['mid', 'overview'], ['mid', 'regional']],
    [`${priority} overview->regional (tropic)`, { lat: 10, lon: 100 }, 1.1, ['tropic', 'overview'], ['tropic', 'regional']],
    [`${priority} world->overview`, { lat: 20, lon: 0 }, 0.27, ['tropic', 'world'], ['tropic', 'overview']],
    [`${priority} overview->regional (polar)`, { lat: 75, lon: -40 }, 1.1, ['polar', 'overview'], ['polar', 'regional']],
  );
}

describe('projection morph', () => {
  it.each(PAIRS)('%s: mid-morph land coverage stays between the two ends', (_, center, zoom, a, b) => {
    const priority = _.split(' ')[0];
    const from = buildProjection(fam(priority, ...a, center.lat), center, zoom, W, H);
    const to = buildProjection(fam(priority, ...b, center.lat), center, zoom, W, H);
    const cover = (p) => geoPath(p).area(land) / (W * H);
    const ends = [cover(from), cover(to)];
    for (const t of [0.25, 0.5, 0.75]) {
      const mid = cover(blendProjections(from, to, t, center, W, H));
      expect(mid).toBeGreaterThanOrEqual(Math.min(...ends) - 0.1);
      expect(mid).toBeLessThanOrEqual(Math.max(...ends) + 0.1);
    }
  });
});

describe('clipToView', () => {
  const graticule = geoGraticule10();
  const VIEWS = [
    [{ lat: 60, lon: 20 }, 1.5],
    [{ lat: 40, lon: -100 }, 1],
    [{ lat: -35, lon: 150 }, 0.8],
    [{ lat: 5, lon: 100 }, 3],
    [{ lat: 80, lon: -40 }, 0.6],
  ];
  const countPoints = (projection, geometry) => {
    let n = 0;
    geoPath(projection, { moveTo: () => n++, lineTo: () => n++, closePath() {}, arc() {} })(geometry);
    return n;
  };

  it.each(VIEWS)('never changes what is visible (centre %o, zoom %s)', (center, zoom) => {
    for (const { family, name } of CATALOG) {
      const p = buildProjection({ ...family, south: center.lat < 0 }, center, zoom, W, H);
      const clipped = clipToView(p, center, W, H);
      const full = geoPath(p).area(land) / (W * H);
      const cut = geoPath(clipped).area(land) / (W * H);
      expect(Math.abs(cut - full), name).toBeLessThan(0.005);
    }
  });

  it('cuts the conformal conic’s far-pole work by a large factor', () => {
    // Unclipped, d3 resamples the far pole's huge (invisible) edges before the
    // viewport clip discards them: ~80 ms per frame at 60°N vs ~3 ms clipped.
    const center = { lat: 60, lon: 20 };
    const p = buildProjection({ priority: 'shape', region: 'mid', level: 'regional', south: false }, center, 1.5, W, H);
    const time = (proj) => {
      const t0 = performance.now();
      for (let i = 0; i < 5; i++) {
        countPoints(proj, land);
        countPoints(proj, { type: 'Sphere' });
        countPoints(proj, graticule);
      }
      return performance.now() - t0;
    };
    const clipped = clipToView(p, center, W, H);
    time(clipped); // warm up
    expect(time(clipped) * 5).toBeLessThan(time(p));
  });
});
