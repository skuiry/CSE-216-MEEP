// Animated morphs between projections.
//
// When the projection type changes, the renderer draws a blend from the old
// type to the new one for `duration` ms. Both ends are rebuilt every frame
// at the live centre, so the morph keeps up with a drag in progress. If the
// user crosses straight back mid-morph, it reverses from where it is
// instead of jumping.

import { blendProjections, buildProjection, describe } from './projections.js';

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function createTransition() {
  let from = null; // family morphing away from
  let to = null; // family morphing toward (always the current target)
  let start = 0;
  let duration = 0;

  // Clamped at 0 too: a frame timestamp can be slightly older than the switch.
  const progress = (now) => (duration > 0 ? Math.max(0, Math.min(1, (now - start) / duration)) : 1);

  return {
    /** Tell the transition about the current target family. */
    observe(family, now, durationMs) {
      if (!to) {
        to = family;
        return;
      }
      const changed = describe(family).id !== describe(to).id;
      if (changed && durationMs > 0) {
        const p = progress(now);
        if (from && p < 1 && describe(family).id === describe(from).id) {
          // Reversal mid-morph: continue from the current blend back toward `from`.
          start = now - (1 - p) * duration;
          from = to;
        } else {
          from = to;
          start = now;
          duration = durationMs;
        }
      } else if (changed) {
        from = null;
      }
      to = family;
    },

    /** True while a morph is running (the renderer keeps animating). */
    active(now) {
      return from !== null && progress(now) < 1;
    },

    /**
     * The projection to draw now: the target projection, or a blend while a
     * morph is running.
     */
    drawProjection(now, target, state, width, height) {
      if (!this.active(now)) {
        from = null;
        return target;
      }
      const center = { lat: state.lat, lon: state.lon };
      const old = buildProjection(from, center, state.zoom, width, height);
      return blendProjections(old, target, easeInOut(progress(now)), center, width, height);
    },
  };
}
