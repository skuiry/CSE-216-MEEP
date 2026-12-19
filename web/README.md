# MEEP in the browser

A browser version of the adaptive projection map. It calculated distortion scores for all supported projections, and chooses the best projection to minimize distoriton. D3 reprojects the map every frame (typically 4–10 ms), so panning and projection switches are smooth. Coastlines get more detailed as you zoom in, and you can search for any city of 15,000+ people, any country, or any continent.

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
| `npm run evaluate` | Scores every projection over 3600 random views, and checks how often the live map shows the lowest-scoring one; prints a report (`-- --out EVALUATION.md` saves it) |
| `npm run build:tiles` | Rebuilds the map tiles in `public/data/tiles/` from world-atlas (about 10 s) |
| `npm run build:cities -- <folder>` | Rebuilds `public/data/cities.json` from GeoNames files downloaded into `<folder>` (see below) |

**Deploy:** `.github/workflows/deploy.yml` tests, builds and publishes the site to GitHub Pages on every push to `main`. One-time setup: in the repo's Settings → Pages, set Source to "GitHub Actions". `vite.config.js` uses relative paths (`base: './'`) so the site works from the repo's subfolder.

**Controls:** drag with a mouse or one finger to pan; pinch with two fingers to zoom on smartphones. You can also scroll or double-click to zoom (shift + double-click zooms out), use the on-map `+`/`−` buttons, or use the keyboard's `+`/`−` keys and arrow keys. The preset city list, search box, and Shape/Area controls work on touch devices too. The search box takes a city, a country, or `lat, lon`, and suggests matches as you type. The URL keeps the current view, so you can bookmark or share a link to it. The ⓘ button in the bottom bar explains each control.

## Two modes

Switch with **Use / Learn** at the top. The **About** tab next to them explains what each projection is good for and how distortion is measured. Its weights, margins, and example numbers are read from the engine code, so they always match the map (`src/ui/about.js`). Both run the same engine with different settings in `src/modes.js`.

| | Use | Learn |
|---|---|---|
| Purpose | A clean, practical map | A teaching tool that shows distortion and explains each switch |
| Projection change | Quick 220 ms morph | Slow 900 ms morph, plus a note saying why it switched |
| Distortion circles | Off | On (`t` toggles) |
| Side panel | None | Why this projection, threshold bars, next switches, measured distortion, lock |

**Learn panel:**
- **Projection:** the name, what it preserves, and why MEEP picked it for this view (for conics, the standard parallels).
- **Why it switches:** where the centre sits on the latitude and zoom bars, the switch points that apply from here, and what the next switch in each direction would be. Some thresholds don't change the projection at the current scale, and those are marked "no change at this scale".
- **Distortion:** the area factor (×1 = true area) and the largest angle error (0° = true shapes), at the map centre and under the cursor. Both are measured numerically from the projection (`src/engine/distortion.js`). Values with clearly visible distortion are highlighted.
- **Distortion circles:** identical circles on the ground (Tissot's indicatrices). A stretched circle means shapes are distorted there; a bigger or smaller one means areas are. The grid spacing adapts to the zoom.
- **How all 13 score in this view:** a leaderboard of measured distortion for every projection, with the current, best, choice highlighted.
- **Lock a projection:** fix any of the 13 projections and pan somewhere it wasn't designed for. For example, lock Mercator and pan to Greenland. A locked view is part of the link, so you can share a specific lesson.
- **Compare two projections:** tick it under the projection lock to split the map into two panes. Choose a fixed projection or **Automatic (MEEP chooses)** for each pane, in the panel or in the dropdown above each map; both stay in sync. Both panes share the same centre and zoom, so dragging or zooming either one moves both. The priority setting applies to automatic panes, and the distortion circles and heatmap show on both. The mean-error table compares the two panes; the rest of the panel describes the left map. The comparison is part of the Learn-mode link.
## MEEP Projection Distortion Calculation

- **Measured:** score all supported projections over what's on screen and use the one with the least distortion (`src/engine/scoring.js`).

How a view is scored:
1. Take an 8×5 grid of ground points covering the viewport. The same points are used for every candidate.
2. At each point, measure the distortion ellipse.
3. Shape error is `ln(a/b)`, which is 0 for true angles. Area-scale error is `|ln(ab/G²)|`, which is 0 when areas are scaled equally everywhere. G is the view's typical scale, so the score measures distortion *across the view*, not zoom.
4. The score weights the preserved property fully and the other at 0.35.

MEEP switches when another projection scores lower: at least by 0.3% in Use mode or 0.1% in Learn. The small margin only stops the map flipping between two projections that are practically tied.

### Snyder candidate expansion
Three projections were admitted after testing 17 additional spherical variants: Transverse Mercator, Bonne, and Eckert IV. See [SNYDER_SCREENING.md](SNYDER_SCREENING.md) for the benchmark, specific winning scenarios, and caveats. Run `npm run screen:snyder` to repeat the screen and `npm run check:snyder` for the engine regression checks.

### Original 10-projection evaluation (historical baseline, [EVALUATION.md](EVALUATION.md))
The results below predate the expansion; run `npm run evaluate` for the current catalog.
- **Adapting beats any single projection:** the lowest score per view averages 0.074 (shape) and 0.073 (area), against 0.123 for the best single projection (Mercator) and 0.109 (Albers).
- **What each view favours:** for shape, Mercator at world zoom, the Lambert conformal conic at hemisphere zoom, and the conic or Stereographic closer in. For area, Equal Earth or Lambert cylindrical, then Albers, then Lambert azimuthal.
- **The live map shows the lowest-scoring projection in 99.8–99.9% of frames** in simulated sessions, about 6 switches per 100 frames. With the old 15% margin it was 95%.
- **Never chosen:** Robinson, and the two polar projections. The view-centred azimuthals always do at least as well as the polar ones.

## Map detail, search and labels

### Detail levels
The map uses Natural Earth land and borders (via world-atlas) at three levels of detail, chosen by zoom:

| Level | Zoom | Download (compressed) |
|---|---|---|
| 110m | below 3× | 49 KB, at start |
| 50m | 3–9× | 270 KB, the first time it's needed |
| 10m | 9× and closer | 10° tiles of up to ~30 KB each, only for what's on screen (1.1 MB for the whole world) |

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
  -> engine: scoring chooses projection -> projections.js builds a d3 projection centred on the view
  -> renderer: canvas, redrawn once per animation frame only when something changed
```

| Path | Role |
|---|---|
| `src/engine/bands.js` | `band`, `zoomLevel`| Zoom levels and current band view |
| `src/engine/projections.js` | Family + live centre -> d3 projection, with the projection names |
| `src/engine/view.js` | State + previous family -> view (handles locking) |
| `src/engine/transition.js` | Morphs between projections (blends screen positions; the centre stays fixed; reverses cleanly) |
| `src/engine/distortion.js` | Area factor and angle error at a point, from the projection's Jacobian |
| `src/engine/explain.js` | Learn-mode text: why this projection, why it switched, what switches next |
| `src/engine/scoring.js` | Distortion score of each candidate over the view; picks lowest scoring one |
| `scripts/evaluate.js` | The evaluation behind EVALUATION.md |
| `src/render/` | Canvas renderer, base map layer, distortion-circle layer, labels |
| `src/input/interaction.js` | Pan through the projection's inverse, zoom about the cursor, hover |
| `src/data/loader.js`, `src/data/tiles.js` | Detail levels and map tiles: which to load and which pieces to draw |
| `src/data/gazetteer.js` | Offline place index: search, nearest city, label candidates |
| `src/engine/fit.js` | Zoom-to-fit for countries |
| `scripts/build-tiles.js`, `scripts/build-cities.js` | Build the map tiles and the city list |
| `src/modes.js` | Per-mode settings (score margin, morph duration, layers, panel) |
| `src/ui/controls.js`, `src/ui/search.js`, `src/ui/learnPanel.js` | Toolbar and status line, search box with suggestions, Learn panel and switch notes |
