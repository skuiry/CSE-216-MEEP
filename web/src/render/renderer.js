// Canvas renderer. Redraws at most once per animation frame, and only when
// something changed (request() marks the frame dirty).

import { drawBase } from './layers/base.js';

export function createRenderer(canvas, { getView, getData, getLayers, onFrame = () => {} }) {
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

  function draw() {
    pending = false;
    const view = getView();
    if (!view) return;
    const t0 = performance.now();
    sizeCanvas(view.width, view.height);
    drawBase(ctx, view, getData(), getLayers());
    drawCentreMark(ctx, view);
    onFrame(performance.now() - t0); // draw time in ms, shown in the status bar
  }

  return {
    request() {
      if (!pending) {
        pending = true;
        requestAnimationFrame(draw);
      }
    },
  };
}

function drawCentreMark(ctx, view) {
  const x = view.width / 2;
  const y = view.height / 2;
  ctx.beginPath();
  ctx.moveTo(x - 6, y);
  ctx.lineTo(x + 6, y);
  ctx.moveTo(x, y - 6);
  ctx.lineTo(x, y + 6);
  ctx.strokeStyle = 'rgba(196, 84, 42, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}
