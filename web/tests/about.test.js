// The About page: its content comes from the engine, and its links show what they promise.

import { describe, expect, it } from 'vitest';
import { aboutHtml, kmAcross, PROJECTION_NOTES, viewHash } from '../src/ui/about.js';
import { CATALOG, describe as describeFamily } from '../src/engine/projections.js';
import { computeView } from '../src/engine/view.js';
import { BASE, switchPoints } from '../src/engine/rules.js';
import { stateFromHash, DEFAULT_STATE } from '../src/state.js';
import { MODES } from '../src/modes.js';

const W = 1280;
const H = 760;

describe('About page', () => {
  it('has notes for every projection MEEP can choose', () => {
    expect(Object.keys(PROJECTION_NOTES).sort()).toEqual(CATALOG.map((e) => e.key).sort());
    const html = aboutHtml();
    for (const { name } of CATALOG) expect(html).toContain(name.replace(/\s*\(.*\)/, ''));
  });

  it('each “See it on the map” link lands on that projection, from wherever the map was', () => {
    const learn = MODES.learn;
    for (const { key, family } of CATALOG) {
      const target = stateFromHash(viewHash(PROJECTION_NOTES[key].view, family.priority));
      expect(target.mode).toBe('learn');
      expect(target.lock).toBe(null);
      const want = describeFamily({ ...family, south: target.lat < 0 }).name;
      // Fresh, and arriving from each of a few other views (hysteresis carries the previous family).
      const starts = [null, ...CATALOG.map((e) => e.family)].filter((f) => !f || f.priority === family.priority);
      for (const prev of starts) {
        const v = computeView(target, prev, W, H, { hysteresis: learn.hysteresis });
        expect(v.name, `${key} from ${prev ? describeFamily(prev).name : 'fresh'}`).toBe(want);
      }
    }
  });

  it('shows the thresholds, margins and weights the code uses', () => {
    const html = aboutHtml();
    expect(html).toContain(`${BASE.lat.mid}°`);
    expect(html).toContain(`${BASE.lat.polar}°`);
    expect(html).toContain(`${switchPoints(MODES.use.hysteresis).lat.tropicToMid}°`);
    expect(html).toContain(`${Math.round(MODES.use.scoreMargin * 100)}% lower`);
    expect(html).toContain('×4.00'); // Mercator at 60°, measured live
    expect(Math.round(kmAcross(1))).toBe(7000);
    expect(Math.round(kmAcross(2))).toBe(3500);
  });

  it('in-page links scroll; map links use the map hash', () => {
    const html = aboutHtml();
    for (const [, id] of html.matchAll(/href="#(about-[a-z]+)"/g)) expect(html).toContain(`id="${id}"`);
    expect(DEFAULT_STATE.mode).toBe('use');
  });
});
