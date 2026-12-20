// Distortion scoring: measure every candidate projection over the current view
// and rank them. This is how MEEP chooses a projection,
// and the basis of the Learn-mode leaderboard.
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
import { snyderSpec, snyderEligible } from './snyder.js';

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
  // Portrait view: put the larger count along the taller side (5 × 8 instead of 8 × 5).
  if (height > width) [nx, ny] = [ny, nx];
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
export function scoreProjection(projection, samples, priority, { requireAll = false } = {}) {
  const ellipses = [];
  for (const [lon, lat] of samples) {
    const d = distortionAt(projection, lon, lat);
    if (d && d.b > 0 && Number.isFinite(d.a)) ellipses.push(d);
  }
  if (ellipses.length === 0 || (requireAll && ellipses.length !== samples.length)) return { score: Infinity, shapeError: Infinity, sizeError: Infinity, angle: 90, area: Infinity };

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
    if (fam.snyder && !snyderEligible(snyderSpec(fam.snyder), scaleFor(state.zoom, width), width, height)) {
      return { key, name, family: fam, score: Infinity, shapeError: Infinity, sizeError: Infinity, angle: NaN, area: Infinity, unavailable: true };
    }
    const projection = buildProjection(fam, center, state.zoom, width, height);
    const measured = scoreProjection(projection, samples, state.priority, { requireAll: !!fam.snyder });
    return { key, name, family: fam, ...measured, ...(fam.snyder && !Number.isFinite(measured.score) ? { unavailable: true } : {}) };
  }).sort((a, b) => a.score - b.score);
}

/**
 * Measured selection: the best-scoring projection, but keep the current one
 * unless the best is at least `margin` better (e.g. 0.003 = 0.3%).
 */
export function selectMeasured(scores, prevFamily, margin = 0.1) {
  const best = scores[0];
  if (prevFamily) {
    const current = scores.find((s) => s.key === familyKey(prevFamily));
    if (current && current !== best) {
      if (best.score >= current.score * (1 - margin)) return current;
    }
  }
  return best;
}
