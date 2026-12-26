import { guard, transform, inverse, radians } from './registration.mjs';
import { EPS, erode, contact, landingWithin, maxClearanceBound, witness } from './geometry.mjs';

// Discrete fixture adjustment. The grid is relative to each existing
// needle in A, never anchored at a new PCB's arbitrary design origin.
export function stepBudget(){return {visited:0,limit:240000};}
function inFixture(p,fit){
  return {...p,...inverse(fit,p),angle:p.angle-fit.angle};
}
function envelope(p,need,origin){
  const box=erode(p,need+p.inset);
  if(!box)return null;
  const t=radians(box.angle),c=Math.abs(Math.cos(t)),s=Math.abs(Math.sin(t));
  const a=box.w/2-box.r,b=box.h/2-box.r;
  const dx=a*c+b*s+box.r,dy=a*s+b*c+box.r;
  return {x:[p.x-origin.x-dx,p.x-origin.x+dx],y:[p.y-origin.y-dy,p.y-origin.y+dy]};
}

// A necessary axis interval can give a short, independently checkable
// reason for a miss. An interval that contains a step is NOT a proof of
// two-dimensional feasibility.
export function stepGap(oldPad,target,fit,row,cfg){
  const step=cfg.moveStepMm;
  if(!oldPad||!target||!step||oldPad.unknown||target.unknown)return null;
  const next=inFixture(target,fit);
  if(!witness(oldPad,next,row.needA,row.needB))return null;
  const a=envelope(oldPad,row.needA,row),b=envelope(next,row.needB,row);
  for(const k of ['x','y']){
    const lo=Math.max(a[k][0],b[k][0],-cfg.maxMoveMm);
    const hi=Math.min(a[k][1],b[k][1],cfg.maxMoveMm);
    if(lo>hi)continue;
    const prev=Math.floor((lo-EPS)/step),after=prev+1;
    if(prev*step<lo-EPS&&after*step>hi+EPS){
      return {target:target.key,axis:k.toUpperCase(),lo,hi,below:prev*step,above:after*step};
    }
  }
  return null;
}

export function gridBox({oldPad,target,fit,origin,needA,needB,step,travel}){
  if(target.unknown||oldPad?.unknown)return null;
  const next=inFixture(target,fit);
  const span=Math.floor((travel+EPS)/step);
  let left=-span,right=span,bottom=-span,top=span;
  function trim(p,need){
    const box=envelope(p,need,origin);
    if(!box)return false;
    left=Math.max(left,Math.ceil((box.x[0]-EPS)/step));
    right=Math.min(right,Math.floor((box.x[1]+EPS)/step));
    bottom=Math.max(bottom,Math.ceil((box.y[0]-EPS)/step));
    top=Math.min(top,Math.floor((box.y[1]+EPS)/step));
    return left<=right&&bottom<=top;
  }
  if(!trim(next,needB)||(oldPad&&!trim(oldPad,needA)))return null;
  return {left,right,bottom,top,next};
}

export function gridLanding(input){
  const {oldPad,target,fit,origin,needA,needB,step,travel,accept,budget}=input;
  const box=gridBox(input);
  if(!box)return null;
  const {left,right,bottom,top,next}=box;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const at=(i,j)=>({x:origin.x+i*step,y:origin.y+j*step});
  let best=null;
  function consider(i,j){
    const distance=Math.hypot(i*step,j*step);
    if(distance>travel+EPS)return;
    const fixture=at(i,j),point=transform(fit,fixture);
    const slack=Math.min(contact(target,point,needB),oldPad?contact(oldPad,fixture,needA):Infinity);
    const score=Math.round(slack/EPS);
    if(slack < -EPS||best&&score<best.score)return;
    // Quantize only the ranking. Pairwise abs(a-b)<eps comparisons are
    // non-transitive and can drift along a nearly flat sequence of cells.
    if(best&&score===best.score){
      if(distance>best.distance)return;
      if(distance===best.distance&&(i>best.i||i===best.i&&j>=best.j))return;
    }
    if(accept&&!accept(point,fixture))return;
    best={point,fixture,distance,score,i,j};
  }

  // The continuous solution only seeds an incumbent. Rounding it alone
  // misses valid cells for thin or oblique intersections.
  const seed=landingWithin(oldPad,next,needA,needB,origin,travel);
  const u=clamp(Math.round(((seed?.x??next.x)-origin.x)/step),left,right);
  const v=clamp(Math.round(((seed?.y??next.y)-origin.y)/step),bottom,top);
  consider(u,v);
  function visit(l,r,b,t){
    guard(++budget.visited<=budget.limit,'GRID_LIMIT',
      '步距网格搜索达到上限，已停止复核。请减少选点、缩短行程或按实际设备增大步距。');
    const minMove=Math.hypot(clamp(0,l,r)*step,clamp(0,b,t)*step);
    if(minMove>travel+EPS)return;
    if(l===r&&b===t){consider(l,b);return;}
    const center=at((l+r)/2,(b+t)/2),hx=(r-l)*step/2,hy=(t-b)*step/2;
    const bound=Math.min(maxClearanceBound(next,center,hx,hy)-next.inset-needB,
      oldPad?maxClearanceBound(oldPad,center,hx,hy)-oldPad.inset-needA:Infinity);
    const upper=Math.round((bound+EPS*.1)/EPS);
    if(bound < -2*EPS||best&&(upper<best.score||
      upper===best.score&&minMove>best.distance+EPS))return;
    if(r-l>=t-b){
      const m=Math.floor((l+r)/2);
      if(u<=m){visit(l,m,b,t);visit(m+1,r,b,t);}
      else {visit(m+1,r,b,t);visit(l,m,b,t);}
    }else{
      const m=Math.floor((b+t)/2);
      if(v<=m){visit(l,r,b,m);visit(l,r,m+1,t);}
      else {visit(l,r,m+1,t);visit(l,r,b,m);}
    }
  }
  visit(left,right,bottom,top);
  if(!best)return null;
  return {...best.point,fixture:best.fixture,limited:!!seed?.limited,steps:{x:best.i||0,y:best.j||0}};
}
