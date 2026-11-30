// Cuts Natural Earth land and country borders (world-atlas) into 10° x 10°
// tiles at three levels of detail, so each frame only draws the pieces near
// the view (see src/data/tiles.js). Drawing a whole level every frame costs
// ~40 ms at 50m and ~170 ms at 10m; a view needs a handful of tiles.
//
//   node scripts/build-tiles.js        (or: npm run build:tiles)
//
// Output in public/data/tiles/:
//   110m.json, 50m.json   every tile of the level in one file: { tileSize, quant, tiles: { key: tile } }
//   10m/index.json        { tileSize, quant, tiles: { key: pointCount } }, plus one 10m/<key>.json per tile
// key = "<col>_<row>", col = (west + 180) / 10, row = (south + 90) / 10; tiles
// with no land and no border are left out.
//
// Each tile is further cut into cells (SUB_SIZE: 5° at 50m, 2.5° at 10m) so
// a view near a tile's edge can skip the parts of it that are off screen.
//
// Tile format: { land: [polygon, ...], borders: [line, ...] }, where a polygon
// is [ring, ...] (outer ring first, then holes) and each ring/line is a flat
// array of integer coordinates in 1/1000 degree, delta-encoded:
// [x0, y0, x1 - x0, y1 - y0, ...]. Rings are closed (last point = first).

import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { feature, mesh } from 'topojson-client';
import { clipPolygon, clipPolyline } from 'lineclip';
import polygonClipping from 'polygon-clipping';
import { geoArea } from 'd3-geo';

export const TILE_SIZE = 10;
export const QUANT = 1e3; // 0.001° (~110 m); world-atlas 10m itself is quantized to ~0.0036° x 0.0017°

const require = createRequire(import.meta.url);
const OUT = resolve(fileURLToPath(import.meta.url), '../../public/data/tiles');
const load = (name) => JSON.parse(readFileSync(require.resolve(`world-atlas/${name}`), 'utf8'));

// Quantize to integers so tile edges are exact (needed to tell tile-edge
// segments from real coastline when drawing) and the files stay small.
const q = (pt) => [Math.round(pt[0] * QUANT), Math.round(pt[1] * QUANT)];
const quantize = (line) => {
  const out = [];
  for (const p of line) {
    const v = q(p);
    const last = out[out.length - 1];
    if (!last || last[0] !== v[0] || last[1] !== v[1]) out.push(v);
  }
  return out;
};
const bboxOf = (line) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of line) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
};
const overlaps = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const overlapsStrictly = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const deltaEncode = (line) => {
  const out = [line[0][0], line[0][1]];
  for (let i = 1; i < line.length; i++) out.push(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  return out;
};
const closeRing = (ring) => {
  const [a, b] = [ring[0], ring[ring.length - 1]];
  return a[0] === b[0] && a[1] === b[1] ? ring : [...ring, a];
};

// --- the antimeridian ----------------------------------------------------------
// d3 reads coordinates on the sphere, where a ring may jump from +180° to
// -180° (Fiji, Chukotka). Clipping happens in flat lon/lat space, where that
// jump is an edge across the whole world, so prepare rings first:
//  - a ring that crosses and comes back is "unwrapped" so longitude runs on
//    continuously (175° -> 185°); it is then clipped against each tile and the
//    tile's copies 360° to either side;
//  - a ring that crosses once (Antarctica: it circles the South Pole) gets an
//    explicit detour down the 180° line, along the pole and back up, which
//    makes it an ordinary flat polygon.
const FULL = 360 * QUANT;
const HALF = 180 * QUANT;
const signedArea = (ring) => {
  let a = 0;
  for (let i = 1; i < ring.length; i++) a += (ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1]) / 2;
  return a;
};

function prepareRing(ring) {
  let net = 0;
  let jumpAt = -1;
  for (let i = 1; i < ring.length; i++) {
    const d = ring[i][0] - ring[i - 1][0];
    if (Math.abs(d) > HALF) {
      net += d > 0 ? -FULL : FULL;
      jumpAt = i;
    }
  }
  if (jumpAt < 0) return ring;
  if (net !== 0) {
    // Encircles a pole: detour along the 180° line through the pole.
    const pole = (ring.reduce((s, p) => s + p[1], 0) < 0 ? -90 : 90) * QUANT;
    const a = ring[jumpAt - 1];
    const b = ring[jumpAt];
    const ea = Math.sign(a[0]) * HALF;
    const eb = Math.sign(b[0]) * HALF;
    return [...ring.slice(0, jumpAt), [ea, a[1]], [ea, pole], [eb, pole], [eb, b[1]], ...ring.slice(jumpAt)];
  }
  // Crosses and returns: make longitude continuous.
  let offset = 0;
  return ring.map((p, i) => {
    if (i > 0) {
      const d = p[0] - ring[i - 1][0];
      if (d > HALF) offset -= FULL;
      else if (d < -HALF) offset += FULL;
    }
    return [p[0] + offset, p[1]];
  });
}

/** Split a polyline wherever it jumps across the antimeridian. */
function splitAtAntimeridian(line) {
  const parts = [[line[0]]];
  for (let i = 1; i < line.length; i++) {
    if (Math.abs(line[i][0] - line[i - 1][0]) > HALF) parts.push([]);
    parts[parts.length - 1].push(line[i]);
  }
  return parts.filter((p) => p.length >= 2);
}

export const SUB_SIZE = { '110m': 10, '50m': 5, '10m': 2.5 };

/** Tile one level of detail ('110m' | '50m' | '10m'); `bundle` = one file for the level. */
function buildLevel(res, bundle) {
  const sub = SUB_SIZE[res];
  const landTopo = load(`land-${res}.json`);
  const countriesTopo = load(`countries-${res}.json`);
  const landGeo = feature(landTopo, landTopo.objects.land);
  const polygons = (landGeo.type === 'FeatureCollection' ? landGeo.features.map((f) => f.geometry) : [landGeo.geometry]).flatMap(
    (g) => (g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : []),
  );
  const borders = mesh(countriesTopo, countriesTopo.objects.countries, (a, b) => a !== b).coordinates;

  const landQ = polygons
    .map((poly) => {
      const [outer, ...holes] = poly.map((ring) => prepareRing(quantize(ring)));
      // Unwrapping can shift an outline by 360° (Eurasia, which crosses the
      // antimeridian at Chukotka); move its holes (the Caspian) to the same frame.
      const [x0, , x1] = bboxOf(outer);
      const inFrame = (hole) => {
        const mid = (bboxOf(hole)[0] + bboxOf(hole)[2]) / 2;
        const k = Math.round(((x0 + x1) / 2 - mid) / FULL);
        return k ? hole.map(([x, y]) => [x + k * FULL, y]) : hole;
      };
      return [outer, ...holes.map(inFrame).filter((h) => bboxOf(h)[0] >= x0 - 1 && bboxOf(h)[2] <= x1 + 1)];
    })
    .map((rings) => ({ rings, bbox: bboxOf(rings[0]) }));
  const bordersQ = borders
    .flatMap((line) => splitAtAntimeridian(quantize(line)))
    .map((line) => ({ line, bbox: bboxOf(line) }));

  // Exterior rings in this data all wind the same way; check that the prepared
  // rings (the Antarctica detour in particular) still agree.
  const orientation = Math.sign(signedArea(landQ.find((p) => p.bbox[2] - p.bbox[0] < HALF).rings[0]));
  for (const p of landQ) if (Math.sign(signedArea(p.rings[0])) !== orientation) p.rings[0].reverse();

  const index = { tileSize: TILE_SIZE, subSize: sub, quant: QUANT, source: `Natural Earth ${res} via world-atlas (public domain)`, tiles: {} };
  const bundled = {};
  let totalBytes = 0;
  let maxPoints = 0;
  let dropped = 0;
  for (let col = 0; col < 360 / TILE_SIZE; col++) {
    for (let row = 0; row < 180 / TILE_SIZE; row++) {
      const land = [];
      const lines = [];
      const tileBox = [
        (col * TILE_SIZE - 180) * QUANT,
        (row * TILE_SIZE - 90) * QUANT,
        ((col + 1) * TILE_SIZE - 180) * QUANT,
        ((row + 1) * TILE_SIZE - 90) * QUANT,
      ];
      const cellsPerSide = TILE_SIZE / sub;
      const cells = [];
      for (let cx = 0; cx < cellsPerSide; cx++) {
        for (let cy = 0; cy < cellsPerSide; cy++) {
          cells.push([
            Math.round((col * TILE_SIZE - 180 + cx * sub) * QUANT),
            Math.round((row * TILE_SIZE - 90 + cy * sub) * QUANT),
            Math.round((col * TILE_SIZE - 180 + (cx + 1) * sub) * QUANT),
            Math.round((row * TILE_SIZE - 90 + (cy + 1) * sub) * QUANT),
          ]);
        }
      }

      for (const { rings, bbox } of landQ) {
        // Unwrapped rings can extend past ±180°: also try the tile's copies 360° away.
        for (const shift of [0, FULL, -FULL]) {
          const sb = [tileBox[0] - shift, tileBox[1], tileBox[2] - shift, tileBox[3]];
          if (shift ? !overlapsStrictly(bbox, sb) : !overlaps(bbox, sb)) continue;
          // 1. Quick cut to the tile (Sutherland-Hodgman, linear time), so huge
          //    polygons like Eurasia shrink before the exact step.
          const outer = clipPolygon(rings[0], sb);
          if (outer.length < 3) continue;
          const candidate = [closeRing(outer), ...rings.slice(1).map((h) => clipPolygon(h, sb)).filter((h) => h.length >= 3).map(closeRing)];
          // 2. Exact cut into cells. Sutherland-Hodgman joins the parts of a
          //    coastline that leaves and re-enters the box with zero-width
          //    "bridges" along its edge; d3, which reads polygons on the sphere,
          //    loses area on those. A proper polygon intersection returns clean
          //    separate pieces, with holes assigned to the right outline.
          for (const cell of cells) {
            const cb = [cell[0] - shift, cell[1], cell[2] - shift, cell[3]];
            const cellRing = [[cb[0], cb[1]], [cb[2], cb[1]], [cb[2], cb[3]], [cb[0], cb[3]], [cb[0], cb[1]]];
            for (const piece of polygonClipping.intersection([candidate], [cellRing])) {
              const out = [];
              for (const ring of piece) {
                // Back to integers on the true longitude; polygon-clipping winds
                // outer rings counter-clockwise, d3 expects clockwise: reverse.
                const r = closeRing(quantize(ring.map(([x, y]) => [x + shift, y]).reverse().map(([x, y]) => [x / QUANT, y / QUANT])));
                // Drop degenerate rings: d3 may read a ring with no area as covering the globe.
                if (r.length >= 4 && signedArea(r) !== 0) out.push(r);
                else if (out.length === 0) break; // outer ring degenerate: drop the piece
              }
              // Last check, the way d3 will read it: rounding to integers can flip a
              // hair-thin sliver inside out, and no real piece covers half the globe.
              const onSphere = { type: 'Polygon', coordinates: out.map((r) => r.map(([x, y]) => [x / QUANT, y / QUANT])) };
              if (out.length && geoArea(onSphere) < 2 * Math.PI) land.push(out);
              else if (out.length) dropped++;
            }
          }
        }
      }

      for (const cell of cells) {
        for (const { line, bbox } of bordersQ) {
          if (!overlaps(bbox, cell)) continue;
          for (const part of clipPolyline(line, cell)) if (part.length >= 2) lines.push(part);
        }
      }
      if (!land.length && !lines.length) continue;
      const points = land.flat().reduce((n, r) => n + r.length, 0) + lines.reduce((n, l) => n + l.length, 0);
      maxPoints = Math.max(maxPoints, points);
      const tile = { land: land.map((poly) => poly.map(deltaEncode)), borders: lines.map(deltaEncode) };
      if (bundle) bundled[`${col}_${row}`] = tile;
      else {
        const json = JSON.stringify(tile);
        writeFileSync(resolve(OUT, res, `${col}_${row}.json`), json);
        totalBytes += json.length;
      }
      index.tiles[`${col}_${row}`] = points;
    }
  }
  if (bundle) {
    const json = JSON.stringify({ ...index, tiles: bundled });
    writeFileSync(resolve(OUT, `${res}.json`), json);
    totalBytes = json.length;
  } else {
    writeFileSync(resolve(OUT, res, 'index.json'), JSON.stringify(index));
  }
  console.log(
    `${res}: ${Object.keys(index.tiles).length} tiles, ${(totalBytes / 1e6).toFixed(2)} MB, ` +
      `largest tile ${maxPoints.toLocaleString()} points, ${dropped} inside-out slivers dropped`,
  );
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(resolve(OUT, '10m'), { recursive: true });
buildLevel('110m', true);
buildLevel('50m', true);
buildLevel('10m', false);
