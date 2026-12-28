// Figure renderer for scripts/evaluate.js: builds each chart as SVG and saves
// it as a PNG (via @resvg/resvg-js, a dev dependency).
//
// Look: an "atlas" style to suit a map project: warm paper background, slate
// ink, a serif title, dotted gridlines, and a fixed meaning for color in every
// figure: teal = Preserve shape, terracotta = Preserve area, indigo = a third
// series. Those three colors were checked to stay distinguishable for every
// pair, including under simulated color blindness. Series also differ by marker
// shape and line style, so the figures still read in grayscale print.
//
// Each figure has its title, a one- or two-line reading note, a key and the
// graph. Longer explanations belong in the paper's caption (explanations.txt).

import { Resvg } from '@resvg/resvg-js';

const navy = '#182B49';
const blue = '#00629B';
const yellow = '#FFCD00';
const gold = '#C69214';
const stone = '#B6B1A9';
const white = '#FFFFFF';
const orange = '#FC8900';
const black = '#000000';
const green = '#6E963B';



export const COLORS = { shape: navy, area: gold, third: blue };

// Learn-mode lines in the switching chart: a second color per priority.
export const LEARN_COLORS = { shape: blue, area: yellow };

const T = {
  paper: white,
  band: stone, // alternate row shading
  ink: black,
  ink2: navy,
  rule: '#ddd5c4',
  grid: '#d9d1bf',
  axis: '#9d9584',
  empty: '#eee8da',
  sans: "'Helvetica Neue', Helvetica, Arial, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n1 = (v) => (Math.round(v * 10) / 10).toString();
const textWidth = (s, size) => String(s).length * size * 0.55; // rough, for layout only

/** One <text> element. */
function text(x, y, s, { size = 12, fill = T.ink, anchor = 'start', weight = 400, family = T.sans, spacing, rotate } = {}) {
  const tr = rotate ? ` transform="rotate(${rotate} ${n1(x)} ${n1(y)})"` : '';
  const ls = spacing ? ` letter-spacing="${spacing}"` : '';
  return (
    `<text x="${n1(x)}" y="${n1(y)}" font-family="${esc(family)}" font-size="${size}" font-weight="${weight}" ` +
    `fill="${fill}" text-anchor="${anchor}"${ls}${tr}>${esc(s)}</text>`
  );
}

/** Marker of a given shape centered on (x, y). */
function marker(shape, x, y, color, r = 4.5) {
  const ring = `stroke="${T.paper}" stroke-width="1.5"`;
  switch (shape) {
    case 'square':
      return `<rect x="${n1(x - r)}" y="${n1(y - r)}" width="${2 * r}" height="${2 * r}" fill="${color}" ${ring}/>`;
    case 'diamond': {
      const d = r * 1.35;
      return `<path d="M${n1(x)},${n1(y - d)}L${n1(x + d)},${n1(y)}L${n1(x)},${n1(y + d)}L${n1(x - d)},${n1(y)}Z" fill="${color}" ${ring}/>`;
    }
    case 'triangle': {
      const d = r * 1.3;
      return `<path d="M${n1(x)},${n1(y - d)}L${n1(x + d)},${n1(y + d * 0.8)}L${n1(x - d)},${n1(y + d * 0.8)}Z" fill="${color}" ${ring}/>`;
    }
    default:
      return `<circle cx="${n1(x)}" cy="${n1(y)}" r="${r}" fill="${color}" ${ring}/>`;
  }
}

/** Round `max` up to a tidy axis end; ticks from 0 to that end. */
function niceAxis(max, count = 5) {
  if (!(max > 0) || !Number.isFinite(max)) max = 1;
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw * (1 - 1e-9));
  const top = Math.ceil(max / step - 1e-9) * step;
  const ticks = [];
  for (let i = 0; i * step <= top + step * 1e-9; i++) ticks.push(Number((i * step).toPrecision(12)));
  return { top, ticks };
}

/** Header: serif title, reading-note lines, rule. Returns { parts, bottom }. */
function header(width, title, subtitle) {
  const parts = [text(24, 36, title, { size: 20, family: T.serif, fill: T.ink })];
  let y = 36;
  for (const line of [].concat(subtitle ?? [])) {
    y += 19;
    parts.push(text(24, y, line, { size: 12.5, fill: T.ink2 }));
  }
  y += 16;
  parts.push(`<line x1="24" x2="${width - 24}" y1="${y}" y2="${y}" stroke="${T.rule}" stroke-width="1"/>`);
  return { parts, bottom: y };
}

/**
 * Key entries laid out in rows from (x0, y0), wrapping before maxX.
 * entry: { label, swatch: (x, y) => svg } with the swatch 26 px wide.
 */
function keyRows(entries, x0, y0, maxX) {
  const parts = [];
  let x = x0;
  let y = y0;
  for (const e of entries) {
    const w = 34 + textWidth(e.label, 12.5);
    if (x > x0 && x + w > maxX) {
      x = x0;
      y += 22;
    }
    parts.push(e.swatch(x, y), text(x + 34, y + 4.5, e.label, { size: 12.5, fill: T.ink }));
    x += w + 26;
  }
  return { parts, bottom: y + 10 };
}

const lineSwatch = (color, dash, shape) => (x, y) =>
  `<line x1="${x}" x2="${x + 26}" y1="${y}" y2="${y}" stroke="${color}" stroke-width="2.25"${dash ? ` stroke-dasharray="${dash}"` : ''}/>` +
  marker(shape, x + 13, y, color, 4);
const boxSwatch = (color) => (x, y) => `<rect x="${x + 4}" y="${y - 6}" width="18" height="12" rx="2" fill="${color}"/>`;
const ringSwatch = () => (x, y) => `<circle cx="${x + 13}" cy="${y}" r="7" fill="none" stroke="${T.ink2}" stroke-width="1.75"/>`;

/** Wrap content in an SVG document. */
function doc(width, height, title, parts) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<title>${esc(title)}</title>
<rect width="${width}" height="${height}" fill="${T.paper}"/>
${parts.join('\n')}
</svg>
`;
}

/**
 * Line chart with markers.
 *   series: [{ name, color, dash?, marker?, points: [{ x, y, label?, highlight? }] }]
 *   refX:   { value, label } draws a dashed vertical reference line (e.g. the current weight)
 * Points are joined in the order given. `highlight` rings a point; `label` notes it.
 */
export function lineChart({
  title,
  subtitle,
  xTitle,
  yTitle,
  xFormat = String,
  yFormat = String,
  xMax,
  yMax,
  series,
  refX,
  endLabels = true,
  highlightText = 'Current weight',
}) {
  const width = 860;
  const head = header(width, title, subtitle);
  const parts = [...head.parts];

  const entries = series.map((s) => ({ label: s.name, swatch: lineSwatch(s.color, s.dash, s.marker) }));
  if (series.some((s) => s.points.some((p) => p.highlight))) entries.push({ label: highlightText, swatch: ringSwatch() });
  const key = keyRows(entries, 24, head.bottom + 24, width - 24);
  parts.push(...key.parts);

  const m = { top: key.bottom + (refX ? 52 : 34), right: endLabels ? 190 : 40, bottom: 64, left: 76 };
  const ph = 340;
  const height = m.top + ph + m.bottom;
  const pw = width - m.left - m.right;
  const ok = (p) => Number.isFinite(p.x) && Number.isFinite(p.y);
  const all = series.flatMap((s) => s.points).filter(ok);
  const xa = niceAxis(xMax ?? Math.max(...all.map((p) => p.x)));
  const ya = niceAxis(yMax ?? Math.max(...all.map((p) => p.y)));
  const X = (v) => m.left + (v / xa.top) * pw;
  const Y = (v) => m.top + ph - (v / ya.top) * ph;

  // Dotted grid, outside ticks, axis lines.
  for (const t of ya.ticks) {
    if (t > 0) parts.push(`<line x1="${m.left}" x2="${m.left + pw}" y1="${n1(Y(t))}" y2="${n1(Y(t))}" stroke="${T.grid}" stroke-width="1" stroke-dasharray="1 3"/>`);
    parts.push(
      `<line x1="${m.left - 5}" x2="${m.left}" y1="${n1(Y(t))}" y2="${n1(Y(t))}" stroke="${T.axis}" stroke-width="1"/>`,
      text(m.left - 9, Y(t) + 4, yFormat(t), { size: 11.5, fill: T.ink2, anchor: 'end' }),
    );
  }
  for (const t of xa.ticks) {
    parts.push(
      `<line x1="${n1(X(t))}" x2="${n1(X(t))}" y1="${m.top + ph}" y2="${m.top + ph + 5}" stroke="${T.axis}" stroke-width="1"/>`,
      text(X(t), m.top + ph + 19, xFormat(t), { size: 11.5, fill: T.ink2, anchor: 'middle' }),
    );
  }
  parts.push(
    `<line x1="${m.left}" x2="${m.left + pw}" y1="${m.top + ph}" y2="${m.top + ph}" stroke="${T.axis}" stroke-width="1"/>`,
    `<line x1="${m.left}" x2="${m.left}" y1="${m.top}" y2="${m.top + ph}" stroke="${T.axis}" stroke-width="1"/>`,
    text(m.left + pw / 2, m.top + ph + 46, xTitle, { size: 12.5, fill: T.ink, anchor: 'middle' }),
    text(22, m.top + ph / 2, yTitle, { size: 12.5, fill: T.ink, anchor: 'middle', rotate: -90 }),
  );

  if (refX && Number.isFinite(refX.value)) {
    const x = X(refX.value);
    parts.push(
      // Label above the plot, so it never sits on data at the top of the axis.
      `<line x1="${n1(x)}" x2="${n1(x)}" y1="${m.top - 16}" y2="${m.top + ph}" stroke="${T.ink2}" stroke-width="1.25" stroke-dasharray="5 4"/>`,
      text(x + 6, m.top - 20, refX.label, { size: 11.5, fill: T.ink2 }),
    );
  }

  for (const s of series) {
    const pts = s.points.filter(ok);
    const d = pts.map((p, j) => `${j ? 'L' : 'M'}${n1(X(p.x))},${n1(Y(p.y))}`).join('');
    parts.push(
      `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"` +
        `${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`,
    );
  }
  for (const s of series) {
    for (const p of s.points.filter(ok)) {
      if (p.highlight) parts.push(`<circle cx="${n1(X(p.x))}" cy="${n1(Y(p.y))}" r="9" fill="none" stroke="${T.ink2}" stroke-width="1.75"/>`);
      parts.push(marker(s.marker, X(p.x), Y(p.y), s.color));
      if (p.label) parts.push(text(X(p.x) + 12, Y(p.y) - 10, p.label, { size: 11.5, fill: T.ink }));
    }
  }

  // Series names at the line ends, nudged apart so they never overlap.
  if (endLabels) {
    const ends = series
      .map((s) => ({ s, p: s.points.filter(ok).at(-1) }))
      .filter((e) => e.p)
      .map((e) => ({ ...e, x: X(e.p.x), y: Y(e.p.y) }))
      .sort((a, b) => a.y - b.y);
    for (let k = 1; k < ends.length; k++) ends[k].y = Math.max(ends[k].y, ends[k - 1].y + 17);
    for (const e of ends) parts.push(text(e.x + 14, e.y + 4, e.s.name, { size: 12, fill: T.ink }));
  }

  return doc(width, height, title, parts);
}

/**
 * Horizontal grouped bars of shares (0–1): one band per row, one bar per series.
 *   series: [{ name, color, values: [one per row] }]
 * Every row is kept, so a projection that is never chosen shows "0%".
 */
export function groupedBars({ title, subtitle, xTitle, rows, series }) {
  const width = 860;
  const head = header(width, title, subtitle);
  const parts = [...head.parts];
  const key = keyRows(
    series.map((s) => ({ label: s.name, swatch: boxSwatch(s.color) })),
    24,
    head.bottom + 24,
    width - 24,
  );
  parts.push(...key.parts);

  const left = 230;
  const pw = 520;
  const bh = 11;
  const gap = 3;
  const pad = 9;
  const rowH = series.length * bh + (series.length - 1) * gap + 2 * pad;
  const top = key.bottom + 46;
  const height = top + rows.length * rowH + 62;
  const xa = niceAxis(Math.max(...series.flatMap((s) => s.values)));
  const X = (v) => left + (v / xa.top) * pw;
  const pctText = (v) => (v > 0 && v < 0.005 ? '<1%' : `${Math.round(v * 100)}%`);
  const bottom = top + rows.length * rowH;

  rows.forEach((_, i) => {
    if (i % 2 === 0) parts.push(`<rect x="24" y="${top + i * rowH}" width="${width - 48}" height="${rowH}" fill="${T.band}"/>`);
  });
  for (const t of xa.ticks) {
    if (t > 0) parts.push(`<line x1="${n1(X(t))}" x2="${n1(X(t))}" y1="${top}" y2="${bottom}" stroke="${T.grid}" stroke-width="1" stroke-dasharray="1 3"/>`);
    parts.push(text(X(t), top - 10, `${Math.round(t * 100)}%`, { size: 11.5, fill: T.ink2, anchor: 'middle' }));
  }
  parts.push(
    `<line x1="${left}" x2="${left}" y1="${top}" y2="${bottom}" stroke="${T.axis}" stroke-width="1"/>`,
    text(left + pw / 2, bottom + 36, xTitle, { size: 12.5, fill: T.ink, anchor: 'middle' }),
  );

  rows.forEach((r, i) => {
    const y0 = top + i * rowH + pad;
    parts.push(text(left - 14, y0 + (rowH - 2 * pad) / 2 + 4.5, r, { size: 12.5, fill: T.ink, anchor: 'end' }));
    series.forEach((s, k) => {
      const v = s.values[i];
      const y = y0 + k * (bh + gap);
      const x1 = X(v);
      const rad = Math.min(4, bh / 2, x1 - left);
      if (v > 0) {
        parts.push(
          `<path d="M${left},${y}H${n1(x1 - rad)}Q${n1(x1)},${y} ${n1(x1)},${n1(y + rad)}V${n1(y + bh - rad)}` +
            `Q${n1(x1)},${y + bh} ${n1(x1 - rad)},${y + bh}H${left}Z" fill="${s.color}"/>`,
        );
      }
      parts.push(text(x1 + 7, y + bh - 1.5, pctText(v), { size: 11, fill: v > 0 ? T.ink : T.ink2 }));
    });
  });

  return doc(width, height, title, parts);
}

// Sequential teal ramp (light to dark) for heatmap cells. It passes through a
// saturated mid teal so the middle of the scale doesn't wash out to gray.
const RAMP = [
  [0xdd, 0xef, 0xf2],
  [0x3f, 0xa7, 0xbd],
  [0x00, 0x6d, 0x87],
  [0x08, 0x3f, 0x50],
];
function ramp(t) {
  const u = Math.max(0, Math.min(1, t)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(u));
  const f = u - i;
  return `#${RAMP[i].map((a, k) => Math.round(a + (RAMP[i + 1][k] - a) * f).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Heatmap of shares (0–1): one row per item, one column per setting.
 * `highlightCol` outlines one column (e.g. the current setting).
 */
export function heatmap({ title, subtitle, colTitle, rows, cols, values, highlightCol = -1, highlightText = 'Current weight' }) {
  const left = 230;
  const cw = 66;
  const ch = 30;
  const width = Math.max(left + cols.length * cw + 40, 860);
  const head = header(width, title, subtitle);
  const parts = [...head.parts];
  const top = head.bottom + 66;
  const max = Math.max(1e-9, ...values.flat());

  parts.push(text(left + (cols.length * cw) / 2, top - 36, colTitle, { size: 12.5, fill: T.ink, anchor: 'middle' }));
  cols.forEach((c, j) => parts.push(text(left + j * cw + cw / 2, top - 12, c, { size: 11.5, fill: T.ink2, anchor: 'middle' })));

  rows.forEach((r, i) => {
    const y = top + i * ch;
    parts.push(text(left - 14, y + ch / 2 + 4.5, r, { size: 12.5, fill: T.ink, anchor: 'end' }));
    cols.forEach((_, j) => {
      const v = values[i][j];
      const x = left + j * cw;
      const t = v / max;
      const fill = v > 0 ? ramp(t) : T.empty;
      const ink = v > 0 ? (t > 0.55 ? '#ffffff' : T.ink) : T.ink2;
      const label = v > 0 ? (v < 0.005 ? '<1%' : `${Math.round(v * 100)}%`) : '–';
      parts.push(
        `<rect x="${x + 1.5}" y="${y + 1.5}" width="${cw - 3}" height="${ch - 3}" rx="2" fill="${fill}"/>`,
        text(x + cw / 2, y + ch / 2 + 4.5, label, { size: 12, fill: ink, anchor: 'middle', weight: v > 0 ? 600 : 400 }),
      );
    });
  });

  if (highlightCol >= 0) {
    parts.push(
      `<rect x="${left + highlightCol * cw - 0.5}" y="${top - 0.5}" width="${cw + 1}" height="${rows.length * ch + 1}" rx="3" ` +
        `fill="none" stroke="${T.ink}" stroke-width="1.75"/>`,
    );
  }

  // Key below the grid: the color scale, the empty cell, and the outline.
  const ky = top + rows.length * ch + 40;
  const scaleW = 140;
  const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => `<stop offset="${t * 100}%" stop-color="${ramp(t)}"/>`).join('');
  parts.push(
    `<defs><linearGradient id="scale" x1="0" x2="1" y1="0" y2="0">${stops}</linearGradient></defs>`,
    text(left - 14, ky + 4.5, 'Share of views', { size: 12.5, fill: T.ink, anchor: 'end' }),
    text(left, ky + 4.5, '<1%', { size: 11.5, fill: T.ink2 }),
    `<rect x="${left + 32}" y="${ky - 6}" width="${scaleW}" height="12" rx="2" fill="url(#scale)"/>`,
    text(left + 40 + scaleW, ky + 4.5, `${Math.round(max * 100)}%`, { size: 11.5, fill: T.ink2 }),
  );
  const extra = [
    {
      label: 'never chosen',
      swatch: (x, y) =>
        `<rect x="${x + 4}" y="${y - 8}" width="18" height="16" rx="2" fill="${T.empty}"/>` +
        text(x + 13, y + 4.5, '–', { size: 12, fill: T.ink2, anchor: 'middle' }),
    },
  ];
  if (highlightCol >= 0) {
    extra.push({
      label: highlightText,
      swatch: (x, y) => `<rect x="${x + 4}" y="${y - 8}" width="18" height="16" rx="2" fill="none" stroke="${T.ink}" stroke-width="1.75"/>`,
    });
  }
  parts.push(...keyRows(extra, left + scaleW + 96, ky, width - 24).parts);
  const height = ky + 34;

  return doc(width, height, title, parts);
}

/** Render an SVG string to PNG bytes at `scale` × its size (3 ≈ print quality). */
export function toPng(svg, scale = 3) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: scale },
    font: { loadSystemFonts: true, defaultFontFamily: 'Helvetica Neue' },
  });
  return resvg.render().asPng();
}
