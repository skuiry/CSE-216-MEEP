import { describe, expect, it } from 'vitest';
import {
  MIN_VISIBLE_GAIN,
  familyKey,
  sampleGround,
  scoreCandidates,
  scoreProjection,
  selectMeasured,
} from '../src/engine/scoring.js';
import { CATALOG, buildProjection } from '../src/engine/projections.js';
import { computeView } from '../src/engine/view.js';
import { measuredSwitchReason, measuredText, rulesComparison } from '../src/engine/explain.js';
import { geoDistance } from 'd3-geo';

const W = 1280;
const H = 760;
const view = (lat, lon, zoom, priority = 'shape') => ({ lat, lon, zoom, priority });
const keyOf = (scores, key) => scores.find((s) => s.key === key);

describe('sampleGround', () => {
  it('covers the viewport: a grid of points at the right ground distances', () => {
    const pts = sampleGround({ lat: 40, lon: -100 }, 1, W, H);
    expect(pts).toHaveLength(40);
    // At zoom 1 the viewport is 7000 km wide: corner samples are ~3000+ km out.
    const km = pts.map((p) => geoDistance([-100, 40], p) * 6371);
    expect(Math.max(...km)).toBeGreaterThan(3000);
    expect(Math.max(...km)).toBeLessThan(4500);
  });
});

describe('scoreProjection', () => {
  const center = { lat: 45, lon: 10 };
  const samples = sampleGround(center, 1.5, W, H);
  const score = (key, priority) => {
    const { family } = CATALOG.find((c) => c.key === key);
    return scoreProjection(buildProjection(family, center, 1.5, W, H), samples, priority);
  };

  it('conformal projections have no shape error; equal-area ones no size error', () => {
    for (const { key, name } of CATALOG) {
      const s = score(key, 'shape');
      if (name.includes('(conformal)')) expect(s.shapeError, name).toBeLessThan(1e-4);
      if (name.includes('(equal-area)')) expect(s.sizeError, name).toBeLessThan(1e-4);
    }
  });

  it("does not depend on the map's overall scale, only on how it varies", () => {
    const { family } = CATALOG.find((c) => c.key === 'shape/mid');
    const a = scoreProjection(buildProjection(family, center, 1.5, W, H), samples, 'shape');
    const b = scoreProjection(buildProjection(family, center, 1.5, W, H).scale(1234), samples, 'shape');
    expect(b.score).toBeCloseTo(a.score, 6);
  });

  it('weights the preserved property more', () => {
    const merc = score('shape/tropic', 'shape');
    const mercArea = score('shape/tropic', 'area');
    expect(mercArea.score).toBeGreaterThan(merc.score); // Mercator's size error counts more for area
  });
});

describe('scoreCandidates', () => {
  it('ranks the textbook choices first in their home regions', () => {
    // Mid-latitudes, regional: the conics beat the cylinders.
    const mid = scoreCandidates(view(45, 10, 1.5), W, H);
    expect(keyOf(mid, 'shape/mid').score).toBeLessThan(keyOf(mid, 'shape/tropic').score);
    const midArea = scoreCandidates(view(45, 10, 1.5, 'area'), W, H);
    expect(keyOf(midArea, 'area/mid').score).toBeLessThan(keyOf(midArea, 'area/tropic').score);
    // Near the pole: polar stereographic beats Mercator by a wide margin.
    const polar = scoreCandidates(view(80, 0, 1.5), W, H);
    expect(keyOf(polar, 'shape/polar').score * 5).toBeLessThan(keyOf(polar, 'shape/tropic').score);
    // Zoomed in, the view-centred azimuthal is essentially distortion-free.
    const local = scoreCandidates(view(20, 80, 8, 'area'), W, H);
    expect(keyOf(local, 'area/local/azimuthal').score).toBeLessThan(MIN_VISIBLE_GAIN);
  });

  it('returns every candidate, best first', () => {
    const scores = scoreCandidates(view(-33.9, 151.2, 0.8), W, H);
    expect(scores).toHaveLength(13);
    for (let i = 1; i < scores.length; i++) expect(scores[i].score).toBeGreaterThanOrEqual(scores[i - 1].score);
  });
});

describe('selectMeasured', () => {
  const scores = [
    { key: 'a', score: 0.1, family: 'A' },
    { key: 'b', score: 0.108, family: 'B' },
    { key: 'c', score: 0.2, family: 'C' },
  ];
  const fam = (key) => ({ priority: 'shape', region: 'mid', level: 'regional', south: false, key });

  it('picks the best when there is no current projection', () => {
    expect(selectMeasured(scores, null).key).toBe('a');
  });

  it('keeps the current one unless the best is clearly better', () => {
    // familyKey(shape/mid/regional) = 'shape/mid'; put it in the list as "b".
    const list = scores.map((s) => (s.key === 'b' ? { ...s, key: 'shape/mid' } : s));
    expect(selectMeasured(list, fam(), 0.15).key).toBe('shape/mid'); // 7% better: stay
    expect(selectMeasured(list, fam(), 0.05).key).toBe('a'); // margin 5%: switch
  });

  it('never switches for an invisible gain', () => {
    const tiny = [
      { key: 'a', score: 0.0001 },
      { key: 'shape/mid', score: 0.0009 },
    ];
    expect(selectMeasured(tiny, fam(), 0.05).key).toBe('shape/mid');
  });
});

describe('measured view', () => {
  it('computeView chooses by score when the selector is "measured"', () => {
    const s = { ...view(20, 0, 0.55), selector: 'measured' };
    const v = computeView(s, null, W, H);
    expect(v.source).toBe('measured');
    expect(familyKey(v.family)).toBe(v.scores[0].key);
    const rules = computeView({ ...s, selector: 'rules' }, null, W, H);
    expect(rules.source).toBe('rules');
    expect(rules.scores).toBeNull();
    expect(computeView({ ...s, selector: 'rules' }, null, W, H, { withScores: true }).scores).toHaveLength(13);
  });

  it('a lock still wins over the measured selector', () => {
    const v = computeView({ ...view(20, 0, 0.55), selector: 'measured' }, null, W, H, { lock: 'shape/tropic' });
    expect(v.source).toBe('locked');
    expect(v.name).toBe('Mercator (conformal)');
  });
});

describe('measured explanations', () => {
  const scores = scoreCandidates(view(20, 0, 0.55), W, H);

  it('describe the pick and what distortion remains', () => {
    const text = measuredText(scores[0], scores.length);
    expect(text).toMatch(/^Measured: of all 13 projections/);
    expect(text).toMatch(/Angles are true|Areas are true|Angles are off/);
  });

  it('compare the rules pick with the measured best', () => {
    expect(rulesComparison(scores, 'shape/world', MIN_VISIBLE_GAIN)).toMatch(/^The rules pick Robinson, with [\d.]+× the distortion of /);
    expect(rulesComparison(scores, scores[0].key, MIN_VISIBLE_GAIN)).toMatch(/^The rules pick the same projection/);
  });

  it('quantify a measured switch', () => {
    expect(measuredSwitchReason({ name: 'Mercator (conformal)', score: 0.2 }, { score: 0.05 })).toBe(
      'Measured: 75% less distortion than Mercator',
    );
  });
});
