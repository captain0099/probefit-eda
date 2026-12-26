import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadJSON, loadBoard } from '../src/files.mjs';
import { audit } from '../src/audit.mjs';
import { parseProbes, table } from '../src/csv.mjs';
import { packageReview, reviewCSV } from '../src/exports.mjs';
import { jointLanding, pairBudget } from '../src/paired.mjs';
import { enumerate, verifyPair } from '../tools/eda/check-pair.mjs';
import { transform, distance } from '../src/registration.mjs';

const a=loadBoard('examples/PF-Link','A_Base'),b=loadBoard('examples/paired-grid/E_Inward.epcb2');
const plan=loadJSON('examples/paired-grid/plan.json');
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' vs '+y);
const simulate=(pitch,extra={})=>packageReview(a,b,audit(a,b,{...plan,minPitchMm:pitch,...extra}));

test('all sixteen inward-coupon test points match native JLCEDA and exported CSV',()=>{
  const native=loadJSON('examples/paired-grid/readback.json');
  const pins=parseProbes(readFileSync('examples/paired-grid/E_Inward.csv','utf8'));
  assert.equal(native.pcb,b.uuid);assert.deepEqual(native.drc,{state:'passed',failed:0,count:0});
  assert.equal(native.readback.length,16);assert.equal(pins.length,16);
  for(const v of native.readback){
    const p=b.pads.find(p=>p.uid===v.id),csv=pins.find(p=>p.id===v.num);
    assert.equal(v.num,p.key);assert.equal(csv.pad,p.key);
    assert.equal(v.net,p.net);assert.equal(csv.net,p.net);
    assert.equal(p.side,v.layer===1?'top':'bottom');assert.equal(p.side,csv.side);
    close(p.x,v.x*.0254);close(p.y,v.y*.0254);close(csv.x,p.x);close(csv.y,p.y);
    close(p.w,v.pad[1]*.0254);close(p.h,v.pad[2]*.0254);
  }
});

test('recover both movable probes, including a solution that must leave the horizontal axis',()=>{
  const free=simulate(4.16);
  assert.equal(free.report.allocation.pairs,undefined);
  assert.equal(free.report.verification.ok,true);
  const counts=[[4.20,1622],[4.24,169],[4.245,6],[4.247,0]];
  for(const [pitch,count] of counts){
    const {report,fixture}=simulate(pitch),pair=report.allocation.pairs[0];
    assert.equal(report.allocation.initialBlocked,2);
    assert.equal(report.allocation.truncated,false);
    assert.deepEqual(pair.counts,[85,85]);
    close(pair.beforeMm,4.16);close(pair.maximumMm,4.246787020795839);
    assert.equal(pair.eligible,count);assert.equal(pair.combinations,7225);
    assert.equal(verifyPair(report).eligible,count);
    const detail=table(reviewCSV(report));
    assert.equal(detail[0].mate_id,'TP02');assert.equal(detail[1].mate_id,'TP01');
    assert.equal(detail[0].pair_pitch_count,String(count));
    assert.equal(detail[0].pair_check,'1');assert.equal(detail[2].pair_check,'');
    assert.equal(detail[0].pair_after_mm==='',!count);
    if(!count){
      assert.equal(report.verification.ok,false);assert.equal(fixture,undefined);
      assert.equal(report.summary.dualUse,15);
      assert.match(report.rows[1].note,/最远/);
      continue;
    }
    assert.equal(report.verification.ok,true);
    assert.deepEqual(report.summary.modes,{keep:13,common:3,new:0,none:0});
    const re=packageReview(a,b,audit(a,b,report.config,parseProbes(fixture)));
    assert.equal(re.report.summary.modes.keep,16);
    assert.equal(re.report.verification.ok,true);
    assert.equal(report.rows[0].pairCheck,1);assert.equal(report.rows[1].pairCheck,1);
    if(pitch===4.245){
      assert.ok(report.rows[0].action.steps.y*report.rows[1].action.steps.y<0);
      assert.ok(report.rows[0].note.includes('联合调整'));
    }
  }
});

test('a separate integer calculation rejects modified step and count evidence',()=>{
  const {report}=simulate(4.245);
  const pair=report.allocation.pairs[0];
  assert.ok(verifyPair(report).solutions.length>0);
  pair.eligible--;
  assert.throws(()=>verifyPair(report));pair.eligible++;
  report.rows[0].action.steps.y=0;
  assert.throws(()=>verifyPair(report));
  assert.equal(enumerate(4.2468).eligible,0);
  assert.equal(enumerate(4.2467).eligible,2);
});

test('a fine grid beyond the optional paired search budget keeps the original safe partial result',()=>{
  const {report,fixture}=simulate(4.245,{moveStepMm:.0001});
  assert.equal(report.allocation.truncated,true);
  assert.equal(report.allocation.pairLimit,true);assert.equal(report.allocation.pairs,undefined);
  assert.equal(report.verification.ok,false);assert.equal(fixture,undefined);
  for(const [i,row] of report.rows.entries())for(const peer of report.rows.slice(0,i)){
    if(row.side===peer.side)assert.ok(distance(row.action?.point??row.at,peer.action?.point??peer.at)>=4.245-1e-9);
  }
});

function spec(id,x,angle=0){
  const t=angle*Math.PI/180,fit={angle,c:Math.cos(t),s:Math.sin(t),tx:5,ty:3};
  const origin={x,y:0,id};
  const oldPad={x,y:0,w:1,h:1,r:.5,angle:0,inset:0};
  const target={...oldPad,...transform(fit,oldPad),key:id,angle,line:1};
  return {origin,fit,oldPad,target,step:.125,travel:.25,needA:.25,needB:.25,others:[],accept:()=>true};
}
test('budget stops are distinct from geometric exclusions, and nearby probes must stay clear',()=>{
  const l=spec('a',0),r=spec('b',2);
  for(const patch of [{cells:0},{combinations:0}]){
    assert.equal(jointLanding(l,r,2.2,{...pairBudget(),...patch}),null);
  }
  const open=jointLanding(l,r,2.2);
  assert.ok(open.best);assert.equal(open.maximumMm,2.5);
  l.others=[{x:5,y:3}];
  assert.equal(jointLanding(l,r,2.2,{...pairBudget(),checks:0}),null);
  const blocked=jointLanding(l,r,2.2);
  assert.equal(blocked.best,null);
  assert.equal(blocked.eligible,open.eligible);assert.equal(blocked.maximumMm,open.maximumMm);
  l.accept=()=>false;
  const empty=jointLanding(l,r,2.2);
  assert.equal(empty.best,null);assert.equal(empty.maximumMm,null);assert.equal(empty.combinations,0);
});

// Independent enumeration in the old fixture XY plane. Transform a second
// set of circles to new board coordinates. Neither production clipping nor
// the angle used by the production helper enters this enumerator.
test('random translated and rotated circles agree with a full integer-step Cartesian product',()=>{
  let seed=970931;
  const roll=()=>((seed=Math.imul(seed,1103515245)+12345)>>>0)/2**32;
  for(let k=0;k<400;k++){
    const angle=roll()*360-180,pitch=1.7+roll()*.8;
    function build(id,x){
      const s=spec(id,x,angle),dx=roll()*.54-.27,dy=roll()*.3-.15;
      s.travel=.18+roll()*.23;
      Object.assign(s.target,transform(s.fit,{x:x+dx,y:dy}));
      const ok=[],avoid={x:x+(id==='l'?-1:1)*(pitch+.06),y:roll()-.5};
      s.others=[transform(s.fit,avoid)];
      for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
        const u=i*.125,v=j*.125,m=Math.hypot(u,v),d=Math.hypot(u-dx,v-dy);
        if(m>Math.min(.25,s.travel)+1e-9||d>.25+1e-9)continue;
        ok.push({x:x+u,y:v,slack:.25-Math.max(m,d),m,free:Math.hypot(x+u-avoid.x,v-avoid.y)>=pitch-1e-9});
      }
      return [s,ok];
    }
    const [l,a]=build('l',0),[r,b]=build('r',2);
    const response=jointLanding(l,r,pitch);
    let maximum=0,eligible=0,best=-Infinity,travel=Infinity;
    for(const x of a)for(const y of b){
      const d=Math.hypot(x.x-y.x,x.y-y.y);maximum=Math.max(maximum,d);
      if(d<pitch-1e-9)continue;
      eligible++;
      if(!x.free||!y.free)continue;
      const margin=Math.round(Math.min(x.slack,y.slack)*1e9);
      if(margin>best){best=margin;travel=x.m+y.m;}
      else if(margin===best)travel=Math.min(travel,x.m+y.m);
    }
    assert.deepEqual(response.counts,[a.length,b.length]);assert.equal(response.eligible,eligible);
    close(response.maximumMm??0,maximum);
    if(best===-Infinity)assert.equal(response.best,null);
    else{
      close(Math.min(...response.best.flatMap(e=>[e.marginA,e.marginB])),best*1e-9);
      close(response.best[0].distance+response.best[1].distance,travel);
    }
  }
});
