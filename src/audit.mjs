import { mm6 } from './csv.mjs';
import { prepare } from './plan.mjs';
import { guard, distance, transform, inverse } from './registration.mjs';
import { contact, clearance, erode, farthest, movePad, commonPoint, landingWithin, landingBeside, EPS } from './geometry.mjs';
import { allocate } from './pitch.mjs';
import { recoverPairs, pairNote } from './paired.mjs';
import { shortages } from './matching.mjs';
import { gridLanding, stepBudget, stepGap } from './grid.mjs';
import { classify, contactIndex, isolated, obstruction, referenceFor, groupKey, indexNets } from './contacts.mjs';

export const VERSION='0.10.0';

// Only retry continuous moves whose best point conflicts with a stationary
// needle. A discrete move already checks pitch inside its lattice search.
function clearStill(ctx,row,source,target,free,accept){
  const {cfg,fit,still}=ctx,pitch=cfg.minPitchMm;
  if(!pitch)return free;
  let blocked=null,nearest=pitch-EPS;
  const nearby=[];
  const reach=Math.hypot(target.w,target.h)/2+pitch+2e-6;
  for(const q of still){
    if(q.side!==row.side||q.id===row.id||distance(q.at,target)>reach)continue;
    nearby.push(q);
    const d=distance(free,q.at);
    if(d<nearest){blocked=q;nearest=d;}
  }
  if(!blocked)return free;
  const usable=erode(target,target.inset+row.needB);
  for(const q of nearby){
    const far=farthest(usable,q.at);
    if(far<pitch-EPS){
      if(target.key===row.nearest)row.pitchGap={target:target.key,pin:q.id,fixed:q.at,
        minimumMm:pitch,farthestMm:far,shortMm:pitch-far};
      return null;
    }
  }
  const count=nearby.length;
  ctx.pairWork+=count*count;
  guard(count<=64&&ctx.pairWork<=40000,'PITCH_LIMIT',
    '固定针距约束过多，已停止复核。请分组检查并另核对组间针距。');
  const centers=nearby.map(q=>q.at);
  const search=pad=>landingBeside(source,target,row.needA,row.needB,row.at,
    cfg.maxMoveMm-pad,centers,pitch+2*pad);
  let point=search(0);
  if(!point)return null;
  function serializable(p){
    const origin=inverse(fit,p);
    const rounded={x:mm6(origin.x),y:mm6(origin.y)};
    if(distance(rounded,row)>cfg.maxMoveMm+EPS||!accept(transform(fit,rounded),rounded))return false;
    return nearby.every(q=>distance(rounded,{x:mm6(q.x),y:mm6(q.y)})>=pitch-EPS);
  }
  let cushioned=false;
  if(!serializable(point)){
    // Each coordinate is serialized to 1e-6 mm. Allow for the independent
    // rounding of both centers, but keep a valid nominal tangent when no
    // such interior point exists. verifyFixture still decides CSV export.
    const other=search(Math.SQRT1_2*1e-6+2*EPS);
    if(other&&serializable(other)){
      point=other;cushioned=true;
    }
  }
  const after=distance(point,blocked.at);
  return {...point,spacing:{pin:blocked.id,minimumMm:pitch,beforeMm:nearest,afterMm:after,
    before:{x:free.x,y:free.y},fixed:blocked.at,cushioned}};
}

function targetsFor(row,ctx){
  const {byNet,locked,cfg,fit,oldSpace,newSpace,sourceIndex}=ctx;
  const s=sourceIndex.get(row.source), nominal=movePad(s,fit);
  const targets=byNet.get(groupKey(row.side,row.net))??[];
  const offers=[];
  // The distance to the eroded target is the minimum travel for B alone.
  // It is a lower bound for every common, isolated and discrete landing.
  const f=row.screen={total:targets.length,unknown:0,reserved:0,tooSmall:0,beyondTravel:0,
    noLanding:0,offered:0,minimum:null,closest:null,bestSmall:null,locked:null};
  for(const target of targets){
    if(target.unknown){f.unknown++;continue;}
    const reserved=locked.get(target.key);
    if(reserved){
      f.reserved++;f.locked??={key:target.key,pin:reserved.id};continue;
    }
    const slack=contact(target,target,row.needB);
    const usable=erode(target,target.inset+row.needB);
    if(slack<-EPS||!usable){
      f.tooSmall++;
      if(!f.bestSmall||slack>f.bestSmall.marginMm)f.bestSmall={key:target.key,marginMm:slack};
      continue;
    }
    const travel=Math.max(0,-clearance(usable,row.at));
    if(!f.minimum||travel<f.minimum.travelMm)f.minimum={key:target.key,travelMm:travel};
    if(travel>cfg.maxMoveMm+EPS){
      f.beyondTravel++;
      if(!f.closest||travel<f.closest.travelMm)
        f.closest={key:target.key,travelMm:travel,extraMm:travel-cfg.maxMoveMm};
      continue;
    }
    for(const mode of ['common','new']){
      const common=mode==='common';
      const accept=(point,fixture)=>isolated(newSpace,target,point,row.needB)&&
        (!common||isolated(oldSpace,s,fixture,row.needA))&&
        (!cfg.minPitchMm||!ctx.still.some(q=>q.side===row.side&&q.id!==row.id&&
          distance(q.at,point)<cfg.minPitchMm-EPS));
      let point=cfg.moveStepMm?gridLanding({oldPad:common?s:null,target,fit,origin:row,
        needA:row.needA,needB:row.needB,step:cfg.moveStepMm,travel:cfg.maxMoveMm,accept,budget:ctx.grid}):
        landingWithin(common?nominal:null,target,row.needA,row.needB,row.at,cfg.maxMoveMm);
      if(point&&!cfg.moveStepMm)point=clearStill(ctx,row,common?nominal:null,target,point,accept);
      if(!point)continue;
      const move=distance(point,row.at);
      const fixture=point.fixture??inverse(fit,point);
      if(move>cfg.maxMoveMm+EPS||!accept(point,fixture))continue;
      const delta={x:fixture.x-row.x,y:fixture.y-row.y};
      offers.push({id:row.id,mode,target:target.key,targetLine:target.line,point:{x:point.x,y:point.y},
        fixture,delta,distance:move,...(point.spacing?{spacing:point.spacing}:{}),...(point.steps?{steps:point.steps}:{}),limited:point.limited,marginB:contact(target,point,row.needB),
        marginA:mode==='common'?contact(s,fixture,row.needA):null});
      break;
    }
  }
  f.offered=offers.length;
  f.noLanding=f.total-f.unknown-f.reserved-f.tooSmall-f.beyondTravel-f.offered;
  return offers;
}
function reason(row,cfg){
  const f=row.screen,fmt=x=>String(Number(x.toFixed(9)));
  if(row.pitchGap){
    const gap=row.pitchGap;
    return '在 '+gap.target+' 的可接触区域内，距固定针 '+gap.pin+' 最远也只有 '+
      fmt(gap.farthestMm)+' mm。距要求还差 '+fmt(gap.shortMm)+' mm。'+
      (f.total>1?'其余目标也未找到建议。':'');
  }
  if(!f?.total)return '当前允许下针的点中，没有同面同网目标。';
  if(f.tooSmall===f.total)return '即使对准 '+f.bestSmall.key+' 中心，仍缺 '+
    fmt(-f.bestSmall.marginMm)+' mm 接触余量。';
  if(f.reserved===f.total)return f.locked.key+' 已由原针 '+f.locked.pin+' 占用，本组没有空闲目标。';
  if(f.beyondTravel&&f.noLanding===0){
    return '在未占用且尺寸足够的目标中，到 '+f.closest.key+' 可接触区域至少移动 '+
      fmt(f.closest.travelMm)+' mm，超过行程 '+fmt(f.closest.extraMm)+' mm。';
  }
  if(f.unknown===f.total)return '本组均缺少可确认的接触几何，请检查焊盘与开窗。';
  return cfg.moveStepMm?'当前步距、行程和接触条件下未找到建议，请对照选点筛查。':
    '未找到同时满足各项约束的建议点，请对照选点筛查。';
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
  const ctx={byNet,locked,cfg,fit,oldSpace,newSpace,grid,sourceIndex:A.index,targetIndex:B.index,pairWork:0,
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
  recoverPairs(rows,offers,initial,allocations,allocation,ctx);
  const blocks=shortages(offers,initial,allocations);
  const byId=new Map(rows.map(r=>[r.id,r]));
  for(const [i,group] of blocks.entries()){
    const first=byId.get(group.pins[0]);
    group.net=first.net;group.side=first.side;
    for(const id of group.pins)byId.get(id).shortage=i+1;
  }
  for(const row of rows){
    if(allocations.has(row.id))row.action=allocations.get(row.id);
    if(row.action||row.candidates)delete row.pitchGap;
    if(row.action?.limited)row.note='受行程上限约束，已在可移动范围内重新求落点。';
    if(row.action?.spacing){
      const p=row.action.spacing,fmt=v=>String(Number(v.toFixed(7)));
      row.note+='按接触余量选点时，距固定针 '+p.pin+' 只有 '+fmt(p.beforeMm)+
        ' mm。避让后为 '+fmt(p.afterMm)+' mm，最小针距 '+fmt(p.minimumMm)+' mm。'+
        (p.cushioned?'已为导出坐标取整预留间隔。':'');
    }
    if(!row.pairCheck&&initial.get(row.id)!==allocations.get(row.id)&&row.action)
      row.note+='原分配有针距冲突，已换用其他候选。';
    if(!row.action&&row.candidates)row.note=allocation.initialBlocked?
      '候选被占用或与其他针的间距不足，未分配。':'候选被其他针占用，未重复分配。';
    if(row.pairCheck)row.note+=pairNote(allocation.pairs[row.pairCheck-1]);
    if(row.shortage){
      const b=blocks[row.shortage-1];
      const names=b.targets.length===1?' '+b.targets[0]:'';
      row.note+='这组 '+b.pins.length+' 根针只有 '+b.targets.length+' 个不同候选焊盘'+names+
        '。只重排这批候选，至少仍缺 '+b.shortfall+' 个落点。';
    }
    if(!row.action&&!row.candidates&&!['REVIEW','CONFLICT'].includes(row.status))
      row.note=reason(row,cfg);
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
    old:boardMeta(A),next:boardMeta(B),config:cfg,fit,allocation,shortages:blocks,summary,marginWatch,...(cfg.moveStepMm?{grid}:{}),rows};
}
