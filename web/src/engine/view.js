// Ties selection and projection together: state + previous family -> view.

import { selectFamily } from './rules.js';
import { buildProjection, describe } from './projections.js';

/**
 * Compute the view for `state` in a `width` x `height` viewport.
 * `prevFamily` feeds the hysteresis. Callers decide whether to keep the
 * returned family (commit) or discard it (preview, e.g. zoom-about-cursor).
 */
export function computeView(state, prevFamily, width, height) {
  const family = selectFamily(state.priority, state.lat, state.zoom, prevFamily);
  const center = { lat: state.lat, lon: state.lon };
  const projection = buildProjection(family, center, state.zoom, width, height);
  return { family, projection, ...describe(family), width, height };
}
