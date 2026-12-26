// Independent acceptance check for the five PF-Link coupons ONLY.
// Geometry comes from JLCEDA's saved native API readback. This file imports
// no application code. It never uses the app's SDF, transforms or assignment.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const native=JSON.parse(readFileSync(new URL('../../examples/PF-Link/evidence/readback.json',import.meta.url),'utf8'));
const boards=new Map(native.results.map(b=>[b.name,new Map(b.pads.map(p=>[p.n,p]))]));
const M=.0254;
const center=q=>({x:q.x*M,y:q.y*M});
const delta=(p,q)=>Math.hypot(q.x-p.x,q.y-p.y);
// Known input construction, independent of the least-squares registration.
const locate={
  A_Base:p=>p,
  B_Frame:p=>({x:2400*M-p.y,y:p.x-1000*M}),
  C_ECO:p=>({x:p.x+200*M,y:p.y-130*M}),
  E_Overlap:p=>p
};
const directions=4096;
const normals=Array.from({length:directions},(_,i)=>[Math.cos(2*Math.PI*i/directions),Math.sin(2*Math.PI*i/directions)]);

// A disk is in a convex pad if it lies in every supporting half-plane.
// Bound the gap between sampled directions using |h'| <= |shift|+|core|.
// The dimensions here have *no* mask shrinkage: +2 mil on both faces.
function limits(q,p,radius){
  const [kind,w,h,c]=q.shape;
  assert.ok(['RECT','OVAL','ELLIPSE'].includes(kind));
  if(kind==='ELLIPSE')assert.equal(w,h);
  const r=M*Math.min(w,h)*(kind==='RECT'?c/200:.5);
  const a=M*w/2-r,b=M*h/2-r;
  const theta=q.angle*Math.PI/180;
  const ux=Math.cos(theta),uy=Math.sin(theta);
  const dx=p.x-q.x*M,dy=p.y-q.y*M;
  let upper=Infinity;
  for(const [x,y] of normals){
    const support=a*Math.abs(ux*x+uy*y)+b*Math.abs(ux*y-uy*x)+r;
    upper=Math.min(upper,support-x*dx-y*dy-radius);
  }
  const error=(Math.hypot(a,b)+Math.hypot(dx,dy))*Math.PI/directions+1e-10;
  return {lower:upper-error,upper:upper+1e-10};
}
function validateContact(pad,point,row,need,stated){
  assert.ok(pad&&pad.type===1&&!pad.hole,row.id+' not a native surface TEST');
  assert.equal(pad.net,row.net);
  assert.equal(pad.layer,row.side==='top'?1:2);
  const {lower,upper}=limits(pad,point,need);
  assert.ok(lower>0,row.id+' has no strictly positive independent margin bound');
  assert.ok(lower<=stated&&stated<=upper,row.id+' margin not in independent bounds');
  return lower;
}

export function checkReport(report){
  const title=report.next.title;
  assert.ok(locate[title]&&report.old.title==='A_Base');
  assert.equal(report.unit,'mm');assert.ok(['pcb','csv'].includes(report.input));
  assert.equal(report.config.radiusMm,.2);assert.equal(report.config.toleranceMm,.1);
  const base=boards.get('A_Base'),target=boards.get(title),convert=locate[title];
  assert.equal(report.rows.length,16);
  const used=new Set(),positions=[],pins=new Set();
  let checks=0,minLower=Infinity;
  for(const row of report.rows){
    const q=base.get(row.id);
    assert.ok(q?.type===1&&!pins.has(row.id));
    pins.add(row.id);
    assert.equal(row.radius,.2);assert.ok(delta(row,center(q))<1e-8);
    assert.ok(delta(row.at,convert(center(q)))<1e-8);
    assert.equal(row.side,q.layer===1?'top':'bottom');
    assert.equal(row.net,q.net);
    const act=row.action;
    positions.push({side:row.side,p:act?act.fixture:row});
    if(!act)continue;
    assert.ok(!used.has(act.target));used.add(act.target);
    assert.ok(delta(act.point,convert(act.fixture))<1e-8);
    assert.ok(delta(act.fixture,center(q))<=report.config.maxMoveMm+1e-8);
    if(act.mode==='keep')assert.ok(delta(act.fixture,center(q))<1e-8);
    minLower=Math.min(minLower,validateContact(target.get(act.target),act.point,row,.3,act.marginB));checks++;
    if(act.mode!=='new'){
      minLower=Math.min(minLower,validateContact(q,act.fixture,row,.3,act.marginA));checks++;
    }
  }
  for(let i=0;i<positions.length;i++)for(let j=0;j<i;j++){
    const a=positions[i],b=positions[j];
    if(a.side===b.side)assert.ok(delta(a.p,b.p)>=report.config.minPitchMm-1e-8);
  }
  const expected={B_Frame:[16,32],C_ECO:[13,22],E_Overlap:[16,32]};
  assert.deepEqual([used.size,checks],expected[title]);
  return {title,landings:used.size,checks,directions,minimumLowerBoundMm:minLower};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const files=process.argv.slice(2);
  assert.ok(files.length,'node tools/eda/witness.mjs <PF-Link report.json> ...');
  for(const f of files)console.log(JSON.stringify(checkReport(JSON.parse(readFileSync(f,'utf8')))));
}
