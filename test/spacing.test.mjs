import test from 'node:test';
import assert from 'node:assert/strict';
import { landingBeside,landingWithin,farthest,erode } from '../src/geometry.mjs';
import { distance } from '../src/registration.mjs';
import { audit } from '../src/audit.mjs';
import { samples } from '../tools/render.mjs';
import { verifyFixture, reviewCSV } from '../src/exports.mjs';
import { table,parseProbes } from '../src/csv.mjs';
import { study } from '../src/study.mjs';
import { checkReport } from '../tools/eda/witness.mjs';
import { readFileSync } from 'node:fs';

const pad=(x,y,w,h=w,r=Math.min(w,h)/2,angle=0)=>({x,y,w,h,r,angle,inset:0});
const near=(x,y,eps=1e-7)=>assert.ok(Math.abs(x-y)<eps,x+' != '+y);
const origin={x:0,y:0};
const {boards:[a,,e],plan}=samples();

test('TP01 stays dual-use at 4.66 mm by giving up some pad margin; 4.69 has a geometric certificate',()=>{
  const r=audit(a,e,{...plan,minPitchMm:4.66}),t=r.rows[0].action;
  const declared=JSON.parse(readFileSync(new URL('../examples/plan-pitch.json',import.meta.url),'utf8'));
  assert.deepEqual(declared,{...plan,minPitchMm:4.66});
  const proof=checkReport(r);
  assert.equal(proof.checks,32);
  assert.ok(proof.minimumLowerBoundMm>.018);
  assert.equal(t.mode,'common');
  assert.equal(t.spacing.pin,'TP02');
  near(t.spacing.beforeMm,4.6228);
  near(t.spacing.afterMm,4.66);
  near(t.delta.x,.42);near(t.delta.y,0);
  near(t.marginA,.0928);near(t.marginB,.0184);
  const verified=verifyFixture(a,e,r);
  assert.equal(verified.ok,true);
  assert.equal(parseProbes(verified.contents)[0].x,8.04);
  const gap=audit(a,e,{...plan,minPitchMm:4.69});
  assert.equal(gap.rows[0].action,null);
  assert.equal(gap.rows[0].pitchGap.pin,'TP02');
  near(gap.rows[0].pitchGap.farthestMm,4.6784);
  near(gap.rows[0].pitchGap.shortMm,.0116);
  assert.equal(verifyFixture(a,e,gap).ok,false);
  const series=study(a,e,plan,null,'minPitchMm',[4.62,4.66,4.6784,4.69,5]);
  assert.deepEqual(series.samples.map(s=>s.summary.dualUse),[16,16,16,15,14]);
  assert.deepEqual(series.samples.map(s=>s.verified),[true,true,true,false,false]);
  assert.equal(table(reviewCSV(r))[0].fixed_pin,'TP02');
  const slight=study(a,e,plan,null,'minPitchMm',[4.63,4.66]);
  assert.deepEqual(slight.changes.filter(p=>p.changed).map(p=>p.id),['TP01','TP09']);
  assert.deepEqual(slight.samples.map(p=>p.rows[0].dx),[.45,.42]);
  assert.equal(table(reviewCSV(gap))[0].farthest_pitch_mm,'4.6784');
});

test('a coincident center, an arc endpoint and a two-circle vertex remain discoverable',()=>{
  const b=pad(0,0,2);
  const p=landingBeside(null,b,0,.1,origin,2,[origin],.75);
  near(distance(origin,p),.75);
  assert.equal(landingBeside(null,b,0,.1,origin,.74,[origin],.75),null);
  const left={x:-.6,y:0},right={x:.6,y:0};
  const q=landingBeside(null,b,0,.1,origin,.8,[left,right],1);
  near(q.x,0);near(Math.abs(q.y),.8);
  assert.equal(landingBeside(null,b,0,.1,origin,.799,[left,right],1),null);
  const thin=pad(0,0,4,.4,0,29);
  const t=landingBeside(null,thin,0,.2,origin,.38,[origin],.38);
  near(Math.abs(t.x),.38*Math.cos(29*Math.PI/180));
  near(Math.abs(t.y),.38*Math.sin(29*Math.PI/180));
  const tangent=landingBeside(null,b,0,.1,origin,.9,[{x:.7,y:0}],1.6);
  near(tangent.x,-.9,1e-6);near(tangent.y,0,1e-5);
  assert.equal(landingBeside(null,b,0,.1,origin,.9,[{x:.7,y:0}],1.601),null);
});

test('fixed needle opposite the probe face does not constrain it, grid adjustment still uses whole steps',()=>{
  const inputs=a.pads.filter(p=>p.key==='TP01'||p.key==='TP13').map(p=>
    ({id:p.key,pad:p.key,side:p.side,net:p.net,x:p.x,y:p.y}));
  const opposite=audit(a,e,{...plan,minPitchMm:80},inputs);
  assert.equal(opposite.rows[0].action.spacing,undefined);
  near(opposite.rows[0].action.delta.x,.4572);
  const grid=audit(a,e,{...plan,minPitchMm:4.66,moveStepMm:.01});
  assert.deepEqual(grid.rows[0].action.steps,{x:42,y:0});
  assert.equal(grid.rows[0].action.spacing,undefined);
  assert.equal(verifyFixture(a,e,grid).ok,true);
});

test('the rotated pad in PF-Link preserves pitch after decimal serialization',()=>{
  const r=audit(a,e,{...plan,minPitchMm:4.63});
  const action=r.rows.find(p=>p.id==='TP09').action;
  assert.equal(action.spacing.pin,'TP10');
  assert.equal(action.spacing.cushioned,true);
  const v=verifyFixture(a,e,r);
  assert.ok(v.ok);
  const probes=parseProbes(v.contents);
  for(const u of probes)for(const w of probes)if(u!==w&&u.side===w.side)assert.ok(distance(u,w)>=4.63-1e-9);
});

// Independent lower bound on optimum from regularly spaced feasible points.
// It can disprove a missed solution; it is not used to certify infeasibility.
test('rotated rounded pads, travel and up to four fixed neighbors dominate a dense independent scan',()=>{
  let state=0x8ac149;
  const rand=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/2**32);
  function shape(x,y){
    const w=.46+rand()*2.4,h=.46+rand()*2.4;
    return pad(x,y,w,h,[0,.15,Math.min(w,h)/2][Math.floor(rand()*3)],180*rand());
  }
  function distanceInside(s,p){
    const theta=s.angle*Math.PI/180;
    const dx=p.x-s.x,dy=p.y-s.y;
    const right=s.w/2-Math.abs(dx*Math.cos(theta)+dy*Math.sin(theta));
    const top=s.h/2-Math.abs(dy*Math.cos(theta)-dx*Math.sin(theta));
    if(top>=s.r||right>=s.r)return Math.min(top,right);
    return s.r-Math.sqrt((s.r-right)**2+(s.r-top)**2);
  }
  let feasible=0,detours=0,impossible=0;
  for(let i=0;i<600;i++){
    const a=i%3?shape(0,0):null,b=shape(rand()*2-1,rand()*2-1);
    const need=.09,travel=.15+rand()*1.5,pitch=.14+rand()*.96;
    const still=Array.from({length:1+i%4},()=>({x:rand()*2-1,y:rand()*2-1}));
    const free=landingWithin(a,b,need,need,origin,travel);
    const actual=landingBeside(a,b,need,need,origin,travel,still,pitch);
    const margin=p=>Math.min(a?distanceInside(a,p):Infinity,distanceInside(b,p))-need;
    if(actual){
      assert.ok(margin(actual)>=-1e-9&&distance(actual,origin)<=travel+1e-9);
      for(const q of still)assert.ok(distance(actual,q)>=pitch-1e-9);
      if(free&&still.some(q=>distance(q,free)<pitch-1e-7))detours++;
      feasible++;
    }else impossible++;
    const upper=farthest(erode(b,need),still[0]);
    let lower=-Infinity;
    for(let x=-20;x<=20;x++)for(let y=-20;y<=20;y++){
      const p={x:x*travel/20,y:y*travel/20};
      if(Math.hypot(p.x,p.y)>travel)continue;
      const m=margin(p);
      if(m<0)continue;
      assert.ok(distance(p,still[0])<=upper+1e-9);
      if(still.every(q=>distance(q,p)>=pitch))lower=Math.max(lower,m);
    }
    if(lower>=0)assert.ok(actual&&margin(actual)>=lower-1e-7,'case '+i+' lower '+lower);
  }
  assert.ok(feasible>200&&impossible>60&&detours>75);
});
