# MEEP distortion evaluation

320 views: 32 cities × 5 zooms (0.2, 0.5, 1.5, 3, 6) × 2 priorities, 1280×760 viewport, 10 candidate projections. Score = weighted mean of shape error ln(a/b) and size error |ln(ab/G²)| over an 8×5 grid of points in view (lower is better; see src/engine/scoring.js). Scored in 0.2 s.

## Priority: preserve shape

| Strategy | Score | Mean angle error | Mean area error |
|---|---:|---:|---:|
| **MEEP measured** | 0.039 | 0.0° | 14.8% |
| Lambert conformal conic (conformal), re-centred | 0.070 | 0.0° | 46.1% |
| **MEEP rules** | 0.087 | 3.7° | 6.2% |
| Mercator (conformal), re-centred | 0.094 | 0.0° | 40.0% |
| _Mercator, fixed at 0°_ | 0.094 | 0.0° | 40.0% |
| Polar stereographic (conformal), re-centred | 0.122 | 0.0° | 98.1% |
| Stereographic (conformal), re-centred | 0.125 | 0.0° | 157.9% |
| Albers conic (equal-area), re-centred | 0.184 | 9.8° | 0.0% |
| Lambert azimuthal (equal-area), re-centred | 0.259 | 13.0° | 0.0% |
| Robinson (compromise), re-centred | 0.363 | 18.2° | 7.5% |
| Polar Lambert azimuthal (equal-area), re-centred | 0.423 | 23.0° | 0.0% |
| _Robinson, fixed at 0°_ | 0.457 | 23.5° | 7.5% |
| Equal Earth (equal-area), re-centred | 0.491 | 25.6° | 0.0% |
| _Equal Earth, fixed at 0°_ | 0.597 | 31.5° | 0.0% |
| Lambert cylindrical (equal-area), re-centred | 0.778 | 37.5° | 0.0% |

Rules pick the measured best in 71 of 160 views (44.4%).

**By scale level** (mean score; lower is better)

| Level | Zoom | Rules | Measured | Best truly fixed projection | Measured usually picks |
|---|---:|---:|---:|---|---|
| world | 0.2 | 0.368 | 0.147 | _Mercator, fixed at 0°_ 0.147 | Mercator (conformal) (32) |
| overview | 0.5 | 0.057 | 0.041 | _Mercator, fixed at 0°_ 0.148 | Lambert conformal conic (conformal) (26), Mercator (conformal) (6) |
| regional | 1.5 | 0.005 | 0.005 | _Mercator, fixed at 0°_ 0.087 | Lambert conformal conic (conformal) (22), Stereographic (conformal) (6) |
| regional | 3 | 0.002 | 0.001 | _Mercator, fixed at 0°_ 0.053 | Lambert conformal conic (conformal) (22), Stereographic (conformal) (7) |
| regional | 6 | 0.001 | 0.000 | _Mercator, fixed at 0°_ 0.032 | Lambert conformal conic (conformal) (21), Stereographic (conformal) (10) |

## Priority: preserve area

| Strategy | Score | Mean angle error | Mean area error |
|---|---:|---:|---:|
| **MEEP measured** | 0.041 | 6.5° | 0.0% |
| **MEEP rules** | 0.045 | 7.3° | 0.0% |
| Albers conic (equal-area), re-centred | 0.064 | 9.8° | 0.0% |
| Lambert azimuthal (equal-area), re-centred | 0.091 | 13.0° | 0.0% |
| Polar Lambert azimuthal (equal-area), re-centred | 0.148 | 23.0° | 0.0% |
| Equal Earth (equal-area), re-centred | 0.172 | 25.6° | 0.0% |
| Robinson (compromise), re-centred | 0.189 | 18.2° | 7.5% |
| Lambert conformal conic (conformal), re-centred | 0.199 | 0.0° | 46.1% |
| _Equal Earth, fixed at 0°_ | 0.209 | 31.5° | 0.0% |
| _Robinson, fixed at 0°_ | 0.223 | 23.5° | 7.5% |
| Mercator (conformal), re-centred | 0.267 | 0.0° | 40.0% |
| _Mercator, fixed at 0°_ | 0.267 | 0.0° | 40.0% |
| Lambert cylindrical (equal-area), re-centred | 0.272 | 37.5° | 0.0% |
| Polar stereographic (conformal), re-centred | 0.350 | 0.0° | 98.1% |
| Stereographic (conformal), re-centred | 0.358 | 0.0° | 157.9% |

Rules pick the measured best in 35 of 160 views (21.9%).

**By scale level** (mean score; lower is better)

| Level | Zoom | Rules | Measured | Best truly fixed projection | Measured usually picks |
|---|---:|---:|---:|---|---|
| world | 0.2 | 0.162 | 0.159 | _Equal Earth, fixed at 0°_ 0.160 | Lambert cylindrical (equal-area) (18), Equal Earth (equal-area) (14) |
| overview | 0.5 | 0.048 | 0.040 | _Equal Earth, fixed at 0°_ 0.167 | Albers conic (equal-area) (28), Lambert cylindrical (equal-area) (4) |
| regional | 1.5 | 0.006 | 0.005 | _Equal Earth, fixed at 0°_ 0.216 | Albers conic (equal-area) (22), Lambert azimuthal (equal-area) (10) |
| regional | 3 | 0.005 | 0.001 | _Mercator, fixed at 0°_ 0.152 | Lambert azimuthal (equal-area) (32) |
| regional | 6 | 0.005 | 0.000 | _Mercator, fixed at 0°_ 0.093 | Lambert azimuthal (equal-area) (32) |

