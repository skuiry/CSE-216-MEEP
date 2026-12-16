// Pointer, wheel and keyboard input.
//
// Panning works through the projection's inverse: the geographic point that
// sits (dx, dy) away from the centre becomes the new centre. This works the
// same way in every projection, so dragging stays continuous when the map
// switches projections mid-gesture.

const validLonLat = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

export function attachInteraction(canvas, { store, getView, previewView, onHover = () => {}, keyboard = true }) {
  let drag = null;

  function panBy(dx, dy) {
    const view = getView();
    if (!view) return;
    const c = view.projection.invert([view.width / 2 - dx, view.height / 2 - dy]);
    // Off the projected surface (e.g. outside an azimuthal disc): keep the
    // last valid centre instead of jumping.
    if (validLonLat(c)) store.set({ lon: c[0], lat: c[1] });
  }

  /** Zoom by `factor`, keeping the point under (px, py) fixed on screen. */
  function zoomAt(px, py, factor) {
    const s = store.get();
    const zoom = s.zoom * factor;
    const view = getView();
    if (!view) return;
    const g = view.projection.invert([px, py]);
    if (!validLonLat(g)) return store.set({ zoom });

    // Preview the view at the new zoom (projection family may change), see
    // where the anchor lands, and shift the centre by the difference.
    const next = previewView({ ...s, zoom });
    const p = next.projection(g);
    if (!validLonLat(p)) return store.set({ zoom });
    const c = next.projection.invert([next.width / 2 + (p[0] - px), next.height / 2 + (p[1] - py)]);
    store.set(validLonLat(c) ? { zoom, lon: c[0], lat: c[1] } : { zoom });
  }

  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY };
    canvas.classList.add('dragging');
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return onHover(local(e));
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag = { x: e.clientX, y: e.clientY };
    if (dx || dy) panBy(dx, dy);
  });

  const endDrag = () => {
    drag = null;
    canvas.classList.remove('dragging');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => onHover(null));

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
      const [px, py] = local(e);
      zoomAt(px, py, Math.exp(-e.deltaY * unit * 0.0015));
    },
    { passive: false },
  );

  canvas.addEventListener('dblclick', (e) => {
    const [px, py] = local(e);
    zoomAt(px, py, e.shiftKey ? 0.5 : 2);
  });

  if (keyboard) window.addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, select, textarea')) return;
    if (document.body.dataset.page === 'about') return; // keys scroll the About page, not the map
    const view = getView();
    const cx = view.width / 2;
    const cy = view.height / 2;
    const step = 10 / store.get().zoom; // degrees, as in the Python prototype
    const s = store.get();
    const actions = {
      '+': () => zoomAt(cx, cy, 1.4),
      '=': () => zoomAt(cx, cy, 1.4),
      '-': () => zoomAt(cx, cy, 1 / 1.4),
      ArrowLeft: () => store.set({ lon: s.lon - step }),
      ArrowRight: () => store.set({ lon: s.lon + step }),
      ArrowUp: () => store.set({ lat: s.lat + step }),
      ArrowDown: () => store.set({ lat: s.lat - step }),
      t: () => store.set({ tissot: !s.tissot }), // distortion circles, as in the Python prototype
    };
    const action = actions[e.key];
    if (action) {
      e.preventDefault();
      action();
    }
  });

  return { zoomAt };
}
