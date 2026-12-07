// The selection rules: bands by latitude, levels by share of the globe in view,
// and the projection table for each combination.

import { describe, expect, it } from 'vitest';
import { BASE, band, selectFamily, zoomLevel } from '../src/engine/rules.js';
import { describe as describeFamily } from '../src/engine/projections.js';
import { kmAcross } from '../src/ui/about.js';

const name = (priority, lat, zoom) => describeFamily(selectFamily(priority, lat, zoom)).name;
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

describe('projection table', () => {
  it('world: Robinson or Equal Earth, at any latitude', () => {
    for (const lat of [0, 45, 80]) {
      expect(name('shape', lat, 0.2)).toBe('Robinson (compromise)');
      expect(name('area', lat, 0.2)).toBe('Equal Earth (equal-area)');
    }
  });

  it('hemisphere: stereographic or Lambert azimuthal, at any latitude', () => {
    for (const lat of [0, 45, -80]) {
      expect(name('shape', lat, 0.6)).toBe('Stereographic (conformal)');
      expect(name('area', lat, 0.6)).toBe('Lambert azimuthal (equal-area)');
    }
  });

  it('continent or smaller: by band', () => {
    expect(name('shape', 5, 2)).toBe('Mercator (conformal)');
    expect(name('area', 5, 2)).toBe('Lambert cylindrical (equal-area)');
    expect(name('shape', 45, 2)).toBe('Lambert conformal conic (conformal)');
    expect(name('area', 45, 2)).toBe('Albers conic (equal-area)');
    expect(name('shape', 75, 2)).toBe('Polar stereographic (conformal)');
    expect(name('area', -75, 8)).toBe('Polar Lambert azimuthal (equal-area)');
  });
});

describe('selectFamily with hysteresis', () => {
  it('crosses several thresholds at once after a jump (search result, link)', () => {
    const world = selectFamily('shape', 40, 0.2);
    expect(world.level).toBe('world');
    const city = selectFamily('shape', 40, 5, world, 1.5);
    expect(city.level).toBe('regional'); // not one step up, at hemisphere scale
    const tropics = selectFamily('shape', 5, 1.5);
    expect(selectFamily('shape', 80, 1.5, tropics, 1.5).region).toBe('polar');
  });

  it('holds the previous choice inside the margin', () => {
    const hemisphere = selectFamily('shape', 40, 0.6);
    expect(selectFamily('shape', 40, 1.1, hemisphere, 1).level).toBe('overview'); // switch point is 1.16
    expect(selectFamily('shape', 40, 1.2, hemisphere, 1).level).toBe('regional');
    const mid = selectFamily('shape', 68, 2);
    expect(selectFamily('shape', 72, 2, mid, 1).region).toBe('mid'); // switch point is 73
    expect(selectFamily('shape', 73, 2, mid, 1).region).toBe('polar');
  });
});
