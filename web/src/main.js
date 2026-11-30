// Entry point: wires state -> engine -> renderer, plus input and UI.

import './style.css';
import { createStore, stateFromHash, hashFromState } from './state.js';
import { computeView } from './engine/view.js';
import { createTransition } from './engine/transition.js';
import { distortionAt } from './engine/distortion.js';
import { measuredSwitchReason, switchReason } from './engine/explain.js';
import { familyKey } from './engine/scoring.js';
import { clipToView } from './engine/projections.js';
import { createRenderer } from './render/renderer.js';
import { attachInteraction } from './input/interaction.js';
import { createControls } from './ui/controls.js';
import { createLearnPanel } from './ui/learnPanel.js';
import { loadBaseData } from './data/loader.js';
import { modeConfig } from './modes.js';

const mapEl = document.querySelector('#map');
const canvas = document.querySelector('#map canvas');

const store = createStore(stateFromHash(location.hash));
const transition = createTransition();
let family = null; // last committed automatic family, feeds the hysteresis
let view = null; // target view: what the map is (or is morphing) toward
let data = null;
let lastSwitch = null; // { reason, to } for the Learn panel
let hoverPx = null; // cursor position over the map, for the distortion readout

const size = () => [mapEl.clientWidth, mapEl.clientHeight];
const config = (s = store.get()) => modeConfig(s.mode);
// Locking is a Learn-mode tool; Use mode is always automatic. Learn mode also
// scores every candidate for its leaderboard, whichever selector is active.
const viewOptions = (s) => ({
  hysteresis: config(s).hysteresis,
  scoreMargin: config(s).scoreMargin,
  lock: config(s).panel ? s.lock : null,
  withScores: config(s).panel,
});

let prevState = store.get();

/** Why the projection changed between two views (for the Learn-mode note). */
function reasonFor(prev, next, before, now) {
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
  prevState = s;
}

/** Same as recompute() but without committing the family (no hysteresis side effects). */
const previewView = (state) => computeView(state, family, ...size(), viewOptions(state));

const renderer = createRenderer(canvas, {
  getFrame(now) {
    if (!view) return null;
    const s = store.get();
    const layers = config(s).layers;
    return {
      width: view.width,
      height: view.height,
      // Clip to what can be on screen before projecting (see clipToView).
      projection: clipToView(
        transition.drawProjection(now, view.projection, s, view.width, view.height),
        { lat: s.lat, lon: s.lon },
        view.width,
        view.height,
      ),
      state: s,
      data,
      layers: { ...layers, tissot: layers.tissot && s.tissot },
      animating: transition.active(now),
    };
  },
  onFrame: (ms) => controls.showFrameTime(ms),
});

const { zoomAt } = attachInteraction(canvas, {
  store,
  getView: () => view,
  previewView,
  onHover(px) {
    hoverPx = px;
    if (config().panel) updateDistortion();
  },
});

const controls = createControls(document.body, {
  store,
  zoomBy: (f) => zoomAt(view.width / 2, view.height / 2, f),
});
const learnPanel = createLearnPanel(document.body, { store });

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
  recompute();
  renderer.request();
  controls.update(state, view);
  const learn = config(state).panel;
  learnPanel.show(learn);
  if (learn) {
    learnPanel.update(state, view, config(state), lastSwitch);
    updateDistortion();
  }
  clearTimeout(hashTimer);
  hashTimer = setTimeout(() => history.replaceState(null, '', hashFromState(state)), 250);
}

store.subscribe(onChange);
window.addEventListener('hashchange', () => store.set(stateFromHash(location.hash, store.get())));
new ResizeObserver(() => onChange(store.get())).observe(mapEl);

onChange(store.get());
loadBaseData()
  .then((d) => {
    data = d;
    renderer.request();
  })
  .catch((err) => {
    console.error(err);
    document.querySelector('#message').textContent = 'Could not load map data.';
  });
