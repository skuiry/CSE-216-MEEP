// Mid-morph frames must look like a blend of the two ends. Regression test for
// a bug where the far pole (at infinity in a conic) made land fill the screen.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import { blendProjections, buildProjection } from '../src/engine/projections.js';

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
    [`${priority} regional->local`, { lat: 40, lon: -100 }, 4.3, ['mid', 'regional'], ['mid', 'local']],
    [`${priority} overview->regional`, { lat: 10, lon: 100 }, 0.95, ['tropic', 'overview'], ['tropic', 'regional']],
    [`${priority} world->overview`, { lat: 20, lon: 0 }, 0.66, ['tropic', 'world'], ['tropic', 'overview']],
    [`${priority} polar local`, { lat: 75, lon: -40 }, 4.3, ['polar', 'regional'], ['polar', 'local']],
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
