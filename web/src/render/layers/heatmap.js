// Fixed-scale distortion overlay. Use the same point measurements as Learn's
// numeric readout, not the view-normalised projection-selection score.
import { geoPath } from 'd3-geo';
import { distortionAt } from '../../engine/distortion.js';

export const HEATMAP_LEGENDS = {
  area: {
    colors: ['#2166ac', '#67a9cf', '#f7f7f7', '#ef8a62', '#b2182b'],
    ticks: ['≤0.25×', '0.5×', '1×', '2×', '≥4×'],
    note: 'Blue: compression; red: expansion relative to nominal scale. Neutral: 1×. Hidden during projection transitions.',
  },
  angle: {
    colors: ['#ffffcc', '#fed976', '#fd8d3c', '#e31a1c', '#800026'],
    ticks: ['0°', '15°', '30°', '45°', '60°+'],
    note: 'Maximum local angular error; darker means more distortion. Hidden during projection transitions.',
  },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const palettes = Object.fromEntries(Object.entries(HEATMAP_LEGENDS).map(([key, legend]) => [key,
  legend.colors.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))),
]));

export function heatmapColor(d, metric) {
  if (!d || (metric === 'area' ? !(d.area > 0 && Number.isFinite(d.area)) : !Number.isFinite(d.angle))) return null;
  const t = metric === 'area' ? (Math.log2(d.area) + 2) / 4 : d.angle / 60;
  const palette = palettes[metric];
  const u = clamp(t, 0, 1) * (palette.length - 1);
  const i = Math.min(Math.floor(u), palette.length - 2);
  return palette[i].map((c, j) => Math.round(c + (palette[i + 1][j] - c) * (u - i)));
}

export function createHeatmap() {
  const raster = document.createElement('canvas');
  const ctx = raster.getContext('2d');
  let last = null;
  return function drawHeatmap(target, frame) {
    const { width, height, pointProjection: p, projection, state } = frame;
    if (!p.invert || width <= 0 || height <= 0) return;
    const metric = state.heatmapMetric;
    if (!last || last.p !== p || last.metric !== metric || last.width !== width || last.height !== height) {
      // Low-resolution raster, smoothly enlarged; cap work on large monitors.
      const step = Math.max(8, width / 160, height / 110);
      const cols = Math.ceil(width / step), rows = Math.ceil(height / step);
      raster.width = cols; raster.height = rows;
      const pixels = ctx.createImageData(cols, rows);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const xy = [(x + .5) * width / cols, (y + .5) * height / rows];
        const ll = p.invert(xy);
        if (!ll || !ll.every(Number.isFinite) || Math.abs(ll[1]) > 89.9) continue;
        const back = p(ll);
        if (!back || !back.every(Number.isFinite) || Math.hypot(back[0] - xy[0], back[1] - xy[1]) > 1) continue;
        const color = heatmapColor(distortionAt(p, ...ll), metric);
        if (!color) continue;
        pixels.data.set([...color, 165], (y * cols + x) * 4);
      }
      ctx.putImageData(pixels, 0, 0);
      last = { p, metric, width, height };
    }
    // Keep colors within the actual projected globe; leave outlines readable.
    target.save();
    target.beginPath();
    geoPath(projection, target)({ type: 'Sphere' });
    target.clip();
    target.imageSmoothingEnabled = true;
    target.drawImage(raster, 0, 0, width, height);
    target.restore();
  };
}
