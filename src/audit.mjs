import { prepare } from './plan.mjs';
import { guard, distance, transform, inverse } from './registration.mjs';
import { contact, movePad, commonPoint, landingWithin, EPS } from './geometry.mjs';
import { allocate } from './pitch.mjs';
import { gridLanding, stepBudget, stepGap } from './grid.mjs';
import { classify, contactIndex, isolated, obstruction, referenceFor, groupKey, indexNets } from './contacts.mjs';

export const VERSION='0.4.0';

function targetsFor(row,ctx){
  const {byNet,locked,cfg,fit,oldSpace,newSpace,sourceIndex}=ctx;
  const s=sourceIndex.get(row.source), nominal=movePad(s,fit);
  const targets=byNet.get(groupKey(row.side,row.net))??[];
  const offers=[];
  for(const target of targets){
    if(target.unknown||locked.has(target.key)||contact(target,target,row.needB)<-EPS)continue;
    if(distance(target,row.at)>cfg.maxMoveMm+Math.hypot(target.w,target.h)/2+EPS)continue;
    for(const mode of ['common','new']){
      const common=mode==='common';
      const accept=(point,fixture)=>isolated(newSpace,target,point,row.needB)&&
        (!common||isolated(oldSpace,s,fixture,row.needA))&&
        (!cfg.minPitchMm||!ctx.still.some(q=>q.side===row.side&&q.id!==row.id&&
          distance(q.at,point)<cfg.minPitchMm-EPS));
      const point=cfg.moveStepMm?gridLanding({oldPad:common?s:null,target,fit,origin:row,
        needA:row.needA,needB:row.needB,step:cfg.moveStepMm,travel:cfg.maxMoveMm,accept,budget:ctx.grid}):
        landingWithin(common?nominal:null,target,row.needA,row.needB,row.at,cfg.maxMoveMm);
      if(!point)continue;
      const move=distance(point,row.at);
      const fixture=point.fixture??inverse(fit,point);
      if(move>cfg.maxMoveMm+EPS||!accept(point,fixture))continue;
      const delta={x:fixture.x-row.x,y:fixture.y-row.y};
      offers.push({id:row.id,mode,target:target.key,targetLine:target.line,point:{x:point.x,y:point.y},
        fixture,delta,distance:move,...(point.steps?{steps:point.steps}:{}),limited:point.limited,marginB:contact(target,point,row.needB),
        marginA:mode==='common'?contact(s,fixture,row.needA):null});
      break;
    }
  }
  return offers;
}

function keepAction(row,pad){
  return {id:row.id,mode:'keep',target:pad.key,targetLine:pad.line,point:row.at,fixture:{x:row.x,y:row.y},
    delta:{x:0,y:0},distance:0,marginA:row.sourceMargin,marginB:row.margin};
}

function boardMeta(b){
  return {file:b.filename,project:b.project||null,title:b.title,pcb:b.uuid,sha256:b.sha256??null,origin:b.origin,stats:b.stats,warnings:b.warnings};
}

// Presentation-only warning. The native/file comparison tolerance is
// not a universal manufacturing allowance and must never relax a gate.
export const watchBandMm=.002;
function marginalSlots(row){
  const m={source:row.sourceMargin,original:row.margin};
  if(row.action&&row.action.mode!=='keep'){
    m.proposedA=row.action.marginA;m.proposedB=row.action.marginB;
  }
  return Object.keys(m).filter(slot=>Number.isFinite(m[slot])&&Math.abs(m[slot])<=watchBandMm+EPS);
}
export function audit(a,b,plan,measured=null) {
  const {A,B,cfg,fit,pins,targets}=prepare(a,b,plan,measured);
  const oldSpace=contactIndex(A),newSpace=contactIndex(B);
  const allowed=new Set(targets.map(p=>p.key)),byNet=indexNets(targets);
  const rows=pins.map(pin=>{
    const {id,net,x,y,side,radius,needA,needB,src}=pin;
    const at=transform(fit,pin);
    const decision=classify(pin,at,newSpace,allowed,byNet);
    const obstacle=!pin.problem&&obstruction(oldSpace,src,pin,needA);
    const problem=pin.problem||(obstacle?'原针包络内有其他网络、过孔或未确认的几何。':'');
    if(problem){
      decision.status='REVIEW';decision.detail=problem;decision.hit=null;
      if(obstacle)decision.reference=referenceFor(obstacle,pin,needA,'old');
      else delete decision.reference;
    }
    const near=B.index.get(decision.nearest);
    const row={id,net,side,radius,needA,needB,x,y,at,source:src?.key??null,sourceLine:src?.line??null,
      sourceMargin:pin.margin,...decision,nearestLine:near?.line??null,action:null,note:'',candidates:0};
    if(src && !problem && near && !near.unknown){
      const max=commonPoint(movePad(src,fit),near,radius,radius+fit.max);
      row.commonTolerance=max?Math.max(0,max.slack):null;
    }else row.commonTolerance=null;
    return row;
  });
  // Fixed pins reserve their target before a failed pin can request it.
  const locked=new Map();
  for(const row of rows)if(row.hit){
    const other=locked.get(row.hit);
    if(other){
      for(const r of [row,other]){
        r.status='CONFLICT';r.detail='多根针同时落入同一焊盘，请人工复核。';r.action=null;
      }
    }else{
      locked.set(row.hit,row);
      row.action=keepAction(row,B.index.get(row.hit));
    }
  }
  const grid=stepBudget();
  const ctx={byNet,locked,cfg,fit,oldSpace,newSpace,grid,sourceIndex:A.index,
    still:rows.filter(r=>['KEEP','REVIEW','CONFLICT'].includes(r.status))};
  const offers=[];
  for(const row of rows){
    if(['KEEP','REVIEW','CONFLICT'].includes(row.status))continue;
    const choices=targetsFor(row,ctx);
    row.candidates=choices.length;
    guard(offers.length+choices.length<=200000,'TOO_MANY_TARGETS','移针候选太多，请缩小最大移针距离或分批检查。');
    for(const e of choices)offers.push(e);
  }
  const {selected:allocations,initial,stats:allocation}=allocate(rows,offers,cfg.minPitchMm);
  for(const row of rows){
    if(allocations.has(row.id))row.action=allocations.get(row.id);
    if(row.action?.limited)row.note='受行程上限约束，已在可移动范围内重新求落点。';
    if(initial.get(row.id)!==allocations.get(row.id)&&row.action)
      row.note+='原分配有针距冲突，已换用其他候选。';
    if(!row.action&&row.candidates)row.note=allocation.initialBlocked?
      '候选被占用或与其他针的间距不足，未分配。':'候选被其他针占用，未重复分配。';
    if(!row.action&&!row.candidates&&!['REVIEW','CONFLICT'].includes(row.status))
      row.note=cfg.moveStepMm?'当前探测面、步距、行程和几何条件下没有可用建议。':
        '指定探测面、移针上限和尺寸条件下没有可用建议。';
    if(cfg.moveStepMm&&(!row.action||row.action.mode==='new')&&
       !['REVIEW','CONFLICT'].includes(row.status)){
      const gap=stepGap(A.index.get(row.source),B.index.get(row.action?.target??row.nearest),fit,row,cfg);
      if(gap){
        row.stepGap=gap;
        const fmt=v=>String(Number(v.toFixed(9)));
        row.note+='要在 '+gap.target+' 共用，Δ'+gap.axis+' 必须在 '+fmt(gap.lo)+' 至 '+fmt(gap.hi)+
          ' mm 内。相邻两步是 '+fmt(gap.below)+' 和 '+fmt(gap.above)+' mm，都在范围外。';
      }
    }
  }
  const status={},modes={keep:0,common:0,new:0,none:0};
  const marginWatch={bandMm:watchBandMm,ids:[]};
  for(const row of rows){
    row.nearLimit=marginalSlots(row);
    if(row.nearLimit.length)marginWatch.ids.push(row.id);
    const mode=row.action?.mode??'none';
    modes[mode]++;status[row.status]=(status[row.status]||0)+1;
  }
  const total=rows.length;
  const summary={total,status,modes,unchanged:modes.keep===total,dualUse:modes.keep+modes.common,
    covered:total-modes.none,travelMm:rows.reduce((sum,r)=>sum+(r.action?.distance||0),0)};
  return {version:VERSION,unit:'mm',frame:'PCB data origin, top view, +Y up',input:measured?'csv':'pcb',
    old:boardMeta(A),next:boardMeta(B),config:cfg,fit,allocation,summary,marginWatch,...(cfg.moveStepMm?{grid}:{}),rows};
}
