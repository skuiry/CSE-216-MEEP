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
| `src/engine/view.js` | State + previous family -> view |
| `src/render/` | Canvas renderer and the base map layer |
| `src/input/interaction.js` | Pan through the projection's inverse, zoom about the cursor |
| `src/data/` | Natural Earth 110m loader (world-atlas) and city search |
| `src/modes.js` | Per-mode settings (only "use" for now) |
| `src/ui/controls.js` | Toolbar and status line |

### Differences from the Python prototype

- **No quantization or projection cache.** Python rounds the centre longitude to 15° (and latitude to 10° for conics) so cached axes can be reused. Here the projection is re-centred on the exact view centre every frame, and the conic's standard parallels follow the centre latitude (±8°). Only the band and zoom hysteresis remain, and it is unchanged.
- **Panning rotates the globe** instead of shifting axis limits, so the map can't slide off the edge of the projection.
- **Same scale in every projection.** At a given zoom, one degree is about the same size on screen whichever projection is chosen, so a switch doesn't jump in scale.
- **Coordinate search accepts decimals** (`32.7, -117.2`). The pattern in v3 has stray `**` characters that make coordinate searches fail.

## Next steps

1. ~~Shared core + bare-bones Use mode~~ (this)
2. Learn mode: distortion circles, animated projection transitions, why-panel, lock projection
3. Distortion scoring: measure each candidate projection over the viewport and pick the lowest
4. More detail when zoomed in (50m/10m data) and search for any place
