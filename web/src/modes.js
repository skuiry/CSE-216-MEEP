// Per-mode settings. The engine and renderer read these values and never check
// which mode is active, so adding a mode means adding an entry here.
//
// Step 1 ships only "use". "learn" (distortion circles, animated transitions,
// why-panel) arrives in step 2.

export const MODES = {
  use: {
    label: 'Use',
    layers: { graticule: true, borders: true },
  },
};

export const modeConfig = (mode) => MODES[mode] ?? MODES.use;
