# MEEP distortion evaluation

3600 random views (200 per band × zoom level × 2 priorities, seed 1), 1280×760 viewport, 10 candidate projections. Score = weighted mean of shape error ln(a/b) and size error |ln(ab/G²)| over a 8×5 grid of points in view (lower is better; see src/engine/scoring.js). Scored in 1.4 s, plus 3.4 s for 12000 simulated frames.

Bands by |latitude| of the view centre: tropic 0–15°, mid 15–70°, polar 70–89°. Zoom levels: world 0.15–0.26×, hemisphere 0.26–1.05×, continent 1.05–12×.

## Priority: preserve shape

**Average distortion of each projection** (over all views; lower is better)

| Projection | Mean score | Mean angle error | Mean area error | Lowest in |
|---|---:|---:|---:|---:|
| **Minimum per view (MEEP)** | 0.074 | 0.0° | 31.9% |  |
| _Mercator, fixed at 0°_ | 0.123 | 0.0° | 58.5% |  |
| Mercator (conformal) | 0.123 | 0.0° | 58.5% | 42.1% |
| Lambert conformal conic (conformal) | 0.125 | 0.0° | 310.4% | 42.9% |
| Polar stereographic (conformal) | 0.200 | 0.0° | 521.9% | 0.0% |
| Stereographic (conformal) | 0.263 | 0.0° | 40538967.0% | 14.9% |
| Albers conic (equal-area) | 0.304 | 15.6° | 0.0% | 0.0% |
| Robinson (compromise) | 0.409 | 20.6° | 9.9% | 0.0% |
| _Robinson, fixed at 0°_ | 0.470 | 23.9° | 9.9% |  |
| Lambert azimuthal (equal-area) | 0.514 | 23.0° | 0.1% | 0.0% |
| Equal Earth (equal-area) | 0.551 | 29.3° | 0.0% | 0.0% |
| Polar Lambert azimuthal (equal-area) | 0.571 | 30.0° | 0.0% | 0.0% |
| _Equal Earth, fixed at 0°_ | 0.615 | 32.8° | 0.0% |  |
| Lambert cylindrical (equal-area) | 0.750 | 36.1° | 0.0% | 0.0% |

Catalog projections are re-centred on each view; _italic_ rows are fixed at 0°.

**Which projections each band and zoom level favour**

| Band | Zoom level | Most often best | Runner-up | Best on average (mean score) | Mean score of the best per view |
|---|---|---|---|---|---:|
| tropic | world | Mercator (91%) | Lambert conformal conic (10%) | Mercator (0.154) | 0.153 |
| tropic | hemisphere | Mercator (70%) | Lambert conformal conic (30%) | Mercator (0.042) | 0.039 |
| tropic | continent | Stereographic (71%) | Mercator (16%) | Stereographic (0.003) | 0.002 |
| mid | world | Mercator (93%) | Lambert conformal conic (7%) | Mercator (0.141) | 0.141 |
| mid | hemisphere | Lambert conformal conic (98%) | Mercator (2%) | Lambert conformal conic (0.050) | 0.049 |
| mid | continent | Lambert conformal conic (100%) | Stereographic (1%) | Lambert conformal conic (0.002) | 0.002 |
| polar | world | Mercator (100%) | — | Mercator (0.210) | 0.210 |
| polar | hemisphere | Lambert conformal conic (92%) | Mercator (8%) | Lambert conformal conic (0.071) | 0.067 |
| polar | continent | Stereographic (63%) | Lambert conformal conic (38%) | Stereographic (0.003) | 0.002 |

- **Most often best / Runner-up:** the projection with the lowest score in the most views of this band and zoom level (share of the views in brackets), and the one with the next most.
- **Best on average:** the single projection with the lowest mean score over these views, if you had to use one for all of them.
- **Mean score of the best per view:** the average of the lowest score in each view, i.e. what MEEP achieves.

**How often the live map shows the lowest-scoring projection**

| Mode | Switch margin | Frames | Shows the lowest | Extra distortion when not (mean / worst) | Switches per 100 frames |
|---|---:|---:|---:|---:|---:|
| Use | 0.3% | 6000 | 99.9% | +0.1% / +0.3% | 6.0 |
| Learn | 0.1% | 6000 | 99.9% | +0.0% / +0.1% | 6.1 |

| Zoom level | Use: shows the lowest | Learn: shows the lowest |
|---|---:|---:|
| world | 99.5% of 950 | 99.8% of 950 |
| hemisphere | 99.8% of 2103 | 99.9% of 2103 |
| continent | 100.0% of 2947 | 100.0% of 2947 |

- 40 simulated sessions × 150 frames: each frame pans up to 5% of the view and zooms up to ±5%; about 1 frame in 100 jumps to a random view, like a search or a link.
- **Shows the lowest:** frames where the projection on screen has the lowest score for that view. It can differ because MEEP keeps the current projection until another one beats it by the switch margin.
- **Extra distortion:** how much higher the shown projection scores than the lowest, in the frames where it is not the lowest.

## Priority: preserve area

**Average distortion of each projection** (over all views; lower is better)

| Projection | Mean score | Mean angle error | Mean area error | Lowest in |
|---|---:|---:|---:|---:|
| **Minimum per view (MEEP)** | 0.073 | 11.4° | 0.0% |  |
| Albers conic (equal-area) | 0.109 | 16.0° | 0.0% | 31.7% |
| Lambert azimuthal (equal-area) | 0.183 | 23.3° | 92.9% | 31.7% |
| Equal Earth (equal-area) | 0.195 | 29.6° | 0.0% | 18.4% |
| Polar Lambert azimuthal (equal-area) | 0.201 | 30.2° | 0.0% | 0.0% |
| _Equal Earth, fixed at 0°_ | 0.218 | 33.1° | 0.0% |  |
| Robinson (compromise) | 0.227 | 20.8° | 10.0% | 0.0% |
| _Robinson, fixed at 0°_ | 0.249 | 24.3° | 10.0% |  |
| Lambert cylindrical (equal-area) | 0.266 | 36.5° | 0.0% | 18.3% |
| Mercator (conformal) | 0.354 | 0.0° | 58.7% | 0.0% |
| _Mercator, fixed at 0°_ | 0.354 | 0.0° | 58.7% |  |
| Lambert conformal conic (conformal) | 0.368 | 0.0° | 413.2% | 0.0% |
| Polar stereographic (conformal) | 0.580 | 0.0° | 668.4% | 0.0% |
| Stereographic (conformal) | 0.763 | 0.0° | 45951551581.9% | 0.0% |

Catalog projections are re-centred on each view; _italic_ rows are fixed at 0°.

**Which projections each band and zoom level favour**

| Band | Zoom level | Most often best | Runner-up | Best on average (mean score) | Mean score of the best per view |
|---|---|---|---|---|---:|
| tropic | world | Equal Earth (56%) | Lambert cylindrical (44%) | Lambert cylindrical (0.147) | 0.146 |
| tropic | hemisphere | Albers conic (58%) | Lambert cylindrical (24%) | Albers conic (0.049) | 0.047 |
| tropic | continent | Lambert azimuthal (95%) | Albers conic (5%) | Lambert azimuthal (0.002) | 0.002 |
| mid | world | Lambert cylindrical (62%) | Equal Earth (38%) | Lambert cylindrical (0.165) | 0.162 |
| mid | hemisphere | Albers conic (99%) | Lambert cylindrical (2%) | Albers conic (0.052) | 0.052 |
| mid | continent | Lambert azimuthal (78%) | Albers conic (22%) | Lambert azimuthal (0.002) | 0.002 |
| polar | world | Equal Earth (70%) | Lambert cylindrical (31%) | Equal Earth (0.198) | 0.197 |
| polar | hemisphere | Albers conic (96%) | Lambert cylindrical (3%) | Albers conic (0.049) | 0.049 |
| polar | continent | Lambert azimuthal (94%) | Albers conic (6%) | Lambert azimuthal (0.002) | 0.002 |

- **Most often best / Runner-up:** the projection with the lowest score in the most views of this band and zoom level (share of the views in brackets), and the one with the next most.
- **Best on average:** the single projection with the lowest mean score over these views, if you had to use one for all of them.
- **Mean score of the best per view:** the average of the lowest score in each view, i.e. what MEEP achieves.

**How often the live map shows the lowest-scoring projection**

| Mode | Switch margin | Frames | Shows the lowest | Extra distortion when not (mean / worst) | Switches per 100 frames |
|---|---:|---:|---:|---:|---:|
| Use | 0.3% | 6000 | 99.8% | +0.1% / +0.3% | 3.6 |
| Learn | 0.1% | 6000 | 99.9% | +0.0% / +0.1% | 3.7 |

| Zoom level | Use: shows the lowest | Learn: shows the lowest |
|---|---:|---:|
| world | 98.5% of 598 | 99.3% of 598 |
| hemisphere | 99.7% of 1878 | 99.9% of 1878 |
| continent | 100.0% of 3524 | 100.0% of 3524 |

- 40 simulated sessions × 150 frames: each frame pans up to 5% of the view and zooms up to ±5%; about 1 frame in 100 jumps to a random view, like a search or a link.
- **Shows the lowest:** frames where the projection on screen has the lowest score for that view. It can differ because MEEP keeps the current projection until another one beats it by the switch margin.
- **Extra distortion:** how much higher the shown projection scores than the lowest, in the frames where it is not the lowest.

## Score weights

score = w_shape · shape error + w_area · area error. The preserved property keeps weight 1 and the other one gets the off weight w (currently 0.35 for Shape and 0.35 for Area; WEIGHTS in src/engine/scoring.js). Each row re-ranks the same 3600 views (all of them for both priorities, since the errors do not depend on the priority) and replays the same 40 sessions × 150 frames per priority. Swept in 0.2 s.

### Preserve shape (w = the area weight)

| Off weight w | Mean angle error | Mean area error | Same pick as current w | Most often best | Use: shows the lowest / switches per 100 frames | Learn: shows the lowest / switches per 100 frames |
|---:|---:|---:|---:|---|---:|---:|
| 0 | 0.00° | 169.8% | 31.9% | Mercator (43%), Lambert conformal conic (21%) | 99.9% / 68.1 | 100.0% / 68.2 |
| 0.05 | 0.00° | 32.0% | 100.0% | Lambert conformal conic (43%), Mercator (42%) | 99.9% / 6.0 | 99.9% / 6.1 |
| 0.1 | 0.00° | 32.0% | 100.0% | Lambert conformal conic (43%), Mercator (42%) | 99.9% / 6.0 | 99.9% / 6.1 |
| 0.2 | 0.00° | 32.0% | 100.0% | Lambert conformal conic (43%), Mercator (42%) | 99.9% / 6.0 | 99.9% / 6.1 |
| **0.35 (current)** | 0.00° | 32.0% | 100.0% | Lambert conformal conic (43%), Mercator (42%) | 99.9% / 6.0 | 99.9% / 6.1 |
| 0.5 | 0.00° | 32.0% | 100.0% | Lambert conformal conic (43%), Mercator (42%) | 99.9% / 6.0 | 99.9% / 6.1 |
| 0.75 | 0.25° | 30.0% | 98.3% | Lambert conformal conic (41%), Mercator (41%) | 99.7% / 6.8 | 99.9% / 7.0 |
| 1 | 6.15° | 10.4% | 42.2% | Lambert conformal conic (21%), Mercator (21%) | 99.2% / 8.8 | 99.8% / 9.5 |

- **Mean angle / area error:** of the projection with the lowest score in each view, averaged over all views.
- **Same pick as current w:** share of views where this w picks the same projection as the current weight. If it stays high over a wide range of w, the choice of w matters little.

### Preserve area (w = the shape weight)

| Off weight w | Mean angle error | Mean area error | Same pick as current w | Most often best | Use: shows the lowest / switches per 100 frames | Learn: shows the lowest / switches per 100 frames |
|---:|---:|---:|---:|---|---:|---:|
| 0 | 17.79° | 0.0% | 28.8% | Lambert cylindrical (68%), Lambert azimuthal (14%) | 99.1% / 35.8 | 99.7% / 36.5 |
| 0.05 | 11.36° | 0.0% | 100.0% | Lambert azimuthal (32%), Albers conic (31%) | 99.8% / 3.6 | 99.9% / 3.7 |
| 0.1 | 11.36° | 0.0% | 100.0% | Lambert azimuthal (32%), Albers conic (31%) | 99.8% / 3.6 | 99.9% / 3.7 |
| 0.2 | 11.36° | 0.0% | 100.0% | Lambert azimuthal (32%), Albers conic (31%) | 99.8% / 3.6 | 99.9% / 3.7 |
| **0.35 (current)** | 11.36° | 0.0% | 100.0% | Lambert azimuthal (32%), Albers conic (31%) | 99.8% / 3.6 | 99.9% / 3.7 |
| 0.5 | 11.36° | 0.0% | 100.0% | Lambert azimuthal (32%), Albers conic (31%) | 99.8% / 3.6 | 99.9% / 3.7 |
| 0.75 | 10.84° | 0.8% | 95.9% | Lambert azimuthal (32%), Albers conic (30%) | 99.7% / 4.3 | 99.9% / 4.5 |
| 1 | 6.15° | 10.4% | 45.0% | Lambert conformal conic (21%), Mercator (21%) | 99.3% / 7.2 | 99.8% / 7.7 |

- **Mean angle / area error:** of the projection with the lowest score in each view, averaged over all views.
- **Same pick as current w:** share of views where this w picks the same projection as the current weight. If it stays high over a wide range of w, the choice of w matters little.

### Does the priority change the pick?

| Off weight w | Shape and Area pick differently | Mean angle error: Shape pick vs Area pick | Mean area error: Area pick vs Shape pick |
|---:|---:|---:|---:|
| 0 | 100.0% | 0.00° vs 17.79° | 0.0% vs 169.8% |
| 0.05 | 100.0% | 0.00° vs 11.36° | 0.0% vs 32.0% |
| 0.1 | 100.0% | 0.00° vs 11.36° | 0.0% vs 32.0% |
| 0.2 | 100.0% | 0.00° vs 11.36° | 0.0% vs 32.0% |
| **0.35 (current)** | 100.0% | 0.00° vs 11.36° | 0.0% vs 32.0% |
| 0.5 | 100.0% | 0.00° vs 11.36° | 0.0% vs 32.0% |
| 0.75 | 97.0% | 0.25° vs 10.84° | 0.8% vs 30.0% |
| 1 | 0.0% | 6.15° vs 6.15° | 10.4% vs 10.4% |

- Both priorities use the same off weight in each row. At w = 1 they are identical.
- If they rarely pick differently, the priority toggle has little effect: lower w to make it matter more.

Figures: chosen.png, tradeoff.png, agreement.png, switching.png, wins-shape.png, wins-area.png, explained in explanations.txt (in /Users/vedachari/UCSD/Fall2026/CSE216/CSE-216-MEEP/web/eval-plots/).

