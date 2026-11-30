// Does adaptive projection selection measurably reduce distortion compared to
// a single fixed projection? (Research question iv in the project proposal.)
//
// Scores every strategy over the same set of views: each listed city at five
// zoom levels, for both priorities. Strategies:
//   - MEEP rules      the band/zoom rules (rules.js), as the map uses them
//   - MEEP measured   the lowest-scoring projection for each view (scoring.js)
//   - each of the 13 projections, fixed for every view
//
//   node scripts/evaluate.js              (or: npm run evaluate)
//   node scripts/evaluate.js --out FILE   also write the report to FILE

import { writeFileSync } from 'node:fs';
import { PLACES } from '../src/data/search.js';
import { selectFamily, zoomLevel } from '../src/engine/rules.js';
import { CATALOG, buildProjection, catalogFamily } from '../src/engine/projections.js';
import { familyKey, sampleGround, scoreCandidates, scoreProjection } from '../src/engine/scoring.js';

const W = 1280;
const H = 760;
const ZOOMS = [0.55, 0.8, 1.5, 3, 6]; // one per scale level, plus a second regional one
const PRIORITIES = ['shape', 'area'];

const views = [];
for (const priority of PRIORITIES) {
  for (const [name, [lat, lon]] of Object.entries(PLACES)) {
    for (const zoom of ZOOMS) views.push({ name, lat, lon, zoom, priority });
  }
}

// Truly fixed baselines: one projection, one central meridian (0°), for every
// view: what a conventional web or atlas map does. (The catalog rows below are
// "fixed type" only: they are still re-centred on each view.)
const FIXED = [
  ['Mercator, fixed at 0°', 'shape/tropic'],
  ['Robinson, fixed at 0°', 'shape/world'],
  ['Equal Earth, fixed at 0°', 'area/world'],
  ['Mollweide, fixed at 0°', 'area/overview'],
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
  const rulesKey = familyKey(selectFamily(v.priority, v.lat, v.zoom, null));
  // Measured = best score per view, ignoring the stickiness the live map adds.
  return { ...v, byKey, rules: byKey[rulesKey], measured: scores[0] };
});
const ms = performance.now() - t0;

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const fmt = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : '∞');
const pct = (x) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : '∞');

function strategyRows(rows) {
  const strategies = [
    ['**MEEP measured**', (r) => r.measured],
    ['**MEEP rules**', (r) => r.rules],
    ...FIXED.map(([label]) => [`_${label}_`, (r) => r.byKey[label]]),
    ...CATALOG.map((c) => [`${c.name}, re-centred`, (r) => r.byKey[c.key]]),
  ];
  return strategies
    .map(([label, pick]) => {
      const picked = rows.map(pick);
      return { label, score: mean(picked.map((p) => p.score)), angle: mean(picked.map((p) => p.angle)), area: mean(picked.map((p) => p.area)) };
    })
    .sort((a, b) => a.score - b.score);
}

const out = [];
out.push('# MEEP distortion evaluation', '');
out.push(
  `${views.length} views: ${Object.keys(PLACES).length} cities × ${ZOOMS.length} zooms (${ZOOMS.join(', ')}) × 2 priorities, ` +
    `${W}×${H} viewport, ${scoreCandidates(views[0], W, H).length} candidate projections. ` +
    `Score = weighted mean of shape error ln(a/b) and size error |ln(ab/G²)| over an 8×5 grid of points in view (lower is better; see src/engine/scoring.js). ` +
    `Scored in ${(ms / 1000).toFixed(1)} s.`,
  '',
);

for (const priority of PRIORITIES) {
  const rows = results.filter((r) => r.priority === priority);
  out.push(`## Priority: preserve ${priority}`, '');
  out.push('| Strategy | Score | Mean angle error | Mean area error |', '|---|---:|---:|---:|');
  for (const s of strategyRows(rows)) out.push(`| ${s.label} | ${fmt(s.score)} | ${fmt(s.angle, 1)}° | ${pct(s.area)} |`);
  const agree = rows.filter((r) => r.rules.key === r.measured.key).length;
  out.push('', `Rules pick the measured best in ${agree} of ${rows.length} views (${pct(agree / rows.length)}).`, '');

  out.push('**By scale level** (mean score; lower is better)', '');
  out.push('| Level | Zoom | Rules | Measured | Best truly fixed projection | Measured usually picks |', '|---|---:|---:|---:|---|---|');
  for (const zoom of ZOOMS) {
    const z = rows.filter((r) => r.zoom === zoom);
    const fixed = strategyRows(z).filter((s) => s.label.startsWith('_'))[0];
    const counts = {};
    for (const r of z) counts[r.measured.name] = (counts[r.measured.name] ?? 0) + 1;
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n, c]) => `${n} (${c})`).join(', ');
    out.push(
      `| ${zoomLevel(zoom)} | ${zoom} | ${fmt(mean(z.map((r) => r.rules.score)))} | ${fmt(mean(z.map((r) => r.measured.score)))} | ${fixed.label} ${fmt(fixed.score)} | ${top} |`,
    );
  }
  out.push('');
}

const report = out.join('\n');
console.log(report);
const outIndex = process.argv.indexOf('--out');
if (outIndex > 0) {
  writeFileSync(process.argv[outIndex + 1], `${report}\n`);
  console.error(`Wrote ${process.argv[outIndex + 1]}`);
}
