# Screening additional projections for the measured algorithm

Source: John P. Snyder (1987), *Map Projections—A Working Manual*, USGS Professional Paper 1395 (the supplied PDF). Page references below use printed page numbers.

## Method

- Keep the original ten MEEP projections, Tissot-indicatrix scoring, weights (1.0 and 0.35), and switching margins unchanged.
- Evaluate 17 additional spherical projection variants from the report using the project's existing D3 libraries and the same live centering and zoom scale.
- For each priority, evaluate 2,040 views: 15 latitudes from −87° to 87°, 17 zooms from 0.15 to 12, longitudes 10° and 179°, and four pane sizes (1280×760, 640×760, 760×1280, 1600×600). Total: 4,080 priority/view combinations.
- Use the production 8×5 neutral-reference sampling grid. Require all sample points to have valid distortion measurements for new candidates. Restrict candidates with limited projection domains conservatively.
- Require a new candidate to score at least 0.3% better than the best original projection (the stricter of the two actual switch margins) **and** rank first among all trial candidates. Recheck its improvement over the original pool using a 24×15 grid. Exclude confirmation examples where the reference viewport corners exceed the antipode, because the original azimuthal reference can wrap there.
- Admit a candidate if at least one such confirmed winning scenario exists. This is deliberately stricter than merely beating a single existing projection.

## Results

"Beats original" counts cases of at least 0.3% improvement on the initial grid (before competition and dense validation). "Confirmed wins" counts the stricter admission criterion. Columns show shape / area.

| Projection | Snyder page | Beats original (S / A) | Confirmed wins (S / A) | Decision |
|---|---:|---:|---:|---|
| Transverse Mercator | 48 | 292 / 0 | 292 / 0 | Add |
| Oblique Mercator (45° aspect) | 66 | 0 / 0 | 0 / 0 | Do not add |
| Miller cylindrical | 86 | 0 / 0 | 0 / 0 | Do not add |
| Equidistant cylindrical | 90 | 0 / 0 | 0 / 0 | Do not add |
| Cassini | 92 | 0 / 0 | 0 / 0 | Do not add |
| Equidistant conic | 111 | 0 / 0 | 0 / 0 | Do not add |
| Polyconic | 124 | 4 / 0 | 0 / 0 | Do not add |
| Bonne | 138 | 0 / 156 | 0 / 148 | Add |
| Orthographic | 145 | 0 / 0 | 0 / 0 | Do not add |
| Gnomonic | 164 | 0 / 0 | 0 / 0 | Do not add |
| Vertical perspective | 169 | 0 / 0 | 0 / 0 | Do not add |
| Azimuthal equidistant | 191 | 0 / 0 | 0 / 0 | Do not add |
| Van der Grinten | 239 | 0 / 0 | 0 / 0 | Do not add |
| Sinusoidal | 243 | 0 / 10 | 0 / 0 | Do not add |
| Mollweide | 249 | 0 / 18 | 0 / 0 | Do not add |
| Eckert IV | 253 | 0 / 216 | 0 / 34 | Add |
| Eckert VI | 253 | 0 / 40 | 0 / 0 | Do not add |

## Demonstrable winning scenarios

Scores are dimensionless weighted distortion losses (lower is better). Zoom and viewport dimensions are the engine inputs, not browser outer-window dimensions.

| New winner | Priority | Centre (lat, lon) | Zoom | Pane | Best original | Original score | New score | Reduction |
|---|---|---|---:|---|---|---:|---:|---:|
| Transverse Mercator | shape | -10°, 179° | 0.8 | 760×1280 | Stereographic | 0.063420 | 0.037208 | 41.33% |
| Bonne | area | 35°, 179° | 0.4 | 760×1280 | Equal Earth | 0.223722 | 0.179351 | 19.83% |
| Eckert IV | area | 0°, 179° | 0.32 | 640×760 | Equal Earth | 0.232226 | 0.226969 | 2.26% |

The native engine checks use these exact witnesses, including both switch margins, and verify the new winner is actually returned by computeView(). They also test forward/inverse round trips, north-up orientation, and the expected conformal or equal-area property in both hemispheres.

## Implementation

- Transverse Mercator: conformal spherical transverse aspect, centered along the current meridian with a north-up orientation. It is only eligible for automatic selection where all reference corners are within 80° of the centre, avoiding the singularities and far-side clipping.
- Bonne: equal-area pseudoconic projection, with a standard parallel following the magnitude of the current latitude, clamped to 15–75°. Southern views reflect the positive-parallel raw formulas to retain an accurate inverse.
- Eckert IV: equal-area pseudocylindrical projection, recentered on the current longitude.

All three enter the same catalog, scoring engine, About explanations, Learn leaderboard, and projection-lock/comparison menus. No latitude or zoom rule forces an addition to win. N/A means a candidate is not eligible for automatic selection in that view. Manual locks intentionally remain available for exploration.

## Limits

This is a finite grid screening, not a proof that unselected projections never win. The strongest confirmed witnesses are portrait or split-pane views; no confirmed winning scenario was found in the sampled standard 1280×760 landscape grid. The tested variants have particular parameter choices rather than optimising every possible aspect, standard parallel, or perspective distance. Specialized satellite tracking, space-oblique Mercator, bipolar oblique conic and region-specific modified stereographic projections were not screened. The browser uses the spherical Earth model, not the report's ellipsoidal formulas. Existing neutral-reference sampling near global extremes is unchanged. The screening table is not a measure of real-world user frequency.

## Reproduce

Run from the web folder with Node.js 20+ after installing dependencies:

    npm install
    npm run screen:snyder
    npm run check:snyder

The screening regenerates snyder-screening.json. The native checks need only the installed D3 dependencies. The regular Vitest suite and Vite build require the platform-specific development dependencies as usual.
