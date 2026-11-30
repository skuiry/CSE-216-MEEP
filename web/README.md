# MEEP in the browser

A browser version of the adaptive projection map. It uses the same selection rules as `adaptive_projection_map_live_v3.py`, but D3 reprojects the whole map every frame (about 8 ms), so panning and projection switches are smooth. The Python prototypes in the repo root are unchanged.

## Run it

Needs [Node.js](https://nodejs.org) 20 or newer.

```sh
cd web
npm install
npm run dev        # http://localhost:5173, reloads on save
```

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Runs the tests, including the check that the JS rules match the Python ones |
| `npm run build` | Builds the static site into `dist/` (any static host can serve it, e.g. GitHub Pages) |
| `npm run preview` | Serves the built `dist/` locally |
| `npm run fixtures` | Regenerates `tests/fixtures/python_rules.json` from the Python v3 file (needs only `python3`, not cartopy) |

**Controls:** drag to pan, scroll or double-click to zoom (shift + double-click zooms out), `+`/`-` and the arrow keys, the city list, the search box (city name or `lat, lon`), and Shape/Area. The URL keeps the current view, so you can bookmark or share a link to it.

## Two modes

Switch with **Use / Learn** at the top. Both run the same engine with different settings in `src/modes.js`.

| | Use | Learn |
|---|---|---|
| Purpose | A clean, practical map | A teaching tool that shows distortion and explains each switch |
| Hysteresis | 1.5× the Python margins (switches rarely) | 0.5× (switches near the nominal thresholds) |
| Projection change | Quick 220 ms morph | Slow 900 ms morph, plus a note saying why it switched |
| Distortion circles | Off | On (`t` toggles) |
| Side panel | None | Why this projection, threshold bars, next switches, measured distortion, lock |

**Learn panel:**
- **Projection:** the name, what it preserves, and why MEEP picked it for this view (for conics, the standard parallels).
- **Why it switches:** where the centre sits on the latitude and zoom bars, the switch points that apply from here, and what the next switch in each direction would be. Some thresholds don't change the projection at the current scale, and those are marked "no change at this scale".
- **Distortion:** the area factor (×1 = true area) and the largest angle error (0° = true shapes), at the map centre and under the cursor. Both are measured numerically from the projection (`src/engine/distortion.js`). Values with clearly visible distortion are highlighted.
- **Distortion circles:** identical circles on the ground (Tissot's indicatrices). A stretched circle means shapes are distorted there; a bigger or smaller one means areas are. The grid spacing adapts to the zoom.
- **Lock a projection:** fix any of the 13 projections and pan somewhere it wasn't designed for. For example, lock Mercator and pan to Greenland. A locked view is part of the link, so you can share a specific lesson.

## How it works

```
input (drag/wheel/keys/UI) -> state (centre, zoom, priority, mode; synced to the URL)
  -> engine: rules.js picks the family -> projections.js builds a d3 projection centred on the view
  -> renderer: canvas, redrawn once per animation frame only when something changed
```

| Path | Role |
|---|---|
| `src/engine/rules.js` | `band`, `zoomLevel`, `selectFamily` (hysteresis), ported from Python |
| `src/engine/projections.js` | Family + live centre -> d3 projection. Names match the Python prototype |
| `src/engine/view.js` | State + previous family -> view (handles locking) |
| `src/engine/transition.js` | Morphs between projections (blends screen positions; the centre stays fixed; reverses cleanly) |
| `src/engine/distortion.js` | Area factor and angle error at a point, from the projection's Jacobian |
| `src/engine/explain.js` | Learn-mode text: why this projection, why it switched, what switches next |
| `src/render/` | Canvas renderer, base map layer, distortion-circle layer |
| `src/input/interaction.js` | Pan through the projection's inverse, zoom about the cursor, hover |
| `src/data/` | Natural Earth 110m loader (world-atlas) and city search |
| `src/modes.js` | Per-mode settings (hysteresis, morph duration, layers, panel) |
| `src/ui/controls.js`, `src/ui/learnPanel.js` | Toolbar, status line, Learn panel and switch notes |

### Differences from the Python prototype

- **No quantization or projection cache.** Python rounds the centre longitude to 15° (and latitude to 10° for conics) so cached axes can be reused. Here the projection is re-centred on the exact view centre every frame, and the conic's standard parallels follow the centre latitude (±8°). Only the band and zoom hysteresis remain. At factor 1 it matches Python exactly (tested); each mode scales the margins.
- **Panning rotates the globe** instead of shifting axis limits, so the map can't slide off the edge of the projection.
- **Same scale in every projection.** At a given zoom, one degree is about the same size on screen whichever projection is chosen, so a switch doesn't jump in scale.
- **Coordinate search accepts decimals** (`32.7, -117.2`). The pattern in v3 has stray `**` characters that make coordinate searches fail.

## Next steps

1. ~~Shared core + bare-bones Use mode~~
2. ~~Learn mode: distortion circles, animated projection transitions, why-panel, lock projection~~
3. Distortion scoring: measure each candidate projection over the viewport and pick the lowest
4. More detail when zoomed in (50m/10m data) and search for any place
