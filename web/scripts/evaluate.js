// Which projection does each kind of view favour, and how much does picking the
// best one per view (what MEEP does) reduce distortion?
//
// Scores every catalog projection (re-centred on the view, as the map draws it)
// plus a few truly fixed baselines over random views, for both priorities.
// Views are stratified: the same number in every band x zoom level cell, so
// small cells (polar, world zoom) are not drowned out.
//   - latitude: uniform by area within the band, either hemisphere
//   - longitude: uniform
//   - zoom: log-uniform within the level's range
//
// Reports, per priority:
//   - each projection's mean distortion, and the mean of the per-view minimum
//   - which projections each band and zoom level favour
//   - how often the live map actually shows the lowest-scoring projection.
//     The live map keeps the current projection unless another one beats it by
//     the mode's scoreMargin, so this replays random sessions (pans, zooms and
//     the odd jump, frame by frame) through selectMeasured for each mode.
//
//   node scripts/evaluate.js                     (or: npm run evaluate)
//   node scripts/evaluate.js --out FILE          also write the report to FILE
//   node scripts/evaluate.js --per-cell N        views per band x level cell (default 200)
//   node scripts/evaluate.js --sessions N        simulated sessions per priority (default 40)
//   node scripts/evaluate.js --steps N           frames per session (default 150)
//   node scripts/evaluate.js --seed S            random seed (default 1)

import { writeFileSync } from 'node:fs';
import { BASE, LEVEL_NAMES, band, zoomLevel } from '../src/engine/bands.js';
import { CATALOG, buildProjection, catalogFamily } from '../src/engine/projections.js';
import { SAMPLE_GRID, sampleGround, scoreCandidates, scoreProjection, selectMeasured } from '../src/engine/scoring.js';
import { MODES } from '../src/modes.js';
import { ZOOM_MAX, ZOOM_MIN } from '../src/state.js';

const W = 1280;
const H = 760;
const PRIORITIES = ['shape', 'area'];
const LAT_MAX = 89; // state.js clamps the centre to ±89°

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? Number(process.argv[i + 1]) : fallback;
};
const PER_CELL = arg('--per-cell', 200);
const SESSIONS = arg('--sessions', 40);
const STEPS = arg('--steps', 150);
const SEED = arg('--seed', 1);

// Small seeded PRNG (mulberry32), so a report can be reproduced exactly.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);

const BANDS = {
  tropic: [0, BASE.lat.mid],
  mid: [BASE.lat.mid, BASE.lat.polar],
  polar: [BASE.lat.polar, LAT_MAX],
};
const LEVELS = {
  world: [ZOOM_MIN, BASE.zoom.overview],
  overview: [BASE.zoom.overview, BASE.zoom.regional],
  regional: [BASE.zoom.regional, ZOOM_MAX],
};

const rad = Math.PI / 180;
/** |latitude| uniform by area between lo and hi degrees, random hemisphere. */
function randomLat([lo, hi]) {
  const s = Math.sin(lo * rad) + rnd() * (Math.sin(hi * rad) - Math.sin(lo * rad));
  return ((rnd() < 0.5 ? -1 : 1) * Math.asin(s)) / rad;
}
const randomZoom = ([lo, hi]) => Math.exp(Math.log(lo) + rnd() * (Math.log(hi) - Math.log(lo)));

const views = [];
for (const priority of PRIORITIES) {
  for (const [bandName, latRange] of Object.entries(BANDS)) {
    for (const [levelName, zoomRange] of Object.entries(LEVELS)) {
      while (views.filter((v) => v.priority === priority && v.band === bandName && v.level === levelName).length < PER_CELL) {
        const v = { lat: randomLat(latRange), lon: rnd() * 360 - 180, zoom: randomZoom(zoomRange), priority };
        // band() and zoomLevel() decide the label; skip the rare draw that lands
        // exactly on a boundary and belongs to the neighbouring cell.
        v.band = band(v.lat);
        v.level = zoomLevel(v.zoom);
        if (v.band === bandName && v.level === levelName) views.push(v);
      }
    }
  }
}

// Truly fixed baselines: one projection, one central meridian (0°), for every
// view: what a conventional web or atlas map does. (The catalog rows are still
// re-centred on each view.)
const FIXED = [
  ['Mercator, fixed at 0°', 'shape/tropic'],
  ['Robinson, fixed at 0°', 'shape/world'],
  ['Equal Earth, fixed at 0°', 'area/world'],
];

function fixedProjection(key, v) {
  // Build on the 0° meridian, then shift so the view centre is mid-screen.
  const p = buildProjection(catalogFamily(key, v.lat), { lat: v.lat, lon: 0 }, v.zoom, W, H);
  const [x, y] = p([v.lon, v.lat]);
  const [tx, ty] = p.translate();
  return p.translate([tx + W / 2 - x, ty + H / 2 - y]);
}

const t0 = performance.now();
const results = views.map((v) => {
  const scores = scoreCandidates(v, W, H);
  const byKey = Object.fromEntries(scores.map((s) => [s.key, s]));
  const samples = sampleGround(v, v.zoom, W, H);
  for (const [label, key] of FIXED) byKey[label] = scoreProjection(fixedProjection(key, v), samples, v.priority);
  // Minimum = best score in this view, ignoring the stickiness the live map adds.
  return { ...v, byKey, best: scores[0] };
});
const ms = performance.now() - t0;

// --- Live selection: does the map show the lowest-scoring projection? -------
//
// A session starts at a random view and moves a little each frame, like a user
// dragging and scrolling: a pan of up to 5% of the view width and a zoom of up
// to ±5%. About 1 frame in 100 jumps to a random view (a search or a link).
// Each mode keeps its own current projection, exactly as main.js does, and
// selectMeasured decides with that mode's scoreMargin.

const walkRnd = mulberry32(SEED + 1); // separate stream: the views above stay the same
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DEG_ACROSS_AT_ZOOM_1 = 7000 / 111.2; // zoom 1 = 7,000 km across (bands.js)

function randomStart() {
  const s = 2 * walkRnd() - 1; // uniform by area over the globe
  return {
    lat: clamp(Math.asin(s) / rad, -LAT_MAX, LAT_MAX),
    lon: walkRnd() * 360 - 180,
    zoom: Math.exp(Math.log(ZOOM_MIN) + walkRnd() * (Math.log(ZOOM_MAX) - Math.log(ZOOM_MIN))),
  };
}

function step(v) {
  if (walkRnd() < 0.01) return randomStart();
  const across = DEG_ACROSS_AT_ZOOM_1 / v.zoom; // degrees of latitude across the view
  const dLat = (walkRnd() - 0.5) * 0.1 * across;
  const dLon = ((walkRnd() - 0.5) * 0.1 * across) / Math.max(0.05, Math.cos(v.lat * rad));
  return {
    lat: clamp(v.lat + dLat, -LAT_MAX, LAT_MAX),
    lon: ((v.lon + dLon + 540) % 360) - 180,
    zoom: clamp(v.zoom * Math.exp((walkRnd() - 0.5) * 0.1), ZOOM_MIN, ZOOM_MAX),
  };
}

const modeNames = Object.keys(MODES);
const live = []; // one entry per priority x mode x frame
const t1 = performance.now();
for (const priority of PRIORITIES) {
  for (let s = 0; s < SESSIONS; s++) {
    let v = randomStart();
    const current = Object.fromEntries(modeNames.map((m) => [m, null])); // each mode's current pick
    for (let i = 0; i < STEPS; i++) {
      if (i > 0) v = step(v);
      const scores = scoreCandidates({ ...v, priority }, W, H);
      for (const mode of modeNames) {
        const prev = current[mode];
        const picked = selectMeasured(scores, prev?.family ?? null, MODES[mode].scoreMargin);
        const switched = prev !== null && picked.key !== prev.key;
        live.push({ priority, mode, level: zoomLevel(v.zoom), best: scores[0], picked, switched });
        current[mode] = picked;
      }
    }
  }
}
const liveMs = performance.now() - t1;

const mean =(xs) => xs.reduce((a, b) => a + b, 0) / xs.length; // Infinity if any value is
const fmt = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : '∞');
const pct = (x) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : '∞');
const short = (name) => name.replace(/\s*\(.*\)/, '');

/** Mean score / angle / area per strategy over `rows`, and how often each catalog projection was the minimum. */
function strategyRows(rows) {
  const wins = {};
  for (const r of rows) wins[r.best.key] = (wins[r.best.key] ?? 0) + 1;
  const strategies = [
    ['**Minimum per view (MEEP)**', (r) => r.best, null],
    ...CATALOG.map((c) => [c.name, (r) => r.byKey[c.key], c.key]),
    ...FIXED.map(([label]) => [`_${label}_`, (r) => r.byKey[label], null]),
  ];
  return strategies
    .map(([label, pick, key]) => {
      const picked = rows.map(pick);
      return {
        label,
        score: mean(picked.map((p) => p.score)),
        angle: mean(picked.map((p) => p.angle)),
        area: mean(picked.map((p) => p.area)),
        wins: key ? (wins[key] ?? 0) / rows.length : null,
      };
    })
    .sort((a, b) => a.score - b.score);
}

/** Catalog projections ranked by how often they are the minimum in `rows`. */
function favourites(rows) {
  const counts = {};
  for (const r of rows) counts[r.best.name] = (counts[r.best.name] ?? 0) + 1;
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([name, n]) => `${short(name)} (${Math.round((n / rows.length) * 100)}%)`);
}

/** Catalog projection with the lowest mean score over `rows`. */
function lowestMean(rows) {
  return CATALOG.map((c) => ({ name: c.name, score: mean(rows.map((r) => r.byKey[c.key].score)) })).sort(
    (a, b) => a.score - b.score,
  )[0];
}

/** The shown projection is the lowest, or exactly ties it. */
const isLowest = (f) => f.picked.key === f.best.key || f.picked.score === f.best.score;

/** Table cells for one mode: margin, frames, share showing the lowest, extra distortion, switch rate. */
function liveRow(frames, margin) {
  const notLowest = frames.filter((f) => !isLowest(f));
  const extra = notLowest.map((f) => f.picked.score / f.best.score - 1).filter(Number.isFinite);
  const extraText = extra.length ? `+${pct(mean(extra))} / +${pct(Math.max(...extra))}` : '—';
  const switches = frames.filter((f) => f.switched).length;
  return [
    `${Number((margin * 100).toFixed(2))}%`,
    frames.length,
    pct((frames.length - notLowest.length) / frames.length),
    extraText,
    ((switches / frames.length) * 100).toFixed(1),
  ].join(' | ');
}

const zoomText = ([lo, hi]) => `${Number(lo.toFixed(2))}–${Number(hi.toFixed(2))}×`;

const out = [];
out.push('# MEEP distortion evaluation', '');
out.push(
  `${views.length} random views (${PER_CELL} per band × zoom level × ${PRIORITIES.length} priorities, seed ${SEED}), ` +
    `${W}×${H} viewport, ${CATALOG.length} candidate projections. ` +
    `Score = weighted mean of shape error ln(a/b) and size error |ln(ab/G²)| over a ${SAMPLE_GRID.join('×')} grid of points in view ` +
    `(lower is better; see src/engine/scoring.js). Scored in ${(ms / 1000).toFixed(1)} s, ` +
    `plus ${(liveMs / 1000).toFixed(1)} s for ${SESSIONS * STEPS * PRIORITIES.length} simulated frames.`,
  '',
  `Bands by |latitude| of the view centre: ${Object.entries(BANDS).map(([b, [lo, hi]]) => `${b} ${lo}–${hi}°`).join(', ')}. ` +
    `Zoom levels: ${Object.entries(LEVELS).map(([l, r]) => `${LEVEL_NAMES[l]} ${zoomText(r)}`).join(', ')}.`,
  '',
);

for (const priority of PRIORITIES) {
  const rows = results.filter((r) => r.priority === priority);
  out.push(`## Priority: preserve ${priority}`, '');

  out.push('**Average distortion of each projection** (over all views; lower is better)', '');
  out.push('| Projection | Mean score | Mean angle error | Mean area error | Lowest in |', '|---|---:|---:|---:|---:|');
  for (const s of strategyRows(rows)) {
    out.push(`| ${s.label} | ${fmt(s.score)} | ${fmt(s.angle, 1)}° | ${pct(s.area)} | ${s.wins === null ? '' : pct(s.wins)} |`);
  }
  out.push('', 'Catalog projections are re-centred on each view; _italic_ rows are fixed at 0°.', '');

  out.push('**Which projections each band and zoom level favour**', '');
  out.push(
    '| Band | Zoom level | Most often best | Runner-up | Best on average (mean score) | Mean score of the best per view |',
    '|---|---|---|---|---|---:|',
  );
  for (const b of Object.keys(BANDS)) {
    for (const l of Object.keys(LEVELS)) {
      const cell = rows.filter((r) => r.band === b && r.level === l);
      const low = lowestMean(cell);
      const [first, second = '—'] = favourites(cell);
      out.push(
        `| ${b} | ${LEVEL_NAMES[l]} | ${first} | ${second} | ${short(low.name)} (${fmt(low.score)}) | ${fmt(mean(cell.map((r) => r.best.score)))} |`,
      );
    }
  }
  out.push(
    '',
    '- **Most often best / Runner-up:** the projection with the lowest score in the most views of this band and zoom level ' +
      '(share of the views in brackets), and the one with the next most.',
    '- **Best on average:** the single projection with the lowest mean score over these views, if you had to use one for all of them.',
    '- **Mean score of the best per view:** the average of the lowest score in each view, i.e. what MEEP achieves.',
    '',
  );

  out.push('**How often the live map shows the lowest-scoring projection**', '');
  out.push(
    '| Mode | Switch margin | Frames | Shows the lowest | Extra distortion when not (mean / worst) | Switches per 100 frames |',
    '|---|---:|---:|---:|---:|---:|',
  );
  for (const mode of modeNames) {
    const frames = live.filter((f) => f.priority === priority && f.mode === mode);
    out.push(`| ${MODES[mode].label} | ${liveRow(frames, MODES[mode].scoreMargin)} |`);
  }
  out.push('', '| Zoom level | ' + modeNames.map((m) => `${MODES[m].label}: shows the lowest`).join(' | ') + ' |');
  out.push('|---|' + modeNames.map(() => '---:').join('|') + '|');
  for (const l of Object.keys(LEVELS)) {
    const cells = modeNames.map((m) => {
      const frames = live.filter((f) => f.priority === priority && f.mode === m && f.level === l);
      return frames.length ? `${pct(frames.filter(isLowest).length / frames.length)} of ${frames.length}` : '—';
    });
    out.push(`| ${LEVEL_NAMES[l]} | ${cells.join(' | ')} |`);
  }
  out.push(
    '',
    `- ${SESSIONS} simulated sessions × ${STEPS} frames: each frame pans up to 5% of the view and zooms up to ±5%; ` +
      'about 1 frame in 100 jumps to a random view, like a search or a link.',
    '- **Shows the lowest:** frames where the projection on screen has the lowest score for that view. ' +
      'It can differ because MEEP keeps the current projection until another one beats it by the switch margin.',
    '- **Extra distortion:** how much higher the shown projection scores than the lowest, in the frames where it is not the lowest.',
    '',
  );
}

const report = out.join('\n');
console.log(report);
const outIndex = process.argv.indexOf('--out');
if (outIndex > 0) {
  writeFileSync(process.argv[outIndex + 1], `${report}\n`);
  console.error(`Wrote ${process.argv[outIndex + 1]}`);
}
