import { ORIGINAL_CATALOG, buildProjection } from '../src/engine/projections.js';
import { scoreProjection, sampleGround } from '../src/engine/scoring.js';
import { TRIALS, eligible, trialProjection } from './snyder-candidates.js';
import { writeFileSync } from 'node:fs';
const results = Object.fromEntries(TRIALS.map(t=>[t.id,{...t,factory:undefined,beats:{shape:0,area:0},wins:{shape:0,area:0},examples:{}}]));
const lats=[-87,-75,-65,-50,-35,-20,-10,0,10,20,35,50,65,75,87];
const zooms=[.15,.2,.25,.32,.4,.5,.65,.8,1,1.25,1.5,2,3,4,6,8,12];
let count=0;
for(const [width,height] of [[1280,760],[640,760],[760,1280],[1600,600]]) for(const lat of lats) for(const zoom of zooms) for(const lon of [10,179]) {
 const state={lat,lon,zoom};
 const samples=sampleGround(state,zoom,width,height);
 // the production sample grid, along with a denser independent check for accepted winners
 const base=ORIGINAL_CATALOG.map(e=>({key:e.key,name:e.name,p:buildProjection({...e.family,south:lat<0},state,zoom,width,height)}));
 const candidates=TRIALS.filter(t=>eligible(t,state,width,height)).map(t=>({key:t.id,name:t.name,p:trialProjection(t,state,width,height)}));
 for(const priority of ['shape','area']) {
  count++;
  const score = entries=>entries.map(e=>({...e,...scoreProjection(e.p,samples,priority,{requireAll: !e.key.includes("/")})})).sort((a,b)=>a.score-b.score);
  const original=score(base)[0], extra=score(candidates);
  for(const e of extra) if(e.score < original.score*.997 && Number.isFinite(e.score)) results[e.key].beats[priority]++;
  const win=extra[0];
  if(!win || !(win.score < original.score*.997)) continue;
  if(Math.hypot(width/2,height/2)/(6371000*zoom*(width/2)/3500000)>Math.PI) continue;
  // Test that the winner still beats the original with denser sampling; this filters grid artifacts.
  const dense=sampleGround(state,zoom,width,height,[24,15]);
  const denseBase=Math.min(...base.map(e=>scoreProjection(e.p,dense,priority).score));
  const denseWin=scoreProjection(win.p,dense,priority,{requireAll:true}).score;
  if(!(denseWin<denseBase*.997)) continue;
  const rec=results[win.key];
  rec.wins[priority]++;
  const gain=1-win.score/original.score;
  if(!rec.examples[priority] || gain>rec.examples[priority].gain) rec.examples[priority]={...state,width,height,priority,old:original.key,oldScore:original.score,newScore:win.score,gain,denseBase,denseWin};
 }
}
writeFileSync('snyder-screening.json',JSON.stringify({count,results},null,2));
console.log('Scenarios',count);
for(const r of Object.values(results)) console.log(r.id,JSON.stringify(r.beats),JSON.stringify(r.wins),JSON.stringify(r.examples));
