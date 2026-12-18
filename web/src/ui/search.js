// Search box with suggestions as you type (ARIA combobox pattern).
// Cities, countries, preset places and "lat, lon"; see data/gazetteer.js.

import { resolvePlace } from '../data/search.js';

const fmtPop = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1e3)}k`);

/**
 * getGazetteer() -> gazetteer or null while it loads
 * onPick(entry)  -> go there; entry.kind is 'city' | 'country' | 'place' | 'coords'
 */
export function createSearch(root, { getGazetteer, onPick }) {
  const form = root.querySelector('#search');
  const input = root.querySelector('#search-input');
  const list = root.querySelector('#search-list');
  const message = root.querySelector('#message');
  let results = [];
  let active = -1;

  function suggestions(text) {
    const g = getGazetteer();
    if (g) return g.search(text);
    // Until the city list loads: preset places and coordinates only.
    const p = resolvePlace(text);
    return p ? [{ kind: 'place', name: p.label, detail: '', lat: p.lat, lon: p.lon , zoom: p.zoom}] : [];
  }

  function render() {
    const open = results.length > 0;
    list.hidden = !open;
    input.setAttribute('aria-expanded', String(open));
    input.setAttribute('aria-activedescendant', active >= 0 ? `search-opt-${active}` : '');
    list.replaceChildren(
      ...results.map((r, i) => {
        const li = document.createElement('li');
        li.id = `search-opt-${i}`;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', String(i === active));
        const name = Object.assign(document.createElement('span'), { className: 'name', textContent: r.name });
        const detail = r.kind === 'city' ? `${r.detail} · ${fmtPop(r.pop)}` : r.detail;
        li.append(name, Object.assign(document.createElement('span'), { className: 'detail', textContent: detail }));
        return li;
      }),
    );
  }

  function update() {
    message.textContent = '';
    const text = input.value;
    results = text.trim() ? suggestions(text) : [];
    active = results.length ? 0 : -1;
    render();
  }

  function close() {
    results = [];
    active = -1;
    render();
  }

  function pick(entry) {
    if (!entry) {
      message.textContent = getGazetteer() ? 'No match.' : "No match yet. The city list is still loading; try a preset continent or 'lat, lon'.";
      return;
    }
    input.value = entry.kind === 'coords' ? input.value : entry.name;
    close();
    onPick(entry);
  }

  input.addEventListener('input', update);
  input.addEventListener('focus', () => input.value.trim() && update());
  input.addEventListener('blur', () => setTimeout(close, 100));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!results.length) return update();
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      active = (active + step + results.length) % results.length;
      render();
    } else if (e.key === 'Escape') {
      if (results.length) close();
      else input.value = '';
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const choices = results.length ? results : suggestions(input.value);
    pick(choices[active >= 0 ? active : 0]);
  });
  // pointerdown (not click) so the input does not blur and close the list first.
  list.addEventListener('pointerdown', (e) => {
    const li = e.target.closest('li[role="option"]');
    if (!li) return;
    e.preventDefault();
    pick(results[Number(li.id.replace('search-opt-', ''))]);
  });

  /** Re-run the current query (e.g. once the city list has loaded). */
  return { refresh: () => document.activeElement === input && update() };
}
