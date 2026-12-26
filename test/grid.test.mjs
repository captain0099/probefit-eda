import test from 'node:test';
import assert from 'node:assert/strict';
import {samples} from '../tools/render.mjs';
import {gridLanding,stepBudget} from '../src/grid.mjs';
import {EPS,contact,movePad,landingWithin} from '../src/geometry.mjs';
import {transform} from '../src/registration.mjs';
import {audit} from '../src/audit.mjs';
import {packageReview,reviewCSV,verifyFixture} from '../src/exports.mjs';
import {table} from '../src/csv.mjs';
import {study} from '../src/study.mjs';

const {boards:[A,,E],plan}=samples();
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' vs '+y);
const run=(moveStepMm,extra={})=>packageReview(A,E,audit(A,E,{...plan,moveStepMm,...extra}));
test('the PF-Link grid follows the old fixture and may withdraw a continuous common point',()=>{
  for(const [step,x,margin] of [[.0254,18,.0556],[.05,9,.0484],[.1,5,.0128],[.000001,457200,.0556]]){
    const {report:r,fixture}=run(step);
    assert.equal(r.verification.ok,true);
    const action=r.rows[0].action;
    assert.deepEqual(action.steps,{x,y:0});
    near(action.fixture.x,7.62+x*step);
    near(Math.min(action.marginA,action.marginB),margin);
    near(Number(table(fixture)[0].x_mm),7.62+x*step);
    const rows=table(reviewCSV(r));
    assert.equal(rows[0].delta_x_steps,String(x));
    assert.equal(rows[1].delta_x_steps,'0');
    assert.ok(r.grid.visited<r.grid.limit);
  }
  const {report:r,fixture}=run(.2);
  assert.equal(r.rows[0].action.mode,'new');
  assert.equal(r.summary.dualUse,15);assert.equal(fixture,undefined);
  const gap=r.rows[0].stepGap;
  assert.equal(gap.axis,'X');
  near(gap.lo,.4016);near(gap.hi,.5128);near(gap.below,.4);near(gap.above,.6);
  assert.match(r.rows[0].note,/0\.4016 至 0\.5128/);
  const coarser=run(.25);
  assert.equal(coarser.report.verification.ok,true);
  assert.deepEqual(coarser.report.rows[0].action.steps,{x:2,y:0});
  assert.ok(!coarser.report.rows[0].stepGap);
  const s=study(A,E,plan,null,'moveStepMm',[0,.0254,.05,.10,.20]);
  assert.deepEqual(s.samples.map(p=>p.verified),[true,true,true,true,false]);
  assert.equal(run(.1,{maxMoveMm:.42}).report.rows[0].action,null);
  assert.equal(run(0,{maxMoveMm:.42}).report.rows[0].action.mode,'common');
});

test('a changed precision or invalid adjustment count cannot escape the serialized recheck',()=>{
  for(const value of [-1,1e-8,.00123456,1001])assert.throws(()=>run(value));
  const {report:r}=run(.05);
  r.rows[0].action.steps.x++;
  assert.equal(verifyFixture(A,E,r).code,'STEP_ROUNDTRIP');
  const {report:small}=run(.05);
  small.rows[0].x+=.00000035;
  assert.equal(verifyFixture(A,E,small).code,'STEP_ROUNDTRIP');
});

// Exhaustive search over small integer disks. It uses the contact predicate
// only, never the grid's rotated bounds, continuous seed or subdivision.
function exhaustive({oldPad,target,fit,origin,step,needA,needB,travel,accept}){
  let best=null;
  const n=Math.ceil(travel/step);
  for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++){
    const d=Math.hypot(i*step,j*step);
    if(d>travel+EPS)continue;
    const f={x:origin.x+i*step,y:origin.y+j*step},p=transform(fit,f);
    if(!accept(p,f))continue;
    const slack=Math.min(oldPad?contact(oldPad,f,needA):Infinity,contact(target,p,needB));
    if(slack< -EPS)continue;
    const rank=Math.round(slack/EPS);
    if(!best||rank>best.rank||rank===best.rank&&d<best.d)best={rank,d,steps:{x:i||0,y:j||0}};
  }
  return best;
}

test('rotated two-axis search agrees with exhaustive enumeration, including masks, obstacles and new-only pads',tCase=>{
  let seed=703310;
  const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2**32;};
  const pad=(x,y)=>{
    const w=.18+random()*2,h=.18+random()*1.3;
    return {x,y,w,h,r:Math.min(w,h)/2*[0,random(),1][Math.floor(random()*3)],
      angle:random()*360-180,inset:random()*.06};
  };
  let feasible=0,roundingMisses=0;
  for(let i=0;i<1600;i++){
    const step=[.075,.10,.15,.25][i%4],t=random()*6.28;
    const fit={c:Math.cos(t),s:Math.sin(t),angle:t*180/Math.PI,tx:random()*100,ty:-random()*100};
    const origin={x:random()-.5,y:random()-.5};
    const source=i%3?pad(origin.x+.2*random(),origin.y-.2*random()):null;
    const revised=pad(origin.x+(random()-.5)*2,origin.y+(random()-.5)*2);
    const args={oldPad:source,target:movePad(revised,fit),fit,origin,step,needA:.1,needB:.105,
      travel:step*(2+random()*7),budget:stepBudget(),
      accept:(_,f)=>i%5!==0||Math.hypot(f.x-.25,f.y+.1)>.35};
    const got=gridLanding(args),expected=exhaustive(args);
    assert.deepEqual(got?.steps,expected?.steps,'case '+i);
    if(!got)continue;
    feasible++;
    const free=landingWithin(source,revised,args.needA,args.needB,origin,args.travel);
    if(!free||i%5===0)continue;
    const snap={x:origin.x+Math.round((free.x-origin.x)/step)*step,
      y:origin.y+Math.round((free.y-origin.y)/step)*step};
    if(Math.hypot(snap.x-origin.x,snap.y-origin.y)>args.travel+EPS||
       source&&contact(source,snap,args.needA)<-EPS||contact(revised,snap,args.needB)<-EPS)roundingMisses++;
  }
  tCase.diagnostic('1600 grid cases, '+feasible+' feasible, '+roundingMisses+' missed by naive rounding without obstacles');
  assert.ok(feasible>400);
  assert.ok(roundingMisses>0,'round-to-nearest alone should miss a feasible placement');
});

test('search stops on its documented work budget instead of reporting false infeasibility',()=>{
  const r={x:0,y:0,w:1,h:1,r:.5,angle:0,inset:0};
  const args={oldPad:r,target:r,fit:{c:1,s:0,angle:0,tx:0,ty:0},origin:r,step:.01,
    needA:.1,needB:.1,travel:.8,accept:()=>false,budget:{visited:0,limit:5}};
  assert.throws(()=>gridLanding(args),{code:'GRID_LIMIT'});
});
