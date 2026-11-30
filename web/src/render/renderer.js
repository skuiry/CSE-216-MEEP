// Canvas renderer. Redraws at most once per animation frame, and only when
// something changed (request() marks the frame dirty) or while a projection
// morph is animating.

import { drawBase } from './layers/base.js';
import { drawTissot } from './layers/tissot.js';

/**
 * getFrame(now) returns what to draw:
 *   { width, height, projection, state, data, layers, animating }
 */
export function createRenderer(canvas, { getFrame, onFrame = () => {} }) {
  const ctx = canvas.getContext('2d');
  let pending = false;

  function sizeCanvas(width, height) {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(now) {
    pending = false;
    const frame = getFrame(now);
    if (!frame) return;
    const t0 = performance.now();
    sizeCanvas(frame.width, frame.height);
    drawBase(ctx, frame, frame.data, frame.layers);
    if (frame.data && frame.layers.tissot) drawTissot(ctx, frame.projection, frame.state);
    drawCentreMark(ctx, frame);
    onFrame(performance.now() - t0); // draw time in ms, shown in the status bar
    if (frame.animating) request();
  }

  function request() {
    if (!pending) {
      pending = true;
      requestAnimationFrame(draw);
    }
  }

  return { request };
}

function drawCentreMark(ctx, { width, height }) {
  const x = width / 2;
  const y = height / 2;
  ctx.beginPath();
  ctx.moveTo(x - 6, y);
  ctx.lineTo(x + 6, y);
  ctx.moveTo(x, y - 6);
  ctx.lineTo(x, y + 6);
  ctx.strokeStyle = 'rgba(31, 42, 45, 0.7)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}
