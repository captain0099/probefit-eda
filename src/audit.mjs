import { prepare } from './plan.mjs';
import { guard, distance, transform, inverse } from './registration.mjs';
import { contact, movePad, commonPoint, landingWithin, EPS } from './geometry.mjs';
import { assign } from './matching.mjs';
import { classify, contactIndex, isolated, groupKey, indexNets } from './contacts.mjs';

export const VERSION='0.1.0';

function targetsFor(row,ctx){
  const {byNet,locked,cfg,fit,oldSpace,newSpace,sourceIndex}=ctx;
  const s=sourceIndex.get(row.source), nominal=movePad(s,fit);
  const targets=byNet.get(groupKey(row.side,row.net))??[];
  const offers=[];
  for(const target of targets){
    if(target.unknown||locked.has(target.key)||contact(target,target,row.needB)<-EPS)continue;
    if(distance(target,row.at)>cfg.maxMoveMm+Math.hypot(target.w,target.h)/2+EPS)continue;
    for(const mode of ['common','new']){
      const point=landingWithin(mode==='common'?nominal:null,target,row.needA,row.needB,row.at,cfg.maxMoveMm);
      if(!point)continue;
      const move=distance(point,row.at);
      if(move>cfg.maxMoveMm+EPS||!isolated(newSpace,target,point,row.needB))continue;
      const fixture=inverse(fit,point);
      if(mode==='common'&&!isolated(oldSpace,s,fixture,row.needA))continue;
      if(cfg.minPitchMm && ctx.still.some(q=>q.side===row.side&&q.id!==row.id&&
          distance(q.at,point)<cfg.minPitchMm-EPS))continue;
      const delta={x:fixture.x-row.x,y:fixture.y-row.y};
      offers.push({id:row.id,mode,target:target.key,targetLine:target.line,point:{x:point.x,y:point.y},
        fixture,delta,distance:move,limited:point.limited,marginB:contact(target,point,row.needB),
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

function conflict(a,b,positions,minPitch){
  return a.side===b.side && distance(positions(a),positions(b))<minPitch-EPS;
}

// Enforce pitch again on the combined plan. An unassigned needle is treated
// as still present. Recheck after each removal as it can expose another clash.
function resolvePitch(rows,minPitch){
  if(!minPitch)return;
  const pos=r=>r.action?.point??r.at;
  const moving=r=>r.action&&r.action.mode!=='keep';
  let changed=true;
  while(changed){
    changed=false;
    const sorted=[...rows].sort((a,b)=>pos(a).x-pos(b).x),blocked=new Set();
    for(let i=0;i<sorted.length;i++){
      for(let j=i+1;j<sorted.length&&pos(sorted[j]).x-pos(sorted[i]).x<minPitch;j++){
        const a=sorted[i],b=sorted[j];
        if(!conflict(a,b,pos,minPitch))continue;
        if(moving(a))blocked.add(a);
        if(moving(b))blocked.add(b);
      }
    }
    for(const r of blocked){
      r.action=null;r.note='建议位置与另一根针间距不足，已撤回建议。';changed=true;
    }
  }
}

function boardMeta(b){
  return {file:b.filename,project:b.project||null,title:b.title,pcb:b.uuid,origin:b.origin,stats:b.stats,warnings:b.warnings};
}

export function audit(a,b,plan,measured=null) {
  const {A,B,cfg,fit,pins,targets}=prepare(a,b,plan,measured);
  const oldSpace=contactIndex(A),newSpace=contactIndex(B);
  const allowed=new Set(targets.map(p=>p.key)),byNet=indexNets(targets);
  const rows=pins.map(pin=>{
    const {id,net,x,y,side,radius,needA,needB,src}=pin;
    const at=transform(fit,pin);
    const decision=classify(pin,at,newSpace,allowed,byNet);
    const problem=pin.problem || (!isolated(oldSpace,src,pin,needA)?'原针包络内有其他网络、过孔或未确认的几何。':'');
    if(problem){decision.status='REVIEW';decision.detail=problem;decision.hit=null;}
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
  const ctx={byNet,locked,cfg,fit,oldSpace,newSpace,sourceIndex:A.index,
    still:rows.filter(r=>['KEEP','REVIEW','CONFLICT'].includes(r.status))};
  const offers=[];
  for(const row of rows){
    if(['KEEP','REVIEW','CONFLICT'].includes(row.status))continue;
    const choices=targetsFor(row,ctx);
    row.candidates=choices.length;
    guard(offers.length+choices.length<=200000,'TOO_MANY_TARGETS','移针候选太多，请缩小最大移针距离或分批检查。');
    for(const e of choices)offers.push(e);
  }
  const allocations=assign(offers);
  for(const row of rows){
    if(allocations.has(row.id))row.action=allocations.get(row.id);
    if(row.action?.limited)row.note='受行程上限约束，已在可移动范围内重新求落点。';
    if(!row.action&&row.candidates)row.note='候选被其他针占用，未重复分配。';
    if(!row.action&&!row.candidates&&!['REVIEW','CONFLICT'].includes(row.status))
      row.note='指定探测面、移针上限和尺寸条件下没有可用建议。';
  }
  resolvePitch(rows,cfg.minPitchMm);
  const status={},modes={keep:0,common:0,new:0,none:0};
  for(const row of rows){
    const mode=row.action?.mode??'none';
    modes[mode]++;status[row.status]=(status[row.status]||0)+1;
  }
  const total=rows.length;
  const summary={total,status,modes,unchanged:modes.keep===total,dualUse:modes.keep+modes.common,
    covered:total-modes.none,travelMm:rows.reduce((sum,r)=>sum+(r.action?.distance||0),0)};
  return {version:VERSION,unit:'mm',frame:'PCB data origin, top view, +Y up',input:measured?'csv':'pcb',
    old:boardMeta(A),next:boardMeta(B),config:cfg,fit,summary,rows};
}
