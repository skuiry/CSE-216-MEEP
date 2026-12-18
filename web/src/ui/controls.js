// Toolbar controls and the status line (plain DOM, no framework).

import { CITY_NAMES, PLACES, closestCity } from '../data/search.js';
import { LEVEL_NAMES, band, zoomLevel } from '../engine/rules.js';

export function createControls(root, { store, zoomBy }) {
  const $ = (sel) => root.querySelector(sel);
  const citySelect = $('#city');
  const status = {
    projection: $('#status-projection'),
    centre: $('#status-centre'),
    context: $('#status-context'),
    near: $('#status-near'),
    perf: $('#status-perf'),
  };

  for (const name of CITY_NAMES) citySelect.add(new Option(name, name));
  citySelect.addEventListener('change', () => {
    const coords = PLACES[citySelect.value];
    if (coords) store.set({ lat: coords[0], lon: coords[1] });
    citySelect.blur();
  });

  for (const radio of root.querySelectorAll('input[name="priority"]')) {
    radio.addEventListener('change', () => store.set({ priority: radio.value }));
  }
  for (const radio of root.querySelectorAll('input[name="selector"]')) {
    radio.addEventListener('change', () => store.set({ selector: radio.value }));
  }

  $('#zoom-in').addEventListener('click', () => zoomBy(1.4));
  $('#zoom-out').addEventListener('click', () => zoomBy(1 / 1.4));

  // Info popover for the bottom bar: toggled by its button, closed by Esc or
  // by clicking anywhere else.
  const infoButton = $('#info-button');
  const infoPanel = $('#info-panel');
  const setInfo = (open) => {
    infoPanel.hidden = !open;
    infoButton.setAttribute('aria-expanded', String(open));
    if (!open) return;
    // Keep the panel inside the window wherever the icon ends up in the bar.
    infoPanel.style.transform = '';
    const r = infoPanel.getBoundingClientRect();
    const margin = 8;
    const shift = Math.min(0, window.innerWidth - margin - r.right) || Math.max(0, margin - r.left);
    if (shift) infoPanel.style.transform = `translateX(${shift}px)`;
  };
  infoButton.addEventListener('click', () => setInfo(infoPanel.hidden));
  document.addEventListener('pointerdown', (e) => {
    if (!infoPanel.hidden && !e.target.closest('.info')) setInfo(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !infoPanel.hidden) {
      setInfo(false);
      infoButton.focus();
    }
  });

  const modeButtons = root.querySelectorAll('[data-mode]');
  for (const button of modeButtons) {
    button.addEventListener('click', () => store.set({ mode: button.dataset.mode }));
  }

  /**
   * Reflect state + chosen projection in the UI. `nearest` is the closest
   * place ({ name, detail, km }) from the gazetteer once it has loaded.
   */
  function update(state, view, nearest = null, rightView = null) {
    const allLocked = view.locked && (!rightView || rightView.locked);
    const aboutOpen = document.body.dataset.page === 'about'; // the About tab is pressed instead (ui/about.js)
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(!aboutOpen && button.dataset.mode === state.mode));
    status.projection.textContent = rightView ? `${view.name.split(" (")[0]} / ${rightView.name.split(" (")[0]}` : view.locked ? `Locked: ${view.name}` : view.name;
    const ns = state.lat < 0 ? 'S' : 'N';
    const ew = state.lon < 0 ? 'W' : 'E';
    status.centre.textContent = `${Math.abs(state.lat).toFixed(1)}°${ns} ${Math.abs(state.lon).toFixed(1)}°${ew}`;
    // Unless the rules chose, describe where the view is, not the chosen family.
    const byRules = view.source === 'rules';
    const region = byRules ? view.family.region : band(state.lat);
    const level = byRules ? view.family.level : zoomLevel(state.zoom);
    status.context.textContent = `${region} band · ${LEVEL_NAMES[level]} scale · zoom ${state.zoom.toFixed(2)}×${view.source === 'measured' ? ' · measured' : ''}`;
    const near = nearest ?? closestCity(state.lat, state.lon); // preset list until the city list loads
    status.near.textContent =
      near.km <= 150 ? `Near ${near.name}` : `Closest city: ${near.name} (${Math.round(near.km).toLocaleString()} km)`;
    status.near.title = near.detail ? `${near.name}, ${near.detail}` : near.name;

    for (const radio of root.querySelectorAll('input[name="priority"]')) {
      radio.checked = radio.value === (allLocked && !rightView ? view.family.priority : state.priority);
      radio.disabled = allLocked; // a locked projection fixes what is preserved
    }
    for (const radio of root.querySelectorAll('input[name="selector"]')) {
      radio.checked = radio.value === state.selector;
      radio.disabled = allLocked;
    }
  }

  const showFrameTime = (ms) => (status.perf.textContent = `draw ${ms.toFixed(1)} ms`);

  return { update, showFrameTime };
}
