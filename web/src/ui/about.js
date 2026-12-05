// The About page: how MEEP chooses a projection, what each projection is good
// for, and how distortion is measured.
//
// Every threshold, weight, margin and example value on the page is read from
// the code the map itself runs (rules.js, modes.js, scoring.js, ...), or
// computed with it when the page opens, so the page cannot drift out of date.

import { BASE, switchPoints } from '../engine/rules.js';
import { CATALOG, buildProjection, describe, scaleFor } from '../engine/projections.js';
import { distortionAt } from '../engine/distortion.js';
import { MIN_VISIBLE_GAIN, SAMPLE_GRID, WEIGHTS } from '../engine/scoring.js';
import { designedFor } from '../engine/explain.js';
import { DETAIL_LEVELS } from '../data/loader.js';
import { MODES } from '../modes.js';

const EARTH_RADIUS_KM = 6371;

/** Kilometres across the map's width at a zoom (zoom 1 = 7,000 km, as in the Python prototype). */
export const kmAcross = (zoom) => (1000 * EARTH_RADIUS_KM) / scaleFor(zoom, 1000); // 1000 px wide: px / (px per km)

const deg = (v) => `${Number(v.toFixed(1))}°`;
const zoomText = (v) => `${Number(v.toFixed(2))}×`;
const km = (v) => `${Math.round(v / 10) * 10}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const shortName = (name) => name.replace(/\s*\(.*\)/, '');
const propertyOf = (name) => name.match(/\(([^)]+)\)/)[1];
const tag = (property) => `<span class="tag" data-kind="${property}">${property}</span>`;

const LEVELS = [
  ['world', 'World'],
  ['overview', 'Continental'],
  ['regional', 'Regional'],
  ['local', 'Local'],
];
const BANDS = [
  ['tropic', 'Tropics'],
  ['mid', 'Mid-latitudes'],
  ['polar', 'Polar'],
];

/**
 * What each projection is good at, what to watch out for, and a view where
 * the rules choose it (checked by tests/about.test.js).
 */
export const PROJECTION_NOTES = {
  'shape/world': {
    good: 'A familiar picture of the whole world. Shapes and sizes are both a little off everywhere, but nothing is badly wrong.',
    watch: 'Nothing is exactly true: it is neither conformal nor equal-area. The poles are drawn as lines.',
    view: { lat: 20, lon: 0, zoom: 0.5 },
  },
  'area/world': {
    good: 'Comparing sizes across the whole world: Africa really is 14 times the size of Greenland here.',
    watch: 'Shapes shear toward the left and right edges and at high latitudes.',
    view: { lat: 20, lon: 0, zoom: 0.5 },
  },
  'shape/overview': {
    good: 'Continent-sized views at low and middle latitudes. It looks like Mercator but keeps the poles on the map.',
    watch: 'A compromise: sizes still grow toward the poles (less than Mercator), and angles are not exactly true.',
    view: { lat: 20, lon: 20, zoom: 0.75 },
  },
  'area/overview': {
    good: 'Showing how something is spread across a hemisphere or continent (population, climate, land cover) with true areas.',
    watch: 'Shapes are squashed toward its oval edge.',
    view: { lat: 20, lon: 20, zoom: 0.75 },
  },
  'shape/tropic': {
    good: 'Regions near the equator. Shapes and directions are true, and close to the equator sizes are nearly true too.',
    watch: 'Sizes grow quickly away from the equator: everything at 60° is drawn 4 times too big (see the worked example below).',
    view: { lat: 3, lon: 110, zoom: 1.5 },
  },
  'area/tropic': {
    good: 'Comparing areas within the tropics.',
    watch: 'Shapes are flattened north–south more and more away from the equator.',
    view: { lat: 3, lon: 110, zoom: 1.5 },
  },
  'shape/mid': {
    good: 'Mid-latitude regions that are wide from east to west: the United States, Europe, China. Aviation charts use it.',
    watch: 'Scale is exact only along its two standard parallels and grows slowly away from them.',
    view: { lat: 40, lon: -98, zoom: 1.5 },
  },
  'area/mid': {
    good: 'Maps of data over mid-latitude countries, where true area matters (the US Census Bureau uses it).',
    watch: 'Shapes shear slightly away from its two standard parallels.',
    view: { lat: 40, lon: -98, zoom: 1.5 },
  },
  'shape/polar': {
    good: 'The Arctic and Antarctic, e.g. sea-ice charts. Shapes are true all around the pole.',
    watch: 'Sizes grow away from the pole: 4 times too big by the equator.',
    view: { lat: 75, lon: -40, zoom: 1.5 },
  },
  'area/polar': {
    good: 'Comparing areas around a pole, such as how far sea ice extends.',
    watch: 'Shapes shear more and more away from the pole.',
    view: { lat: -80, lon: 0, zoom: 1.5 },
  },
  'shape/local/tm': {
    good: 'Close-ups near the equator. It is the basis of the UTM grid used for topographic maps.',
    watch: 'Only accurate in a strip along its central meridian, which is the whole view at this zoom.',
    view: { lat: 1.35, lon: 103.8, zoom: 6 },
  },
  'shape/local/azimuthal': {
    good: 'Close-ups anywhere away from the equator. Shapes are true, and scale is within 1% for about 1,100 km around the centre.',
    watch: 'Sizes grow slowly with distance from the centre, which barely matters at this zoom.',
    view: { lat: 60.4, lon: 5.3, zoom: 6 },
  },
  'area/local/azimuthal': {
    good: 'Close-ups where true area matters. Europe’s official statistics grid uses it.',
    watch: 'Shapes shear slightly with distance from the centre.',
    view: { lat: 37.8, lon: -122.4, zoom: 6 },
  },
};

/** A link to a view on the map, opened in Learn mode so the panel explains it. */
export function viewHash({ lat, lon, zoom }, priority) {
  return `#lat=${lat}&lon=${lon}&z=${zoom}&p=${priority}&mode=learn&t=1&lock=`;
}

function rulesTable() {
  const cell = (priority, region, level) => {
    const { name } = describe({ priority, region, level, south: false });
    return `<span class="pname">${shortName(name)}</span>`;
  };
  const rows = BANDS.map(
    ([region, label]) =>
      `<tr><th scope="row">${label}</th>${LEVELS.map(
        ([level]) => `<td>${cell('shape', region, level)}<span class="sep">or</span>${cell('area', region, level)}</td>`,
      ).join('')}</tr>`,
  ).join('');
  return `<table class="about-table rules-grid">
    <thead><tr><th></th>${LEVELS.map(([, label]) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <p class="small muted">Each cell: the projection for <strong>Preserve: Shape</strong>, then for <strong>Preserve: Area</strong>.</p>`;
}

function bandsAndLevels() {
  const { lat, zoom } = BASE;
  return `<div class="two-col">
    <div>
      <h4>1. Latitude band of the map centre</h4>
      <ul>
        <li><strong>Tropics:</strong> within ${deg(lat.mid)} of the equator</li>
        <li><strong>Mid-latitudes:</strong> ${deg(lat.mid)} to ${deg(lat.polar)}</li>
        <li><strong>Polar:</strong> beyond ${deg(lat.polar)}</li>
      </ul>
    </div>
    <div>
      <h4>2. Zoom level</h4>
      <ul>
        <li><strong>World:</strong> zoom ${zoomText(zoom.overview)} or less (${km(kmAcross(zoom.overview))} km or more across)</li>
        <li><strong>Continental:</strong> up to ${zoomText(zoom.regional)} (${km(kmAcross(zoom.regional))} km)</li>
        <li><strong>Regional:</strong> up to ${zoomText(zoom.local)} (${km(kmAcross(zoom.local))} km)</li>
        <li><strong>Local:</strong> ${zoomText(zoom.local)} and closer</li>
      </ul>
    </div>
  </div>
  <p class="small muted">Zoom 1× shows ${km(kmAcross(1))} km across the map’s width, the same as the Python prototype.</p>`;
}

function hysteresisTable() {
  const factors = [
    ['Python prototype', 1],
    [`Use mode (${MODES.use.hysteresis}×)`, MODES.use.hysteresis],
    [`Learn mode (${MODES.learn.hysteresis}×)`, MODES.learn.hysteresis],
  ];
  const rows = [
    ['Tropics ↔ mid-latitudes', BASE.lat.mid, 'tropicToMid', 'midToTropic', 'lat'],
    ['Mid-latitudes ↔ polar', BASE.lat.polar, 'midToPolar', 'polarToMid', 'lat'],
    ['World ↔ continental', BASE.zoom.overview, 'worldToOverview', 'overviewToWorld', 'zoom'],
    ['Continental ↔ regional', BASE.zoom.regional, 'overviewToRegional', 'regionalToOverview', 'zoom'],
    ['Regional ↔ local', BASE.zoom.local, 'regionalToLocal', 'localToRegional', 'zoom'],
  ];
  const fmt = (group, v) => (group === 'lat' ? deg(v) : zoomText(v));
  const body = rows
    .map(
      ([label, nominal, out, back, group]) =>
        `<tr><th scope="row">${label}</th><td>${fmt(group, nominal)}</td>${factors
          .map(([, h]) => {
            const p = switchPoints(h)[group];
            return `<td>${fmt(group, p[out])} / ${fmt(group, p[back])}</td>`;
          })
          .join('')}</tr>`,
    )
    .join('');
  return `<table class="about-table">
    <thead><tr><th></th><th scope="col">Threshold</th>${factors.map(([l]) => `<th scope="col">${l}</th>`).join('')}</tr></thead>
    <tbody>${body}</tbody>
  </table>
  <p class="small muted">Each switch point is shown as “going out / coming back”: going toward the pole or zooming in, then
  returning. Between the two, the map keeps whichever projection it already has.</p>`;
}

function projectionCards() {
  return CATALOG.map(({ key, name, family }) => {
    const notes = PROJECTION_NOTES[key];
    const property = propertyOf(name);
    return `<article class="proj-card">
      <h4>${shortName(name)} ${tag(property)}</h4>
      <p class="small muted">MEEP uses it for ${designedFor(family)}, preserving ${family.priority}.</p>
      <p><strong>Good for:</strong> ${notes.good}</p>
      <p><strong>Watch out:</strong> ${notes.watch}</p>
      <a class="see" href="${viewHash(notes.view, family.priority)}">See it on the map →</a>
    </article>`;
  }).join('');
}

/** Area factor and angle error at a few latitudes, measured live with the map's own code. */
function workedExample() {
  const W = 1000;
  const H = 700;
  const center = { lat: 0, lon: 0 };
  const mercator = buildProjection({ priority: 'shape', region: 'tropic', level: 'regional', south: false }, center, 1, W, H);
  const robinson = buildProjection({ priority: 'shape', region: 'mid', level: 'world', south: false }, center, 1, W, H);
  const equalEarth = buildProjection({ priority: 'area', region: 'mid', level: 'world', south: false }, center, 1, W, H);
  const rows = [0, 30, 60]
    .map((lat) => {
      const cells = [mercator, robinson, equalEarth].map((p) => {
        const d = distortionAt(p, 0, lat);
        return `<td>×${d.area.toFixed(2)}</td><td>${d.angle.toFixed(1)}°</td>`;
      });
      return `<tr><th scope="row">${lat}°</th>${cells.join('')}</tr>`;
    })
    .join('');
  return `<table class="about-table">
    <thead>
      <tr><th rowspan="2">Latitude</th><th colspan="2" scope="colgroup">Mercator ${tag('conformal')}</th><th colspan="2" scope="colgroup">Robinson ${tag('compromise')}</th><th colspan="2" scope="colgroup">Equal Earth ${tag('equal-area')}</th></tr>
      <tr><th>Area</th><th>Angles</th><th>Area</th><th>Angles</th><th>Area</th><th>Angles</th></tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <p class="small muted">Computed when this page opened, with the same function the Learn panel uses. Mercator’s area
  factor at 60° is 1/cos²(60°) = 4, and its angles are always true. Equal Earth keeps area ×1 and pays in angles.</p>`;
}

function modesTable() {
  const row = (label, fn) => `<tr><th scope="row">${label}</th><td>${fn(MODES.use)}</td><td>${fn(MODES.learn)}</td></tr>`;
  const yes = (v) => (v ? 'On' : 'Off');
  return `<table class="about-table">
    <thead><tr><th></th><th scope="col">Use</th><th scope="col">Learn</th></tr></thead>
    <tbody>
      ${row('Rule margins (hysteresis)', (m) => `${m.hysteresis}× the Python margins`)}
      ${row('Measured selector switches when', (m) => `the new projection scores ${Math.round(m.scoreMargin * 100)}% lower`)}
      ${row('Morph between projections', (m) => `${m.transitionMs} ms`)}
      ${row('Labels', (m) => yes(m.layers.labels))}
      ${row('Distortion circles', (m) => yes(m.layers.tissot))}
      ${row('Explanation panel and lock', (m) => yes(m.panel))}
    </tbody>
  </table>`;
}

const SECTIONS = [
  ['overview', 'What MEEP does'],
  ['rules', 'The rules'],
  ['projections', 'The 13 projections'],
  ['distortion', 'Measuring distortion'],
  ['measured', 'Choosing by measurement'],
  ['modes', 'Use and Learn'],
  ['data', 'Map data'],
];

/** The page's HTML. Pure, so tests can check it. */
export function aboutHtml() {
  const n = SAMPLE_GRID[0] * SAMPLE_GRID[1];
  return `
<nav class="about-toc" aria-label="On this page">
  <div class="eyebrow">On this page</div>
  <ol>${SECTIONS.map(([id, label]) => `<li><a href="#about-${id}" data-scroll>${label}</a></li>`).join('')}</ol>
</nav>

<div class="about-main">
  <section id="about-overview">
    <h2>What MEEP does</h2>
    <p class="lede">Every flat map of the Earth distorts something: shapes, sizes, or both. No single projection is best
    everywhere, so MEEP (Most Equal Earth Projection) changes projection as you move and zoom, picking one that suits
    the part of the Earth on screen.</p>
    <p>You choose what matters more with <strong>Preserve</strong>:</p>
    <ul>
      <li><strong>Shape</strong> favours <em>conformal</em> projections: angles are true, so small outlines keep their shape,
      but sizes can stretch.</li>
      <li><strong>Area</strong> favours <em>equal-area</em> projections: every region keeps its true relative size, but
      shapes can be inconsistent.</li>
    </ul>
    <p>And how MEEP chooses with <strong>Choose by</strong>: fixed <a href="#about-rules" data-scroll>rules</a>
    (the default), or by <a href="#about-measured" data-scroll>measuring</a> every projection’s distortion over the view.</p>
    <p>Every projection is re-centred on the exact map centre every frame, so the least distorted part of the map is
    always where you are looking.</p>
  </section>

  <section id="about-rules">
    <h2>The rules</h2>
    <p>The rules are based on previous cartography work. They look at two things:</p>
    ${bandsAndLevels()}
    <h4>3. Pick the projection for that band and level</h4>
    ${rulesTable()}
    <h4>Why these choices</h4>
    <ul>
      <li><strong>World and continental scale:</strong> the view spans so much of the globe that no projection fits it
      well, so MEEP uses whole-world projections that spread the error out evenly.</li>
      <li><strong>Regional scale:</strong> fit a simple surface to the band in view. A <em>cylinder</em> touches the globe
      along the equator (tropics), a <em>cone</em> cuts it along two parallels (mid-latitudes), and a <em>plane</em> touches
      it at the pole (polar). The cone’s two standard parallels follow the map centre: 8° either side of it, kept within
      the mid-latitude band.</li>
      <li><strong>Local scale:</strong> a plane touching the globe at the map centre. Near the equator, Shape uses
      Transverse Mercator, a cylinder wrapped along the meridian through the centre.</li>
    </ul>
    <h4>Hysteresis: no flickering at a boundary</h4>
    <p>If the map switched exactly at 25°, a centre sitting near 25° would flicker between two projections while you
    pan. So each threshold has two switch points: going out, the map waits until you are a little past the threshold;
    coming back, it waits until you are a little past it the other way. Each mode scales them:</p>
    ${hysteresisTable()}
    <p class="small muted">A jump (a search result or a link) can cross several thresholds at once. The rules then repeat
    until the choice stops changing, so the map lands on the right projection straight away.</p>
  </section>

  <section id="about-projections">
    <h2>The 13 projections</h2>
    <p>Each projection preserves one of three things. ${tag('conformal')} keeps angles and local shapes true.
    ${tag('equal-area')} keeps areas true. ${tag('compromise')} keeps neither exactly, but limits both errors.</p>
    <div class="proj-grid">${projectionCards()}</div>
  </section>

  <section id="about-distortion">
    <h2>Measuring distortion</h2>
    <p>MEEP measures distortion numerically from each projection, the same way for all 13. The method is <em>Tissot’s indicatrix</em>: 
    draw a tiny circle on the ground and see what shape it becomes on the map.</p>
    <ol class="steps">
      <li><strong>Step a tiny distance east and north.</strong> MEEP projects four points about 110 m east, west,
      north and south of the point, and measures how far apart they land on screen. Dividing by the true ground distance
      (and by the map’s nominal scale, so 1 means true scale) gives a 2×2 matrix, the <em>Jacobian</em> <var>J</var>.</li>
      <li><strong>Find the ellipse.</strong> A tiny circle becomes an ellipse whose semi-axes <var>a</var> ≥ <var>b</var>
      are the singular values of <var>J</var>: the largest and smallest stretch in any direction.</li>
      <li><strong>Read off the two kinds of distortion.</strong>
        <div class="formula">area factor = <var>a</var> · <var>b</var> <span class="muted">(1 = true area)</span></div>
        <div class="formula">angle error = 2 · arcsin((<var>a</var> − <var>b</var>) / (<var>a</var> + <var>b</var>))
        <span class="muted">(0° = true angles)</span></div>
        A conformal projection has <span class="nowrap"><var>a</var> = <var>b</var></span> everywhere (circles stay circles,
        at varying sizes). An equal-area one has <span class="nowrap"><var>a</var> · <var>b</var> = 1</span> everywhere
        (circles become ellipses of the same area).</li>
    </ol>
    <h4>Worked example</h4>
    ${workedExample()}
    <p>In Learn mode, the <strong>Distortion</strong> panel shows these two numbers at the map centre and under your
    cursor, and the <strong>distortion circles</strong> draw the ellipses themselves: identical circles on the ground,
    so any stretching or change of size you see on the map is the projection’s.</p>
  </section>

  <section id="about-measured">
    <h2>Choosing by measurement</h2>
    <p>With <strong>Choose by: Measured</strong>, MEEP ignores the rules and scores all 13 projections on the current
    view, then uses the lowest score.</p>
    <ol class="steps">
      <li><strong>Sample the view.</strong> Take a grid of ${SAMPLE_GRID[0]} × ${SAMPLE_GRID[1]} = ${n} points spread over the
      map. Every projection is scored on the same ${n} places on the ground.</li>
      <li><strong>Measure the ellipse</strong> (<var>a</var>, <var>b</var>) at each point, as above.</li>
      <li><strong>Shape error</strong> at a point:
        <div class="formula">ln(<var>a</var> / <var>b</var>) <span class="muted">(0 when angles are true)</span></div></li>
      <li><strong>Size error</strong> at a point:
        <div class="formula">| ln(<var>a</var> · <var>b</var> / <var>G</var>²) | <span class="muted">(0 when every point is scaled
        alike)</span></div>
        <var>G</var> is the typical scale over the view (the geometric mean). Dividing by it means the score measures how
        unevenly sizes vary across the view, not the zoom itself.</li>
      <li><strong>Score</strong> = the average over all points of (shape weight × shape error + size weight × size error).
      Lower is better.
        <table class="about-table narrow">
          <thead><tr><th>Preserve</th><th scope="col">Shape weight</th><th scope="col">Size weight</th></tr></thead>
          <tbody>
            <tr><th scope="row">Shape</th><td>${WEIGHTS.shape.shape}</td><td>${WEIGHTS.shape.size}</td></tr>
            <tr><th scope="row">Area</th><td>${WEIGHTS.area.shape}</td><td>${WEIGHTS.area.size}</td></tr>
          </tbody>
        </table>
      </li>
      <li><strong>Only switch when it’s clearly better.</strong> MEEP keeps the current projection unless another scores
      at least ${Math.round(MODES.use.scoreMargin * 100)}% lower (Use mode) or ${Math.round(MODES.learn.scoreMargin * 100)}% lower
      (Learn mode), <em>and</em> by at least ${MIN_VISIBLE_GAIN} in absolute terms, about a 0.3% error, so the gain is
      big enough to see.</li>
    </ol>
    <p>Learn mode shows all 13 scores for the current view, whichever way MEEP is choosing.</p>
    <h4>Do the rules help?</h4>
    <p>Averaged over 320 test views (<code>npm run evaluate</code>, full report in <code>EVALUATION.md</code>), the
    measured choice distorts the view about 8× less than the best single fixed projection when preserving shape, and
    19× less when preserving area. The rules beat a fixed projection for area but not for shape. They lose mainly at
    world and continental zoom, where a conic or view-centred projection fits the view better than a whole-world
    map. The score only measures distortion. It doesn’t count how familiar a map looks.</p>
  </section>

  <section id="about-modes">
    <h2>Use and Learn</h2>
    <p>Both modes run the same engine with different settings:</p>
    ${modesTable()}
  </section>

  <section id="about-data">
    <h2>Map data</h2>
    <ul>
      <li><strong>Coastlines and borders:</strong> <a href="https://www.naturalearthdata.com" target="_blank" rel="noopener">Natural
      Earth</a> (public domain) at three levels of detail. The coarsest is used below zoom ${zoomText(DETAIL_LEVELS['50m'].enter)},
      a finer one up to ${zoomText(DETAIL_LEVELS['10m'].enter)}, and the finest beyond. The finest level is split into
      10° tiles and only the tiles on screen are downloaded.</li>
      <li><strong>Places:</strong> <a href="https://www.geonames.org" target="_blank" rel="noopener">GeoNames</a>
      (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>), every city of
      15,000+ people, built into the site so search works without a server.</li>
    </ul>
  </section>
</div>`;
}

/**
 * Wire the About tab. It is a page over the map, not a mode: the map keeps its
 * state underneath, and Use / Learn return to it.
 */
export function createAbout(root, { store }) {
  const page = root.querySelector('#about');
  const body = page.querySelector('.about-body');
  const aboutButton = root.querySelector('[data-page="about"]');
  const modeButtons = root.querySelectorAll('[data-mode]');
  let built = false;

  const isOpen = () => document.body.dataset.page === 'about';
  const setPressed = () => {
    aboutButton.setAttribute('aria-pressed', String(isOpen()));
    for (const b of modeButtons) b.setAttribute('aria-pressed', String(!isOpen() && b.dataset.mode === store.get().mode));
  };

  function open() {
    if (!built) {
      body.innerHTML = aboutHtml();
      built = true;
    }
    document.body.dataset.page = 'about';
    page.hidden = false;
    setPressed();
    page.focus({ preventScroll: true });
  }

  function close() {
    if (!isOpen()) return;
    delete document.body.dataset.page;
    page.hidden = true;
    setPressed();
  }

  aboutButton.addEventListener('click', open);
  for (const b of modeButtons) b.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) close();
  });
  page.addEventListener('click', (e) => {
    const link = e.target.closest('a');
    if (!link) return;
    if (link.hasAttribute('data-scroll')) {
      // In-page links: scroll inside the page instead of changing the map's URL.
      e.preventDefault();
      page.querySelector(link.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (link.getAttribute('href').startsWith('#lat=')) {
      close(); // "See it on the map": the hash change moves the map
    }
  });

  return { isOpen, close };
}
