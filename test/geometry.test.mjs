import test from 'node:test';
import assert from 'node:assert/strict';
import { clearance, contact, commonPoint, erode, movePad, witness } from '../src/geometry.mjs';
import { distance, transform, radians } from '../src/registration.mjs';
const rect=(x,y,w,h,angle=0,r=0,inset=0)=>({x,y,w,h,angle,r,inset});
const circle=(x,y,r=1)=>rect(x,y,2*r,2*r,0,r);
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,a+' != '+b);

test('true edge distance for rotated, rounded and oblong pads',()=>{
  near(clearance(rect(0,0,4,2,90),{x:1.2,y:1.5}),-.2);
  near(clearance(rect(0,0,4,2,0,1),{x:2,y:1}),1-Math.SQRT2);
  near(clearance(rect(0,0,4,2),{x:5,y:-5}),-5);
  near(contact(rect(0,0,4,2,0,0,.07),{x:0,y:.1},.32),.51);
  assert.equal(contact({unknown:'slot'},{x:0,y:0},.2),null);
  assert.equal(erode(rect(0,0,4,2,0,.1),.25).r,0);
  assert.equal(erode(circle(0,0),1.01),null);
});
test('a sliver of common contact survives although neither pad center works',()=>{
  const a=circle(0,0,.8), b=circle(.9,0,.8);
  const sol=commonPoint(a,b,.3);
  near(sol.x,.45);near(sol.y,0);near(sol.slack,.05);
  near(sol.marginA,sol.marginB);
  assert.equal(commonPoint(a,b,.36),null);
  near(commonPoint(a,b,.35).slack,0);
});
test('crossing thin cores have an interior witness with no corner inside',()=>{
  const a=rect(0,0,10,1,45),b=rect(1,0,10,1,-45);
  const p=commonPoint(a,b,.3);
  near(p.x,.5);near(p.y,.5);near(p.slack,.2);
  assert.equal(witness(a,rect(0,3,10,1,45),0,0),null);
});
test('unequal radii, expansion limits and arbitrary shifts',()=>{
  const a=circle(1,1,1.2),b=circle(2,1,.8);
  const p=commonPoint(a,b,.3,.4);
  near(p.x,1.75); near(p.slack,.15);
  const t={c:Math.cos(radians(63)),s:Math.sin(radians(63)),angle:63,tx:3,ty:-7};
  const moved=commonPoint(movePad(a,t),movePad(b,t),.3,.4);
  near(distance(moved,transform(t,p)),0);
});
test('deterministic disk oracle and independent sampled contact lower bound',()=>{
  let state=96352;
  const rnd=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/2**32);
  for(let i=0;i<500;i++){
    const a=circle(0,0,.1+rnd()), b=circle(rnd()*2,rnd(),.1+rnd());
    const u=.25*rnd(),v=.25*rnd();
    const ra=a.r-u,rb=b.r-v;
    const opt=Math.min(ra,rb,(ra+rb-distance(a,b))/2);
    const sol=commonPoint(a,b,u,v);
    assert.equal(!!sol,opt>=0);
    if(sol)near(sol.slack,opt,1e-6);
  }
  for(let i=0;i<90;i++){
    const a=rect(0,0,1+rnd(),1+rnd(),rnd()*180,.4*rnd());
    const b=rect(rnd()*2,rnd(),1+rnd(),1+rnd(),rnd()*180,.4*rnd());
    const sol=commonPoint(a,b,.2);
    let lower=-Infinity;
    for(let x=-10;x<=10;x++)for(let y=-10;y<=10;y++){
      const p={x:x/10,y:y/10};
      lower=Math.max(lower,Math.min(contact(a,p,.2),contact(b,p,.2)));
    }
    if(lower>0)assert.ok(sol && sol.slack>=lower-1e-7);
    if(sol)assert.ok(contact(a,sol,.2)>=-1e-8 && contact(b,sol,.2)>=-1e-8);
  }
});
