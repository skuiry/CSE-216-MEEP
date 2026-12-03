// Natural Earth land and borders, cut into 10° tiles by scripts/build-tiles.js,
// at three levels of detail. Each frame only draws the pieces near the view:
// tiles are picked from the visible circle, then each piece is checked
// against the circle's lon/lat box. Far-away geometry is skipped before any
// per-point work (drawing a whole level costs ~40 ms at 50m, ~170 ms at 10m).

/**
 * Lon/lat box around a circle on the globe: { lat0, lat1, lon0, lon1 } in
 * degrees; lon0/lon1 may run past ±180 (wrap-around), or span all longitudes
 * when the circle reaches a pole.
 */
export function circleBox(center, radiusDeg) {
  const lat0 = Math.max(-90, center.lat - radiusDeg);
  const lat1 = Math.min(90, center.lat + radiusDeg);
  const sinR = Math.sin((Math.min(radiusDeg, 90) * Math.PI) / 180);
  const cosLat = Math.cos((center.lat * Math.PI) / 180);
  if (radiusDeg >= 90 || lat0 <= -90 || lat1 >= 90 || sinR >= cosLat) return { lat0, lat1, lon0: -180, lon1: 180 };
  const dLon = (Math.asin(sinR / cosLat) * 180) / Math.PI;
  return { lat0, lat1, lon0: center.lon - dLon, lon1: center.lon + dLon };
}

/** Tile key ("col_row") for every 10° tile a circle on the globe overlaps. */
export function tilesForCircle(center, radiusDeg, tileSize = 10) {
  const { lat0, lat1, lon0, lon1 } = circleBox(center, radiusDeg);
  const cols = 360 / tileSize;
  const colRange = [Math.floor((lon0 + 180) / tileSize), Math.min(Math.floor((lon1 + 180) / tileSize), Math.floor((lon0 + 180) / tileSize) + cols - 1)];
  const rows = [Math.floor((lat0 + 90) / tileSize), Math.min(180 / tileSize - 1, Math.floor((lat1 + 90) / tileSize))];
  const keys = [];
  for (let c = colRange[0]; c <= colRange[1]; c++) {
    const col = ((c % cols) + cols) % cols; // wrap across the antimeridian
    for (let row = rows[0]; row <= rows[1]; row++) keys.push(`${col}_${row}`);
  }
  return [...new Set(keys)];
}

const decodeLine = (flat) => {
  const out = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    x += flat[i];
    y += flat[i + 1];
    out.push([x, y]);
  }
  return out;
};

const bboxOf = (line) => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of line) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
};

/**
 * Split closed rings into coastline polylines, dropping the segments that run
 * along a cell edge (the `grid` lines, in integer units): those are cuts made
 * by tiling, not coast. Coordinates are still integers, so the test is exact.
 */
export function coastFromRings(rings, grid) {
  const lines = [];
  for (const ring of rings) {
    let line = [];
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1];
      const [bx, by] = ring[i];
      const onEdge = (ax === bx && ax % grid === 0) || (ay === by && ay % grid === 0);
      if (onEdge) {
        if (line.length > 1) lines.push(line);
        line = [];
        continue;
      }
      if (line.length === 0) line.push(ring[i - 1]);
      line.push(ring[i]);
    }
    if (line.length > 1) lines.push(line);
  }
  return lines;
}

/**
 * Decode a tile into pieces with lon/lat bounding boxes:
 * { land: [{ coords, bbox }], coast: [...], borders: [...] }, coordinates in degrees.
 */
export function decodeTile(key, json, { tileSize, subSize = tileSize, quant }) {
  const grid = Math.round(subSize * quant); // cell size in integer units
  const toDeg = (line) => line.map(([x, y]) => [x / quant, y / quant]);
  const piece = (coords, outer = coords) => ({ coords, bbox: bboxOf(outer) });
  const polygons = json.land.map((poly) => poly.map(decodeLine));
  return {
    land: polygons.map((poly) => {
      const rings = poly.map((ring) => mergePoleCorners(toDeg(ring)));
      return piece(rings, rings[0]);
    }),
    coast: coastFromRings(polygons.flat(), grid).map((l) => piece(toDeg(l))),
    borders: json.borders.map((l) => piece(toDeg(decodeLine(l)))),
  };
}

/**
 * Antarctic cells touching the South Pole have two corners there, e.g.
 * [-140, -90] and [-130, -90]: the same point on the globe, joined by an edge
 * of zero length. When d3 clips such a ring to a circle that contains the
 * pole (clipToView), that edge can flip its inside/outside test and the piece
 * fills the whole screen with land. Keep one corner per visit to a pole; the
 * meridian edges on either side still bound the same area.
 * `ring` is closed (last point = first).
 */
export function mergePoleCorners(ring) {
  const open = ring.slice(0, -1);
  const n = open.length;
  const atPole = (p) => Math.abs(p[1]) === 90;
  const out = open.filter((p, i) => !(atPole(p) && open[(i - 1 + n) % n][1] === p[1]));
  return out.length >= 3 && out.length < n ? [...out, out[0]] : ring;
}

/** Pieces whose bbox overlaps the box (trying ±360° copies across the antimeridian). */
function cull(pieces, { lat0, lat1, lon0, lon1 }) {
  const out = [];
  for (const { coords, bbox } of pieces) {
    if (bbox[1] > lat1 || bbox[3] < lat0) continue;
    if (
      (bbox[0] <= lon1 && bbox[2] >= lon0) ||
      (bbox[0] + 360 <= lon1 && bbox[2] + 360 >= lon0) ||
      (bbox[0] - 360 <= lon1 && bbox[2] - 360 >= lon0)
    ) {
      out.push(coords);
    }
  }
  return out;
}

/**
 * One level of detail. `bundled` levels (110m, 50m) are a single file with
 * every tile; split levels (10m) have an index plus one file per tile,
 * fetched as needed.
 *
 * get(center, radius) returns { land, coast, borders } for the view, or null
 * while anything it needs is still loading (it starts the loads).
 */
export function createTileLevel(url, { bundled, onLoad = () => {}, fetchJson = defaultFetch }) {
  let index = null;
  let loading = null;
  const tiles = new Map(); // key -> decoded tile
  const pending = new Set();

  function loadIndex() {
    loading ??= fetchJson(bundled ? url : `${url}index.json`)
      .then((json) => {
        index = json;
        if (bundled) for (const [key, tile] of Object.entries(json.tiles)) tiles.set(key, decodeTile(key, tile, json));
        onLoad();
      })
      .catch((err) => {
        loading = null; // allow a retry
        console.error(`Map data ${url} failed to load`, err);
      });
  }

  function loadTile(key) {
    if (pending.has(key)) return;
    pending.add(key);
    fetchJson(`${url}${key}.json`)
      .then((json) => {
        tiles.set(key, decodeTile(key, json, index));
        onLoad();
      })
      .catch((err) => console.error(`Tile ${key} failed to load`, err))
      .finally(() => pending.delete(key));
  }

  return {
    ready: () => index !== null,
    load: loadIndex,
    get(center, radius) {
      if (!index) {
        loadIndex();
        return null;
      }
      const keys = tilesForCircle(center, radius, index.tileSize).filter((k) => k in index.tiles); // others: open ocean
      const missing = keys.filter((k) => !tiles.has(k));
      for (const k of missing) loadTile(k);
      if (missing.length) return null;
      const box = circleBox(center, radius);
      const parts = keys.map((k) => tiles.get(k));
      return {
        // One MultiPolygon for all pieces, so they fill in a single pass and
        // shared tile edges leave no hairline seams.
        land: { type: 'MultiPolygon', coordinates: cull(parts.flatMap((t) => t.land), box) },
        coast: { type: 'MultiLineString', coordinates: cull(parts.flatMap((t) => t.coast), box) },
        borders: { type: 'MultiLineString', coordinates: cull(parts.flatMap((t) => t.borders), box) },
      };
    },
  };
}

async function defaultFetch(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}
