import { describe, expect, it } from 'vitest';
import { buildProjection, describe as describeFamily } from '../src/engine/projections.js';
import { computeView } from '../src/engine/view.js';
import { resolvePlace, PLACES } from '../src/data/search.js';
import { normalize } from '../src/state.js';

const W = 1000;
const H = 640;

// Every family the rules can produce, with a centre that belongs to it.
const CASES = [];
for (const priority of ['shape', 'area']) {
  for (const level of ['world', 'overview', 'regional']) {
    for (const [region, lat] of [['tropic', 5], ['tropic', -12], ['mid', 45], ['mid', -38], ['polar', 75], ['polar', -80]]) {
      CASES.push({ family: { priority, region, level, south: lat < 0 }, center: { lat, lon: 137.5 } });
    }
  }
}
const ZOOM = { world: 0.2, overview: 0.6, regional: 2 };

describe('buildProjection', () => {
  it.each(CASES)('$family.priority/$family.region/$family.level at lat $center.lat', ({ family, center }) => {
    const p = buildProjection(family, center, ZOOM[family.level], W, H);
    const [x, y] = p([center.lon, center.lat]);
    // The map centre lands at the middle of the viewport...
    expect(x).toBeCloseTo(W / 2, 6);
    expect(y).toBeCloseTo(H / 2, 6);
    // ...and inverts back to the same place, so drag-panning is exact.
    const [lon, lat] = p.invert([W / 2, H / 2]);
    expect(lat).toBeCloseTo(center.lat, 6);
    expect(((lon - center.lon + 540) % 360) - 180).toBeCloseTo(0, 6);
  });

  it('keeps north up: a point due north of the centre is above it', () => {
    for (const { family, center } of CASES) {
      const p = buildProjection(family, center, ZOOM[family.level], W, H);
      const north = p([center.lon, Math.min(89, center.lat + 2)]);
      expect(north[1], describeFamily(family).name).toBeLessThan(H / 2);
    }
  });

  it('shows the same ground distance at the same zoom in every projection', () => {
    // 1 degree of latitude near the centre should be roughly the same size on
    // screen whichever projection is chosen, so switching does not jump scale.
    const sizes = CASES.filter((c) => c.family.level === 'regional').map(({ family, center }) => {
      const p = buildProjection(family, center, 2, W, H);
      const a = p([center.lon, center.lat - 0.5]);
      const b = p([center.lon, center.lat + 0.5]);
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    });
    const ratio = Math.max(...sizes) / Math.min(...sizes);
    // Tight bound: d3's stereographic used to come out at half scale (2x) and a
    // loose bound let it slip through. The rest is real scale variation (e.g.
    // Mercator away from the equator).
    expect(ratio).toBeLessThan(1.6);
  });
});

describe('describe', () => {
  it('names follow the rules table', () => {
    const name = (priority, region, level, south = false) => describeFamily({ priority, region, level, south }).name;
    expect(name('shape', 'tropic', 'regional')).toBe('Mercator (conformal)');
    expect(name('area', 'tropic', 'regional')).toBe('Lambert cylindrical (equal-area)');
    expect(name('shape', 'mid', 'regional')).toBe('Lambert conformal conic (conformal)');
    expect(name('area', 'mid', 'regional')).toBe('Albers conic (equal-area)');
    expect(name('shape', 'polar', 'regional')).toBe('Polar stereographic (conformal)');
    expect(name('area', 'polar', 'regional', true)).toBe('Polar Lambert azimuthal (equal-area)');
    expect(name('shape', 'mid', 'world')).toBe('Robinson (compromise)');
    expect(name('area', 'mid', 'world')).toBe('Equal Earth (equal-area)');
    expect(name('shape', 'polar', 'overview')).toBe('Stereographic (conformal)');
    expect(name('area', 'tropic', 'overview')).toBe('Lambert azimuthal (equal-area)');
  });

  it('crossing the equator in the tropics is not a projection change', () => {
    const north = describeFamily({ priority: 'shape', region: 'tropic', level: 'regional', south: false });
    const south = describeFamily({ priority: 'shape', region: 'tropic', level: 'regional', south: true });
    expect(north.id).toBe(south.id);
  });
});

describe('computeView', () => {
  it('applies hysteresis across calls', () => {
    const s = { lat: 16, lon: 0, zoom: 2, priority: 'shape' };
    const tropic = computeView({ ...s, lat: 10 }, null, W, H).family;
    expect(tropic.region).toBe('tropic');
    // 16 deg would be "mid" from scratch, but stays tropic coming from the tropics (threshold 18).
    expect(computeView(s, tropic, W, H).family.region).toBe('tropic');
    expect(computeView(s, null, W, H).family.region).toBe('mid');
  });
});

describe('search and state', () => {
  it('parses coordinates, including decimals (broken in the Python v3 regex)', () => {
    expect(resolvePlace('32.7, -117.2')).toMatchObject({ lat: 32.7, lon: -117.2 });
    expect(resolvePlace('-33.9 151.2')).toMatchObject({ lat: -33.9, lon: 151.2 });
    expect(resolvePlace('91, 0')).toBeNull();
  });

  it('matches continent names exactly, by prefix, then by substring', () => {
    expect(resolvePlace('africa')).toMatchObject({ label: 'Africa', zoom: PLACES.Africa[2] });
    expect(resolvePlace('eur').label).toBe('Europe');
    expect(resolvePlace('south').label).toBe('South America');
    expect(resolvePlace('atlantis')).toBeNull();
  });

  it('parses hemisphere-letter coordinates', () => {
    expect(resolvePlace('17N, 18E')).toMatchObject({ lat: 17, lon: 18 });
    expect(resolvePlace('32.7°N 117.2°W')).toMatchObject({ lat: 32.7, lon: -117.2 });
    expect(resolvePlace('18E 17N')).toMatchObject({ lat: 17, lon: 18 });
    expect(resolvePlace('17N, 18N')).toBeNull();
    expect(resolvePlace('-17N, 18E')).toBeNull();
  });

  it('normalizes state', () => {
    expect(normalize({ lat: 95, lon: 190, zoom: 99, priority: 'x' })).toMatchObject({
      lat: 89, lon: -170, zoom: 12, priority: 'shape',
    });
  });
});
