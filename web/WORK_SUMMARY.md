# MEEP web version: summary of the work

Private notes for checking the work. This file is in `web/.gitignore`, so it is not committed.

## Contents

1. [The goal](#1-the-goal)
2. [What the website does](#2-what-the-website-does)
3. [How it is built](#3-how-it-is-built)
4. [Stage 1: shared core and Use mode](#4-stage-1-shared-core-and-use-mode)
5. [Stage 2: Learn mode](#5-stage-2-learn-mode)
6. [Stage 3: distortion scoring](#6-stage-3-distortion-scoring)
7. [Between stages: info button and GitHub Pages](#7-between-stages-info-button-and-github-pages)
8. [Stage 4: map detail, search and labels](#8-stage-4-map-detail-search-and-labels)
9. [Bugs found and fixed](#9-bugs-found-and-fixed)
10. [Testing](#10-testing)
11. [Known limitations and open questions](#11-known-limitations-and-open-questions)
12. [How to check the work](#12-how-to-check-the-work)
13. [File map](#13-file-map)

---

## 1. The goal

MEEP ("Most Equal Earth Projection") is a map that changes its projection as you move and zoom. The aim is that whatever you are looking at is shown with as little distortion as possible. The Python prototypes (`adaptive_projection_map*.py`) pick a projection with rules based on:

- the latitude of the view's centre (tropic, mid-latitude or polar), and
- the zoom (world, overview, regional or local).

They draw with matplotlib and cartopy, which re-renders the whole figure on every change and caches axes by rounding the centre. That made them slow and jumpy.

The web version keeps the same idea and the same rules. It draws with D3 on an HTML canvas in the browser and reprojects every frame, typically in 4–11 ms. It has two settings, as requested:

- **Use mode:** a practical map that stays out of the way.
- **Learn mode:** a teaching tool that shows distortion and explains each projection switch.

**Constraints followed throughout:**

- **Original files untouched.** All new work is in `web/`, plus the deploy workflow in `.github/workflows/`. The Python files and PDFs are unchanged.
- **No commits by me.** You made every commit. The stage 4 changes are currently uncommitted.
- **All frontend.** There is no server, database or API key. `npm run build` produces static files that any static host can serve; this repo uses GitHub Pages.

---

## 2. What the website does

### Moving around

- **Pan:** drag the map, or use the arrow keys.
- **Zoom:** scroll, double-click (shift + double-click zooms out), the `+`/`-` keys or the on-screen buttons. Scroll and double-click zoom about the cursor.
  - Zoom runs from 0.5× to 12×.
  - At 1× the view is about 7,000 km wide, the same as the Python `half = 3.5e6 / zoom`.
- **Places:**
  - A dropdown has the prototype's 32 preset places.
  - The search box (stage 4) accepts any city of 15,000+ people, any country, or `lat, lon`.
- **Shareable links:** the URL hash stores the view: centre, zoom, priority, mode, lock and selector. You can bookmark or share any view.

### Bottom bar

| Control | What it does |
|---|---|
| City dropdown | Jumps to one of the 32 preset places |
| Search box | Suggests matches as you type; choose with the arrow keys + Enter or a click |
| Preserve: Shape / Area | Prefer conformal (true angles) or equal-area (true sizes) projections |
| Choose by: Rules / Measured | Pick the projection with the Python rules, or by measuring distortion (stage 3) |
| ⓘ | Explains every control, plus search help and data credits |
| Frame time | How long the last frame took to draw |

### Status line (top)

- The current projection's name.
- The centre coordinates.
- The context: latitude band and zoom level.
- The nearest city: "Near Bergen", or "Closest city: Yellowknife (1,472 km)" when nothing is within 150 km.

### Use mode vs Learn mode

Both modes run the same engine. Only the settings in `src/modes.js` differ.

| Setting | Use | Learn | Why |
|---|---|---|---|
| Hysteresis | 1.5× the Python margins | 0.5× | Use should rarely switch; Learn should switch close to the nominal thresholds so students can see where they are |
| Morph between projections | 220 ms | 900 ms | Learn is slow enough to watch the shape change |
| Switch margin for the Measured selector | 15% | 5% | Same idea as the hysteresis |
| Labels | On | Off | Labels would cover the distortion circles |
| Distortion circles (Tissot) | Off | On (`t` toggles) | |
| Side panel | None | Yes | |

The Learn panel contains:

- **Projection:** its name, what it preserves, and why MEEP chose it here. For conics it also gives the standard parallels.
- **Why it switches:** bars showing where the centre sits against the latitude and zoom thresholds, and what the next switch in each direction would be. Thresholds that wouldn't change the projection at the current scale are marked "no change at this scale".
- **Distortion:** the area factor and maximum angle error, at the map centre and under the cursor, computed numerically from the projection.
- **Leaderboard:** all 13 projections scored for the current view, with the current pick and the rules' pick marked.
- **Lock a projection:** forces any of the 13 projections, so you can see what goes wrong, e.g. lock Mercator and pan to Greenland. The lock is saved in the link.
- **Switch notes:** a short note appears whenever the projection changes, saying why.

### Which projection is used, and when (the rules)

With **Choose by: Rules** (the default), the projection depends on three things only:

1. **Priority:** Shape or Area (bottom bar).
2. **Zoom:** gives one of four zoom levels.
3. **Latitude of the map centre:** gives one of three latitude bands. Longitude never matters; the projection is just rotated to the centre meridian.

Code: `src/engine/rules.js` picks the level and band, and `src/engine/projections.js` (`describe`, `baseProjection`) turns them into a d3 projection. **Choose by: Measured** ignores these rules and picks the lowest distortion score (section 6). A Learn-mode lock overrides both.

**Zoom levels.** Zoom 1× = about 7,000 km across the viewport width, so the width is roughly 7,000 / zoom km.

| Level (UI name) | Zoom (nominal) | Viewport width | Does latitude matter? |
|---|---|---|---|
| World | 0.5× – 0.62× | ~14,000 – 11,300 km | No |
| Overview ("continental") | above 0.62× up to 0.9× | ~11,300 – 7,800 km | No |
| Regional | above 0.9×, below 4× | ~7,800 – 1,750 km | Yes, all three bands |
| Local | 4× – 12× | ~1,750 – 580 km | Only for Shape: tropic or not |

**Latitude bands** (absolute latitude of the centre, so north and south are treated alike):

| Band | Nominal range |
|---|---|
| Tropic | below 25° |
| Mid-latitude | 25° up to 62° |
| Polar | 62° and up |

**Projection for each combination:**

| Zoom level | Band | Shape priority | Area priority |
|---|---|---|---|
| World | any | Robinson (compromise) | Equal Earth |
| Overview | any | Miller cylindrical (compromise) | Mollweide |
| Regional | Tropic | Mercator | Lambert cylindrical equal-area |
| Regional | Mid | Lambert conformal conic | Albers equal-area conic |
| Regional | Polar | Polar stereographic | Polar Lambert azimuthal equal-area |
| Local | Tropic | Transverse Mercator | Lambert azimuthal equal-area |
| Local | Mid or polar | Stereographic | Lambert azimuthal equal-area |

Details:

- **World and overview** projections are centred on the centre's meridian.
- **Conics (regional, mid):** the standard parallels are the centre latitude ± 8°, with the centre clamped to 25°–62° first. Paris (48.9° N) gets 40.9° and 56.9°. They follow the centre continuously; nothing is rounded.
- **Polar (regional):** centred on the North Pole if the centre is north of the equator, otherwise on the South Pole.
- **Local:** centred on the map centre itself (oblique). For Area priority the band makes no difference.
- The "why" text in Learn mode and the switch notes are generated from these same tables, so they always agree.

**Example:** Shape priority, centre on Paris. At 0.5× it's Robinson; zooming in, it becomes Miller past ~0.62×, Lambert conformal conic past ~0.9×, and stereographic past ~4× (nominal points; the exact ones depend on the mode, see below). Pan south to the Sahara (around 18° N) at 2× and it becomes Mercator; pan north past ~62° N and it becomes polar stereographic.

**Hysteresis: the actual switch points.** The nominal thresholds above are where a fresh view is classified (page load, changing priority or selector). After that, each switch needs the centre to move a margin past the threshold, and to come back further to switch back. This stops the map flickering when the centre sits on a threshold. The margin is the Python prototype's margin times the mode's hysteresis factor (`src/modes.js`):

| Switch | Nominal | Learn (0.5×) | Python (1×) | Use (1.5×) |
|---|---|---|---|---|
| Tropic → mid (moving away from the equator) | 25° | 26.5° | 28° | 29.5° |
| Mid → tropic | 25° | 23.5° | 22° | 20.5° |
| Mid → polar | 62° | 63.5° | 65° | 66.5° |
| Polar → mid | 62° | 60.5° | 59° | 57.5° |
| World → overview (zoom in) | 0.62× | 0.66× | 0.70× | 0.74× |
| Overview → world (zoom out) | 0.62× | 0.59× | 0.56× | 0.53× |
| Overview → regional | 0.9× | 0.94× | 0.98× | 1.02× |
| Regional → overview | 0.9× | 0.86× | 0.82× | 0.78× |
| Regional → local | 4× | 4.225× | 4.45× | 4.675× |
| Local → regional | 4× | 3.775× | 3.55× | 3.325× |

So in Use mode, zooming in from 1× over Paris stays on the conic until 4.675×, and once local, you have to zoom back out below 3.325× to get the conic again.

Each step moves at most one band and one level, as in Python. A jump (search, a link) can cross several thresholds at once, so the step repeats until the result stops changing: jumping from 0.5× straight to 5× ends at local, not one level up.

---

## 3. How it is built

### Stack

- Vite 6 for the dev server and build.
- Plain JavaScript modules, with no framework.
- D3 (`d3-geo`, `d3-geo-projection`) for the projections.
- `topojson-client` with `world-atlas` for the Natural Earth map data.
- Vitest 4 for the tests.

Vite 8 and Vitest 5 need Node 22.12+, and your machine has 22.2, so I pinned to the older versions. `.npmrc` sets `legacy-peer-deps=true` to work around an npm 10.7 crash.

### Data flow

```
input (drag / wheel / keys / UI)
  -> state (centre, zoom, priority, mode, lock, selector; synced to the URL hash)
  -> engine: rules.js or scoring.js picks a "family"
             -> projections.js builds a d3 projection centred on the live view
  -> renderer: canvas, redrawn once per animation frame, only when something changed
       layers: base map (sphere, graticule, land, borders, coast) -> distortion circles -> labels
```

### Key design decisions

1. **A "family" instead of the Python cache key.**
   - The Python key includes a centre longitude rounded to 15° (and latitude rounded to 10° for conics) so cached axes can be reused.
   - In the browser, building a projection is cheap, so the family is just `{priority, region, level, south}` and the projection is re-centred on the exact live centre every frame.
   - Conic standard parallels follow the centre latitude (±8°).
2. **Hysteresis is a single factor.**
   - `switchPoints(h)` scales the Python margins: `h = 1` reproduces Python exactly (tested against a fixture extracted from the Python file), `h = 0` switches at the nominal thresholds, and `h > 1` is stickier.
3. **Panning rotates the globe.**
   - Dragging goes through `projection.invert`, so the point you grabbed stays under the cursor, and the map can't slide off the edge of the projection.
4. **Same scale in every projection.**
   - At a given zoom, one degree is about the same size on screen in every projection, so a switch doesn't jump in scale.
5. **Morphs blend screen positions.**
   - During a switch, each point is drawn at an eased mix of its position in the old and new projections. The centre stays fixed, and a morph reverses cleanly if you switch back halfway.

---

## 4. Stage 1: shared core and Use mode

**Built:** the project setup, state and URL hash, the rules port, the projection builder, the canvas renderer, input handling, the bottom bar and status line, and the preset-place search.

**Logic:**

- `rules.js` ports the Python `band`, `zoom_level` and `adaptive_key`.
  - Latitude bands: tropic below 25°, mid 25–62°, polar 62° and up.
  - Zoom levels: world ≤ 0.62, overview ≤ 0.9, regional below 4, local 4 and up.
- `projections.js` maps each family to the d3 equivalent of the cartopy CRS:

| Level / band | Shape priority | Area priority |
|---|---|---|
| World | Robinson | Equal Earth |
| Overview | Miller | Mollweide |
| Regional, tropic | Mercator | Lambert cylindrical equal-area |
| Regional, mid | Lambert conformal conic | Albers conic |
| Regional, polar | Polar stereographic | Polar Lambert azimuthal |
| Local | Transverse Mercator (tropic) or stereographic | Lambert azimuthal equal-area |

  That makes 13 distinct projections (polar north and south count separately).

- `scripts/gen_rules_fixture.py` reads the Python v3 file with Python's AST module (no cartopy needed) and writes test cases. `tests/rules.test.js` checks that the JS rules give identical answers.

**Deliberate differences from Python:**

- No quantization or caching.
- Panning rotates the globe instead of shifting the axes.
- Coordinate search accepts decimals. The v3 regex has stray `**` characters that break it.

---

## 5. Stage 2: Learn mode

**Built:** distortion circles, animated morphs, the why-panel, lock-a-projection, numeric distortion readouts, and the mode switch.

**Logic:**

- **Distortion measurement (`distortion.js`).**
  - Projects tiny steps east and north of a point to estimate the projection's Jacobian.
  - Its singular values `a ≥ b` are the axes of Tissot's ellipse.
  - Area factor = `a·b`; maximum angle error = `2·asin((a−b)/(a+b))`.
  - Every number is measured, not looked up, so it is also correct for blends and locked projections.
- **Distortion circles (`tissot.js`).**
  - A grid of identical small circles on the ground, drawn with `geoCircle`. The spacing adapts to the zoom.
- **Morphs (`transition.js`, `blendProjections`).**
  - Mid-morph, the far side of the globe can fold onto the screen, so the blend clips to a circle sized from `visibleRadius`.
- **Explanations (`explain.js`).**
  - The text is generated from the actual thresholds and the current family, so it can't drift out of sync with the rules.

---

## 6. Stage 3: distortion scoring

**Built:** a second way to choose the projection ("Choose by: Measured"), the Learn-panel leaderboard, and an evaluation script with its report, `EVALUATION.md`.

### How a view is scored (`scoring.js`)

1. **Sample points:** take an 8×5 grid of ground points covering the viewport. The grid comes from an azimuthal-equidistant reference, so every candidate is scored on the same ground.
2. **Measure:** find the distortion ellipse `(a, b)` at each point.
3. **Shape error** = `ln(a/b)`, which is 0 when angles are true.
4. **Size error** = `|ln(a·b / G²)|`, where G is the view's typical scale. This measures how unevenly areas are scaled across the view, not the zoom itself.
5. **Weight:** the preserved property counts fully and the other counts 0.35.
6. **Stickiness:** switch only if the new projection is better by the mode's margin (15% Use, 5% Learn) *and* by at least 0.003, so the gain is visible.

### Evaluation (`npm run evaluate`)

This answers the proposal's question (iv): does adaptive selection reduce distortion compared with one fixed projection? The table shows mean scores over 320 views; lower is better.

| Strategy | Preserve shape | Preserve area |
|---|---:|---:|
| MEEP measured | **0.011** | **0.011** |
| MEEP rules | 0.115 | 0.058 |
| Best single fixed projection (central meridian 0°) | 0.088 (Mercator) | 0.212 (Mollweide) |

**What the results mean:**

- **Measured beats every fixed projection** by about 8× for shape and 19× for area.
- **Rules beat fixed projections for area but not for shape.**
- **The rules lose mainly at world and continental zoom.** Even 0.5× only shows about 14,000 × 8,300 km. At that size, a conic or view-centred azimuthal distorts less than a whole-world projection such as Robinson.
- **Caveat:** the score only measures distortion. It ignores familiarity and how the map's outline looks.

**Check this:** the "fixed" baselines really are fixed, at central meridian 0°, and are not re-centred on each view. An earlier version compared against re-centred projections, which was unfair to the fixed side.

---

## 7. Between stages: info button and GitHub Pages

- **Info button:** the ⓘ button in the bottom bar opens a popover that explains each control.
  - It shifts itself to stay on screen.
  - Stage 4 added search help and a data-credits section.
- **GitHub Pages:**
  - `vite.config.js` sets `base: './'`, so the site works from the `/CSE-216-MEEP/` subfolder.
  - `.github/workflows/deploy.yml` runs on every push to `main`: install (`npm ci`), test, build, then publish `web/dist`. If any test fails, nothing deploys.
  - One-time setup: in the repo's Settings → Pages, set Source to "GitHub Actions".
  - Your push was rejected because your personal access token lacked the `workflow` scope, which GitHub requires for any change under `.github/workflows/`.

---

## 8. Stage 4: map detail, search and labels

### 8.1 Detail levels

| Level | Used at zoom | Size (gzipped) | Loading |
|---|---|---|---|
| 110m | below 3× | 49 KB | at start |
| 50m | 3× to 9× | 270 KB | the first time it's needed |
| 10m | 9× and closer | 1.1 MB for the whole world | 10° tiles of up to ~30 KB, only the ones on screen |

- **No flicker at boundaries:** 50m starts at 3 and stops at 2.7; 10m starts at 9 and stops at 8.3.
- **Fallback:** while a finer level is loading, the map keeps drawing the coarser one.
- **Why these thresholds:** they keep a frame within the 16 ms budget for 60 fps on the densest coastlines. 10m at zoom 6 would put about 50,000 coastline points on screen in Norway.

### 8.2 How the tiles are built (`scripts/build-tiles.js`)

1. **Quantize** coordinates to 1/1000°.
2. **Prepare each ring (`prepareRing`).**
   - Outlines that cross the 180° line (Fiji, Chukotka) are "unwrapped" into continuous longitudes.
   - Holes are moved into their outer ring's frame too; without this, the Caspian Sea disappeared.
   - Antarctica, which circles the pole, gets an explicit detour along 180° through the pole.
3. **Cut each 10° tile into cells** (10° at 110m, 5° at 50m, 2.5° at 10m).
   - A quick rough cut (lineclip), then an exact intersection per cell with `polygon-clipping`.
   - Degenerate and inside-out pieces are dropped.
4. **Cut borders** to tiles as polylines.
5. **Write** each piece with a bounding box, so the browser can skip pieces off screen cheaply.

At run time, `tiles.js`:

- picks the tiles that touch the visible circle,
- culls pieces by bounding box, and
- builds the coastline from the piece outlines, dropping segments that lie on cell grid lines, so the cuts don't show.

All land is filled at once, so there are no seams between pieces.

**A performance choice:** the 50m and 10m levels are drawn with `detailProjection`, i.e. `precision(0)`, which turns off d3's adaptive resampling. Their segments are already a pixel or two long, so resampling only cost time, about 30%. The 110m level still goes through `clipToView` with resampling, because its long segments need it to curve.

### 8.3 Search (`gazetteer.js`, `ui/search.js`)

**Data:**

- `public/data/cities.json` holds 31,769 cities from GeoNames (population ≥ 15,000; CC BY 4.0), with 241 national capitals. It is 1.63 MB, about 0.75 MB gzipped.
- The 50m Natural Earth countries and the 32 preset places are added to it.

**Building the city list (`scripts/build-cities.js`):**

- Skips city sections and historical or abandoned places (feature codes PPLX, PPLH, PPLQ, PPLW).
- Skips numbered districts such as "Paris 04 Hôtel-de-Ville" or "Lyon 03": any name of the form "X + number" where X is itself a city in the same country.

**Matching:**

- Accents and case are ignored (`fold`), so "sao paulo" finds São Paulo.
- Ranking: exact match, then prefix, then the start of any word, then a substring (3+ characters). Ties go to countries first, then the larger population.
- "name, qualifier" narrows by region code, region name, country name or country code, e.g. `Springfield, IL` or `London, CA`.
- Common short country names work: usa, uk, uae, drc, ivory coast, …
- `lat, lon` jumps to those coordinates.

**Where a result takes you:**

| Result | What happens |
|---|---|
| City | Moves there and zooms to at least 5× |
| Country | Zooms to fit its main landmass (`fit.js`) |
| Coordinates or preset place | Keeps the current zoom |

For countries, `fit.js` keeps only polygons at least 20% the area of the largest, so France fits mainland France rather than French Guiana as well. It then refines the fit up to 4 times in the projection MEEP would actually choose there, because the projection itself depends on the zoom.

**Accessibility:** the search box follows the ARIA combobox pattern: arrow keys, Enter, Esc, and listbox roles.

### 8.4 "Near …" status

- Cities and places are bucketed into a 1° grid.
- `nearest()` searches outward in rings of cells and stops once no farther ring could contain anything closer. This accounts for longitude degrees shrinking toward the poles.
- Within 150 km it shows "Near X"; otherwise "Closest city: X (N km)".

### 8.5 Labels (Use mode only, `labels.js`)

- **Countries:** shown below zoom 4, while the country covers about 9,000 px² or more on screen. Labels go at the centroid of the main polygons and are placed largest country first.
- **Cities:** in order of population, down to a threshold that falls with zoom: `max(15,000, 5M × zoom^−2.2)`. That is 5M at 1×, about 1M at 2× and about 50k at 8×.
  - National capitals count as 4× their population, so Paris (2.1M within city limits) appears at zoom 1.
- **No overlaps:** labels are placed greedily (countries, then cities), skipping any whose box overlaps one already placed. There are at most 70 labels.
- **Text stays upright:** positions are projected after the projection is chosen, including mid-morph, so text never rotates with the map.
- `placeLabels` does no drawing, so it can be tested.

### 8.6 Attribution

The ⓘ panel credits Natural Earth (public domain) and GeoNames (CC BY 4.0, which requires this credit).

---

## 9. Bugs found and fixed

**Stage 1–3 bugs fixed during those stages:**

- **The frame-time readout showed the previous frame.** It now updates through an `onFrame` callback.
- **Blended projections were offset by half the width.** The blend now translates to the raw origin.
- **Mid-morph frames filled with land** because of the far pole. Fixed by clipping with `clipAngle` from `visibleRadius`.
- **Distortion circles took about 600 ms.** `geoCircle`'s precision is an angle step, not a point count, so I set `precision(10)` and shrank the grid window.
- **Locked mode showed the wrong band label and explanation.** Fixed.
- **The Lambert conformal conic took 26–90 ms per frame** because d3 resampled its far, enormous pole region. Added `clipToView`, which clips to the visible circle before projecting.

**Stage 4 bugs:**

1. **d3's stereographic projection is drawn at half scale (a stage 1 bug I introduced).**
   - It leaves out the factor 2 that every other d3 projection has. Close-up and polar shape views showed twice as much ground as the zoom implied, and the Learn panel read "Area ×0.25" at the centre.
   - My stage 1 test only required projections to agree within 3×, so it missed this. I wrapped the projection with the factor and tightened the test to 1.6×.
   - The evaluation numbers don't change, because the score ignores overall scale.
2. **The Caspian Sea vanished.** Eurasia's outline crosses 180° at Chukotka, and unwrapping moved the outline but not its holes. Holes are now moved too.
3. **Northern Canada lost land.** The Sutherland–Hodgman cutter joins split coastlines with zero-width "bridges", which d3 mishandles on the sphere. Replaced with exact intersection (`polygon-clipping`, used at build time only).
4. **world-atlas's 10m data has bad islets.** A few zero-area Maldives islets are read by d3 as covering the whole globe. Dropped, along with any piece with spherical area ≥ 2π.
5. **Paris's arrondissements were listed as cities**, crowding out Paris itself. Filtered out (see 8.3).
6. **Paris wasn't labelled at low zoom** (2.1M within city limits). Fixed with the 4× capital boost.
7. **The 50m level took about 40 ms per frame.** Fixed by tiling every level, culling per piece and turning off resampling, which brings typical views to 4–11 ms.
8. **10m was too dense at zoom 6.** Moved the thresholds to 3 and 9.
9. **Tried and reverted:** densifying the 50m coastline to smooth it. It didn't look better and cost time.

---

## 10. Testing

`npm test` runs 162 tests, all passing. `npm run build` succeeds.

| File | What it covers |
|---|---|
| `rules.test.js` | JS rules match the Python v3 file exactly (fixture), and hysteresis behaves as intended |
| `projections.test.js` | North stays up; every projection shows the same ground distance at a zoom (within 1.6×); names match Python; hysteresis across calls; coordinate parsing |
| `learn.test.js` | Hysteresis factors, distortion against known values (Mercator area grows as sec²(lat), equal-area = 1), morphs, explanations, lock, distortion circles, Learn links |
| `scoring.test.js` | Score properties (a conformal projection has ~0 shape error, and so on), stickiness, the measured selector |
| `morph.test.js` | Blends start and end exactly on the two projections, no far-side fill, `clipToView` |
| `detail.test.js` | See below |

`detail.test.js` covers:

- **Tiles:** tiled land matches the full file, the areas add up, and no piece is inside-out.
- **Point budgets:** for the densest views, 110m 20k, 50m 26k and 10m 45k points.
- **Search:** ranking, accents, qualifiers, aliases and coordinates.
- **Places:** nearest city and country fit.
- **Labels:** no overlaps, thresholds and capitals.

**Speed tests count points, not milliseconds**, so they don't fail at random on GitHub's shared machines.

**Manual checks:**

- In headless Chrome, which has no GPU (a pessimistic setup), typical views draw in 4–11 ms per frame.
- The worst cases: Norway at zoom 10 takes 14 ms, and the Canadian Arctic at zoom 10 takes 18 ms.

---

## 11. Known limitations and open questions

- **Rough coastlines:** the 50m coastline looks slightly angular around zoom 7–8. Switching to 10m earlier would mean 25–50 ms frames in dense areas.
- **Hidden labels:** some labels are hidden by country labels, e.g. Madrid under SPAIN at low zoom.
- **The Canadian Arctic** at zoom 10 (18 ms) is just over the 60 fps budget on a machine without a GPU. Real browsers with a GPU should be faster, but I haven't measured them.
- **Repo size:** `web/public/data/` adds about 6.6 MB to the repo: tiles plus the city list.
- **Rebuilding the city list:** the raw GeoNames download is not in the repo (it was in a temporary folder). Rebuilding it means downloading again; the steps are in `web/README.md`.
- **Rules vs measurement:** the evaluation suggests the rules could be improved at world and continental zoom. That is a question for the project itself, not a bug.
- **Lockfile:** `package-lock.json` changed in stage 4 (two build-only libraries) and must be committed with the rest, or the deploy's `npm ci` fails.

---

## 12. How to check the work

```sh
cd web
npm install
npm test            # 162 tests should pass
npm run dev         # open http://localhost:5173
npm run evaluate    # reproduces the table in section 6
```

Things to try in the browser:

1. **Switches:** zoom out from San Diego and watch the projection name change. Switch to Learn mode and do it again, watching the morph and the switch note.
2. **Lock:** in Learn, lock Mercator and pan to Greenland. The distortion circles balloon and the area factor climbs.
3. **Measured selector:** set "Choose by" to Measured and open the leaderboard in the Learn panel.
4. **Detail levels:** zoom into Norway past 9×. Fjords appear, and the frame time stays in the teens of ms.
5. **Search:** try `sao paulo`, `Springfield, IL`, `usa`, `France` (fits the mainland) and `32.7, -117.2`.
6. **"Near …":** pan over the Pacific or northern Canada and read "Closest city: …".
7. **Labels:** in Use mode at zoom 1 over Europe, Paris is labelled. In Learn mode there are no labels.
8. **Links:** copy the URL, open it in a new tab, and the same view appears.

---

## 13. File map

All paths are under `web/` unless noted.

### Project files

| File | Role |
|---|---|
| `index.html`, `src/style.css` | Page layout and styles |
| `src/main.js` | Wires everything together; navigation (`goTo`); data loading |
| `src/state.js` | State, its limits, and the URL hash |
| `src/modes.js` | Use and Learn settings |

### Engine

| File | Role |
|---|---|
| `src/engine/rules.js` | Python rules port with hysteresis |
| `src/engine/projections.js` | Family → d3 projection; catalog; blend; `clipToView`; stereographic fix |
| `src/engine/view.js` | State → view (rules, measured or locked) |
| `src/engine/transition.js` | Morph animation |
| `src/engine/distortion.js` | Numeric Tissot ellipse |
| `src/engine/explain.js` | Learn-mode text |
| `src/engine/scoring.js` | Measured selector |
| `src/engine/fit.js` | Country zoom-to-fit |

### Data

| File | Role |
|---|---|
| `src/data/loader.js` | Detail levels and fallback |
| `src/data/tiles.js` | Tile choice, decoding and culling |
| `src/data/gazetteer.js` | Search, nearest city, label candidates |
| `src/data/search.js` | Preset places |

### Rendering, input and UI

| File | Role |
|---|---|
| `src/render/renderer.js` | Frame loop and layer order |
| `src/render/layers/base.js` | Sphere, graticule, land, borders and coast |
| `src/render/layers/tissot.js` | Distortion circles |
| `src/render/layers/labels.js` | Labels |
| `src/input/interaction.js` | Drag, zoom, keys and hover |
| `src/ui/controls.js` | Bottom bar, status line and info popover |
| `src/ui/search.js` | Search combobox |
| `src/ui/learnPanel.js` | Learn panel and switch notes |

### Scripts, data, docs and deploy

| File | Role |
|---|---|
| `scripts/gen_rules_fixture.py` | Extracts the Python rules into a test fixture |
| `scripts/evaluate.js` | Writes `EVALUATION.md` |
| `scripts/build-tiles.js` | Builds `public/data/tiles/` |
| `scripts/build-cities.js` | Builds `public/data/cities.json` |
| `public/data/` | Generated map tiles and city list |
| `tests/` | Test suites and fixture |
| `README.md`, `EVALUATION.md` | Public docs (committed) |
| `/.github/workflows/deploy.yml` (repo root) | GitHub Pages deploy |
