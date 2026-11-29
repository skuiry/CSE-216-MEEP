"""Record the projection-selection rules of the Python prototype as test fixtures.

Reads adaptive_projection_map_live_v3.py WITHOUT importing it (so matplotlib and
cartopy are not needed), pulls out the pure rule functions, and runs them over a
latitude/zoom grid plus seeded random walks. The JS port in src/engine/rules.js
is tested against the output so the two cannot drift apart silently.

    python3 scripts/gen_rules_fixture.py      (or: npm run fixtures)
"""
import ast
import json
import math
import random
from pathlib import Path

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent.parent / "adaptive_projection_map_live_v3.py"
OUT = HERE.parent / "tests" / "fixtures" / "python_rules.json"
RULES = {"band", "zoom_level", "proj_key", "adaptive_key"}


def load_rules():
    tree = ast.parse(SOURCE.read_text(encoding="utf-8"))
    funcs = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in RULES]
    missing = RULES - {f.name for f in funcs}
    if missing:
        raise SystemExit(f"Could not find {sorted(missing)} in {SOURCE.name}")
    namespace = {"math": math}
    exec(compile(ast.Module(body=funcs, type_ignores=[]), str(SOURCE), "exec"), namespace)
    return namespace


def family(key):
    """Keep only what the JS port models: (mode, region, level, south)."""
    mode, region, level, _lon, _lat, south = key
    return [mode, region, level, bool(south)]


def main():
    rules = load_rules()
    adaptive_key = rules["adaptive_key"]

    grid = []
    for mode in ("shape", "area"):
        for lat in range(-89, 90):
            for zoom in (0.5, 0.6, 0.62, 0.7, 0.9, 1.0, 2.0, 3.9, 4.0, 6.0, 12.0):
                grid.append({"mode": mode, "lat": lat, "zoom": zoom,
                             "expected": family(adaptive_key(mode, lat, 0.0, zoom))})

    rng = random.Random(216)
    walks = []
    for _ in range(12):
        mode, lat, lon, zoom = rng.choice(("shape", "area")), rng.uniform(-80, 80), 0.0, 1.0
        prev, steps = None, []
        for _ in range(200):
            if rng.random() < 0.04:
                mode = "area" if mode == "shape" else "shape"
            # Round first so the recorded inputs are exactly what Python evaluated.
            lat = round(max(-89.0, min(89.0, lat + rng.gauss(0, 3))), 6)
            lon = (lon + rng.gauss(0, 8) + 180) % 360 - 180
            zoom = round(max(0.5, min(12.0, zoom * math.exp(rng.gauss(0, 0.15)))), 6)
            prev = adaptive_key(mode, lat, lon, zoom, prev)
            steps.append({"mode": mode, "lat": lat, "zoom": zoom, "expected": family(prev)})
        walks.append(steps)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"source": SOURCE.name, "grid": grid, "walks": walks}))
    print(f"Wrote {len(grid)} grid cases and {len(walks)} walks to {OUT}")


if __name__ == "__main__":
    main()
