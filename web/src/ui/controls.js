// Toolbar controls and the status line (plain DOM, no framework).

import { CITY_NAMES, PLACES, closestCity, resolvePlace } from '../data/search.js';

export function createControls(root, { store, zoomBy }) {
  const $ = (sel) => root.querySelector(sel);
  const citySelect = $('#city');
  const searchForm = $('#search');
  const searchInput = $('#search-input');
  const message = $('#message');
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

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const place = resolvePlace(searchInput.value);
    if (!place) {
      message.textContent = "No match. Pick a city or enter 'lat, lon'.";
      return;
    }
    message.textContent = '';
    store.set({ lat: place.lat, lon: place.lon });
  });
  searchInput.addEventListener('input', () => (message.textContent = ''));

  for (const radio of root.querySelectorAll('input[name="priority"]')) {
    radio.addEventListener('change', () => store.set({ priority: radio.value }));
  }

  $('#zoom-in').addEventListener('click', () => zoomBy(1.4));
  $('#zoom-out').addEventListener('click', () => zoomBy(1 / 1.4));

  /** Reflect state + chosen projection in the UI. */
  function update(state, view) {
    status.projection.textContent = view.name;
    const ns = state.lat < 0 ? 'S' : 'N';
    const ew = state.lon < 0 ? 'W' : 'E';
    status.centre.textContent = `${Math.abs(state.lat).toFixed(1)}°${ns} ${Math.abs(state.lon).toFixed(1)}°${ew}`;
    status.context.textContent = `${view.family.region} band · ${view.family.level} scale · zoom ${state.zoom.toFixed(2)}×`;
    const { name, km } = closestCity(state.lat, state.lon);
    status.near.textContent = `${km <= 150 ? 'Near' : 'Closest'}: ${name}`;

    for (const radio of root.querySelectorAll('input[name="priority"]')) {
      radio.checked = radio.value === state.priority;
    }
  }

  const showFrameTime = (ms) => (status.perf.textContent = `draw ${ms.toFixed(1)} ms`);

  return { update, showFrameTime };
}
