// Replay the exact serialized shared fixture against an independent
// export. An artwork match is scoped to the named test pads only.
import { readArtwork, flashClearance } from './gerber.mjs';
import { audit } from './audit.mjs';
import { packageReview } from './exports.mjs';
import { parseProbes } from './csv.mjs';
import { guard, distance, transform } from './registration.mjs';
import { prepare } from './plan.mjs';

// 4.5 output has 0.00001 mm steps. Use this tolerance for identifying
// geometry, NEVER add it to the available contact area.
export const artResolution=.00001;
const same=(x,y)=>Math.abs(x-y)<=artResolution;
const near=(a,b)=>distance(a,b)<=artResolution;
const label={copper:'铜焊盘',mask:'阻焊开窗',fly:'飞针记录'};

function byX(points){
  const a=points.slice().sort((p,q)=>p.x-q.x);
  return (p,r)=>{
    let left=0,right=a.length;
    while(left<right){
      const mid=(left+right)>>1;
      if(a[mid].x<p.x-r)left=mid+1;
      else right=mid;
    }
    const result=[];
    for(let i=left;i<a.length&&a[i].x<=p.x+r;i++)if(Math.abs(a[i].y-p.y)<=r)result.push(a[i]);
    return result;
  };
}

function index(files){
  const {layers,pins}=readArtwork(files);
  const sides={};
  for(const side of ['top','bottom']){
    const flashes=mask=>layers.find(l=>l.side===side&&l.isMask===mask).flashes;
    const copper=flashes(false);
    const reach=new Map(copper.map(f=>[f,f.r+Math.max(...f.core.map(p=>Math.hypot(p.x,p.y)))]));
    sides[side]={copper:byX(copper),mask:byX(flashes(true)),fly:byX(pins.filter(p=>p.side===side)),
      reach,maxReach:Math.max(...reach.values())};
  }
  return {sides,info:{
    layers:layers.map(l=>({file:l.file,stamp:l.stamp,pads:l.flashes.length})),
    flyRows:pins.length,testPoints:pins.filter(p=>p.type==='TP').length
  }};
}

// Compare the whole nominal boundary, not only the local minimum at the
// needle. Thus a larger (still adequate) but stale opening also disagrees.
function outline(pad,amount){
  const w=pad.w+2*amount,h=pad.h+2*amount;
  if(!(w>0&&h>0))return null;
  const r=Math.max(0,Math.min(pad.r+amount,w/2,h/2));
  const a=w/2-r,b=h/2-r;
  const t=pad.angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
  const core=[];
  for(const x of a<=1e-12?[0]:[-a,a]){
    for(const y of b<=1e-12?[0]:[-b,b])core.push({x:c*x-s*y,y:s*x+c*y});
  }
  return {r,core};
}

function boundaryError(actual,ideal){
  if(!ideal||ideal.core.length!==actual.core.length)return null;
  const directed=(a,b)=>Math.max(...a.map(p=>Math.min(...b.map(q=>distance(p,q)))));
  return Math.max(Math.abs(ideal.r-actual.r),
    directed(ideal.core,actual.core),directed(actual.core,ideal.core));
}

function inspect(pack,pad,xy,needMm){
  const center={x:pad.x,y:pad.y};
  const side=pack.sides[pad.side];
  const issues=[];
  const issue=(code,detail)=>issues.push({code,detail});
  const unique=kind=>{
    const found=side[kind](pad,artResolution).filter(p=>near(p,pad));
    if(found.length===1)return found[0];
    issue(kind.toUpperCase()+'_COUNT',label[kind]+'在指定面与中心匹配到 '+found.length+' 项。');
    return null;
  };
  const fly=unique('fly');
  if(fly){
    if(fly.net!==pad.net)issue('NET','飞针网络与指定焊盘不符。');
    if(!pad.num||!(fly.name===pad.num||fly.name.endsWith('_'+pad.num)))
      issue('NAME','飞针名称不含对应的焊盘编号。');
    if(fly.type!=='TP'||pad.type!=='TEST'||fly.hole!==0||fly.length!==0||pad.drill)
      issue('TYPE','只核对标记为 TEST 且无钻孔的单面测试焊盘。');
    const shape={RECT:'R',ELLIPSE:'C',OVAL:'O'}[pad.shape];
    if(!same(fly.w,pad.w)||!same(fly.h,pad.h)||fly.shape!==shape||
       Math.abs(Math.sin((fly.angle-pad.angle)*Math.PI/180))>1e-6)
      issue('FLY_SHAPE','飞针表与板图的外形、角度或尺寸不一致。');
  }
  if(!pad.maskExplicit)issue('MASK_RULE','板图沿用阻焊规则，无法独立核实预期扩展量。');
  const copper=unique('copper'),mask=unique('mask');
  // A second copper pad within the required disk could be exposed. Do
  // not count extra copper as a rescue, even for a same-net neighbor.
  if(copper){
    for(const other of side.copper(xy,side.maxReach+needMm)){
      if(other!==copper&&distance(other,xy)<=side.reach.get(other)+needMm&&
          flashClearance(other,xy)>=-needMm){
        issue('NEIGHBOR','探测范围涉及同面另一处铜焊盘，见铜层第 '+other.line+' 行。');
        break;
      }
    }
  }
  function check(kind,flash,offset){
    if(!flash)return null;
    const marginMm=flashClearance(flash,xy)-needMm;
    const expected=Number.isFinite(offset)?outline(pad,offset):null;
    const shapeErrorMm=boundaryError(flash,expected);
    if(expected===null||shapeErrorMm===null||shapeErrorMm>artResolution)
      issue(kind.toUpperCase()+'_SHAPE',label[kind]+'轮廓与设计不符或无法核定。');
    if(marginMm<0)issue(kind.toUpperCase()+'_OUT','所需接触范围超出'+label[kind]+'。');
    return {...flash,marginMm,centerErrorMm:distance(pad,flash),shapeErrorMm};
  }
  const cu=check('copper',copper,0),opening=check('mask',mask,pad.mask);
  const marginMm=cu&&opening?Math.min(cu.marginMm,opening.marginMm):null;
  return {pad:pad.key,uid:pad.uid,line:pad.line,net:pad.net,side:pad.side,center,
    point:{x:xy.x,y:xy.y},needMm,expansionMm:pad.mask,fly,copper:cu,mask:opening,marginMm,issues,ok:issues.length===0};
}

export function checkArtwork(a,b,plan,original,filesA,filesB){
  // The source PCB pair, recipe and original probes determine both the
  // coordinates and the expected destinations. Never infer a net from
  // the nearest picture, or silently re-optimize a stale fixture.
  const {report,fixture}=packageReview(a,b,audit(a,b,plan,original));
  guard(report.verification.ok&&fixture,'CAM_BASE','仅 '+report.summary.dualUse+'/'+report.rows.length+
    ' 根可供两版共用。缺少已通过双版回读的完整针表，未执行制板文件核对。',
    {dual:report.summary.dualUse,total:report.rows.length});
  const originalArt=index(filesA),nextArt=index(filesB);
  const {A,B,fit,cfg}=prepare(a,b,plan,original);
  const baseline=new Map(report.rows.map(row=>[row.id,row]));
  const rows=parseProbes(fixture).map(p=>{
    const need=p.radius+cfg.toleranceMm;
    const dest=baseline.get(p.id).action.target;
    const old=inspect(originalArt,A.index.get(p.pad),p,need);
    const next=inspect(nextArt,B.index.get(dest),transform(fit,p),need+fit.max);
    return {id:p.id,radius:p.radius,old,next,ok:old.ok&&next.ok};
  });
  const matched=rows.filter(p=>p.ok).length;
  return {schema:'probefit.artwork.v1',version:report.version,unit:'mm',frame:report.frame,
    scope:'named-test-pad-flashes',profile:'JLCEDA Pro 4.1.140 / Gerber 0.3',
    resolutionMm:artResolution,old:report.old,next:report.next,config:cfg,fitMaxMm:fit.max,input:report.input,
    artwork:{old:originalArt.info,next:nextArt.info},matched,total:rows.length,ok:matched===rows.length,rows};
}
