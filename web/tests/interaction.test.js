import { describe, expect, it } from 'vitest';
import { attachInteraction } from '../src/input/interaction.js';
import { DEFAULT_STATE, createStore } from '../src/state.js';

function createCanvas() {
  const listeners = new Map();
  const classes = new Set();
  return {
    clientHeight: 200,
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    dispatch(type, event) {
      listeners.get(type)?.({
        button: 0,
        pointerType: 'touch',
        preventDefault() {},
        ...event,
      });
    },
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    setPointerCapture() {},
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
    },
  };
}

function setup() {
  const store = createStore(DEFAULT_STATE);
  const canvas = createCanvas();
  const getView = (state = store.get()) => ({
    width: 300,
    height: 200,
    projection: Object.assign(
      ([lon, lat]) => [150 + (lon - state.lon) * state.zoom, 100 - (lat - state.lat) * state.zoom],
      { invert: ([x, y]) => [state.lon + (x - 150) / state.zoom, state.lat - (y - 100) / state.zoom] },
    ),
  });
  const interaction = attachInteraction(canvas, {
    store,
    getView,
    previewView: (state) => getView(state),
    keyboard: false,
  });
  return { canvas, store, interaction };
}

describe('map touch interaction', () => {
  it('zooms by the pinch distance ratio', () => {
    const { canvas, store } = setup();

    canvas.dispatch('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
    canvas.dispatch('pointerdown', { pointerId: 2, clientX: 200, clientY: 100 });
    canvas.dispatch('pointermove', { pointerId: 2, clientX: 250, clientY: 100 });

    expect(store.get().zoom).toBeCloseTo(1.5);
  });

  it('continues to pan with one finger', () => {
    const { canvas, store } = setup();

    canvas.dispatch('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
    canvas.dispatch('pointermove', { pointerId: 1, clientX: 120, clientY: 100 });

    expect(store.get().lon).toBeCloseTo(-10);
  });

  it('does not overshoot the zoom range during a pinch', () => {
    const { canvas, store } = setup();
    store.set({ zoom: 11 });

    canvas.dispatch('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
    canvas.dispatch('pointerdown', { pointerId: 2, clientX: 200, clientY: 100 });
    canvas.dispatch('pointermove', { pointerId: 2, clientX: 250, clientY: 100 });

    expect(store.get().zoom).toBe(12);
  });
});
