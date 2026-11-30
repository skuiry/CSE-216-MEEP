// Distortion scoring: measure every candidate projection over the current view
// and rank them. This is the "measured" selector, an alternative to the band
// rules in rules.js, and the basis of the Learn-mode leaderboard.
//
// How a view is scored
// 1. Sample a grid of ground points covering the viewport. The same points
//    are used for every candidate, taken from a neutral reference (azimuthal
//    equidistant centred on the view, at the view's scale), so all candidates
//    are judged on the same piece of the Earth.
// 2. At each point, measure the Tissot ellipse (a >= b, see distortion.js).
// 3. Shape error at a point = ln(a / b): 0 when angles are true (conformal).
//    Size error at a point  = |ln(a*b / G^2)|, where G is the view's typical
//    scale (geometric mean): 0 when areas are equally scaled everywhere
//    (equal-area). Normalising by G makes the score independent of the zoom,
//    so it measures distortion across the view rather than absolute scale.
// 4. Score = mean of (wShape * shape error + wSize * size error), weighted by
//    the user's priority. Lower is better.

import { geoAzimuthalEquidistant } from 'd3-geo';
import { CATALOG, buildProjection, describe, scaleFor } from './projections.js';
import { distortionAt } from './distortion.js';

export const SAMPLE_GRID = [8, 5]; // columns x rows of sample points over the viewport

/** Weights by priority: the preserved property counts fully, the other partly. */
export const WEIGHTS = {
  shape: { shape: 1, size: 0.35 },
  area: { shape: 0.35, size: 1 },
};

/** Ground points ([lon, lat]) under a grid of viewport positions. */
export function sampleGround(center, zoom, width, height, [nx, ny] = SAMPLE_GRID) {
  const reference = geoAzimuthalEquidistant()
    .rotate([-center.lon, -center.lat])
    .scale(scaleFor(zoom, width))
    .translate([width / 2, height / 2]);
  const points = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = reference.invert([((i + 0.5) / nx) * width, ((j + 0.5) / ny) * height]);
      if (p && Number.isFinite(p[0]) && Number.isFinite(p[1])) points.push(p);
    }
  }
  return points;
}

/**
 * Distortion of one projection over the sample points.
 * Returns { score, shapeError, sizeError, angle, area } where `angle` is the
 * mean maximum angle error in degrees and `area` the mean area error as a
 * fraction (0.12 = areas off by 12% on average from the view's typical scale).
 */
export function scoreProjection(projection, samples, priority) {
  const ellipses = [];
  for (const [lon, lat] of samples) {
    const d = distortionAt(projection, lon, lat);
    if (d && d.b > 0 && Number.isFinite(d.a)) ellipses.push(d);
  }
  if (ellipses.length === 0) return { score: Infinity, shapeError: Infinity, sizeError: Infinity, angle: 90, area: Infinity };

  const logScale = ellipses.reduce((sum, d) => sum + Math.log(d.a * d.b), 0) / ellipses.length; // = ln G^2
  let shapeError = 0;
  let sizeError = 0;
  let angle = 0;
  let area = 0;
  for (const d of ellipses) {
    shapeError += Math.log(d.a / d.b);
    const sizeLog = Math.log(d.a * d.b) - logScale;
    sizeError += Math.abs(sizeLog);
    angle += d.angle;
    area += Math.abs(Math.exp(sizeLog) - 1);
  }
  const n = ellipses.length;
  shapeError /= n;
  sizeError /= n;
  const w = WEIGHTS[priority] ?? WEIGHTS.shape;
  return { score: w.shape * shapeError + w.size * sizeError, shapeError, sizeError, angle: angle / n, area: area / n };
}

/** Catalog key of a family (its describe id without the hemisphere suffix). */
export const familyKey = (family) => describe(family).id.replace(/\/[NS]$/, '');

/**
 * Score all catalog projections for the current view, best first.
 * Each entry: { key, name, family, score, shapeError, sizeError, angle, area }.
 */
export function scoreCandidates(state, width, height) {
  const center = { lat: state.lat, lon: state.lon };
  const samples = sampleGround(center, state.zoom, width, height);
  return CATALOG.map(({ key, name, family }) => {
    const fam = { ...family, south: state.lat < 0 };
    const projection = buildProjection(fam, center, state.zoom, width, height);
    return { key, name, family: fam, ...scoreProjection(projection, samples, state.priority) };
  }).sort((a, b) => a.score - b.score);
}

/**
 * Score differences below this are invisible: about 0.3% scale or shape error.
 * Without it, close-up views (where every candidate scores ~0) would flip
 * between projections that look identical.
 */
export const MIN_VISIBLE_GAIN = 0.003;

/**
 * Measured selection: the best-scoring projection, but keep the current one
 * unless the best is at least `margin` better (e.g. 0.15 = 15%) and the gain
 * is big enough to see. That stickiness plays the role hysteresis plays for
 * the rules.
 */
export function selectMeasured(scores, prevFamily, margin = 0.1) {
  const best = scores[0];
  if (prevFamily) {
    const current = scores.find((s) => s.key === familyKey(prevFamily));
    if (current && current !== best) {
      const gain = current.score - best.score;
      if (best.score >= current.score * (1 - margin) || gain < MIN_VISIBLE_GAIN) return current;
    }
  }
  return best;
}
