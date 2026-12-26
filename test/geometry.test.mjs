import test from 'node:test';
import assert from 'node:assert/strict';
import { clearance, contact, commonPoint, erode, movePad, witness, projectPair, landingWithin } from '../src/geometry.mjs';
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

test('projection covers disk/disk, segment/disk and intersecting segment boundaries',()=>{
  const p=projectPair(circle(-.5,0),circle(.5,0),{x:0,y:3});
  near(p.x,0);near(p.y,Math.sqrt(.75));
  const q=projectPair(rect(-1,0,2,6),circle(.5,0),{x:3,y:2});
  near(q.x,0);near(q.y,Math.sqrt(.75));
  const r=projectPair(rect(0,0,2,8),rect(0,0,8,2),{x:3,y:4});
  near(r.x,1);near(r.y,1);
  const crossing=projectPair(rect(0,0,0,6),rect(0,0,6,0),{x:3,y:4});
  near(crossing.x,0);near(crossing.y,0);
  assert.equal(projectPair(circle(0,0),circle(1.6,1.6),{x:1,y:1}),null);
  const tangent=projectPair(circle(0,0),circle(2,0),{x:1,y:3});
  near(tangent.x,1);near(tangent.y,0);
});

test('travel disk can clip a best landing without eliminating it',()=>{
  const a=circle(0,0,.8),b=circle(.9,0,.8),o={x:0,y:0};
  const p=landingWithin(a,b,.3,.3,o,.42);
  assert.equal(p.limited,true);near(p.x,.42);near(p.y,0);
  near(contact(a,p,.3),.08);near(contact(b,p,.3),.02);
  assert.equal(landingWithin(a,b,.3,.3,o,.399),null);
  near(landingWithin(null,b,.3,.3,o,.4).x,.4);
  assert.equal(landingWithin(a,b,.3,.3,o,.451).limited,false);
});

test('arbitrarily rotated travel-limited solutions dominate independent polar samples',()=>{
  let state=33892,count=0;
  const rnd=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/2**32);
  for(let i=0;i<175;i++){
    const a=rect(0,0,1.1+rnd(),1.1+rnd(),rnd()*180,.5*rnd());
    const b=rect(.1+rnd(),rnd()-.5,1+rnd(),1+rnd(),rnd()*180,.45*rnd());
    const o={x:.4*rnd()-.2,y:.4*rnd()-.2},limit=.01+.5*rnd();
    const p=landingWithin(a,b,.25,.26,o,limit);
    let sampled=-Infinity;
    for(let j=0;j<=10;j++)for(let k=0;k<72;k++){
      const t=k*Math.PI/36;
      const q={x:o.x+limit*j*.1*Math.cos(t),y:o.y+limit*j*.1*Math.sin(t)};
      sampled=Math.max(sampled,Math.min(contact(a,q,.25),contact(b,q,.26)));
    }
    if(sampled>0)assert.ok(p);
    if(p){
      assert.ok(distance(o,p)<=limit+1e-8);
      assert.ok(Math.min(contact(a,p,.25),contact(b,p,.26))>=Math.max(0,sampled)-1e-7);
      if(p.limited)count++;
    }
  }
  assert.ok(count>20);
});
