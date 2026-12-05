// The JS selection rules must match the Python prototype exactly.
// Fixtures come from scripts/gen_rules_fixture.py (npm run fixtures).

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { selectFamily } from '../src/engine/rules.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/python_rules.json', import.meta.url), 'utf8'));
const asArray = (f) => [f.priority, f.region, f.level, f.south];

describe('selectFamily matches adaptive_key from the Python prototype', () => {
  it(`fresh selection over a lat/zoom grid (${fixture.grid.length} cases)`, () => {
    const mismatches = fixture.grid
      .map((c) => ({ ...c, actual: asArray(selectFamily(c.mode, c.lat, c.zoom)) }))
      .filter((c) => JSON.stringify(c.actual) !== JSON.stringify(c.expected));
    expect(mismatches).toEqual([]);
  });

  fixture.walks.forEach((walk, i) => {
    it(`hysteresis along random walk #${i + 1}`, () => {
      let prev = null;
      walk.forEach((step, j) => {
        prev = selectFamily(step.mode, step.lat, step.zoom, prev);
        expect(asArray(prev), `step ${j}: lat=${step.lat} zoom=${step.zoom}`).toEqual(step.expected);
      });
    });
  });
});

describe('selectFamily after a jump', () => {
  it('crosses several thresholds at once (search result, link)', () => {
    const world = selectFamily('shape', 40, 0.5);
    expect(world.level).toBe('world');
    const city = selectFamily('shape', 40, 5, world, 1.5);
    expect(city.level).toBe('local'); // not one step up, at continental scale
    const tropics = selectFamily('shape', 5, 1.5);
    expect(selectFamily('shape', 80, 1.5, tropics, 1.5).region).toBe('polar');
  });

  it('still holds the previous choice inside the hysteresis margin', () => {
    const regional = selectFamily('shape', 40, 2);
    expect(selectFamily('shape', 40, 4.2, regional, 1).level).toBe('regional'); // switch point is 4.45
    expect(selectFamily('shape', 40, 4.5, regional, 1).level).toBe('local');
  });
});
