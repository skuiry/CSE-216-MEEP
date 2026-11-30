// Ties selection and projection together: state + previous family -> view.

import { selectFamily } from './rules.js';
import { buildProjection, catalogFamily, describe } from './projections.js';

/**
 * Compute the view for `state` in a `width` x `height` viewport.
 * `prevFamily` feeds the hysteresis. Callers decide whether to keep the
 * returned family (commit) or discard it (preview, e.g. zoom-about-cursor).
 *
 * options.hysteresis  margin factor for selectFamily (1 = Python prototype)
 * options.lock        CATALOG key to force one projection, or null for automatic
 */
export function computeView(state, prevFamily, width, height, { hysteresis = 1, lock = null } = {}) {
  const locked = lock ? catalogFamily(lock, state.lat) : null;
  const family = locked ?? selectFamily(state.priority, state.lat, state.zoom, prevFamily, hysteresis);
  const center = { lat: state.lat, lon: state.lon };
  const projection = buildProjection(family, center, state.zoom, width, height);
  return { family, projection, ...describe(family), locked: Boolean(locked), width, height };
}
