import { distance, radians, transform } from './registration.mjs';

// The four supported pad outlines are a rectangle swept by a disk. A circle
// has a point core and an oblong has a segment core. Everything is in mm.
export const EPS = 1e-9;
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
const sub = (a,b) => ({x:a.x-b.x,y:a.y-b.y});
const cross = (u,v) => u.x*v.y-u.y*v.x;
function between(a,b,t) {
  return {x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t};
}

export function movePad(pad, t) {
  return {...pad, ...transform(t, pad), angle:pad.angle+t.angle};
}

function local(pad, p) {
  const r = radians(pad.angle), c = Math.cos(r), s = Math.sin(r);
  const dx=p.x-pad.x, dy=p.y-pad.y;
  return {x:c*dx+s*dy, y:c*dy-s*dx};
}
function world(pad, x, y) {
  const r = radians(pad.angle), c = Math.cos(r), s = Math.sin(r);
  return {x:pad.x+c*x-s*y, y:pad.y+s*x+c*y};
}

// Signed Euclidean distance to the edge. Positive inside. Never equate
// extra solder-mask opening with extra copper, even if the mask is expanded.
export function clearance(pad, p) {
  if (pad.unknown) return null;
  const {x,y}=local(pad,p);
  return localClearance(pad,x,y);
}
function localClearance(pad,x,y){
  const a=Math.abs(x)-pad.w/2+pad.r;
  const b=Math.abs(y)-pad.h/2+pad.r;
  return pad.r - Math.min(Math.max(a,b),0) - Math.hypot(Math.max(a,0),Math.max(b,0));
}
// Conservative upper bound over an axis-aligned rectangle. In the pad's
// frame the rotated query rectangle lies inside its coordinate intervals.
// Clearance can only decrease as either absolute coordinate increases.
export function maxClearanceBound(pad,center,hx,hy){
  const {x,y}=local(pad,center);
  const theta=radians(pad.angle),c=Math.abs(Math.cos(theta)),s=Math.abs(Math.sin(theta));
  return localClearance(pad,Math.max(0,Math.abs(x)-c*hx-s*hy),Math.max(0,Math.abs(y)-s*hx-c*hy));
}
export function contact(pad, p, required) {
  const d=clearance(pad,p);
  return d===null ? null : d-pad.inset-required;
}

// Offset inward by a disk. When inset exceeds corner radius the new
// boundary has sharp corners. Preserve zero-width cores and tangencies.
export function erode(pad, amount) {
  if (pad.unknown || amount < 0 || !Number.isFinite(amount)) return null;
  const w=pad.w-2*amount, h=pad.h-2*amount;
  if (Math.min(w,h)<-EPS) return null;
  return {x:pad.x, y:pad.y, angle:pad.angle, w:Math.max(0,w), h:Math.max(0,h),
          r:Math.max(0,Math.min(w/2,h/2,pad.r-amount))};
}

function core(box) {
  const a=Math.max(0,box.w/2-box.r), b=Math.max(0,box.h/2-box.r);
  const corners=[world(box,-a,-b),world(box,a,-b),world(box,a,b),world(box,-a,b)];
  return {
    corners, edges:corners.map((c,i)=>[c,corners[(i+1)%4]]),
    project(p) {
      const q=local(box,p);
      return world(box,clamp(q.x,-a,a),clamp(q.y,-b,b));
    }
  };
}

function intersection(a,b,c,d) {
  const u=sub(b,a),v=sub(d,c),w=sub(c,a),den=cross(u,v);
  if (Math.abs(den) < 1e-16) return null; // parallel overlap: covered by endpoint projections
  const t=cross(w,v)/den, s=cross(w,u)/den;
  return t>=0 && t<=1 && s>=0 && s<=1 ? between(a,b,t) : null;
}

function closest(A,B) {
  const a=core(A),b=core(B);
  let best={d:Infinity};
  function take(x,y) {
    const d=distance(x,y);
    if (d<best.d) best={x,y,d};
  }
  // Center projections give a stable interior witness in flat ties.
  take(a.project(B),b.project(a.project(B)));
  take(a.project(b.project(A)),b.project(A));
  for (const p of a.corners) take(p,b.project(p));
  for (const p of b.corners) take(a.project(p),p);
  if (best.d<EPS) return best;
  for (const ab of a.edges) for (const cd of b.edges) {
    const x=intersection(...ab,...cd);
    if(x) return {x,y:x,d:0};
  }
  return best;
}

// A point in the intersection of two eroded pads exists iff the distance
// between their cores is no greater than the sum of sweep radii.
export function witness(a,b,requiredA,requiredB) {
  const A=erode(a,requiredA+a.inset),B=erode(b,requiredB+b.inset);
  if (!A || !B) return null;
  const {x,y,d}=closest(A,B);
  if (d>A.r+B.r+EPS) return null;
  if (d<EPS) return between(x,y,.5);
  const lo=Math.max(0,d-B.r), hi=Math.min(d,A.r);
  return between(x,y,(lo+hi)/(2*d));
}

// Maximize the worst remaining edge margin across both versions. Feasibility
// is monotone in this margin. We re-test the returned point on both outlines.
export function commonPoint(a,b,requiredA,requiredB=requiredA) {
  if (a.unknown || b.unknown || requiredA<0 || requiredB<0) return null;
  let lo=0, hi=Math.min(Math.min(a.w,a.h)/2-a.inset-requiredA,
                        Math.min(b.w,b.h)/2-b.inset-requiredB);
  if (hi < -EPS) return null;
  let point=witness(a,b,requiredA,requiredB);
  if (!point) return null;
  for(let k=0;k<48 && hi-lo>1e-8;k++) {
    const mid=(lo+hi)/2;
    const hit=witness(a,b,requiredA+mid,requiredB+mid);
    if(hit) {lo=mid;point=hit;} else hi=mid;
  }
  const marginA=contact(a,point,requiredA),marginB=contact(b,point,requiredB);
  if (Math.min(marginA,marginB)<-EPS) return null;
  return {...point,marginA,marginB,slack:Math.min(marginA,marginB)};
}

// Projection onto a rounded box: project onto its rectangular core, then
// move at most its sweep radius back towards the reference position.
export function project(box,origin){
  const q=core(box).project(origin),d=distance(origin,q);
  return d<=box.r ? {x:origin.x,y:origin.y} : between(q,origin,box.r/d);
}

function features(box){
  const {w,h,r}=box, x=w/2-r,y=h/2-r;
  const line=(u,v,s,t)=>[world(box,u,v),world(box,s,t)];
  const segments=[line(-x,h/2,x,h/2),line(-x,-h/2,x,-h/2),line(w/2,-y,w/2,y),line(-w/2,-y,-w/2,y)];
  // Full disks centered at the corners are subsets of the rounded box.
  // Their interior arcs add valid candidates without needing angle tests.
  const disks=r>0?core(box).corners.map(c=>({...c,r})):[];
  return {segments,disks};
}
function lineDisk([a,b],center,take){
  const len=distance(a,b);
  if(len<EPS)return;
  const ux=(b.x-a.x)/len,uy=(b.y-a.y)/len;
  const along=(center.x-a.x)*ux+(center.y-a.y)*uy;
  const perp=(center.x-a.x)*uy-(center.y-a.y)*ux;
  if(Math.abs(perp)>center.r+EPS)return;
  const offset=Math.sqrt(Math.max(0,(center.r-perp)*(center.r+perp)));
  for(const pos of [along-offset,along+offset])
    if(pos>=-EPS&&pos<=len+EPS)take({x:a.x+ux*pos,y:a.y+uy*pos});
}
function twoDisks(a,b,take){
  const d=distance(a,b);
  if(d<EPS||d>a.r+b.r+EPS||d<Math.abs(a.r-b.r)-EPS)return;
  const x=(d+(a.r-b.r)*(a.r+b.r)/d)/2;
  const y=Math.sqrt(Math.max(0,(a.r-x)*(a.r+x)));
  const u=(b.x-a.x)/d,v=(b.y-a.y)/d;
  for(const sign of [1,-1])take({x:a.x+u*x-sign*v*y,y:a.y+v*x+sign*u*y});
}

// Euclidean projection onto the intersection. If neither single-set
// projection lies in the other, both boundaries must be active. Enumerate
// their straight/round features; endpoints cover collinear degeneracies.
export function projectPair(A,B,origin){
  if(!A||!B)return null;
  const a=project(A,origin),b=project(B,origin);
  if(clearance(B,a)>=-EPS)return a;
  if(clearance(A,b)>=-EPS)return b;
  if(distance(A,B)>(Math.hypot(A.w,A.h)+Math.hypot(B.w,B.h))/2+EPS)return null;
  let point=null,minimum=Infinity;
  function take(p){
    if(!p||clearance(A,p)<-EPS||clearance(B,p)<-EPS)return;
    const d=distance(p,origin);
    if(d<minimum){minimum=d;point=p;}
  }
  const f=features(A),g=features(B);
  for(const edge of f.segments){
    take(edge[0]);take(edge[1]);
    for(const line of g.segments)take(intersection(...edge,...line));
    for(const disk of g.disks)lineDisk(edge,disk,take);
  }
  for(const line of g.segments){
    take(line[0]);take(line[1]);
    for(const disk of f.disks)lineDisk(line,disk,take);
  }
  for(const c of f.disks)for(const d of g.disks)twoDisks(c,d,take);
  return point;
}

// Optimize contact slack inside the allowed travel disk. Checking just the
// unconstrained safest point would wrongly reject some short-stroke repairs.
export function landingWithin(a,b,needA,needB,origin,maxMove){
  if(!b||b.unknown||a?.unknown||!(maxMove>=0))return null;
  const free=a?commonPoint(a,b,needA,needB):{x:b.x,y:b.y,slack:contact(b,b,needB)};
  if(!free||free.slack < -EPS)return null;
  const centerTravel=distance(free,origin);
  if(centerTravel<=maxMove+EPS)return {x:free.x,y:free.y,limited:false};
  function bestAt(slack){
    const B=erode(b,b.inset+needB+slack);
    if(!B)return null;
    const p=a?projectPair(erode(a,a.inset+needA+slack),B,origin):project(B,origin);
    return p&&distance(p,origin)<=maxMove+EPS?p:null;
  }
  let point=bestAt(0);
  if(!point)return null;
  let lo=0,hi=free.slack;
  for(let i=0;i<48&&hi-lo>1e-9;i++){
    const mid=(hi+lo)/2,q=bestAt(mid);
    if(q){lo=mid;point=q;}else hi=mid;
  }
  if(contact(b,point,needB)<-EPS||(a&&contact(a,point,needA)<-EPS))return null;
  return {...point,limited:true};
}
