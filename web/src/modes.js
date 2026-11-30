// Per-mode settings. The engine and renderer read these values and never check
// which mode is active, so adding a mode means adding an entry here.

export const MODES = {
  // A clean, practical map: projection switches are quiet and rare.
  use: {
    label: 'Use',
    hysteresis: 1.5, // wider than the Python prototype (1) so the map rarely switches under you
    transitionMs: 220, // quick morph, just enough to avoid a jarring jump
    scoreMargin: 0.15, // measured selector: switch only for a 15% lower distortion score
    layers: { graticule: true, borders: true, tissot: false, labels: true },
    panel: false, // no why-panel, no lock, no switch announcements
  },
  // Teaching tool: shows the distortion and explains every switch.
  learn: {
    label: 'Learn',
    hysteresis: 0.5, // switches happen close to the nominal thresholds shown in the panel
    transitionMs: 900, // slow enough to watch the shapes morph
    scoreMargin: 0.05, // measured selector: switch for a 5% lower score, so changes are easy to trigger
    layers: { graticule: true, borders: true, tissot: true, labels: false }, // labels would hide the circles
    panel: true,
  },
};

export const modeConfig = (mode) => MODES[mode] ?? MODES.use;
