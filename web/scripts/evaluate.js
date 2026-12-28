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
// Then, for both priorities, a sweep of the score weights: the preserved
// property keeps weight 1 and the other one (the "off weight" w, 0.35 in
// scoring.js) is varied. For each w: the angle and area error of the projection
// MEEP would pick, which projections win, how often the pick matches the current
// weight's, how often Shape and Area pick differently, and how the live map
// behaves. Figures are saved as PNGs (title, key and graph), with a longer
// explanation of each, for figure captions, in explanations.txt.
//
//   node scripts/evaluate.js                     (or: npm run evaluate)
//   node scripts/evaluate.js --out FILE          also write the report to FILE
//   node scripts/evaluate.js --per-cell N        views per band x level cell (default 200)
//   node scripts/evaluate.js --sessions N        simulated sessions per priority (default 40)
//   node scripts/evaluate.js --steps N           frames per session (default 150)
//   node scripts/evaluate.js --seed S            random seed (default 1)
//   node scripts/evaluate.js --weights LIST      off weights to sweep (default 0,0.05,0.1,0.2,0.35,0.5,0.75,1)
//   node scripts/evaluate.js --plots DIR         where to write the PNG figures (default web/eval-plots)
//   node scripts/evaluate.js --no-plots          skip writing the figures

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, LEVEL_NAMES, band, zoomLevel } from '../src/engine/bands.js';
import { CATALOG, buildProjection, catalogFamily } from '../src/engine/projections.js';
import {
  SAMPLE_GRID,
  WEIGHTS,
  sampleGround,
  scoreCandidates,
  scoreProjection,
  selectMeasured,
} from '../src/engine/scoring.js';
import { MODES } from '../src/modes.js';
import { ZOOM_MAX, ZOOM_MIN } from '../src/state.js';
import { COLORS, LEARN_COLORS, groupedBars, heatmap, lineChart, toPng } from './figures.js';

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
const textArg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};

// Current off weight per priority (the weight of the property not being preserved).
const CURRENT_W = { shape: WEIGHTS.shape.size, area: WEIGHTS.area.shape };
const SWEEP = [
  ...new Set([
    ...textArg('--weights', '0,0.05,0.1,0.2,0.35,0.5,0.75,1').split(',').map(Number),
    ...Object.values(CURRENT_W), // always include the current weights
  ]),
]
  .filter((w) => Number.isFinite(w) && w >= 0)
  .sort((a, b) => a - b);
const PLOTS_DIR = textArg('--plots', fileURLToPath(new URL('../eval-plots/', import.meta.url)));
const WRITE_PLOTS = !process.argv.includes('--no-plots');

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
// Every frame's candidate scores, per priority and session, so the weight sweep
// can replay the same sessions with other weights without re-measuring.
const sessionLog = Object.fromEntries(PRIORITIES.map((p) => [p, []]));
const t1 = performance.now();
for (const priority of PRIORITIES) {
  for (let s = 0; s < SESSIONS; s++) {
    let v = randomStart();
    const current = Object.fromEntries(modeNames.map((m) => [m, null])); // each mode's current pick
    const sessionFrames = [];
    sessionLog[priority].push(sessionFrames);
    for (let i = 0; i < STEPS; i++) {
      if (i > 0) v = step(v);
      const scores = scoreCandidates({ ...v, priority }, W, H);
      sessionFrames.push(scores);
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

// --- Score weights: sweep the off weight -------------------------------------
//
// score = w_shape * shape error + w_size * size error. The preserved property
// keeps weight 1 and the other one gets the off weight w. The errors themselves
// do not depend on the weights or the priority, so every view's candidates
// (measured above) are re-ranked for each w, using all views for both
// priorities, and the recorded sessions are replayed through selectMeasured.
// At the current weights this reproduces the tables above exactly.

const t2 = performance.now();
const weightsFor = (priority, w) => (priority === 'shape' ? { shape: 1, size: w } : { shape: w, size: 1 });
/** Score of a measured candidate under other weights (guards 0 × ∞ = NaN). */
const weighted = (c, wt) =>
  Number.isFinite(c.shapeError) && Number.isFinite(c.sizeError) ? wt.shape * c.shapeError + wt.size * c.sizeError : Infinity;

/** Lowest-scoring candidate under `wt`; ties keep catalog order, like scoreCandidates. */
function lowestFor(candidates, wt) {
  let best = candidates[0];
  let bestScore = weighted(best, wt);
  for (const c of candidates.slice(1)) {
    const s = weighted(c, wt);
    if (s < bestScore) {
      best = c;
      bestScore = s;
    }
  }
  return best;
}

/** Replay one priority's recorded sessions with off weight w, for one mode. */
function replay(priority, w, mode) {
  const wt = weightsFor(priority, w);
  let frames = 0;
  let lowest = 0;
  let switches = 0;
  for (const session of sessionLog[priority]) {
    let prev = null;
    for (const scores of session) {
      const ranked = scores.map((c) => ({ ...c, score: weighted(c, wt) })).sort((a, b) => a.score - b.score);
      const picked = selectMeasured(ranked, prev?.family ?? null, MODES[mode].scoreMargin);
      frames++;
      if (isLowest({ picked, best: ranked[0] })) lowest++;
      if (prev && picked.key !== prev.key) switches++;
      prev = picked;
    }
  }
  return { lowest: lowest / frames, switches: (switches / frames) * 100 };
}

const sweepViews = results.map((r) => CATALOG.map((c) => r.byKey[c.key]));
const picks = {}; // picks[priority].get(w): the lowest-scoring candidate in every view
for (const priority of PRIORITIES) {
  picks[priority] = new Map(SWEEP.map((w) => [w, sweepViews.map((cands) => lowestFor(cands, weightsFor(priority, w)))]));
}

const sweep = {}; // sweep[priority]: one row per off weight
for (const priority of PRIORITIES) {
  const ref = picks[priority].get(CURRENT_W[priority]);
  sweep[priority] = SWEEP.map((w) => {
    const p = picks[priority].get(w);
    const wins = Object.fromEntries(CATALOG.map((c) => [c.key, 0]));
    for (const c of p) wins[c.key] += 1 / p.length;
    return {
      w,
      angle: mean(p.map((c) => c.angle)),
      area: mean(p.map((c) => c.area)),
      same: p.filter((c, k) => c.key === ref[k].key).length / p.length,
      wins,
      live: Object.fromEntries(modeNames.map((m) => [m, replay(priority, w, m)])),
    };
  });
}

// Shape vs Area at the same off weight: do they pick differently, and what does each gain?
const contrast = SWEEP.map((w) => {
  const s = picks.shape.get(w);
  const a = picks.area.get(w);
  return {
    w,
    differ: s.filter((c, k) => c.key !== a[k].key).length / s.length,
    shapeAngle: mean(s.map((c) => c.angle)),
    areaAngle: mean(a.map((c) => c.angle)),
    shapeArea: mean(s.map((c) => c.area)),
    areaArea: mean(a.map((c) => c.area)),
  };
});
const sweepMs = performance.now() - t2;

const offName = { shape: 'area', area: 'shape' };
const wCell = (priority, w) => (w === CURRENT_W[priority] ? `**${w} (current)**` : `${w}`);
const topWins = (wins) =>
  CATALOG.map((c) => [c.name, wins[c.key]])
    .filter(([, v]) => v > 0)
    .sort((x, y) => y[1] - x[1])
    .slice(0, 2)
    .map(([name, v]) => `${short(name)} (${Math.round(v * 100)}%)`)
    .join(', ');

out.push('## Score weights', '');
out.push(
  'score = w_shape · shape error + w_area · area error. The preserved property keeps weight 1 and the other one gets the ' +
    `off weight w (currently ${CURRENT_W.shape} for Shape and ${CURRENT_W.area} for Area; WEIGHTS in src/engine/scoring.js). ` +
    `Each row re-ranks the same ${results.length} views (all of them for both priorities, since the errors do not depend on ` +
    `the priority) and replays the same ${SESSIONS} sessions × ${STEPS} frames per priority. ` +
    `Swept in ${(sweepMs / 1000).toFixed(1)} s.`,
  '',
);

for (const priority of PRIORITIES) {
  out.push(`### Preserve ${priority} (w = the ${offName[priority]} weight)`, '');
  out.push(
    '| Off weight w | Mean angle error | Mean area error | Same pick as current w | Most often best | ' +
      modeNames.map((m) => `${MODES[m].label}: shows the lowest / switches per 100 frames`).join(' | ') +
      ' |',
    '|---:|---:|---:|---:|---|' + modeNames.map(() => '---:').join('|') + '|',
  );
  for (const r of sweep[priority]) {
    const liveCells = modeNames.map((m) => `${pct(r.live[m].lowest)} / ${r.live[m].switches.toFixed(1)}`);
    out.push(
      `| ${wCell(priority, r.w)} | ${fmt(r.angle, 2)}° | ${pct(r.area)} | ${pct(r.same)} | ${topWins(r.wins)} | ${liveCells.join(' | ')} |`,
    );
  }
  out.push(
    '',
    '- **Mean angle / area error:** of the projection with the lowest score in each view, averaged over all views.',
    '- **Same pick as current w:** share of views where this w picks the same projection as the current weight. ' +
      'If it stays high over a wide range of w, the choice of w matters little.',
    '',
  );
}

out.push('### Does the priority change the pick?', '');
out.push(
  '| Off weight w | Shape and Area pick differently | Mean angle error: Shape pick vs Area pick | Mean area error: Area pick vs Shape pick |',
  '|---:|---:|---:|---:|',
);
for (const c of contrast) {
  out.push(
    `| ${wCell('shape', c.w)} | ${pct(c.differ)} | ${fmt(c.shapeAngle, 2)}° vs ${fmt(c.areaAngle, 2)}° | ${pct(c.areaArea)} vs ${pct(c.shapeArea)} |`,
  );
}
out.push(
  '',
  '- Both priorities use the same off weight in each row. At w = 1 they are identical.',
  '- If they rarely pick differently, the priority toggle has little effect: lower w to make it matter more.',
  '',
);

// --- Plots -------------------------------------------------------------------
//
// Each figure is a PNG with its title, a short reading note, a key and the
// graph (scripts/figures.js). The longer explanation of every figure, for use as
// a caption, goes in explanations.txt in the same folder.

const percentTick = (v) => `${Number((v * 100).toPrecision(3))}%`;
const isCurrent = (priority, w) => w === CURRENT_W[priority];
const wList = SWEEP.join(', ');
const nViews = results.length.toLocaleString('en-US');
const currentText =
  CURRENT_W.shape === CURRENT_W.area
    ? `the current off weight (${CURRENT_W.shape} for both priorities)`
    : `the current off weight (${CURRENT_W.shape} for Shape, ${CURRENT_W.area} for Area)`;
const STYLE = {
  shape: { color: COLORS.shape, marker: 'circle' },
  area: { color: COLORS.area, marker: 'square' },
};
const LEARN_DASH = '7 5';
// Mark the current weight with one dashed line when both priorities share it, else ring each point.
const sameCurrent = CURRENT_W.shape === CURRENT_W.area;
const currentRef = sameCurrent ? { value: CURRENT_W.shape, label: `current w = ${CURRENT_W.shape}` } : null;

const plots = {}; // file name -> { title, about: [paragraphs], svg }

const chosenRow = (priority) => sweep[priority].find((r) => isCurrent(priority, r.w));
plots['chosen.png'] = {
  title: `How often MEEP chooses each projection`,
  // subtitle: `${ sameCurrent ? `w = ${CURRENT_W.shape}` : `w = ${CURRENT_W.shape} (Shape), ${CURRENT_W.area} (Area)`}`,
  about: [
    `For each of the ${nViews} random views (stratified by latitude band and zoom level), MEEP chooses the projection with ` +
      `the lowest distortion score. Each bar is the share of views in which that projection is chosen, at ${currentText}. ` +
      'Navy bars are for Preserve shape and gold bars for Preserve area; each color sums to 100% over all projections.',
    'A projection at 0% never has the lowest score in any view. "<1%" means chosen in fewer than 1 in 100 views.',
  ],
};
plots['chosen.png'].svg = groupedBars({
  ...plots['chosen.png'],
  xTitle: 'Share of views in which it is chosen',
  rows: CATALOG.map((c) => short(c.name)),
  series: PRIORITIES.map((priority) => ({
    name: `Preserve ${priority}`,
    color: STYLE[priority].color,
    values: CATALOG.map((c) => chosenRow(priority).wins[c.key]),
  })),
});

plots['tradeoff.png'] = {
  title: "Angle vs. area error of MEEP's pick as the off weight (w) varies",
  // subtitle: [`Each marker is one off weight w, averaged over ${nViews} random views. Lower-left is better.`],
  about: [
    'The score is w_shape × shape error + w_area × area error. The property being preserved keeps weight 1 and the other ' +
      `gets the off weight w. Each marker is one value of w (${wList}).`,
    `Its position is the mean area error (x) and mean angle error (y) of the projection MEEP picks, averaged over all ${nViews} ` +
      `views. Lower-left is better. The ringed markers are ${currentText}.`,
    'Navy circles are Preserve shape and gold squares are Preserve area. Weights that lead to the same picks give the ' +
      'same point, so their markers overlap. Both lines meet at w = 1, where the two priorities weigh shape and area equally.',
  ],
};
plots['tradeoff.png'].svg = lineChart({
  ...plots['tradeoff.png'],
  xTitle: 'Mean area error of the picked projection',
  yTitle: 'Mean angle error of the picked projection',
  xFormat: percentTick,
  yFormat: (v) => `${v}°`,
  endLabels: false,
  series: PRIORITIES.map((priority, i) => ({
    name: `Preserve ${priority}`,
    ...STYLE[priority],
    points: sweep[priority].map((r, k) => {
      const current = isCurrent(priority, r.w);
      const first = k === 0;
      const last = k === sweep[priority].length - 1 && i === 0; // both series meet at w = 1: label once
      return {
        x: r.area,
        y: r.angle,
        highlight: current,
        label: current ? `w = ${r.w} (current)` : first || last ? `w = ${r.w}` : null,
      };
    }),
  })),
});

plots['agreement.png'] = {
  title: `How much MEEP's pick depends on the off weight (w)`,
  // subtitle: `Share of ${nViews} random views, for each off weight w`,
  about: [
    `For each off weight w (${wList}), over all ${nViews} views:`,
    '- "Shape: same pick as current w" (navy circles) and "Area: same pick as current w" (gold squares): the share ' +
      'of views in which this w picks the same projection as the current weight. A line that stays at 100% over a range ' +
      'of w means the choice of w within that range makes no difference.',
    '- "Shape and Area pick differently" (yellow diamonds): the share of views in which the two priorities pick ' +
      'different projections at this w. At 100% the priority toggle always changes the map; at 0% it has no effect.',
    sameCurrent ? `The dashed vertical line marks ${currentText}.` : `The rings mark ${currentText}.`,
  ],
};
plots['agreement.png'].svg = lineChart({
  ...plots['agreement.png'],
  xTitle: 'Off weight w',
  yTitle: 'Share of views',
  yFormat: (v) => `${Math.round(v * 100)}%`,
  xMax: Math.max(1, ...SWEEP),
  yMax: 1,
  refX: currentRef,
  series: [
    ...PRIORITIES.map((priority) => ({
      name: `${priority === 'shape' ? 'Shape' : 'Area'}`,
      ...STYLE[priority],
      points: sweep[priority].map((r) => ({ x: r.w, y: r.same, highlight: !sameCurrent && isCurrent(priority, r.w) })),
    })),
    {
      name: 'Shape and Area',
      color: COLORS.third,
      marker: 'diamond',
      points: contrast.map((c) => ({ x: c.w, y: c.differ })),
    },
  ],
});

plots['switching.png'] = {
  title: 'How often the live map switches projection for varying off weights (w)',
  // subtitle: `Replayed sessions: ${SESSIONS} × ${STEPS} frames per priority, for each off weight w. Lower is steadier.`,
  about: [
    `${SESSIONS} simulated sessions of ${STEPS} frames per priority are replayed for each off weight w. Each frame pans up ` +
      'to 5% of the view and zooms up to ±5%, and about 1 frame in 100 jumps to a random view (like a search or a link).',
    'Each line is one priority and mode. Preserve shape has circles (navy solid line: Use; blue dashed line: Learn) and ' +
      'Preserve area has squares (gold solid line: Use; yellow dashed line: Learn). The map keeps its current projection unless another one beats it by the mode\'s ' +
      `switch margin (${modeNames.map((m) => `${MODES[m].label} ${Number((MODES[m].scoreMargin * 100).toFixed(2))}%`).join(', ')}). ` +
      'The y value is how many of every 100 frames change projection: lower means a steadier map.',
    (sameCurrent ? `The dashed vertical line marks ${currentText}. ` : `The rings mark ${currentText}. `) +
      'The solid and dashed lines mostly overlap because both margins are small.',
  ],
};
plots['switching.png'].svg = lineChart({
  ...plots['switching.png'],
  xTitle: 'Off weight w',
  yTitle: 'Switches per 100 frames',
  endLabels: false, // the key at the top is enough; labels at the line ends crowd together
  xMax: Math.max(1, ...SWEEP),
  refX: currentRef,
  series: PRIORITIES.flatMap((priority) =>
    modeNames.map((m, k) => ({
      name: `${MODES[m].label} · preserve ${priority}`,
      ...STYLE[priority],
      // Learn: dashed, in the priority's Learn color (LEARN_COLORS in figures.js).
      ...(k === 0 ? {} : { dash: LEARN_DASH, color: LEARN_COLORS[priority] }),
      points: sweep[priority].map((r) => ({ x: r.w, y: r.live[m].switches, highlight: !sameCurrent && isCurrent(priority, r.w) })),
    })),
  ),
});

for (const priority of PRIORITIES) {
  const name = `wins-${priority}.png`;
  plots[name] = {
    title: `Preserve ${priority}: projection chosen at each off weight (w)`,
    // subtitle: `Share of ${nViews} random views in which each projection has the lowest score (w = the ${offName[priority]} weight)`,
    about: [
      `Each row is a projection and each column an off weight w (here the ${offName[priority]} weight). A cell is the share ` +
        `of the ${nViews} views in which that projection has the lowest score at that w; each column sums to 100%.`,
      'Darker cells mean more often and a dash means never chosen. The outlined column is the current weight, so it ' +
        'matches the bars in chosen.png.',
    ],
  };
  plots[name].svg = heatmap({
    ...plots[name],
    colTitle: 'Off weight w',
    rows: CATALOG.map((c) => short(c.name)),
    cols: SWEEP.map(String),
    values: CATALOG.map((c) => sweep[priority].map((r) => r.wins[c.key])),
    highlightCol: SWEEP.indexOf(CURRENT_W[priority]),
  });
}

/** Captions for every figure, for explanations.txt. */
function explanations() {
  const lines = [
    'MEEP evaluation figures',
    '',
    `Generated by scripts/evaluate.js: ${nViews} random views (${PER_CELL} per band × zoom level × priority), ` +
      `${W}×${H} viewport, ${CATALOG.length} candidate projections, seed ${SEED}. ` +
      `Live sessions: ${SESSIONS} × ${STEPS} frames per priority. Off weights swept: ${wList}.`,
  ];
  for (const [file, p] of Object.entries(plots)) {
    lines.push('', '-'.repeat(72), `${file}: ${p.title}`, '');
    for (const para of p.about) lines.push(para);
  }
  return `${lines.join('\n')}\n`;
}

if (WRITE_PLOTS) {
  mkdirSync(PLOTS_DIR, { recursive: true });
  for (const [name, p] of Object.entries(plots)) writeFileSync(join(PLOTS_DIR, name), toPng(p.svg));
  writeFileSync(join(PLOTS_DIR, 'explanations.txt'), explanations());
  out.push(`Figures: ${Object.keys(plots).join(', ')}, explained in explanations.txt (in ${PLOTS_DIR}).`, '');
  console.error(`Wrote ${Object.keys(plots).length} figures and explanations.txt to ${PLOTS_DIR}`);
}

const report = out.join('\n');
console.log(report);
const outIndex = process.argv.indexOf('--out');
if (outIndex > 0) {
  writeFileSync(process.argv[outIndex + 1], `${report}\n`);
  console.error(`Wrote ${process.argv[outIndex + 1]}`);
}
