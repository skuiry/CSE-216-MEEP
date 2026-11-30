import { describe, expect, it } from 'vitest';
import { geoAzimuthalEqualArea, geoMercator, geoStereographic } from 'd3-geo';
import { geoMollweide, geoRobinson } from 'd3-geo-projection';
import { selectFamily, switchPoints } from '../src/engine/rules.js';
import {
  CATALOG,
  blendProjections,
  buildProjection,
  catalogFamily,
  describe as describeFamily,
} from '../src/engine/projections.js';
import { distortionAt } from '../src/engine/distortion.js';
import { designedFor, lockedText, nextSwitches, switchReason, whyText } from '../src/engine/explain.js';
import { createTransition } from '../src/engine/transition.js';
import { computeView } from '../src/engine/view.js';
import { tissotGeometry, tissotGrid } from '../src/render/layers/tissot.js';
import { hashFromState, stateFromHash } from '../src/state.js';
import { MODES } from '../src/modes.js';

const W = 1000;
const H = 640;
const fam = (priority, region, level, south = false) => ({ priority, region, level, south });

describe('hysteresis factor', () => {
  it('1 reproduces the Python switch points exactly', () => {
    expect(switchPoints(1)).toEqual({
      lat: { tropicToMid: 28, midToTropic: 22, midToPolar: 65, polarToMid: 59 },
      zoom: {
        worldToOverview: 0.7, overviewToWorld: 0.56, overviewToRegional: 0.98,
        regionalToOverview: 0.82, regionalToLocal: 4.45, localToRegional: 3.55,
      },
    });
  });

  it('0 switches at the nominal thresholds; 0.5 halfway', () => {
    expect(switchPoints(0).lat.tropicToMid).toBe(25);
    expect(switchPoints(0).zoom.regionalToLocal).toBe(4);
    expect(switchPoints(0.5).lat.tropicToMid).toBe(26.5);
    expect(switchPoints(0.5).lat.midToTropic).toBe(23.5);
  });

  it('changes where the selector switches', () => {
    const tropic = fam('shape', 'tropic', 'regional');
    expect(selectFamily('shape', 27, 2, tropic, 1).region).toBe('tropic'); // Python: needs 28
    expect(selectFamily('shape', 27, 2, tropic, 0.5).region).toBe('mid'); // Learn: 26.5
  });

  it('every mode defines the settings the app reads', () => {
    for (const mode of Object.values(MODES)) {
      expect(mode.hysteresis).toBeGreaterThanOrEqual(0);
      expect(mode.transitionMs).toBeGreaterThanOrEqual(0);
      expect(mode.layers).toHaveProperty('tissot');
    }
  });
});

describe('distortionAt', () => {
  const at = (p, lon, lat) => distortionAt(p.scale(500).translate([0, 0]), lon, lat);

  it('Mercator: true angles, area grows as sec²(lat)', () => {
    const d = at(geoMercator(), 10, 60);
    expect(d.angle).toBeLessThan(0.01);
    expect(d.area).toBeCloseTo(4, 2); // sec²(60°) = 4
    expect(at(geoMercator(), 10, 0).area).toBeCloseTo(1, 3);
  });

  it('equal-area projections have area factor 1 everywhere', () => {
    for (const [lon, lat] of [[0, 0], [60, 45], [-120, -70]]) {
      expect(at(geoMollweide(), lon, lat).area).toBeCloseTo(1, 3);
      expect(at(geoAzimuthalEqualArea(), lon, lat).area).toBeCloseTo(1, 3);
    }
  });

  it('stereographic is conformal; Robinson is neither conformal nor equal-area', () => {
    expect(at(geoStereographic(), 40, 50).angle).toBeLessThan(0.01);
    const r = at(geoRobinson(), 150, 60);
    expect(r.angle).toBeGreaterThan(5);
    expect(Math.abs(r.area - 1)).toBeGreaterThan(0.05);
  });

  it('each catalog projection behaves as its label says, at the centre of its own view', () => {
    for (const { family, name } of CATALOG) {
      const center = { lat: family.region === 'polar' ? 75 : family.region === 'mid' ? 45 : 5, lon: 20 };
      const p = buildProjection(family, center, 2, W, H);
      const d = distortionAt(p, center.lon + 3, center.lat + 2);
      if (name.includes('(conformal)')) expect(d.angle, name).toBeLessThan(0.05);
      if (name.includes('(equal-area)')) expect(d.area, name).toBeCloseTo(1, 2);
    }
  });
});

describe('blendProjections', () => {
  const center = { lat: 30, lon: 15 };
  const from = buildProjection(fam('shape', 'tropic', 'regional'), center, 2, W, H);
  const to = buildProjection(fam('shape', 'mid', 'regional'), center, 2, W, H);

  it('matches the end projections at t = 0 and t = 1', () => {
    for (const pt of [[20, 35], [0, 20], [40, 50]]) {
      const a = blendProjections(from, to, 0, center, W, H)(pt);
      const b = blendProjections(from, to, 1, center, W, H)(pt);
      expect(a[0]).toBeCloseTo(from(pt)[0], 4);
      expect(a[1]).toBeCloseTo(from(pt)[1], 4);
      expect(b[0]).toBeCloseTo(to(pt)[0], 4);
      expect(b[1]).toBeCloseTo(to(pt)[1], 4);
    }
  });

  it('keeps the map centre fixed for the whole morph', () => {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const [x, y] = blendProjections(from, to, t, center, W, H)([center.lon, center.lat]);
      expect(x).toBeCloseTo(W / 2, 4);
      expect(y).toBeCloseTo(H / 2, 4);
    }
  });

  it('stays finite when one end is azimuthal (far side goes to infinity)', () => {
    const polar = buildProjection(fam('shape', 'polar', 'regional'), center, 2, W, H);
    const [x, y] = blendProjections(polar, to, 0.5, center, W, H)([center.lon + 180, -60]);
    expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
  });
});

describe('transition', () => {
  const a = fam('shape', 'tropic', 'regional');
  const b = fam('shape', 'mid', 'regional');

  it('runs for the mode duration after a projection change, then stops', () => {
    const tr = createTransition();
    tr.observe(a, 0, 500);
    expect(tr.active(10)).toBe(false);
    tr.observe(b, 100, 500);
    expect(tr.active(300)).toBe(true);
    expect(tr.active(601)).toBe(false);
  });

  it('does not animate when the duration is 0 or the projection type is unchanged', () => {
    const tr = createTransition();
    tr.observe(a, 0, 500);
    tr.observe({ ...a, south: true }, 10, 500); // tropic hemisphere flip: same projection
    expect(tr.active(20)).toBe(false);
    tr.observe(b, 30, 0);
    expect(tr.active(31)).toBe(false);
  });

  it('reverses from where it is when the user crosses straight back', () => {
    const center = { lat: 26, lon: 0 };
    const state = { ...center, zoom: 2 };
    const target = (f) => buildProjection(f, center, 2, W, H);
    const probe = [10, 45];
    const tr = createTransition();
    tr.observe(a, 0, 1000);
    tr.observe(b, 0, 1000);
    const before = tr.drawProjection(300, target(b), state, W, H)(probe);
    tr.observe(a, 300, 1000); // back again at 30%
    const after = tr.drawProjection(300, target(a), state, W, H)(probe);
    expect(after[0]).toBeCloseTo(before[0], 3);
    expect(after[1]).toBeCloseTo(before[1], 3);
  });
});

describe('explanations', () => {
  it('names the threshold that caused a switch', () => {
    const h = 0.5;
    expect(switchReason(fam('shape', 'tropic', 'regional'), fam('shape', 'mid', 'regional'), 27, 2, h)).toBe(
      'Crossed 26.5°N into the mid-latitude band', // same value the panel's tick shows
    );
    expect(switchReason(fam('shape', 'mid', 'regional'), fam('shape', 'mid', 'local'), 40, 5, 1)).toBe(
      'Zoomed in past 4.45× into local scale',
    );
    expect(switchReason(fam('shape', 'mid', 'regional'), fam('area', 'mid', 'regional'), 40, 2, 1)).toBe(
      'Priority changed to preserve area',
    );
  });

  it('lists the next switches, flagging ones that keep the same projection', () => {
    const world = nextSwitches(fam('shape', 'tropic', 'world'), 1);
    expect(world).toContainEqual({ action: 'Pan poleward past 28°', result: 'Robinson (compromise)', changes: false });
    expect(world).toContainEqual({ action: 'Zoom in past 0.7×', result: 'Miller cylindrical (compromise)', changes: true });
    const mid = nextSwitches(fam('area', 'mid', 'regional'), 1).map((s) => s.action);
    expect(mid).toEqual(['Pan equatorward below 22°', 'Pan poleward past 65°', 'Zoom out below 0.82×', 'Zoom in past 4.45×']);
  });

  it('explains a locked projection by where MEEP would normally use it', () => {
    expect(lockedText(fam('shape', 'tropic', 'regional'), 'Mercator')).toContain('Mercator for regional views near the equator');
    for (const { family } of CATALOG) expect(designedFor(family)).toBeTruthy();
  });

  it('explains every catalog projection, including the conic parallels', () => {
    for (const { family } of CATALOG) expect(whyText(family, 40).length).toBeGreaterThan(40);
    expect(whyText(fam('shape', 'mid', 'regional'), 40)).toContain('32°N and 48°N');
    expect(whyText(fam('area', 'mid', 'regional', true), -40)).toContain('48°S and 32°S');
  });
});

describe('lock and catalog', () => {
  it('lists all 13 projections once', () => {
    expect(CATALOG).toHaveLength(13);
    expect(new Set(CATALOG.map((e) => e.name)).size).toBe(13);
    expect(new Set(CATALOG.map((e) => e.key)).size).toBe(13);
  });

  it('a locked projection ignores latitude and zoom; polar follows the hemisphere', () => {
    const v = computeView({ lat: 80, lon: 0, zoom: 0.5, priority: 'area' }, null, W, H, { lock: 'shape/tropic' });
    expect(v.name).toBe('Mercator (conformal)');
    expect(v.locked).toBe(true);
    expect(catalogFamily('shape/polar', -70).south).toBe(true);
    expect(describeFamily(catalogFamily('shape/polar', -70)).id).toBe('shape/polar/S');
    expect(computeView({ lat: 0, lon: 0, zoom: 1, priority: 'shape' }, null, W, H, { lock: 'nonsense' }).locked).toBe(false);
  });
});

describe('distortion circles', () => {
  it('pick a spacing that keeps a handful of circles across the view', () => {
    expect(tissotGrid(0.5).spacing).toBe(30);
    expect(tissotGrid(1).spacing).toBe(15);
    expect(tissotGrid(12).spacing).toBe(1);
    for (const zoom of [0.5, 1, 2, 4, 8, 12]) {
      const g = tissotGeometry(45, 10, zoom);
      expect(g.coordinates.length).toBeGreaterThan(10);
      expect(g.coordinates.length).toBeLessThanOrEqual(700);
    }
  });

  it('are anchored to the ground (same centres after a small pan)', () => {
    const centres = (lon) =>
      new Set(tissotGeometry(45, lon, 4).coordinates.map((ring) => ring[0][0].map((v) => v.toFixed(3)).join()));
    const a = centres(10);
    const b = centres(10.4);
    const shared = [...a].filter((k) => b.has(k)).length;
    expect(shared / a.size).toBeGreaterThan(0.8);
  });
});

describe('URL state', () => {
  it('round-trips Learn-mode settings', () => {
    const s = stateFromHash(hashFromState({ lat: 70, lon: -40, zoom: 2, priority: 'shape', mode: 'learn', tissot: false, lock: 'shape/tropic' }));
    expect(s).toMatchObject({ mode: 'learn', tissot: false, lock: 'shape/tropic', lat: 70, lon: -40 });
  });

  it('Use-mode links leave the Learn settings out', () => {
    expect(hashFromState({ lat: 0, lon: 0, zoom: 1, priority: 'shape', mode: 'use', tissot: true, lock: 'x' })).not.toContain('lock');
  });
});
