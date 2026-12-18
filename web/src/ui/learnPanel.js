// Learn-mode side panel: why this projection, measured distortion, 
// and a projection lock. Also shows the switch toast.

import { CATALOG } from '../engine/projections.js';
import { lockedText, measuredText } from '../engine/explain.js';
import { familyKey } from '../engine/scoring.js';
import { tissotGrid } from '../render/layers/tissot.js';

export function createLearnPanel(root, { store }) {
  const $ = (sel) => root.querySelector(sel);
  const panel = $('#learn-panel');
  const toast = $('#toast');
  const el = {
    name: $('#lp-name'),
    property: $('#lp-property'),
    why: $('#lp-why'),
    next: $('#lp-next'),
    last: $('#lp-last'),
    centreArea: $('#lp-centre-area'),
    centreAngle: $('#lp-centre-angle'),
    cursorArea: $('#lp-cursor-area'),
    cursorAngle: $('#lp-cursor-angle'),
    cursorWhere: $('#lp-cursor-where'),
    tissot: $('#lp-tissot'),
    tissotNote: $('#lp-tissot-note'),
    lock: $('#lp-lock'),
    collapse: $('#lp-collapse'),
    scores: $('#lp-scores'),
  };

  // Lock menu, grouped by what each projection preserves.
  const groups = { conformal: 'Conformal (true shapes)', 'equal-area': 'Equal-area (true sizes)', compromise: 'Compromise' };
  for (const [property, label] of Object.entries(groups)) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const entry of CATALOG.filter((e) => e.name.includes(`(${property})`))) {
      group.append(new Option(entry.name.replace(/\s*\(.*\)/, ''), entry.key));
    }
    el.lock.append(group);
  }
  el.lock.addEventListener('change', () => {
    store.set({ lock: el.lock.value || null });
    el.lock.blur();
  });
  el.tissot.addEventListener('change', () => store.set({ tissot: el.tissot.checked }));
  el.collapse.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('collapsed');
    el.collapse.setAttribute('aria-expanded', String(!collapsed));
    el.collapse.textContent = collapsed ? 'Explain ▸' : 'Hide ◂';
  });

  let toastTimer = 0;

  return {
    show(visible) {
      panel.hidden = !visible;
      if (!visible) toast.classList.remove('visible');
    },

    update(state, view, mode, lastSwitch) {
      const { family, source, scores } = view;
      const shortName = view.name.replace(/\s*\(.*\)/, '');
      const currentKey = familyKey(family);
      el.name.textContent = shortName;
      el.property.textContent = view.property;
      el.property.dataset.kind = view.property;
      if (source === 'locked') el.why.textContent = lockedText(family, shortName);
      else el.why.textContent = measuredText(scores.find((s) => s.key === currentKey), scores.length);

      const nextItems = {
        locked: () => [li('Automatic switching is off while a projection is locked.', 'muted')],
        measured: () => [
          li(
            `Choosing by measured distortion: MEEP re-scores all ${scores.length} projections as you move and switches when another is at least ${Math.round(mode.scoreMargin * 100)}% better and the difference is big enough to see.`,
            'muted',
          ),
        ],
      };
      el.next.replaceChildren(...nextItems[source]());

      // Leaderboard: how every projection scores in this view.
      if (scores) {
        renderScores(el.scores, scores, currentKey);
      }
      el.last.textContent = lastSwitch ? `Last switch: ${lastSwitch.reason} → ${lastSwitch.to}` : '';

      el.tissot.checked = state.tissot;
      el.tissotNote.textContent = `Every circle is ${Math.round(tissotGrid(state.zoom).radiusKm * 2)} km across on the ground.`;
      el.lock.value = view.locked ? state.lock : '';
    },

    /** Distortion at the map centre and under the cursor (null = cursor off map). */
    setDistortion(centre, cursor) {
      setCell(el.centreArea, el.centreAngle, centre);
      setCell(el.cursorArea, el.cursorAngle, cursor?.d ?? null);
      el.cursorWhere.textContent = cursor ? formatLonLat(cursor.lonLat) : 'Under cursor';
    },

    announce(reason, name) {
      toast.replaceChildren(document.createTextNode(`${reason} → `), Object.assign(document.createElement('strong'), { textContent: name }));
      toast.classList.add('visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.remove('visible'), 3500);
    },
  };
}

const SHOWN = 6; // leaderboard rows (the current pick always included)

function renderScores(tbody, scores, currentKey) {
  const shown = scores.filter((s, i) => i < SHOWN || s.key === currentKey);
  const finite = shown.filter((s) => Number.isFinite(s.score)).map((s) => s.score);
  const max = Math.max(...finite, 1e-9);
  tbody.replaceChildren(
    ...shown.map((s) => {
      const row = document.createElement('tr');
      if (s.key === currentKey) row.className = 'current';
      const rank = scores.indexOf(s) + 1;
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = `${rank}. ${s.name.replace(/\s*\(.*\)/, '')}`;
      const angle = document.createElement('td');
      angle.textContent = `${s.angle.toFixed(1)}°`;
      const area = document.createElement('td');
      area.textContent = Number.isFinite(s.area) ? `${(s.area * 100).toFixed(s.area < 0.1 ? 1 : 0)}%` : '—';
      const bar = document.createElement('td');
      bar.className = 'score';
      const fill = document.createElement('span');
      fill.style.width = `${Number.isFinite(s.score) ? Math.max(2, (s.score / max) * 100) : 100}%`;
      bar.append(fill);
      // bar.title = `score ${scoreText(s.score)} (lower is better)`;
      const value = document.createElement('td');
      value.className = 'value';
      value.textContent = scoreText(s.score);
      row.append(name, angle, area, value, bar);
      return row;
    }),
  );
}

function li(text, cls) {
  const item = document.createElement('li');
  item.textContent = text;
  if (cls) item.className = cls;
  return item;
}

/** Score with a steady width: 0.456, 0.034, 1.3e-4. */
function scoreText(x) {
  if (!Number.isFinite(x)) return '∞';
  if (x === 0) return '0';
  return x >= 0.01 ? x.toFixed(3) : x.toExponential(2).replace('e-', 'e−');
}

function setCell(areaEl, angleEl, d) {
  if (!d) {
    areaEl.textContent = '—';
    angleEl.textContent = '—';
    areaEl.className = angleEl.className = '';
    return;
  }
  areaEl.textContent = `×${d.area < 10 ? d.area.toFixed(2) : d.area.toFixed(0)}`;
  angleEl.textContent = `${d.angle.toFixed(1)}°`;
  // Flag clearly visible distortion: >25% area error or >10 deg of angle error.
  areaEl.className = d.area > 1.25 || d.area < 0.8 ? 'bad' : '';
  angleEl.className = d.angle > 10 ? 'bad' : '';
}

function formatLonLat([lon, lat]) {
  return `${Math.abs(lat).toFixed(1)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(1)}°${lon < 0 ? 'W' : 'E'}`;
}