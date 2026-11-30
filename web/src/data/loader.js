// Natural Earth geometry (world-atlas, tiled by scripts/build-tiles.js) at
// three levels of detail, chosen by zoom:
//
//   110m  zoom < 3     61 KB, loaded at start
//   50m   3 to 9       310 KB, loaded the first time it is needed
//   10m   9 and closer 10° tiles, only those on screen
//
// The thresholds keep a frame under ~10-18 ms on the densest coastlines
// (Norway, Chile, the Canadian Arctic): 10m at zoom 6 would put ~50,000
// coastline points on screen in Norway alone. While a finer level loads, the
// map keeps drawing the coarser one.

import { feature } from 'topojson-client';
import { geoGraticule10 } from 'd3-geo';
import countries110Url from 'world-atlas/countries-110m.json?url';
import countries50Url from 'world-atlas/countries-50m.json?url';
import { createTileLevel } from './tiles.js';

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return res.json();
}

const countriesOf = (topo) => feature(topo, topo.objects.countries);

let countries50 = null;
/** 50m country shapes and names (search, zoom-to-fit, labels), fetched once. */
export function loadCountries50() {
  countries50 ??= fetchJson(countries50Url).then(countriesOf);
  return countries50;
}

// Zoom thresholds between levels, with hysteresis (enter, leave).
export const DETAIL_LEVELS = {
  '50m': { enter: 3, leave: 2.7 },
  '10m': { enter: 9, leave: 8.3 },
};

/** Detail level for a zoom, sticky near the thresholds. */
export function detailLevel(zoom, prev = null) {
  const at50 = prev === '50m' || prev === '10m' ? zoom >= DETAIL_LEVELS['50m'].leave : zoom >= DETAIL_LEVELS['50m'].enter;
  const at10 = prev === '10m' ? zoom >= DETAIL_LEVELS['10m'].leave : zoom >= DETAIL_LEVELS['10m'].enter;
  return at10 ? '10m' : at50 ? '50m' : '110m';
}

/**
 * Loads the 110m map and the 110m country names, then returns the detail
 * picker. `tileRoot` is the URL of public/data/tiles/.
 */
export async function loadDetail(tileRoot, { onLoad = () => {} } = {}) {
  const levels = {
    '110m': createTileLevel(`${tileRoot}110m.json`, { bundled: true, onLoad }),
    '50m': createTileLevel(`${tileRoot}50m.json`, { bundled: true, onLoad }),
    '10m': createTileLevel(`${tileRoot}10m/`, { bundled: false, onLoad }),
  };
  const graticule = geoGraticule10();
  let countries = countriesOf(await fetchJson(countries110Url));
  levels['110m'].load();
  // Wait for the 110m map so the first frame is not empty.
  await new Promise((resolve) => {
    const check = () => (levels['110m'].ready() ? resolve() : setTimeout(check, 20));
    check();
  });
  let level = '110m';

  return {
    get level() {
      return level;
    },
    /** Country shapes and names: 50m once loaded (see useCountries), else 110m. */
    countries: () => countries,
    useCountries(fc) {
      countries = fc;
      onLoad();
    },

    /**
     * Geometry for a view: { land, coast, borders, graticule, level }, using
     * the finest level that is loaded (and starting to load the one wanted).
     * `radius` is the angular radius (deg) of the visible circle.
     */
    forView(zoom, center, radius) {
      level = detailLevel(zoom, level);
      const order = ['10m', '50m', '110m'];
      for (const name of order.slice(order.indexOf(level))) {
        const g = levels[name].get(center, radius);
        if (g) return { ...g, graticule, level: name };
      }
      return null;
    },
  };
}
