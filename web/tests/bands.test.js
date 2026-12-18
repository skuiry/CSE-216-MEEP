// The bands by latitude, levels by share of the globe in view,
// and the projection table for each combination.

import { describe, expect, it } from 'vitest';
import { BASE, band, zoomLevel } from '../src/engine/bands.js';
import { describe as describeFamily } from '../src/engine/projections.js';
import { kmAcross } from '../src/ui/about.js';

const EARTH_CIRCUMFERENCE_KM = 2 * Math.PI * 6371;

describe('bands', () => {
  it('tropic below 15°, mid 15° up to 70°, polar 70° and up (both hemispheres)', () => {
    expect([0, 14.9, -14.9].map(band)).toEqual(['tropic', 'tropic', 'tropic']);
    expect([15, 45, 69.9, -15, -69.9].map(band)).toEqual(['mid', 'mid', 'mid', 'mid', 'mid']);
    expect([70, 89, -70, -90].map(band)).toEqual(['polar', 'polar', 'polar', 'polar']);
  });
});

describe('zoom levels', () => {
  it('match 2/3 and 1/6 of the globe across the view', () => {
    expect(kmAcross(BASE.zoom.overview) / EARTH_CIRCUMFERENCE_KM).toBeCloseTo(2 / 3, 1);
    expect(kmAcross(BASE.zoom.regional) / EARTH_CIRCUMFERENCE_KM).toBeCloseTo(1 / 6, 1);
  });

  it('world ≥ 2/3, hemisphere 1/6 to 2/3, continent or smaller < 1/6', () => {
    expect([0.15, 0.26].map(zoomLevel)).toEqual(['world', 'world']);
    expect([0.27, 0.6, 1.05].map(zoomLevel)).toEqual(['overview', 'overview', 'overview']);
    expect([1.06, 4, 12].map(zoomLevel)).toEqual(['regional', 'regional', 'regional']);
  });
});
