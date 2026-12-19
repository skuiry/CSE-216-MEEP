import { snyderSpec } from './snyder.js';
// Plain-language explanations for Learn mode: why this projection, why it just
// changed, and what would change it next. Pure functions of the families and
// switch points, so they can be tested without a browser.


/** Where MEEP would normally choose this family (for locked projections). */
export function designedFor(family) {
  if (family.snyder) return snyderSpec(family.snyder).good.replace(/\.$/, "").toLowerCase();
  const { priority, region, level } = family;
  if (level === 'world') return 'whole-world views';
  if (level === 'overview') return 'hemisphere views';
  return {
    tropic: 'continent-sized and closer views near the equator',
    mid: 'continent-sized and closer views in the mid-latitudes',
    polar: 'continent-sized and closer views near the poles',
  }[region];
}

/** Explanation shown while a projection is locked. */
export function lockedText(family, name) {
  return `Automatic selection is off. MEEP normally uses ${name} for ${designedFor(family)}. Pan or zoom somewhere else and watch the circles and the numbers below.`;
}

// --- measured selection -----------------------------------------------------

/** What each projection's surface is, in a few words (by catalog key). */
const FORM = {
  'shape/world': 'a compromise world map',
  'area/world': 'an equal-area world map',
  'shape/overview': 'a plane touching the globe at the map centre',
  'area/overview': 'an equal-area plane touching the globe at the map centre',
  'shape/tropic': 'a cylinder touching the globe along the equator',
  'area/tropic': 'an equal-area cylinder touching the equator',
  'shape/mid': 'a cone cutting the globe at two parallels near the centre',
  'area/mid': 'an equal-area cone cutting the globe at two parallels near the centre',
  'shape/polar': 'a plane touching the globe at the pole',
  'area/polar': 'an equal-area plane touching the globe at the pole',
};

const pctText = (x) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;
const shortName = (name) => name.replace(/\s*\(.*\)/, '');

/** Why MEEP `entry` (an item from scoreCandidates). */
export function measuredText(entry, count) {
  const remaining = entry.name.includes('(conformal)')
    ? `Angles are true, and sizes vary by ${pctText(entry.area)} on average across the view.`
    : entry.name.includes('(equal-area)')
      ? `Areas are true, and angles are off by ${entry.angle.toFixed(1)}° on average across the view.`
      : `Angles are off by ${entry.angle.toFixed(1)}° and sizes by ${pctText(entry.area)} on average across the view.`;
  return `Measured: of all ${count} projections, ${shortName(entry.name)} (${FORM[entry.key] ?? snyderSpec(entry.family?.snyder)?.form ?? "a map projection"}) distorts this view least for your priority. ${remaining}`;
}

/** One-line reason for a measured switch. */
export function measuredSwitchReason(prevEntry, nextEntry) {
  if (!prevEntry || !Number.isFinite(prevEntry.score) || prevEntry.score <= 0) return 'Measured: lower distortion';
  const less = 1 - nextEntry.score / prevEntry.score;
  return `Measured: ${Math.round(less * 100)}% less distortion than ${shortName(prevEntry.name)}`;
}
