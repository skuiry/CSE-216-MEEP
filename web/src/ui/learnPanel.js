// Learn-mode side panel: why this projection, where the switch points are,
// measured distortion, and a projection lock. Also shows the switch toast.

import { BASE, LEVEL_NAMES, band, selectFamily, switchPoints, zoomLevel } from '../engine/rules.js';
import { CATALOG } from '../engine/projections.js';
import { lockedText, measuredText, nextSwitches, rulesComparison, whyText } from '../engine/explain.js';
import { MIN_VISIBLE_GAIN, familyKey } from '../engine/scoring.js';
import { tissotGrid } from '../render/layers/tissot.js';
import { HEATMAP_LEGENDS } from '../render/layers/heatmap.js';
import { ZOOM_MAX, ZOOM_MIN } from '../state.js';

const BAR_W = 268;
const BAR_H = 12;

export function createLearnPanel(root, { store }) {
  const $ = (sel) => root.querySelector(sel);
  const panel = $('#learn-panel');
  const toast = $('#toast');
  const el = {
    name: $('#lp-name'),
    property: $('#lp-property'),
    why: $('#lp-why'),
    latLabel: $('#lp-lat-label'),
    latBar: $('#lp-lat-bar'),
    zoomLabel: $('#lp-zoom-label'),
    zoomBar: $('#lp-zoom-bar'),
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
    compare: $('#lp-compare'),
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

  return {
    show(visible) {
      panel.hidden = !visible;
      if (!visible) toast.classList.remove('visible');
    },

    update(state, view, mode, lastSwitch, rightView = null) {
      const { family, source, scores } = view;
      const { hysteresis } = mode;
      const shortName = view.name.replace(/\s*\(.*\)/, '');
      const currentKey = familyKey(family);
      el.name.textContent = shortName;
      el.property.textContent = view.property;
      el.property.dataset.kind = view.property;
      if (source === 'locked') el.why.textContent = lockedText(family, shortName);
      else if (source === 'measured') el.why.textContent = measuredText(scores.find((s) => s.key === currentKey), scores.length);
      else el.why.textContent = whyText(family, state.lat);

      // Unless the rules chose, the bars show where the view actually is
      // (a locked or measured family's band/scale says nothing about the view).
      const byRules = source === 'rules';
      const region = byRules ? family.region : band(state.lat);
      const level = byRules ? family.level : zoomLevel(state.zoom);
      const ns = state.lat < 0 ? 'S' : 'N';
      el.latLabel.textContent = `${region} band · ${Math.abs(state.lat).toFixed(1)}°${ns}`;
      el.zoomLabel.textContent = `${LEVEL_NAMES[level]} scale · zoom ${state.zoom.toFixed(2)}×`;
      el.latBar.innerHTML = latBarSvg(region, state.lat, hysteresis, !byRules);
      el.zoomBar.innerHTML = zoomBarSvg(level, state.zoom, hysteresis, !byRules);

      const nextItems = {
        locked: () => [li('Automatic switching is off while a projection is locked.', 'muted')],
        measured: () => [
          li(
            `Choosing by measured distortion: MEEP re-scores all ${scores.length} projections as you move and switches when another is at least ${Math.round(mode.scoreMargin * 100)}% better and the difference is big enough to see.`,
            'muted',
          ),
        ],
        rules: () =>
          nextSwitches(family, hysteresis).map((s) =>
            li(`${s.action} → ${s.changes ? s.result.replace(/\s*\(.*\)/, '') : 'no change at this scale'}`, s.changes ? '' : 'muted'),
          ),
      };
      el.next.replaceChildren(...nextItems[source]());

      // Leaderboard: how every projection scores in this view.
      if (scores) {
        const rulesKey = byRules ? currentKey : familyKey(selectFamily(state.priority, state.lat, state.zoom));
        renderScores(el.scores, scores, currentKey, rulesKey);
        el.compare.textContent = source === 'rules' || source === 'measured' ? rulesComparison(scores, rulesKey, MIN_VISIBLE_GAIN) : '';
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
          for (const [j, value] of [i ? 'Right' : 'Left', score ? `${score.angle.toFixed(1)}°` : '—', score && Number.isFinite(score.area) ? `${(score.area * 100).toFixed(1)}%` : '—'].entries()) {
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

const SHOWN = 6; // leaderboard rows (the current and rules picks are always included)

function renderScores(tbody, scores, currentKey, rulesKey) {
  const shown = scores.filter((s, i) => i < SHOWN || s.key === currentKey || s.key === rulesKey);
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
      if (s.key === rulesKey) name.append(Object.assign(document.createElement('span'), { className: 'pick', textContent: 'rules' }));
      const angle = document.createElement('td');
      angle.textContent = `${s.angle.toFixed(1)}°`;
      const area = document.createElement('td');
      area.textContent = Number.isFinite(s.area) ? `${(s.area * 100).toFixed(s.area < 0.1 ? 1 : 0)}%` : '—';
      const bar = document.createElement('td');
      bar.className = 'score';
      const fill = document.createElement('span');
      fill.style.width = `${Number.isFinite(s.score) ? Math.max(2, (s.score / max) * 100) : 100}%`;
      bar.append(fill);
      bar.title = `score ${Number.isFinite(s.score) ? s.score.toFixed(4) : '∞'} (lower is better)`;
      row.append(name, angle, area, bar);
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

// --- threshold bars ---------------------------------------------------------

function segmentsSvg(segments, x, current) {
  return segments
    .map(([name, lo, hi]) => {
      const x0 = x(lo);
      const w = Math.max(1, x(hi) - x0);
      return `<rect x="${x0}" y="14" width="${w}" height="${BAR_H}" class="seg${name === current ? ' current' : ''}"><title>${name}</title></rect>`;
    })
    .join('');
}

function ticksSvg(ticks, x) {
  return ticks
    .map(([value, label]) => {
      const px = x(value);
      return `<line x1="${px}" x2="${px}" y1="10" y2="${14 + BAR_H + 2}" class="tick"/><text x="${px}" y="8" class="tick-label">${label}</text>`;
    })
    .join('');
}

function markerSvg(px) {
  return `<path d="M${px} ${14 + BAR_H + 2} l-5 8 h10 z" class="marker"/>`;
}

function svg(content) {
  return `<svg viewBox="-8 0 ${BAR_W + 16} 38" width="100%" role="img">${content}</svg>`;
}

function latBarSvg(region, lat, hysteresis, locked) {
  const x = (v) => (v / 90) * BAR_W;
  const L = switchPoints(hysteresis).lat;
  const segments = [['tropic', 0, BASE.lat.mid], ['mid', BASE.lat.mid, BASE.lat.polar], ['polar', BASE.lat.polar, 90]];
  // Show only the switch points that apply from the current band.
  const ticks = locked
    ? []
    : {
        tropic: [[L.tropicToMid, `${L.tropicToMid}°`]],
        mid: [[L.midToTropic, `${L.midToTropic}°`], [L.midToPolar, `${L.midToPolar}°`]],
        polar: [[L.polarToMid, `${L.polarToMid}°`]],
      }[region];
  return svg(segmentsSvg(segments, x, region) + ticksSvg(ticks, x) + markerSvg(x(Math.abs(lat))));
}

function zoomBarSvg(level, zoom, hysteresis, locked) {
  const lo = Math.log(ZOOM_MIN);
  const span = Math.log(ZOOM_MAX) - lo;
  const x = (v) => ((Math.log(v) - lo) / span) * BAR_W;
  const Z = switchPoints(hysteresis).zoom;
  const b = BASE.zoom;
  const segments = [
    ['world', ZOOM_MIN, b.overview],
    ['overview', b.overview, b.regional],
    ['regional', b.regional, ZOOM_MAX],
  ];
  const fmt = (v) => `${Number(v.toFixed(2))}×`;
  const ticks = locked
    ? []
    : {
        world: [[Z.worldToOverview, fmt(Z.worldToOverview)]],
        overview: [[Z.overviewToWorld, fmt(Z.overviewToWorld)], [Z.overviewToRegional, fmt(Z.overviewToRegional)]],
        regional: [[Z.regionalToOverview, fmt(Z.regionalToOverview)]],
      }[level];
  return svg(segmentsSvg(segments, x, level) + ticksSvg(ticks, x) + markerSvg(x(zoom)));
}
