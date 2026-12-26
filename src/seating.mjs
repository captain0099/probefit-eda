// A second, independent question about a FIXED, already replayed needle table.
// In each board frame T maps the jig's two circular dowels and its probes
// by ONE planar rigid motion. No scale, reflection, or per-hole adjustment.
import { nominalRound } from './holes.mjs';
import { degrees, distance, guard, transform } from './registration.mjs';
import { contact } from './geometry.mjs';
import { audit } from './audit.mjs';
import { packageReview } from './exports.mjs';
import { parseProbes } from './csv.mjs';
import { prepare } from './plan.mjs';

const xy=p=>({x:p.x,y:p.y});
const delta=(u,v)=>({x:u.x-v.x,y:u.y-v.y});
const dot=(u,v)=>u.x*v.x+u.y*v.y;
const cross=(u,v)=>u.x*v.y-u.y*v.x;
const mix=(u,v,t)=>({x:u.x+(v.x-u.x)*t,y:u.y+(v.y-u.y)*t});
const along=(p,w,k)=>({x:p.x+k*w.x,y:p.y+k*w.y});
const norm=p=>Math.hypot(p.x,p.y);
const turn=(p,c,s)=>({x:c*p.x-s*p.y,y:s*p.x+c*p.y});
const rotate90=p=>({x:-p.y,y:p.x});
const evidence=p=>({pad:p.key,uid:p.uid,line:p.line,...xy(p)});
const maxSplits=160;
const guardMm=1e-8;

export const seatLabels=Object.freeze({
  COVERED:'范围内', OUTSIDE:'有越界姿态', REVIEW:'待复核', NO_FIT:'放不下'
});

export function seatChoices(a,b,plan){
  const index=board=>new Map(board.pads.map(p=>[p.key,p]));
  const A=index(a),B=index(b);
  const ok=p=>p&&nominalRound(p)&&p.hole.plated===false;
  return plan.datums.map(pair=>{
    const [i,j]=typeof pair==='string'?[pair,pair]:pair;
    const u=A.get(i),v=B.get(j);
    if(!ok(u)||!ok(v))return null;
    return {key:i,next:j,oldHoleMm:u.hole.d,newHoleMm:v.hole.d};
  }).filter(Boolean);
}

function validateSpec(a,b,plan,options){
  guard(options&&Array.isArray(options.keys)&&options.keys.length===2&&
    options.keys.every(k=>typeof k==='string'&&k.length>0)&&options.keys[0]!==options.keys[1],
    'SEAT_KEYS','请选择两个不同的旧板基准孔。');
  const keys=options.keys.slice();
  guard(Object.keys(options).every(k=>['keys','diametersMm','otherMm'].includes(k)),
    'SEAT_SPEC','发现未知的装夹选项。');
  const list=seatChoices(a,b,plan);
  const pick=keys.map(k=>list.find(q=>q.key===k));
  guard(pick.every(Boolean),'SEAT_DATUM','两版都需要已配对的同心、非金属化圆孔。');
  const ok=d=>Number.isFinite(d)&&d>0&&d<=1000;
  guard(Array.isArray(options.diametersMm)&&options.diametersMm.length===2&&
    ok(options.diametersMm[0])&&ok(options.diametersMm[1]),
    'SEAT_DIAMETER','两根圆销的直径都须是正数，单位为毫米。');
  const otherMm=options.otherMm;
  guard(Number.isFinite(otherMm)&&otherMm>=0&&otherMm<=1000,'SEAT_OTHER',
    '请单独填写不含销孔游隙的其余径向误差，单位为毫米。');
  return {keys,nextKeys:pick.map(q=>q.next),diametersMm:options.diametersMm.slice(),otherMm};
}

// Angle zero aligns both baselines. A translation exists iff the two
// permissible disks intersect; their separation follows the cosine rule.
export function seatWindow(dowels,holes){
  const u=delta(dowels[1],dowels[0]),v=delta(holes[1],holes[0]);
  const span=norm(u),pitch=norm(v),mismatch=Math.abs(span-pitch);
  const a=holes[0].gapMm,b=holes[1].gapMm,reach=a+b;
  guard(span>1e-4&&pitch>1e-4&&Number.isFinite(span+pitch+reach),
    'SEAT_FRAME','定位孔中心重合或数据无效。');
  const angle=Math.atan2(cross(u,v),dot(u,v));
  const base={dowels,holes,spanMm:span,holeSpanMm:pitch,mismatchMm:mismatch,
    baseAngleDeg:degrees(angle),angle};
  if(Math.min(a,b)<-guardMm)return {...base,fits:false,reason:'DIAMETER',limit:null};
  if(a<0||b<0)return {...base,fits:null,reason:'TANGENCY',limit:null};
  if(mismatch>reach+guardMm)return {...base,fits:false,reason:'SPAN',limit:null};
  // Keep an ambiguous sub-nanometre mismatch out of a positive judgment.
  if(mismatch>reach)
    return {...base,fits:null,reason:'TANGENCY',limit:null};
  const ratio=Math.max(0,(reach-mismatch)*(reach+mismatch)/(4*span*pitch));
  const limit=2*Math.asin(Math.min(1,Math.sqrt(ratio)));
  // Widen only the search used for the positive proof. Near tangency,
  // a one-ulp change to the pitch may change the half-angle noticeably.
  // Candidate violations must still use the nominal window and seats.
  const rounding=64*Number.EPSILON*(1+span+pitch+reach);
  const ratioUpper=(reach-mismatch+rounding)*(reach+mismatch+rounding)/
    (4*Math.max(Number.MIN_VALUE,span-rounding)*Math.max(Number.MIN_VALUE,pitch-rounding));
  const coverLimit=2*Math.asin(Math.min(1,Math.sqrt(ratioUpper)));
  return {...base,fits:true,reason:null,limit,limitDeg:degrees(limit),coverLimit};
}

function makeWindow(dowels,board,keys){
  const holes=keys.map((key,i)=>{
    const p=board.index.get(key),d=p.hole.d;
    return {...evidence(p),diameterMm:d,gapMm:(d-dowels[i].diameterMm)/2};
  });
  guard(distance(holes[0],holes[1])>(holes[0].diameterMm+holes[1].diameterMm)/2,
    'SEAT_FRAME','两处定位孔相交或相切，请复核孔位。');
  return seatWindow(dowels,holes);
}

// In complex coordinates a rigid map commutes with interpolation:
// T(p)=(1-z)T(a)+zT(b), z=(p-a)/(b-a). Each dowel image is in a
// known disk. The triangle inequality yields a fast global enclosure.
export function globalEnvelope(w,p){
  const [a,b]=w.dowels,[u,v]=w.holes;
  const d=delta(b,a),q=delta(p,a),h=delta(v,u);
  const re=dot(q,d)/dot(d,d),im=cross(d,q)/dot(d,d);
  const center=along(along(u,h,re),rotate90(h),im);
  const radiusMm=(distance(p,b)*u.gapMm+distance(p,a)*v.gapMm)/w.spanMm;
  return {center,radiusMm};
}

function view(w,p,offset){
  const angle=w.angle+offset,c=Math.cos(angle),s=Math.sin(angle);
  // At a fixed angle, T(p) belongs to both disks h_i + R(p-a_i).
  const centers=w.holes.map((h,i)=>along(h,turn(delta(p,w.dowels[i]),c,s),1));
  return {c,s,angle,offset,centers};
}

// Throughout an angle interval, expand each constraint by the maximum
// possible chord. Any convex combination of the two squared inequalities
// gives another enclosing disk. These finite tests may be loose but they
// cover the CONTINUUM of translations and angles, not just sampled poses.
function intervalBound(w,p,pad,need,middle,half,tol){
  const [u,v]=middle.centers;
  const factor=2*Math.sin(half/2);
  const [r,s]=w.holes.map((h,i)=>h.gapMm+factor*distance(p,w.dowels[i])+tol);
  const d=distance(u,v),d2=d*d;
  let best=-Infinity;
  for(let i=0;i<=9;i++){
    const k=i===9?(d2?Math.min(1,Math.max(0,(d2+r*r-s*s)/(2*d2))):.5):i/8;
    const r2=(1-k)*r*r+k*s*s-k*(1-k)*d2;
    const radius=Math.sqrt(Math.max(0,r2)+32*Number.EPSILON*(r*r+s*s+d2));
    const lower=contact(pad,mix(u,v,k),need+radius)-tol;
    best=Math.max(best,lower);
  }
  return best;
}


// Seek a concrete counterexample. Arc ends and farthest points are
// enough for circles; pad axes and corners help on other pad shapes.
// Failure to find one is NEVER a clearance certificate.
function outsidePose(w,p,pad,need,middle,tol){
  const [u,v]=middle.centers;
  const [r,s]=w.holes.map(q=>q.gapMm);
  const dif=delta(v,u),d=norm(dif);
  const inner=mix(u,v,r+s?r/(r+s):.5);
  let found=null;
  function tryPoint(raw){
    // Move boundary examples into the lens when it has an interior.
    // Recompute both images using the actual exported transform.
    const inside=mix(raw,inner,.10);
    const q=contact(pad,inside,need)<-tol?inside:mix(raw,inner,1e-5);
    if(distance(q,u)>r+guardMm||distance(q,v)>s+guardMm)return;
    const {c,s:sn}=middle;
    const rotated=turn(p,c,sn);
    const t={c,s:sn,tx:q.x-rotated.x,ty:q.y-rotated.y,angle:degrees(middle.angle)};
    const actual=transform(t,p);
    const marginMm=contact(pad,actual,need);
    if(marginMm>=-tol||found&&found.marginMm<=marginMm)return;
    const seats=w.dowels.map((pin,i)=>{
      const pos=transform(t,pin),hole=w.holes[i];
      const slackMm=hole.gapMm-distance(pos,hole);
      return {key:hole.pad,...pos,slackMm};
    });
    // Never publish a pose with negative slack as a counterexample.
    // On a numerical tie we can leave the case for manual review.
    if(seats.some(seat=>seat.slackMm<0))return;
    found={transform:t,relativeDeg:degrees(middle.offset),point:actual,seats,marginMm};
  }
  tryPoint(inner);
  if(d>0&&Math.abs(r-s)<=d+guardMm&&d<=r+s+guardMm){
    const a=((r-s)*(r+s)+d*d)/(2*d);
    const b=Math.sqrt(Math.max(0,(r-a)*(r+a)));
    const axis=along(u,dif,a/d);
    for(const sign of [1,-1])tryPoint(along(axis,rotate90(dif),sign*b/d));
  }
  for(const [center,radius] of [[u,r],[v,s]]){
    const away=delta(center,pad);
    if(norm(away))tryPoint(along(center,away,radius/norm(away)));
    for(let i=0;i<8;i++){
      const a=pad.angle*Math.PI/180+i*Math.PI/4;
      tryPoint(along(center,{x:Math.cos(a),y:Math.sin(a)},radius));
    }
  }
  return found;
}

export function assessSeat(w,p,pad,need,limit=maxSplits){
  guard(w.fits===true&&Number.isFinite(need)&&need>0&&pad&&!pad.unknown&&
    Number.isFinite(contact(pad,p,need)),'SEAT_PAD','缺少可核对的接触面或装夹范围。');
  const global=globalEnvelope(w,p);
  const scale=1+norm(p)+norm(pad)+norm(w.dowels[0])+norm(w.dowels[1])+norm(w.holes[0])+norm(w.holes[1]);
  const tol=guardMm+256*Number.EPSILON*scale*(1+distance(p,w.dowels[0])/w.spanMm);
  const lower=contact(pad,global.center,need+global.radiusMm)-tol;
  const record={pad:pad.key,uid:pad.uid,line:pad.line,side:pad.side,center:xy(pad),
    shape:pad.shape,widthMm:pad.w,heightMm:pad.h,cornerMm:pad.r,angle:pad.angle,insetMm:pad.inset,
    maskAssumed:!!pad.assumedMask,requiredMm:need,quickDisk:global,lowerMm:lower,testedIntervals:0};
  if(lower>0)return {...record,state:'COVERED',basis:'GLOBAL'};
  let certified=Infinity;
  const queue=[[0,w.coverLimit]];
  // Breadth first to give both directions equal opportunity to disprove.
  for(let i=0;i<queue.length;i++){
    if(i>=limit)return {...record,state:'REVIEW',basis:'LIMIT'};
    const [angle,half]=queue[i],mid=view(w,p,angle);
    record.testedIntervals++;
    const bound=intervalBound(w,p,pad,need,mid,half,tol);
    if(bound>0){certified=Math.min(certified,bound);continue;}
    const worst=Math.abs(angle)<=w.limit&&outsidePose(w,p,pad,need,mid,tol);
    if(worst)return {...record,state:'OUTSIDE',basis:'POSE',witness:worst};
    if(half<1e-14)return {...record,state:'REVIEW',basis:'PRECISION'};
    queue.push([angle-half/2,half/2],[angle+half/2,half/2]);
  }
  return {...record,lowerMm:Math.max(lower,certified),state:'COVERED',basis:'INTERVALS'};
}

export function checkSeating(a,b,plan,original,options){
  const {report,fixture}=packageReview(a,b,audit(a,b,plan,original));
  guard(report.verification.ok&&fixture,'SEAT_BASE','当前仅 '+report.summary.dualUse+'/'+report.rows.length+
    ' 根可供两版共用。须先得到完整且回读通过的双版针表。');
  const {A,B,cfg}=prepare(a,b,plan,original);
  const spec=validateSpec(A,B,cfg,options);
  const dowels=spec.keys.map((key,i)=>({...evidence(A.index.get(key)),diameterMm:spec.diametersMm[i]}));
  const old=makeWindow(dowels,A,spec.keys),next=makeWindow(dowels,B,spec.nextKeys);
  const pins=parseProbes(fixture);
  const result={schema:'probefit.seating.v1',version:report.version,unit:'mm',frame:report.frame,
    scope:'fixed-dual-table/two-round-dowels/assigned-pad-only',old:report.old,next:report.next,
    plan:cfg,input:report.input,spec,windows:{old,next},total:pins.length,rows:[]};
  if(!old.fits||!next.fits){
    result.state=[old,next].some(w=>w.fits===false)?'NO_FIT':'REVIEW';
    return result;
  }
  const targets=new Map(report.rows.map(row=>[row.id,row.action.target]));
  // Keep pathological workloads bounded; remaining simple enclosures may
  // still be decided. Exhaustion always falls back to REVIEW.
  let budget=48000;
  const check=(p,w,pad)=>{
    const r=assessSeat(w,p,pad,p.radius+spec.otherMm,Math.min(maxSplits,budget));
    budget-=r.testedIntervals;
    return r;
  };
  for(const p of pins){
    const left=check(p,old,A.index.get(p.pad)),right=check(p,next,B.index.get(targets.get(p.id)));
    const state=left.state==='OUTSIDE'||right.state==='OUTSIDE'?'OUTSIDE':
      left.state==='COVERED'&&right.state==='COVERED'?'COVERED':'REVIEW';
    result.rows.push({id:p.id,net:p.net,fixture:xy(p),radiusMm:p.radius,old:left,next:right,state});
  }
  const count=state=>result.rows.filter(r=>r.state===state).length;
  result.counts={covered:count('COVERED'),outside:count('OUTSIDE'),review:count('REVIEW')};
  result.state=result.counts.outside?'OUTSIDE':result.counts.review?'REVIEW':'COVERED';
  result.intervals=48000-budget;
  return result;
}

// With both baselines parallel, share the length mismatch according
// to the available radial gaps. This is a feasible illustration only.
export function referenceSeat(w){
  guard(w.fits===true,'SEAT_FRAME','定位销未能装入。');
  const [a,b]=w.dowels,[u,v]=w.holes,c=Math.cos(w.angle),s=Math.sin(w.angle);
  const r=u.gapMm+v.gapMm;
  const t=mix(delta(u,turn(a,c,s)),delta(v,turn(b,c,s)),r?u.gapMm/r:.5);
  const transform={c,s,tx:t.x,ty:t.y,angle:w.baseAngleDeg};
  return seatTravel(w,{transform,relativeDeg:0},1);
}

// Replay a continuous path to a *particular* counterexample, not a
// probability distribution. Let D = R(pin2-pin1) - (hole2-hole1).
// Along the shorter rotation to the witness, |D(t)| <= |D(1)|.
// Multiplying BOTH final residuals by D(t)/D(1) therefore preserves
// their disk constraints AND the exact rotated dowel baseline.
export function seatTravel(w,witness,fraction){
  guard(w.fits===true&&witness&&Number.isFinite(fraction)&&fraction>=0&&fraction<=1,
    'SEAT_TRAVEL','没有可回放的装夹姿态，或比例超出 0 至 1。');
  const [a,b]=w.dowels,[h,k]=w.holes;
  const theta=w.angle+witness.relativeDeg*Math.PI/180*fraction;
  const c=Math.cos(theta),s=Math.sin(theta);
  const base=delta(b,a),axis=delta(k,h);
  const q=witness.transform,e=delta(transform(q,a),h);
  const final=delta(turn(base,q.c,q.s),axis),at=delta(turn(base,c,s),axis);
  const sq=dot(final,final);
  const p=sq<1e-18?along(h,e,fraction):
    along(along(h,e,dot(at,final)/sq),rotate90(e),cross(final,at)/sq);
  const a0=turn(a,c,s);
  const t=fraction===1?{...q}:{c,s,tx:p.x-a0.x,ty:p.y-a0.y,angle:degrees(theta)};
  const seats=w.dowels.map((pin,i)=>{
    const pos=transform(t,pin),hole=w.holes[i];
    return {key:hole.pad,...pos,slackMm:hole.gapMm-distance(pos,hole)};
  });
  guard(seats.every(v=>v.slackMm>=-guardMm),'SEAT_PRECISION','无法在计算精度内回放此姿态。');
  return {transform:t,seats,relativeDeg:witness.relativeDeg*fraction};
}