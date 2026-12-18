// A tiny observable store for the view state, kept in sync with the URL hash
// so any view can be bookmarked or shared (#lat=..&lon=..&z=..&p=..&mode=..).

import { MODES } from './modes.js';

export const ZOOM_MIN = 0.15;
export const ZOOM_MAX = 12;

export const DEFAULT_STATE = {
  lat: 35,
  lon: 10,
  zoom: 1,
  priority: 'shape',
  mode: 'use',
  heatmap: false,
  heatmapMetric: 'area',
  tissot: true, // distortion circles (Learn mode)
  split: false,
  rightLock: 'area/world',
  lock: null, // CATALOG key of a locked projection (Learn mode), or null = automatic
  selector: 'rules', // 'rules' (band/zoom thresholds) or 'measured' (lowest distortion score)
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;

export function normalize(s) {
  return {
    ...s,
    lat: clamp(s.lat, -89, 89),
    lon: wrapLon(s.lon),
    zoom: clamp(s.zoom, ZOOM_MIN, ZOOM_MAX),
    priority: s.priority === 'area' ? 'area' : 'shape',
    mode: s.mode in MODES ? s.mode : 'use',
    heatmap: s.heatmap === true,
    heatmapMetric: s.heatmapMetric === 'angle' ? 'angle' : 'area',
    tissot: s.tissot !== false,
    split: s.split === true,
    rightLock: typeof s.rightLock === 'string' ? s.rightLock || null : null,
    lock: typeof s.lock === 'string' && s.lock ? s.lock : null,
    selector: s.selector === 'measured' ? 'measured' : 'rules',
  };
}

export function createStore(initial) {
  let state = normalize(initial);
  const subscribers = new Set();
  return {
    get: () => state,
    set(patch) {
      const next = normalize({ ...state, ...patch });
      if (Object.keys(next).every((k) => next[k] === state[k])) return;
      state = next;
      for (const fn of subscribers) fn(state);
    },
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
  };
}

export function stateFromHash(hash, fallback = DEFAULT_STATE) {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const num = (key, dflt) => {
    const v = Number.parseFloat(params.get(key));
    return Number.isFinite(v) ? v : dflt;
  };
  return normalize({
    ...fallback,
    lat: num('lat', fallback.lat),
    lon: num('lon', fallback.lon),
    zoom: num('z', fallback.zoom),
    priority: params.get('p') ?? fallback.priority,
    mode: params.get('mode') ?? fallback.mode,
    heatmap: params.has('heat') ? params.get('heat') === '1' : (params.has('lat') ? false : fallback.heatmap),
    heatmapMetric: params.get('hm') ?? (params.has('lat') ? 'area' : fallback.heatmapMetric),
    tissot: params.has('t') ? params.get('t') !== '0' : fallback.tissot,
    lock: params.has('lock') ? params.get('lock') : params.has('lat') ? null : fallback.lock,
    split: params.has('split') ? params.get('split') === '1' : params.has('lat') ? false : fallback.split,
    rightLock: params.has('right') ? params.get('right') : params.has('lat') ? DEFAULT_STATE.rightLock : fallback.rightLock,
    // Links leave `sel` out for the default (rules), so a full link without it means rules.
    selector: params.get('sel') ?? (params.has('lat') ? 'rules' : fallback.selector),
  });
}

export function hashFromState(s) {
  const params = new URLSearchParams({
    lat: s.lat.toFixed(3),
    lon: s.lon.toFixed(3),
    z: s.zoom.toFixed(2),
    p: s.priority,
    mode: s.mode,
  });
  if (s.selector === 'measured') params.set('sel', 'measured');
  if (s.mode === 'learn') {
    params.set('t', s.tissot ? '1' : '0');
    if (s.heatmap) params.set('heat', '1');
    if (s.heatmapMetric === 'angle') params.set('hm', 'angle');
    if (s.lock) params.set('lock', s.lock);
    if (s.split) { params.set('split', '1'); params.set('right', s.rightLock ?? ''); }
  }
  return `#${params}`;
}
