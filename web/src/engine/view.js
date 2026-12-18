// Ties selection and projection together: state + previous family -> view.

import { buildProjection, catalogFamily, describe } from './projections.js';
import { scoreCandidates, selectMeasured } from './scoring.js';

/**
 * Compute the view for `state` in a `width` x `height` viewport.
 * `prevFamily` feeds the hysteresis. Callers decide whether to keep the
 * returned family (commit) or discard it (preview, e.g. zoom-about-cursor).
 *
 * options.scoreMargin  how much better (fraction) a measured candidate must be to switch
 * options.lock         CATALOG key to force one projection, or null for automatic
 * 
 * view.source says who chose: 'rules', 'measured' or 'locked'.
 * view.scores is the ranked candidate list when it was computed, else null.
 */
export function computeView(
  state,
  prevFamily,
  width,
  height,
  { scoreMargin = 0.1, lock = null} = {},
) {

  const scores = scoreCandidates(state, width, height);
  const locked = lock ? catalogFamily(lock, state.lat) : null;

  const family = locked ?? selectMeasured(scores, prevFamily, scoreMargin).family;
  const source = locked ? 'locked' : 'measured';

  const center = { lat: state.lat, lon: state.lon };
  const projection = buildProjection(family, center, state.zoom, width, height);
  // The same projection without d3's adaptive resampling, for the detailed
  // map levels: their segments are already a pixel or two long, so the extra
  // curve-following points cost time and change nothing on screen.
  const detailProjection = buildProjection(family, center, state.zoom, width, height).precision(0);
  return { family, projection, detailProjection, ...describe(family), source, locked: source === 'locked', scores, width, height };
}
