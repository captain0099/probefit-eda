// Independent check for just the two round, inward-moving pads of E_Inward.
// Do not import the production reader, geometry, grid or allocation code.
// In tenths of a micrometre, 1 mil = 254 units. Every acceptance comparison
// below is on small integers (including the squared distances).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const load=name=>JSON.parse(readFileSync(new URL('../../examples/'+name,import.meta.url),'utf8'));
const before=load('PF-Link/evidence/readback.json').results.find(x=>x.name==='A_Base');
const after=load('paired-grid/readback.json');
const params=load('paired-grid/plan.json');
const unit=10000;
const units=v=>{
  const n=Math.round(v*unit);
  assert.ok(Number.isSafeInteger(n)&&Math.abs(n-v*unit)<1e-6&&Math.abs(n)<100000);
  return n;
};
const norm=(x,y)=>x*x+y*y;
const gap=(a,b)=>norm(a.x-b.x,a.y-b.y);
const mm=square=>Math.sqrt(square)/unit;

function coordinates(id){
  const u=before.pads.find(p=>p.n===id),v=after.readback.find(p=>p.num===id);
  assert.equal(before.drc.count,0);assert.equal(after.drc.count,0);
  assert.equal(u.net,v.net);assert.equal(u.layer,1);assert.equal(v.layer,1);
  assert.deepEqual(u.shape,['ELLIPSE',64,64]);assert.deepEqual(v.pad,u.shape);
  assert.equal(u.hole,null);assert.equal(v.hole,null);
  const xy=p=>{
    assert.ok([p.x,p.y].every(z=>Number.isInteger(z)&&Math.abs(z)<2000));
    return {x:p.x*254,y:p.y*254};
  };
  const a=xy(u),b=xy(v);
  assert.equal(Math.abs(a.x-b.x),9144);assert.equal(a.y,b.y);
  const step=units(params.moveStepMm),travel=units(params.maxMoveMm);
  const radius=32*254-units(params.radiusMm)-units(params.toleranceMm);
  assert.equal(radius,5128);assert.equal(step,200);
  const bound=Math.floor(Math.min(radius,travel)/step),result=[];
  for(let i=-bound;i<=bound;i++)for(let j=-bound;j<=bound;j++){
    const p={x:a.x+i*step,y:a.y+j*step};
    const d=gap(a,p),q=gap(b,p),worst=Math.max(d,q);
    if(worst>radius*radius||d>travel*travel)continue;
    result.push({...p,i,j,d,worst});
  }
  return result;
}

export function enumerate(minPitchMm){
  const a=coordinates('TP01'),b=coordinates('TP02'),minimum=units(minPitchMm);
  assert.ok(minimum>0);
  let far=0,eligible=0,worst=Infinity,travel=Infinity;
  const solutions=[];
  for(const p of a)for(const q of b){
    const d=gap(p,q);
    far=Math.max(far,d);
    if(d<minimum*minimum)continue;
    eligible++;
    const tail=Math.max(p.worst,q.worst),cost=mm(p.d)+mm(q.d);
    if(tail>worst||tail===worst&&cost>travel+1e-11)continue;
    if(tail<worst||cost<travel-1e-11){solutions.length=0;worst=tail;travel=cost;}
    solutions.push([[p.i,p.j],[q.i,q.j]]);
  }
  return {minPitchMm,counts:[a.length,b.length],combinations:a.length*b.length,
    maximumSquared:far,maximumMm:mm(far),eligible,
    bestMarginMm:eligible ? .5128-mm(worst) : null,bestTravelMm:eligible?travel:null,solutions};
}

export function verifyPair(report){
  const hash=name=>createHash('sha256').update(readFileSync(new URL('../../examples/'+name,import.meta.url))).digest('hex');
  assert.equal(report.old.sha256,hash('PF-Link/pcb/A_Base.epcb2'));
  assert.equal(report.next.sha256,hash('paired-grid/E_Inward.epcb2'));
  assert.equal(report.unit,'mm');
  assert.equal(report.fit.max,0);
  const cfg=report.config;
  assert.deepEqual(cfg.datums,params.datums);
  for(const k of ['radiusMm','toleranceMm','moveStepMm','maxMoveMm'])assert.equal(cfg[k],params[k]);
  const expected=enumerate(cfg.minPitchMm);
  const r=report.allocation.pairs.find(item=>item.ids.join('/')==='TP01/TP02');
  assert.deepEqual(r.targets,r.ids);
  assert.deepEqual(r.counts,expected.counts);
  assert.equal(r.combinations,expected.combinations);assert.equal(r.eligible,expected.eligible);
  assert.ok(Math.abs(r.maximumMm-expected.maximumMm)<1e-9);
  const moves=r.ids.map(id=>{
    const row=report.rows.find(item=>item.id===id);
    const native=before.pads.find(p=>p.n===id);
    assert.equal(row.source,id);assert.equal(row.net,native.net);assert.equal(row.side,'top');
    assert.equal(row.radius,cfg.radiusMm);
    assert.ok(Math.hypot(row.x-native.x*.0254,row.y-native.y*.0254)<1e-9);
    return row.action;
  });
  if(expected.eligible){
    const steps=moves.map(({steps:{x,y}})=>[x,y]);
    assert.ok(expected.solutions.some(pair=>JSON.stringify(pair)===JSON.stringify(steps)));
    const points=moves.map((m,i)=>{
      const start=before.pads.find(p=>p.n===r.ids[i]);
      assert.equal(m.mode,'common');assert.equal(m.target,r.ids[i]);
      const x=start.x*254+steps[i][0]*200,y=start.y*254+steps[i][1]*200;
      assert.ok(Math.hypot(m.fixture.x-x/unit,m.fixture.y-y/unit)<1e-9);
      return {x,y};
    });
    assert.ok(Math.abs(r.afterMm-mm(gap(...points)))<1e-9);
    assert.ok(Math.abs(Math.min(...moves.flatMap(m=>[m.marginA,m.marginB]))-expected.bestMarginMm)<1e-9);
  }else{
    assert.equal(r.afterMm,null);
    assert.ok(moves.some(m=>!m));
  }
  return expected;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const path=process.argv[2];
  const records=path?[verifyPair(JSON.parse(readFileSync(path,'utf8')))]:[4.24,4.245,4.247].map(enumerate);
  for(const r of records)console.log(r.minPitchMm+' mm · '+r.eligible+'/'+r.combinations+
    ' · 上限约 '+r.maximumMm.toFixed(9)+' mm · 双针最小余量 '+(r.bestMarginMm?.toFixed(9)??'无解'));
}
