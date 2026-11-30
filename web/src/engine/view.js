// Ties selection and projection together: state + previous family -> view.

import { selectFamily } from './rules.js';
import { buildProjection, catalogFamily, describe } from './projections.js';
import { scoreCandidates, selectMeasured } from './scoring.js';

/**
 * Compute the view for `state` in a `width` x `height` viewport.
 * `prevFamily` feeds the hysteresis. Callers decide whether to keep the
 * returned family (commit) or discard it (preview, e.g. zoom-about-cursor).
 *
 * options.hysteresis   margin factor for the rules (1 = Python prototype)
 * options.scoreMargin  how much better (fraction) a measured candidate must be to switch
 * options.lock         CATALOG key to force one projection, or null for automatic
 * options.withScores   score all candidates even when the rules choose (Learn panel)
 *
 * view.source says who chose: 'rules', 'measured' or 'locked'.
 * view.scores is the ranked candidate list when it was computed, else null.
 */
export function computeView(
  state,
  prevFamily,
  width,
  height,
  { hysteresis = 1, scoreMargin = 0.1, lock = null, withScores = false } = {},
) {
  const measured = state.selector === 'measured';
  const scores = measured || withScores ? scoreCandidates(state, width, height) : null;
  const locked = lock ? catalogFamily(lock, state.lat) : null;

  let family;
  let source;
  if (locked) {
    family = locked;
    source = 'locked';
  } else if (measured) {
    family = selectMeasured(scores, prevFamily, scoreMargin).family;
    source = 'measured';
  } else {
    family = selectFamily(state.priority, state.lat, state.zoom, prevFamily, hysteresis);
    source = 'rules';
  }

  const center = { lat: state.lat, lon: state.lon };
  const projection = buildProjection(family, center, state.zoom, width, height);
  // The same projection without d3's adaptive resampling, for the detailed
  // map levels: their segments are already a pixel or two long, so the extra
  // curve-following points cost time and change nothing on screen.
  const detailProjection = buildProjection(family, center, state.zoom, width, height).precision(0);
  return { family, projection, detailProjection, ...describe(family), source, locked: source === 'locked', scores, width, height };
}
