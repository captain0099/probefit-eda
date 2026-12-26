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
  const a=Math.abs(x)-pad.w/2+pad.r;
  const b=Math.abs(y)-pad.h/2+pad.r;
  return pad.r - Math.min(Math.max(a,b),0) - Math.hypot(Math.max(a,0),Math.max(b,0));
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
