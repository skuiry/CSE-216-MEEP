import { describe, expect, it } from 'vitest';
import { DEFAULT_STATE, createStore, stateFromHash, hashFromState } from '../src/state.js';
import { computeView } from '../src/engine/view.js';

describe('comparison state', () => {
  it('round trips both fixed and automatic choices', () => {
    for (const rightLock of [null, 'area/world']) {
      const state = { ...DEFAULT_STATE, mode: 'learn', split: true, lock: 'shape/tropic', rightLock };
      expect(stateFromHash(hashFromState(state))).toEqual(state);
    }
  });
  it('uses the same geographic centre and zoom but independent projection families', () => {
    const store = createStore({ ...DEFAULT_STATE, mode: 'learn', split: true, rightLock: 'shape/tropic' });
    for (const patch of [{lat: 5, zoom: 2}, {lat: 75, zoom: 2}, {lat: 40, zoom: .2}]) {
      store.set(patch);
      const s = store.get();
      const left = computeView(s, null, 600, 700, { lock: s.lock });
      const right = computeView(s, null, 600, 700, { lock: s.rightLock });
      expect(left.locked).toBe(false);
      expect(right.id).toBe('shape/tropic');
      for (const v of [left, right]) {
        const centre = v.projection([s.lon, s.lat]);
        expect(centre[0]).toBeCloseTo(300, 5);
        expect(centre[1]).toBeCloseTo(350, 5);
      }
    }
  });
});
