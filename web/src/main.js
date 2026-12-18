// Entry point: wires state -> engine -> renderer, plus input and UI.

import './style.css';
import { createStore, stateFromHash, hashFromState } from './state.js';
import { computeView } from './engine/view.js';
import { createTransition } from './engine/transition.js';
import { distortionAt } from './engine/distortion.js';
import { measuredSwitchReason, switchReason } from './engine/explain.js';
import { familyKey } from './engine/scoring.js';
import { clipToView, visibleRadius } from './engine/projections.js';
import { fitFeature } from './engine/fit.js';
import { createRenderer } from './render/renderer.js';
import { attachInteraction } from './input/interaction.js';
import { createControls } from './ui/controls.js';
import { createLearnPanel } from './ui/learnPanel.js';
import { createSearch } from './ui/search.js';
import { createAbout } from './ui/about.js';
import { loadCountries50, loadDetail } from './data/loader.js';
import { createGazetteer } from './data/gazetteer.js';
import { countryLabels } from './render/layers/labels.js';
import { modeConfig } from './modes.js';

const mapEl = document.querySelector('#map');
const panes = document.querySelector('#map-panes');
const leftPane = document.querySelector('#left-pane');
const rightPane = document.querySelector('#right-pane');
const canvas = leftPane.querySelector('canvas');
const rightCanvas = rightPane.querySelector('canvas');
const leftLabel = document.querySelector('#left-label');

const store = createStore(stateFromHash(location.hash));
const transition = createTransition();
let rightTransition = createTransition();
let rightFamily = null;
let rightView = null;
let family = null; // last committed automatic family, feeds the hysteresis
let view = null; // target view: what the map is (or is morphing) toward
let detail = null; // picks 110m / 50m / 10m geometry per view (data/loader.js)
let gazetteer = null; // offline place index, loaded after the map (data/gazetteer.js)
let lastSwitch = null; // { reason, to } for the Learn panel
let hoverPx = null; // cursor position over the map, for the distortion readout

const size = () => [Math.max(1, leftPane.clientWidth), Math.max(1, leftPane.clientHeight)];
const rightSize = () => [Math.max(1, rightPane.clientWidth), Math.max(1, rightPane.clientHeight)];
const comparing = s => s.mode === "learn" && s.split;
const config = (s = store.get()) => modeConfig(s.mode);
// Locking is a Learn-mode tool; Use mode is always automatic. Learn mode also
// scores every candidate for its leaderboard, whichever selector is active.
const viewOptions = (s, lock = s.lock) => ({
  hysteresis: config(s).hysteresis,
  scoreMargin: config(s).scoreMargin,
  lock: config(s).panel ? lock : null,
  withScores: config(s).panel,
});

let prevState = store.get();

/** Why the projection changed between two views (for the Learn-mode note). */
function reasonFor(prev, next, before, now) {
  if (prev.locked && next.locked) return 'Locked projection changed';
  if (prev.locked !== next.locked) return next.locked ? 'Projection locked' : 'Automatic selection back on';
  if (before.selector !== now.selector) {
    return now.selector === 'measured' ? 'Now choosing by measured distortion' : 'Now choosing by rules';
  }
  if (before.priority !== now.priority) return `Priority changed to preserve ${now.priority}`;
  if (next.source === 'measured') {
    const entry = (v) => next.scores.find((e) => e.key === familyKey(v.family));
    return measuredSwitchReason(entry(prev), entry(next));
  }
  return switchReason(prev.family, next.family, now.lat, now.zoom, config(now).hysteresis);
}

function recompute() {
  const s = store.get();
  const prev = view;
  // A family chosen by the other selector says nothing useful to this one's
  // hysteresis, so start fresh when the selector changes.
  if (s.selector !== prevState.selector) family = null;
  view = computeView(s, family, ...size(), viewOptions(s));
  // While locked, forget the automatic family so unlocking starts fresh.
  family = view.locked ? null : view.family;
  transition.observe(view.family, performance.now(), config(s).transitionMs);
  if (prev && prev.id !== view.id) {
    const reason = reasonFor(prev, view, prevState, s);
    lastSwitch = { reason, to: view.name };
    if (config(s).panel) learnPanel.announce(reason, view.name);
  }
  if (comparing(s)) {
    if (s.selector !== prevState.selector || !rightView) rightFamily = null;
    rightView = computeView(s, rightFamily, ...rightSize(), viewOptions(s, s.rightLock));
    rightFamily = rightView.locked ? null : rightView.family;
    rightTransition.observe(rightView.family, performance.now(), config(s).transitionMs);
  } else {
    rightView = null;
    rightFamily = null;
    rightTransition = createTransition();
  }
  prevState = s;
}

/** Same as recompute() but without committing the family (no hysteresis side effects). */
const previewView = (state) => computeView(state, family, ...size(), viewOptions(state));

function makeFrame(now, view, transition) {
    if (!view) return null;
    const s = store.get();
    const layers = config(s).layers;
    const center = { lat: s.lat, lon: s.lon };
    const drawProjection = transition.drawProjection(now, view.projection, s, view.width, view.height);
    // Tight circle around what is on screen: which 10m tiles to load, which labels to try.
    const radius = visibleRadius([view.projection], center, view.width, view.height, { margin: 1, min: 0 });
    const data = detail?.forView(s.zoom, center, radius) ?? null;
    // Clip to what can be on screen before projecting (see clipToView).
    const clipped = clipToView(drawProjection, center, view.width, view.height);
    return {
      width: view.width,
      height: view.height,
      projection: clipped,
      // Land, coast and borders are culled to the view's tiles already; only the
      // zoomed-out 110m level can still reach the far pole (where a conic blows
      // up), and it is small enough to clip point by point. The finer levels skip
      // adaptive resampling (except mid-morph, where the blend is drawn as is).
      geometryProjection:
        data?.level === '110m' ? clipped : drawProjection === view.projection ? view.detailProjection : drawProjection,
      pointProjection: drawProjection,
      state: s,
      data,
      layers: { ...layers, tissot: layers.tissot && s.tissot, heatmap: config(s).panel && s.heatmap },
      labels:
        layers.labels && detail
          ? {
              cities: gazetteer?.cities ?? [],
              countries: countryLabels(detail.countries()),
              scale: view.projection.scale(),
              center,
              radius,
            }
          : null,
      animating: transition.active(now),
    };
}
const renderer = createRenderer(canvas, {
  getFrame: now => makeFrame(now, view, transition),
  onFrame: ms => controls.showFrameTime(ms),
});
const rightRenderer = createRenderer(rightCanvas, {
  getFrame: now => makeFrame(now, rightView, rightTransition),
});
function requestMaps() {
  renderer.request();
  if (rightView) rightRenderer.request();
}

const { zoomAt } = attachInteraction(canvas, {
  store,
  getView: () => view,
  previewView,
  onHover(px) {
    hoverPx = px;
    if (config().panel) updateDistortion();
  },
});

attachInteraction(rightCanvas, {
  store,
  getView: () => rightView,
  previewView: state => computeView(state, rightFamily, ...rightSize(), viewOptions(state, state.rightLock)),
  keyboard: false,
  onHover() { /* The existing detailed readout explicitly describes the left map. */ },
});

const controls = createControls(document.body, {
  store,
  zoomBy: (f) => zoomAt(view.width / 2, view.height / 2, f),
});
const learnPanel = createLearnPanel(document.body, { store });
createAbout(document.body, { store });

/** Go to a search result: cities zoom in to city scale, countries zoom to fit. */
function goTo(entry) {
  const s = store.get();
  if (entry.kind === 'country') {
    const [w, h] = size();
    store.set(fitFeature(entry.feature, s, w, h, (candidate) => computeView(candidate, null, w, h, viewOptions(candidate))));
  } else if (entry.kind === 'city') {
    store.set({ lat: entry.lat, lon: entry.lon, zoom: Math.max(s.zoom, 5) });
  } else {
    store.set({ lat: entry.lat, lon: entry.lon });
  }
}
const search = createSearch(document.body, { getGazetteer: () => gazetteer, onPick: goTo });

function updateDistortion() {
  const s = store.get();
  const centre = distortionAt(view.projection, s.lon, s.lat);
  let cursor = null;
  if (hoverPx) {
    const lonLat = view.projection.invert(hoverPx);
    const d = lonLat && Number.isFinite(lonLat[0]) ? distortionAt(view.projection, lonLat[0], lonLat[1]) : null;
    if (d) cursor = { lonLat, d };
  }
  learnPanel.setDistortion(centre, cursor);
}

let hashTimer = 0;
function onChange(state) {
  const split = comparing(state);
  panes.classList.toggle('split', split);
  mapEl.classList.toggle('comparing', split);
  rightPane.hidden = !split;
  leftLabel.hidden = !split;
  recompute();
  requestMaps();
  controls.update(state, view, gazetteer?.nearest(state.lat, state.lon), rightView);
  const learn = config(state).panel;
  learnPanel.show(learn);
  if (learn) {
    learnPanel.update(state, view, config(state), lastSwitch, rightView);
    updateDistortion();
  }
  clearTimeout(hashTimer);
  hashTimer = setTimeout(() => history.replaceState(null, '', hashFromState(state)), 250);
}

store.subscribe(onChange);
window.addEventListener('hashchange', () => store.set(stateFromHash(location.hash, store.get())));
const resizeObserver = new ResizeObserver(() => onChange(store.get()));
resizeObserver.observe(mapEl);
resizeObserver.observe(leftPane);

onChange(store.get());
const BASE_URL = import.meta.env.BASE_URL; // './' (see vite.config.js)

loadDetail(`${BASE_URL}data/tiles/`, { onLoad: requestMaps })
  .then((d) => {
    detail = d;
    requestMaps();
    // Then, in the background: the city list (~0.7 MB) and 50m countries for
    // search, "Near ..." and labels.
    return Promise.all([
      fetch(`${BASE_URL}data/cities.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`cities.json: ${r.status}`)))),
      loadCountries50().catch(() => detail.countries()),
    ]);
  })
  .then(([cities, countries]) => {
    detail.useCountries(countries);
    gazetteer = createGazetteer(cities, countries);
    onChange(store.get()); // refresh "Near ..." now that every city is known
    search.refresh();
  })
  .catch((err) => {
    console.error(err);
    document.querySelector('#message').textContent = detail ? 'Could not load the city list.' : 'Could not load map data.';
  });
