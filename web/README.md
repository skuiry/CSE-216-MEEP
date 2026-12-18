# MEEP in the browser

A browser version of the adaptive projection map. It started from the selection rules in `adaptive_projection_map_live_v3.py` and now uses its own rules (see [The rules](#the-rules)). D3 reprojects the map every frame (typically 4–10 ms), so panning and projection switches are smooth. Coastlines get more detailed as you zoom in, and you can search for any city of 15,000+ people or any country. The Python prototypes in the repo root are unchanged.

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
| `npm test` | Runs the tests |
| `npm run build` | Builds the static site into `dist/` (any static host can serve it, e.g. GitHub Pages) |
| `npm run preview` | Serves the built `dist/` locally |
| `npm run fixtures` | Regenerates `tests/fixtures/python_rules.json`, the Python v3 rules, from the Python file (needs only `python3`, not cartopy). No test uses it since the web rules changed |
| `npm run evaluate` | Scores every selection strategy over 320 views and prints a report (`-- --out EVALUATION.md` saves it) |
| `npm run build:tiles` | Rebuilds the map tiles in `public/data/tiles/` from world-atlas (about 10 s) |
| `npm run build:cities -- <folder>` | Rebuilds `public/data/cities.json` from GeoNames files downloaded into `<folder>` (see below) |

**Deploy:** `.github/workflows/deploy.yml` tests, builds and publishes the site to GitHub Pages on every push to `main`. One-time setup: in the repo's Settings → Pages, set Source to "GitHub Actions". `vite.config.js` uses relative paths (`base: './'`) so the site works from the repo's subfolder.

**Controls:** drag with a mouse or one finger to pan; pinch with two fingers to zoom on smartphones. You can also scroll or double-click to zoom (shift + double-click zooms out), use the on-map `+`/`−` buttons, or use the keyboard's `+`/`−` keys and arrow keys. The preset city list, search box, and Shape/Area controls work on touch devices too. The search box takes a city, a country, or `lat, lon`, and suggests matches as you type. The URL keeps the current view, so you can bookmark or share a link to it. The ⓘ button in the bottom bar explains each control.

## The rules

MEEP looks at two things: the latitude of the map centre, and how much of the globe the view shows. Zoom 1× shows 7,000 km across the view's width, and the zoom runs from 0.15× to 12×.

| Band | Latitude of the map centre |
|---|---|
| Tropic | below 15° |
| Mid-latitude | 15° up to 70° |
| Polar | 70° and up |

| Zoom level | Share of the globe's circumference across the view | Zoom | Band | Shape priority | Area priority |
|---|---|---|---|---|---|
| World | 2/3 or more | 0.26× or less | any | Robinson (compromise) | Equal Earth |
| Hemisphere | 1/6 to 2/3 | 0.26× to 1.05× | any | Stereographic | Lambert azimuthal equal-area |
| Continent or smaller | less than 1/6 | above 1.05× | Tropic | Mercator | Lambert cylindrical equal-area |
| Continent or smaller | less than 1/6 | above 1.05× | Mid | Lambert conformal conic | Albers equal-area conic |
| Continent or smaller | less than 1/6 | above 1.05× | Polar | Polar stereographic | Polar Lambert azimuthal equal-area |

- **Centring:** the world projections are centred on the view's meridian. The hemisphere projections touch the globe at the map centre itself. The conics' two standard parallels are the centre latitude ± 8°, with the centre kept within 15°–70°.
- **Hysteresis:** so the map doesn't flicker at a boundary, each threshold has two switch points. At the default margins (1×) these are ±3° of latitude and about ±10% of zoom. For example, mid → polar happens at 73° and polar → mid at 67°. Each mode scales the margins (below).
- In the code, the levels are named `world`, `overview` (hemisphere) and `regional` (continent or smaller), and the bands `tropic`, `mid` and `polar` (`src/engine/rules.js`).

## Two modes

Switch with **Use / Learn** at the top. The **About** tab next to them explains the rules, what each projection is good for, and how distortion is measured. Its thresholds, weights and example numbers are read from the engine code, so they always match the map (`src/ui/about.js`). Both run the same engine with different settings in `src/modes.js`.

| | Use | Learn |
|---|---|---|
| Purpose | A clean, practical map | A teaching tool that shows distortion and explains each switch |
| Hysteresis | 1.5× the default margins (switches rarely) | 0.5× (switches near the nominal thresholds) |
| Projection change | Quick 220 ms morph | Slow 900 ms morph, plus a note saying why it switched |
| Distortion circles | Off | On (`t` toggles) |
| Side panel | None | Why this projection, threshold bars, next switches, measured distortion, lock |

**Learn panel:**
- **Projection:** the name, what it preserves, and why MEEP picked it for this view (for conics, the standard parallels).
- **Why it switches:** where the centre sits on the latitude and zoom bars, the switch points that apply from here, and what the next switch in each direction would be. Some thresholds don't change the projection at the current scale, and those are marked "no change at this scale".
- **Distortion:** the area factor (×1 = true area) and the largest angle error (0° = true shapes), at the map centre and under the cursor. Both are measured numerically from the projection (`src/engine/distortion.js`). Values with clearly visible distortion are highlighted.
- **Distortion circles:** identical circles on the ground (Tissot's indicatrices). A stretched circle means shapes are distorted there; a bigger or smaller one means areas are. The grid spacing adapts to the zoom.
- **How all 10 score in this view:** a leaderboard of measured distortion for every projection, with the current one and the rules' pick marked, plus how the rules' pick compares to the best.
- **Lock a projection:** fix any of the 10 projections and pan somewhere it wasn't designed for. For example, lock Mercator and pan to Greenland. A locked view is part of the link, so you can share a specific lesson.

## Choosing by rules or by measurement

**Choose by** (bottom bar, both modes) switches between two selectors:

- **Rules** (default): the band and zoom thresholds in [The rules](#the-rules).
- **Measured:** score all 10 projections over what's on screen and use the one with the least distortion (`src/engine/scoring.js`).

How a view is scored:
1. Take an 8×5 grid of ground points covering the viewport. The same points are used for every candidate.
2. At each point, measure the distortion ellipse.
3. Area error is `ln(a/b)`, which is 0 for true angles. Size error is `|ln(ab/G²)|`, which is 0 when areas are scaled equally everywhere. G is the view's typical scale, so the score measures distortion *across the view*, not zoom.
4. The score weights the preserved property fully and the other at 0.35.

The measured selector only switches when another projection is clearly better: 15% in Use mode, 5% in Learn, and always by a visible amount.

### Evaluation (`npm run evaluate`, full report in [EVALUATION.md](EVALUATION.md))

This is the proposal's research question (iv): does adaptive selection measurably reduce distortion compared with a single fixed projection? The test views are 32 cities at 5 zooms (0.2×, 0.5×, 1.5×, 3×, 6×) for each priority. Mean score over the 320 views (lower is better):

| Strategy | Preserve shape | Preserve area |
|---|---:|---:|
| MEEP measured | **0.039** | **0.041** |
| MEEP rules | 0.087 | 0.045 |
| Best truly fixed projection (one map, central meridian 0°) | 0.094 (Mercator) | 0.209 (Equal Earth) |

- **Measured beats every fixed projection** by about 2.4× (shape) and 5× (area).
- **Rules beat fixed projections for both priorities:** by about 4.6× for area, but only slightly for shape.
- **For area, the rules are close to the measured best** at every zoom.
- **For shape, the rules lose mainly at world zoom.** At 0.2× the view is about 35,000 km wide, and over that a Mercator re-centred on the view scores lower than Robinson. At hemisphere zoom and closer, the rules are close to the measured best.
- **Caveat:** the score only measures distortion. It doesn't capture familiarity (people know what a Robinson world map looks like) or how the map's outline looks.

## Map detail, search and labels

### Detail levels
The map uses Natural Earth land and borders (via world-atlas) at three levels of detail, chosen by zoom:

| Level | Zoom | Download (compressed) |
|---|---|---|
| 110m | below 3× | 49 KB, at start |
| 50m | 3–9× | 270 KB, the first time it's needed |
| 10m | 9× and closer | 10° tiles of up to ~30 KB each, only for what's on screen (1.1 MB for the whole world) |

- **Thresholds** have a little hysteresis, so the level doesn't flicker at a boundary.
- **Fallback:** while a finer level loads, the map keeps drawing the coarser one.
- **Why these thresholds:** they keep a frame within budget on the densest coastlines (Norway, Chile, the Canadian Arctic). 10m at zoom 6 would put about 50,000 coastline points on screen in Norway alone.

**Tiles:** `scripts/build-tiles.js` cuts each level into 10° tiles, and each tile further into cells (5° at 50m, 2.5° at 10m). Each frame then only draws the pieces near the view (`src/data/tiles.js`): it picks tiles from the visible circle, then checks each piece's bounding box. Getting the tiles right took some care:
- **Exact polygon intersection** (`polygon-clipping`), not the simpler Sutherland–Hodgman method. Sutherland–Hodgman joins the parts of a coastline that leaves and re-enters a cell with zero-width "bridges", and d3, which reads polygons on the sphere, loses area on those.
- **The antimeridian:**
  - Outlines that cross 180° (Fiji, Chukotka) are "unwrapped" before cutting, along with their holes. Without moving the holes too, the Caspian Sea disappeared.
  - Antarctica, which circles the South Pole, gets an explicit detour along the 180° line through the pole.
  - Cells that touch the South Pole have two corners there (e.g. 140°W and 130°W at 90°S), which are the same point. When loading, the app merges them into one; the zero-length edge between them made d3 draw some views near Antarctica as solid land.
- **Coastlines:** drawn from the tiles' outlines, minus the cuts along cell edges.
- **One fill for all pieces**, so shared edges leave no seams.
- **world-atlas's own 10m file** has a few zero-area islets (Maldives) that d3 reads as covering the globe. The tiles leave them out.
- **Tests:**
  - Every level, tiled, draws the same land as the full file.
  - The tiles add up to the full land area.
  - No piece is inside-out.
  - The densest views stay within a point budget.

### Search and "Near …"
- **Offline place list:** `public/data/cities.json` holds about 32,000 cities from [GeoNames](https://www.geonames.org) (every city of 15,000+ people, CC BY 4.0 — credited in the ⓘ panel). Add the 50m Natural Earth countries and the prototype's preset places (`src/data/gazetteer.js`). No server or API key is needed.
- **Ranking:** exact name, then prefix, then word prefix, then other substrings. Ties go to countries first, then the larger population.
- **Matching:** accents are ignored (`sao paulo` finds São Paulo). A region or country after a comma narrows the results (`Springfield, IL`, `London, CA`). Common country short names work (`usa`, `uk`, `uae`).
- **Where a result takes you:**
  - Cities zoom to city scale.
  - Countries zoom to fit their main landmass in the projection MEEP chooses there (`src/engine/fit.js`), ignoring far-flung territories.
  - Coordinates keep the current zoom.
- **The status line** names the nearest city anywhere ("Near Bergen", or "Closest city: Yellowknife (1,472 km)" in empty places).
- **Rebuilding the list:** download `cities15000.zip` (unzip it), `admin1CodesASCII.txt` and `countryInfo.txt` from `https://download.geonames.org/export/dump/` into an empty folder outside the repo, then run `npm run build:cities -- <folder>`. The build skips city districts, such as Paris's arrondissements, which GeoNames lists as separate places.

### Labels (Use mode)
- **Countries** are labelled while they're large on screen.
- **Cities** appear by population as you zoom in. National capitals count as 4× their population, so Paris (2.1M within city limits) appears as early as an 8M city.
- **Overlaps** are avoided: countries are placed first, then cities from largest to smallest, and any label that would overlap one already placed is skipped.
- **Learn mode** has no labels, so the distortion circles stay readable.

## How it works

```
input (drag/wheel/keys/UI) -> state (centre, zoom, priority, mode; synced to the URL)
  -> engine: rules.js picks the family -> projections.js builds a d3 projection centred on the view
  -> renderer: canvas, redrawn once per animation frame only when something changed
```

| Path | Role |
|---|---|
| `src/engine/rules.js` | `band`, `zoomLevel`, `selectFamily` (hysteresis): the rules table |
| `src/engine/projections.js` | Family + live centre -> d3 projection, with the projection names |
| `src/engine/view.js` | State + previous family -> view (handles locking) |
| `src/engine/transition.js` | Morphs between projections (blends screen positions; the centre stays fixed; reverses cleanly) |
| `src/engine/distortion.js` | Area factor and angle error at a point, from the projection's Jacobian |
| `src/engine/explain.js` | Learn-mode text: why this projection, why it switched, what switches next |
| `src/engine/scoring.js` | Distortion score of each candidate over the view; the measured selector |
| `scripts/evaluate.js` | The evaluation behind EVALUATION.md |
| `src/render/` | Canvas renderer, base map layer, distortion-circle layer, labels |
| `src/input/interaction.js` | Pan through the projection's inverse, zoom about the cursor, hover |
| `src/data/loader.js`, `src/data/tiles.js` | Detail levels and map tiles: which to load and which pieces to draw |
| `src/data/gazetteer.js` | Offline place index: search, nearest city, label candidates |
| `src/engine/fit.js` | Zoom-to-fit for countries |
| `scripts/build-tiles.js`, `scripts/build-cities.js` | Build the map tiles and the city list |
| `src/modes.js` | Per-mode settings (hysteresis, morph duration, layers, panel) |
| `src/ui/controls.js`, `src/ui/search.js`, `src/ui/learnPanel.js` | Toolbar and status line, search box with suggestions, Learn panel and switch notes |

### Differences from the Python prototype

- **Different rules.** The bands, zoom levels and hemisphere projections follow [The rules](#the-rules), not the v3 file. The v3 rules used bands at 25° and 62°, four zoom levels (world, overview, regional, local), and Miller, Mollweide and Transverse Mercator, which the web version no longer uses.
- **No quantization or projection cache.** Python rounds the centre longitude to 15° (and latitude to 10° for conics) so cached axes can be reused. Here the projection is re-centred on the exact view centre every frame, and the conic's standard parallels follow the centre latitude (±8°). Only the band and zoom hysteresis remain; each mode scales the margins.
- **Jumps land on the right projection.** Python's rules move at most one band and one zoom level per update. That is fine for a drag, but a search or link that jumps from zoom 0.2 to 5 would stop at hemisphere scale. Here the step repeats until the choice is stable.
- **Panning rotates the globe** instead of shifting axis limits, so the map can't slide off the edge of the projection.
- **Same scale in every projection.** At a given zoom, one degree is about the same size on screen whichever projection is chosen, so a switch doesn't jump in scale. (d3's stereographic projection is drawn at half scale at its centre, unlike every other d3 projection, so MEEP wraps it with the missing factor of 2.)
- **Coordinate search accepts decimals** (`32.7, -117.2`). The pattern in v3 has stray `**` characters that make coordinate searches fail.

## Next steps

1. ~~Shared core + bare-bones Use mode~~
2. ~~Learn mode: distortion circles, animated projection transitions, why-panel, lock projection~~
3. ~~Distortion scoring: measure each candidate projection over the viewport and pick the lowest~~
4. ~~More detail when zoomed in (50m/10m data) and search for any place~~

### Compare two projections
In Learn mode, enable **Compare two projections** under the projection lock. Select a fixed projection or **Automatic (MEEP chooses)** independently for each pane, either in the Learn sidebar or in the dropdown above each map. The dropdowns stay synchronized and display the active projection when automatic selection is enabled. Drag or zoom either pane: both use the same geographic centre and zoom. The existing priority and rules/measured controls apply to automatic panes; the distortion circles apply to both. The mean-error comparison is for the two target projections; the detailed explanation and cursor readout below describe the left map. Disable the checkbox to return to the original single-map view. Comparison choices are included in the Learn-mode URL.
