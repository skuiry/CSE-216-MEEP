# MEEP: Most Equal Earth Project

MEEP teaches people about map projections and why different parts of the world can't use the same projection.

**Why it matters:** You can't flatten a globe onto a 2D map without distortion. A map can keep area or shape accurate, but never both. So no single projection works for the whole world.

**What MEEP does:** As you pan and zoom, MEEP switches to the best projection for what you're looking at. It has two modes:

- **Rules-based:** picks a projection based on zoom level and region.
- **Measurement-based:** scores each projection's distortion of the property you care about (shape or area) and picks the one with the lowest score.

**Supported projections (13):**

| Shape (conformal / compromise) | Area (equal-area) |
| --- | --- |
| Robinson | Equal Earth |
| Miller cylindrical | Mollweide |
| Mercator | Lambert cylindrical |
| Lambert conformal conic | Albers conic |
| Polar stereographic | Polar Lambert azimuthal |
| Stereographic | Local Lambert azimuthal |
| Transverse Mercator | |

**Try it out:** http://skuiry.github.io/CSE-216-MEEP
