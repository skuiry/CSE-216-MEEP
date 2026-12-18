import { describe, it, expect } from 'vitest';
import { heatmapColor } from '../src/render/layers/heatmap.js';
import { DEFAULT_STATE, hashFromState, stateFromHash } from '../src/state.js';

describe('heatmap', () => {
  it('uses a fixed diverging area scale centred on 1', () => {
    expect(heatmapColor({area: 1}, 'area')).toEqual([247,247,247]);
    expect(heatmapColor({area: .25}, 'area')).toEqual([33,102,172]);
    expect(heatmapColor({area: 4}, 'area')).toEqual([178,24,43]);
    expect(heatmapColor({area: 100}, 'area')).toEqual([178,24,43]);
    expect(heatmapColor({area: 0}, 'area')).toBeNull();
  });
  it('uses a fixed angular scale and rejects invalid measurements', () => {
    expect(heatmapColor({angle: 0}, 'angle')).toEqual([255,255,204]);
    expect(heatmapColor({angle: 60}, 'angle')).toEqual([128,0,38]);
    expect(heatmapColor({angle: NaN}, 'angle')).toBeNull();
  });
  it('shares heatmap state in Learn mode without changing priority', () => {
    const s = {...DEFAULT_STATE, mode:'learn', heatmap:true, heatmapMetric:'angle'};
    expect(stateFromHash(hashFromState(s))).toEqual(s);
    expect(stateFromHash(hashFromState(DEFAULT_STATE)).heatmap).toBe(false);
  });
});
