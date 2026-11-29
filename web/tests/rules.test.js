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
