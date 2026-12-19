// Engine-level regression checks; no browser or Vite required.
import assert from 'node:assert/strict';
import { geoDistance } from 'd3-geo';
import { CATALOG, ORIGINAL_CATALOG, buildProjection } from '../src/engine/projections.js';
import { sampleGround, scoreCandidates, scoreProjection, selectMeasured } from '../src/engine/scoring.js';
import { computeView } from '../src/engine/view.js';
import { distortionAt } from '../src/engine/distortion.js';
import { readFileSync } from 'node:fs';
const report = JSON.parse(readFileSync(new URL('../snyder-screening.json', import.meta.url)));
assert.equal(CATALOG.length, ORIGINAL_CATALOG.length + 3);
for (const id of ['transverse-mercator', 'bonne', 'eckert-iv']) {
  const result = report.results[id];
  const e = result.examples[result.priority];
  const key = 'snyder/' + id;
  const oldKeys = new Set(ORIGINAL_CATALOG.map(p => p.key));
  const scores = scoreCandidates(e, e.width, e.height);
  const old = scores.find(s => oldKeys.has(s.key));
  assert.equal(scores[0].key, key);
  assert.ok(scores[0].score < old.score * .997);
  for (const scoreMargin of [.003, .001]) {
    assert.equal(selectMeasured(scores, old.family, scoreMargin).key, key);
    const v = computeView(e, old.family, e.width, e.height, { scoreMargin });
    assert.equal(v.id, key);
    assert.equal(v.source, 'measured');
  }
  const dense = sampleGround(e, e.zoom, e.width, e.height, [24, 15]);
  const denseOld = Math.min(...ORIGINAL_CATALOG.map(p => scoreProjection(buildProjection({...p.family, south:e.lat < 0}, e, e.zoom, e.width, e.height), dense, e.priority).score));
  const v = computeView(e, null, e.width, e.height);
  assert.ok(scoreProjection(v.projection, dense, e.priority, {requireAll:true}).score < denseOld * .997);
  for (const lat of [-65,-35,-10,0,10,35,65]) {
    const center = {lat,lon:179};
    const p = buildProjection(v.family, center, 1.5, 640,760);
    const origin = p([center.lon,center.lat]);
    assert.ok(Math.hypot(origin[0]-320,origin[1]-380)<1e-7);
    const north = [179,lat+2];
    assert.ok(p(north)[1]<origin[1]);
    for (const point of [[179,lat],[-178,lat+2],[176,lat-2]]) {
      assert.ok(geoDistance(point,p.invert(p(point)))<1e-7);
      const d = distortionAt(p,...point);
      if (id === 'transverse-mercator') assert.ok(d.angle<.001);
      else assert.ok(Math.abs(d.area-1)<.00001);
    }
  }
  console.log(id + ': wins in measured mode, both margins; dense grid, orientation, inverse and distortion checks passed');
}
const world = {lat:0,lon:0,zoom:.15,priority:'shape'};
const scores = scoreCandidates(world,640,760);
assert.ok(scores.find(s=>s.key==='snyder/transverse-mercator').unavailable);
assert.notEqual(selectMeasured(scores,CATALOG.find(p=>p.key==='snyder/transverse-mercator').family,.003).key,'snyder/transverse-mercator');
console.log('Domain exclusion and switching away from unavailable Transverse Mercator passed.');
