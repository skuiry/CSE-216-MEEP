# MEEP distortion evaluation

320 views: 32 cities × 5 zooms (0.55, 0.8, 1.5, 3, 6) × 2 priorities, 1280×760 viewport, 13 candidate projections. Score = weighted mean of shape error ln(a/b) and size error |ln(ab/G²)| over an 8×5 grid of points in view (lower is better; see src/engine/scoring.js). Scored in 0.2 s.

## Priority: preserve shape

| Strategy | Score | Mean angle error | Mean area error |
|---|---:|---:|---:|
| **MEEP measured** | 0.011 | 0.0° | 3.1% |
| Stereographic (conformal), re-centred | 0.015 | 0.0° | 4.4% |
| Lambert conformal conic (conformal), re-centred | 0.017 | 0.0° | 5.0% |
| Transverse Mercator (conformal), re-centred | 0.031 | 0.0° | 9.2% |
| Local Lambert azimuthal (equal-area), re-centred | 0.037 | 2.1° | 0.0% |
| Polar stereographic (conformal), re-centred | 0.050 | 0.0° | 15.0% |
| Albers conic (equal-area), re-centred | 0.085 | 4.7° | 0.0% |
| _Mercator, fixed at 0°_ | 0.088 | 0.0° | 38.8% |
| Mercator (conformal), re-centred | 0.088 | 0.0° | 38.8% |
| **MEEP rules** | 0.115 | 4.8° | 9.6% |
| Miller cylindrical (compromise), re-centred | 0.258 | 10.7° | 22.8% |
| Polar Lambert azimuthal (equal-area), re-centred | 0.283 | 16.0° | 0.0% |
| Robinson (compromise), re-centred | 0.355 | 17.9° | 6.9% |
| Mollweide (equal-area), re-centred | 0.355 | 19.5° | 0.0% |
| _Robinson, fixed at 0°_ | 0.472 | 24.4° | 6.9% |
| Equal Earth (equal-area), re-centred | 0.483 | 24.9° | 0.0% |
| _Mollweide, fixed at 0°_ | 0.606 | 32.9° | 0.0% |
| _Equal Earth, fixed at 0°_ | 0.614 | 32.2° | 0.0% |
| Lambert cylindrical (equal-area), re-centred | 0.833 | 40.1° | 0.0% |

Rules pick the measured best in 48 of 160 views (30.0%).

**By scale level** (mean score; lower is better)

| Level | Zoom | Rules | Measured | Best truly fixed projection | Measured usually picks |
|---|---:|---:|---:|---|---|
| world | 0.55 | 0.313 | 0.032 | _Mercator, fixed at 0°_ 0.144 | Lambert conformal conic (conformal) (26), Mercator (conformal) (6) |
| overview | 0.8 | 0.249 | 0.016 | _Mercator, fixed at 0°_ 0.124 | Lambert conformal conic (conformal) (26), Mercator (conformal) (6) |
| regional | 1.5 | 0.008 | 0.005 | _Mercator, fixed at 0°_ 0.087 | Lambert conformal conic (conformal) (18), Stereographic (conformal) (10) |
| regional | 3 | 0.003 | 0.001 | _Mercator, fixed at 0°_ 0.053 | Lambert conformal conic (conformal) (18), Stereographic (conformal) (11) |
| local | 6 | 0.000 | 0.000 | _Mercator, fixed at 0°_ 0.032 | Lambert conformal conic (conformal) (17), Stereographic (conformal) (14) |

## Priority: preserve area

| Strategy | Score | Mean angle error | Mean area error |
|---|---:|---:|---:|
| **MEEP measured** | 0.011 | 1.8° | 0.0% |
| Local Lambert azimuthal (equal-area), re-centred | 0.013 | 2.1° | 0.0% |
| Albers conic (equal-area), re-centred | 0.030 | 4.7° | 0.0% |
| Stereographic (conformal), re-centred | 0.043 | 0.0° | 4.4% |
| Lambert conformal conic (conformal), re-centred | 0.049 | 0.0° | 5.0% |
| **MEEP rules** | 0.058 | 9.1° | 0.0% |
| Transverse Mercator (conformal), re-centred | 0.087 | 0.0° | 9.2% |
| Polar Lambert azimuthal (equal-area), re-centred | 0.099 | 16.0° | 0.0% |
| Mollweide (equal-area), re-centred | 0.124 | 19.5° | 0.0% |
| Polar stereographic (conformal), re-centred | 0.142 | 0.0° | 15.0% |
| Equal Earth (equal-area), re-centred | 0.169 | 24.9° | 0.0% |
| Robinson (compromise), re-centred | 0.182 | 17.9° | 6.9% |
| _Mollweide, fixed at 0°_ | 0.212 | 32.9° | 0.0% |
| _Equal Earth, fixed at 0°_ | 0.215 | 32.2° | 0.0% |
| _Robinson, fixed at 0°_ | 0.223 | 24.4° | 6.9% |
| _Mercator, fixed at 0°_ | 0.252 | 0.0° | 38.8% |
| Mercator (conformal), re-centred | 0.252 | 0.0° | 38.8% |
| Miller cylindrical (compromise), re-centred | 0.254 | 10.7° | 22.8% |
| Lambert cylindrical (equal-area), re-centred | 0.292 | 40.1° | 0.0% |

Rules pick the measured best in 49 of 160 views (30.6%).

**By scale level** (mean score; lower is better)

| Level | Zoom | Rules | Measured | Best truly fixed projection | Measured usually picks |
|---|---:|---:|---:|---|---|
| world | 0.55 | 0.140 | 0.033 | _Equal Earth, fixed at 0°_ 0.171 | Albers conic (equal-area) (26), Lambert cylindrical (equal-area) (5) |
| overview | 0.8 | 0.132 | 0.016 | _Equal Earth, fixed at 0°_ 0.187 | Albers conic (equal-area) (20), Local Lambert azimuthal (equal-area) (9) |
| regional | 1.5 | 0.009 | 0.005 | _Equal Earth, fixed at 0°_ 0.216 | Albers conic (equal-area) (18), Local Lambert azimuthal (equal-area) (14) |
| regional | 3 | 0.008 | 0.001 | _Mercator, fixed at 0°_ 0.152 | Local Lambert azimuthal (equal-area) (32) |
| local | 6 | 0.000 | 0.000 | _Mercator, fixed at 0°_ 0.093 | Local Lambert azimuthal (equal-area) (32) |

