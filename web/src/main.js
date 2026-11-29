// Entry point: wires state -> engine -> renderer, plus input and UI.

import './style.css';
import { createStore, stateFromHash, hashFromState } from './state.js';
import { computeView } from './engine/view.js';
import { createRenderer } from './render/renderer.js';
import { attachInteraction } from './input/interaction.js';
import { createControls } from './ui/controls.js';
import { loadBaseData } from './data/loader.js';
import { modeConfig } from './modes.js';

const mapEl = document.querySelector('#map');
const canvas = document.querySelector('#map canvas');

const store = createStore(stateFromHash(location.hash));
let family = null; // last committed family, feeds the hysteresis
let view = null;
let data = null;

const size = () => [mapEl.clientWidth, mapEl.clientHeight];

function recompute() {
  const [w, h] = size();
  view = computeView(store.get(), family, w, h);
  family = view.family;
}

/** Same as recompute() but without committing the family (no hysteresis side effects). */
const previewView = (state) => computeView(state, family, ...size());

const renderer = createRenderer(canvas, {
  getView: () => view,
  getData: () => data,
  getLayers: () => modeConfig(store.get().mode).layers,
  onFrame: (ms) => controls.showFrameTime(ms),
});

const { zoomAt } = attachInteraction(canvas, { store, getView: () => view, previewView });

const controls = createControls(document.body, {
  store,
  zoomBy: (f) => zoomAt(view.width / 2, view.height / 2, f),
});

let hashTimer = 0;
function onChange(state) {
  recompute();
  renderer.request();
  controls.update(state, view);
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
