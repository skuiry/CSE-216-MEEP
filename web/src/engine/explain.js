// Plain-language explanations for Learn mode: why this projection, why it just
// changed, and what would change it next. Pure functions of the families and
// switch points, so they can be tested without a browser.

import { switchPoints } from './rules.js';
import { describe, standardParallels } from './projections.js';

const fmtLat = (v) => `${Number(Math.abs(v).toFixed(1))}°`;
const fmtZoom = (v) => `${Number(v.toFixed(2))}×`;

/** Why the selector picked this family (one or two sentences). */
export function whyText(family, lat) {
  const { priority, region, level } = family;
  const shape = priority === 'shape';
  if (level === 'world') {
    return shape
      ? 'At whole-world scale no flat map can keep shapes true everywhere, so MEEP uses Robinson, a compromise that keeps both shape and size errors moderate.'
      : 'At whole-world scale with area priority, Equal Earth keeps every region at its true relative size; shapes shear toward the edges.';
  }
  if (level === 'overview') {
    return shape
      ? 'At continental scale MEEP uses Miller cylindrical, a softened Mercator: nearly shape-true at low latitudes without Mercator’s extreme stretching toward the poles.'
      : 'At continental scale with area priority, Mollweide keeps areas true across the hemisphere in view; shapes shear toward its oval edge.';
  }
  if (level === 'local') {
    if (shape && region === 'tropic') {
      return 'Zoomed in near the equator, Transverse Mercator wraps a cylinder along the meridian through the centre, so scale is almost exact across the view and shapes stay true.';
    }
    return shape
      ? 'Zoomed in close, a stereographic projection touching the globe at the centre keeps shapes true; its scale error grows only slowly away from the centre.'
      : 'Zoomed in close, a Lambert azimuthal projection touching the globe at the centre keeps areas true, with almost no distortion near the centre.';
  }
  if (region === 'polar') {
    return shape
      ? 'Near the pole, a flat plane touching the globe at the pole fits best. Polar stereographic keeps shapes true all around it.'
      : 'Near the pole, a flat plane touching the globe at the pole fits best. Lambert azimuthal equal-area keeps areas true all around it.';
  }
  if (region === 'mid') {
    const [p1, p2] = standardParallels(lat).map((v) => `${fmtLat(v)}${v < 0 ? 'S' : 'N'}`);
    return shape
      ? `In the mid-latitudes a cone fits a band of latitude. This Lambert conformal conic cuts the globe at ${p1} and ${p2}, around the centre, so shapes are true and scale error stays small across the view.`
      : `In the mid-latitudes a cone fits a band of latitude. This Albers conic cuts the globe at ${p1} and ${p2}, around the centre, so areas are true and shape error stays small across the view.`;
  }
  return shape
    ? 'Near the equator a cylinder touching the globe along the equator fits best. Mercator keeps shapes true, and size distortion is still small this close to the equator.'
    : 'Near the equator a cylinder touching the globe along the equator fits best. Lambert cylindrical equal-area keeps areas true; shapes flatten away from the equator.';
}

/** Where MEEP would normally choose this family (for locked projections). */
export function designedFor(family) {
  const { priority, region, level } = family;
  if (level === 'world') return 'whole-world views';
  if (level === 'overview') return 'continental views';
  if (level === 'local') {
    if (priority === 'area') return 'close-up views';
    return region === 'tropic' ? 'close-up views near the equator' : 'close-up views away from the equator';
  }
  return { tropic: 'regional views near the equator', mid: 'regional views in the mid-latitudes', polar: 'regional views near the poles' }[region];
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
  'shape/overview': 'a softened Mercator',
  'area/overview': 'an equal-area oval world map',
  'shape/tropic': 'a cylinder touching the globe along the equator',
  'area/tropic': 'an equal-area cylinder touching the equator',
  'shape/mid': 'a cone cutting the globe at two parallels near the centre',
  'area/mid': 'an equal-area cone cutting the globe at two parallels near the centre',
  'shape/polar': 'a plane touching the globe at the pole',
  'area/polar': 'an equal-area plane touching the globe at the pole',
  'shape/local/tm': 'a cylinder wrapped along the meridian through the centre',
  'shape/local/azimuthal': 'a plane touching the globe at the map centre',
  'area/local/azimuthal': 'an equal-area plane touching the globe at the map centre',
};

const pctText = (x) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;
const shortName = (name) => name.replace(/\s*\(.*\)/, '');

/** Why the measured selector chose `entry` (an item from scoreCandidates). */
export function measuredText(entry, count) {
  const remaining = entry.name.includes('(conformal)')
    ? `Angles are true, and sizes vary by ${pctText(entry.area)} on average across the view.`
    : entry.name.includes('(equal-area)')
      ? `Areas are true, and angles are off by ${entry.angle.toFixed(1)}° on average across the view.`
      : `Angles are off by ${entry.angle.toFixed(1)}° and sizes by ${pctText(entry.area)} on average across the view.`;
  return `Measured: of all ${count} projections, ${shortName(entry.name)} (${FORM[entry.key]}) distorts this view least for your priority. ${remaining}`;
}

/** One-line reason for a measured switch. */
export function measuredSwitchReason(prevEntry, nextEntry) {
  if (!prevEntry || !Number.isFinite(prevEntry.score) || prevEntry.score <= 0) return 'Measured: lower distortion';
  const less = 1 - nextEntry.score / prevEntry.score;
  return `Measured: ${Math.round(less * 100)}% less distortion than ${shortName(prevEntry.name)}`;
}

/**
 * How the rules' pick compares to the measured best in this view, e.g.
 * "The rules pick Robinson, with 7.3× the distortion of Lambert conformal conic."
 */
export function rulesComparison(scores, rulesKey, minVisibleGain) {
  const best = scores[0];
  const rules = scores.find((s) => s.key === rulesKey);
  if (!rules) return '';
  if (rules === best) return `The rules pick the same projection, ${shortName(best.name)}.`;
  if (rules.score - best.score < minVisibleGain) {
    return `The rules pick ${shortName(rules.name)}; the difference from ${shortName(best.name)} is too small to see.`;
  }
  const ratio = rules.score / best.score;
  return `The rules pick ${shortName(rules.name)}, with ${ratio < 10 ? ratio.toFixed(1) : Math.round(ratio)}× the distortion of ${shortName(best.name)}.`;
}

const REGION_LABEL = { tropic: 'tropical band', mid: 'mid-latitude band', polar: 'polar band' };
const LEVEL_LABEL = { world: 'world scale', overview: 'continental scale', regional: 'regional scale', local: 'local scale' };

/** One-line reason for an automatic switch from `prev` to `next`. */
export function switchReason(prev, next, lat, zoom, hysteresis) {
  const { lat: L, zoom: Z } = switchPoints(hysteresis);
  const ns = lat < 0 ? 'S' : 'N';
  if (prev.priority !== next.priority) {
    return `Priority changed to preserve ${next.priority}`;
  }
  if (prev.level !== next.level) {
    const order = ['world', 'overview', 'regional', 'local'];
    const zoomedIn = order.indexOf(next.level) > order.indexOf(prev.level);
    const key = {
      'world>overview': 'worldToOverview', 'overview>world': 'overviewToWorld',
      'overview>regional': 'overviewToRegional', 'regional>overview': 'regionalToOverview',
      'regional>local': 'regionalToLocal', 'local>regional': 'localToRegional',
    }[`${prev.level}>${next.level}`];
    const at = key ? ` ${zoomedIn ? 'past' : 'below'} ${fmtZoom(Z[key])}` : '';
    return `Zoomed ${zoomedIn ? 'in' : 'out'}${at} into ${LEVEL_LABEL[next.level]}`;
  }
  if (prev.region !== next.region) {
    const key = {
      'tropic>mid': 'tropicToMid', 'mid>tropic': 'midToTropic',
      'mid>polar': 'midToPolar', 'polar>mid': 'polarToMid',
    }[`${prev.region}>${next.region}`];
    return `Crossed ${fmtLat(L[key])}${ns} into the ${REGION_LABEL[next.region]}`;
  }
  if (prev.south !== next.south) return `Crossed into the ${next.south ? 'southern' : 'northern'} hemisphere`;
  return 'Projection changed';
}

/**
 * What would change the projection next: one entry per direction, e.g.
 * { action: 'Pan poleward past 65°', result: 'Polar stereographic', changes: true }.
 * `changes` is false when crossing that threshold keeps the same projection
 * (e.g. latitude bands do not matter at world scale).
 */
export function nextSwitches(family, hysteresis) {
  const { lat: L, zoom: Z } = switchPoints(hysteresis);
  const out = [];
  const add = (action, nextFamily) => {
    const now = describe(family);
    const then = describe(nextFamily);
    out.push({ action, result: then.name, changes: now.id !== then.id });
  };
  const withRegion = (region) => ({ ...family, region });
  const withLevel = (level) => ({ ...family, level });

  if (family.region === 'tropic') add(`Pan poleward past ${fmtLat(L.tropicToMid)}`, withRegion('mid'));
  if (family.region === 'mid') {
    add(`Pan equatorward below ${fmtLat(L.midToTropic)}`, withRegion('tropic'));
    add(`Pan poleward past ${fmtLat(L.midToPolar)}`, withRegion('polar'));
  }
  if (family.region === 'polar') add(`Pan equatorward below ${fmtLat(L.polarToMid)}`, withRegion('mid'));

  const zoomSteps = {
    world: [['in', 'worldToOverview', 'overview']],
    overview: [['out', 'overviewToWorld', 'world'], ['in', 'overviewToRegional', 'regional']],
    regional: [['out', 'regionalToOverview', 'overview'], ['in', 'regionalToLocal', 'local']],
    local: [['out', 'localToRegional', 'regional']],
  }[family.level];
  for (const [dir, key, level] of zoomSteps) {
    add(`Zoom ${dir} ${dir === 'in' ? 'past' : 'below'} ${fmtZoom(Z[key])}`, withLevel(level));
  }
  return out;
}
