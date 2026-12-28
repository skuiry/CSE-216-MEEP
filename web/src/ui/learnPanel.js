// Learn-mode side panel: why this projection, measured distortion, 
// and a projection lock. Also shows the switch toast.

import { CATALOG } from '../engine/projections.js';
import { lockedText, measuredText } from '../engine/explain.js';
import { familyKey } from '../engine/scoring.js';
import { tissotGrid } from '../render/layers/tissot.js';
import { HEATMAP_LEGENDS } from '../render/layers/heatmap.js';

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
    heatmap: $('#lp-heatmap'),
    heatmapOptions: $('#lp-heatmap-options'),
    heatmapGradient: $('#lp-heatmap-gradient'),
    heatmapTicks: $('#lp-heatmap-ticks'),
    heatmapNote: $('#lp-heatmap-note'),
    heatmapTabs: root.querySelectorAll('[data-heatmap]'),
    tissot: $('#lp-tissot'),
    tissotNote: $('#lp-tissot-note'),
    lock: $('#lp-lock'),
    split: $('#lp-split'),
    rightLock: $('#lp-right-lock'),
    leftPaneLock: $('#left-projection-select'),
    rightPaneLock: $('#right-projection-select'),
    splitOptions: $('#lp-split-options'),
    splitScores: $('#lp-split-scores'),
    lockLabel: $('#lp-lock-label'),
    collapse: $('#lp-collapse'),
    scores: $('#lp-scores'),
    allScores: $('#lp-all-scores'),
  };

  // Lock menu, grouped by what each projection preserves.
  const groups = { conformal: 'Conformal (true shapes)', 'equal-area': 'Equal-area (true sizes)', equidistant: 'Equidistant (true distances from reference points or lines)', compromise: 'Compromise' };
  for (const [property, label] of Object.entries(groups)) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const entry of CATALOG.filter((e) => e.name.includes(`(${property})`))) {
      group.append(new Option(entry.name.replace(/\s*\(.*\)/, ''), entry.key));
    }
    el.lock.append(group);
    el.rightLock.append(group.cloneNode(true));
    el.leftPaneLock.append(group.cloneNode(true));
    el.rightPaneLock.append(group.cloneNode(true));
  }
  el.lock.addEventListener('change', () => {
    store.set({ lock: el.lock.value || null });
    el.lock.blur();
  });
  el.split.addEventListener('change', () => store.set({ split: el.split.checked }));
  el.rightLock.addEventListener('change', () => { store.set({ rightLock: el.rightLock.value || null }); el.rightLock.blur(); });
  for (const [menu, key] of [[el.leftPaneLock, 'lock'], [el.rightPaneLock, 'rightLock']]) {
    menu.addEventListener('change', () => store.set({ [key]: menu.value || null }));
  }
  el.heatmap.addEventListener('change', () => store.set({ heatmap: el.heatmap.checked }));
  for (const tab of el.heatmapTabs) tab.addEventListener('click', () => store.set({ heatmapMetric: tab.dataset.heatmap }));
  el.tissot.addEventListener('change', () => store.set({ tissot: el.tissot.checked }));
  el.collapse.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('collapsed');
    el.collapse.setAttribute('aria-expanded', String(!collapsed));
    el.collapse.textContent = collapsed ? 'Explain ▸' : 'Hide ◂';
    // Right edge of the collapsed panel, so the left map's dropdown can sit beside it.
    const edge = collapsed ? panel.offsetLeft + panel.offsetWidth : 0;
    panel.parentElement.style.setProperty('--lp-collapsed-edge', `${edge}px`);
  });

  let toastTimer = 0;
  let latestScores = null, latestKey = null;
  el.allScores?.addEventListener('change', () => {
    if (latestScores) renderScores(el.scores, latestScores, latestKey, el.allScores.checked);
  });

  return {
    show(visible) {
      panel.hidden = !visible;
      if (!visible) toast.classList.remove('visible');
    },

    update(state, view, mode, lastSwitch, rightView = null) {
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
            `Choosing by measured distortion: MEEP re-scores all ${scores.length} projections as you move and switches when another is at least ${Number((mode.scoreMargin * 100).toFixed(1))}% better and the difference is big enough to see.`,
            'muted',
          ),
        ],
      };
      el.next.replaceChildren(...nextItems[source]());

      // Leaderboard: how every projection scores in this view.
      if (scores) {
        latestScores = scores; latestKey = currentKey;
        renderScores(el.scores, scores, currentKey, el.allScores?.checked);
      }
      el.last.textContent = lastSwitch ? `Last switch: ${lastSwitch.reason} → ${lastSwitch.to}` : '';

      el.heatmap.checked = state.heatmap;
      el.heatmapOptions.hidden = !state.heatmap;
      for (const tab of el.heatmapTabs) tab.setAttribute('aria-pressed', String(tab.dataset.heatmap === state.heatmapMetric));
      const legend = HEATMAP_LEGENDS[state.heatmapMetric];
      el.heatmapGradient.style.background = `linear-gradient(to right, ${legend.colors.join(', ')})`;
      if (el.heatmapTicks.dataset.metric !== state.heatmapMetric) {
        el.heatmapTicks.replaceChildren(...legend.ticks.map((tick) => Object.assign(document.createElement('span'), { textContent: tick })));
        el.heatmapTicks.dataset.metric = state.heatmapMetric;
      }
      el.heatmapNote.textContent = legend.note;
      el.tissot.checked = state.tissot;
      el.tissotNote.textContent = `Every circle is ${Math.round(tissotGrid(state.zoom).radiusKm * 2)} km across on the ground.`;
      el.lock.value = view.locked ? state.lock : '';
      el.split.checked = state.split;
      el.splitOptions.hidden = !state.split;
      el.lockLabel.textContent = state.split ? 'Left projection' : 'Lock a projection';
      el.rightLock.value = state.rightLock ?? '';
      if (rightView) {
        for (const [menu, v, lock] of [[el.leftPaneLock, view, state.lock], [el.rightPaneLock, rightView, state.rightLock]]) {
          const name = v.name.replace(/\s*\(.*\)/, '');
          const autoLabel = v.locked ? 'Automatic (MEEP chooses)' : `MEEP automatic · ${name}`;
          if (menu.options[0].textContent !== autoLabel) menu.options[0].textContent = autoLabel;
          const value = v.locked ? lock : '';
          if (menu.value !== value) menu.value = value;
        }
        el.splitScores.replaceChildren(...[view, rightView].map((v, i) => {
          const score = v.scores?.find(s => s.key === familyKey(v.family));
          const row = document.createElement('tr');
          for (const [j, value] of [i ? 'Right' : 'Left', score && Number.isFinite(score.angle) && !score.unavailable ? `${score.angle.toFixed(1)}°` : '—', score && Number.isFinite(score.area) ? `${(score.area * 100).toFixed(1)}%` : '—'].entries()) {
            const cell = document.createElement(j ? 'td' : 'th'); cell.textContent = value; row.append(cell);
          }
          return row;
        }));
      }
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

function renderScores(tbody, scores, currentKey, showAll = false) {
  const shown = showAll ? scores : scores.filter((s, i) => i < SHOWN || s.key === currentKey);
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
      angle.textContent = Number.isFinite(s.angle) && !s.unavailable ? `${s.angle.toFixed(1)}°` : "—";
      const area = document.createElement('td');
      area.textContent = Number.isFinite(s.area) ? `${(s.area * 100).toFixed(s.area < 0.1 ? 1 : 0)}%` : '—';
      const bar = document.createElement('td');
      bar.className = 'score';
      const fill = document.createElement('span');
      fill.style.width = `${s.unavailable ? 0 : Number.isFinite(s.score) ? Math.max(2, (s.score / max) * 100) : 100}%`;
      bar.append(fill);
      // bar.title = `score ${scoreText(s.score)} (lower is better)`;
      const value = document.createElement('td');
      value.className = 'value';
      value.textContent = s.unavailable ? "N/A" : scoreText(s.score);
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