import { distance, transform } from './registration.mjs';
import { EPS, contact } from './geometry.mjs';
import { gridBox } from './grid.mjs';
import { isolated } from './contacts.mjs';

// This secondary pass is optional. If it would exceed a budget, keep
// the already collision-free assignment and never issue a negative proof.
export function pairBudget(){
  return {cells:60000,checks:2000000,combinations:1500000};
}

function landings(spec,budget){
  const {oldPad,target,fit,origin,needA,needB,step,travel,accept,others}=spec;
  const bounds=gridBox(spec);
  if(!bounds)return [];
  const {left,right,bottom,top}=bounds;
  const count=(right-left+1)*(top-bottom+1);
  if(count>budget.cells||count*others.length>budget.checks)return null;
  budget.cells-=count;
  budget.checks-=count*others.length;
  const choices=[];
  for(let i=left;i<=right;i++)for(let j=bottom;j<=top;j++){
    const dx=i*step,dy=j*step,move=Math.hypot(dx,dy);
    if(move>travel+EPS)continue;
    const fixture={x:origin.x+dx,y:origin.y+dy},point=transform(fit,fixture);
    const marginA=contact(oldPad,fixture,needA),marginB=contact(target,point,needB);
    if(marginA===null||marginB===null||Math.min(marginA,marginB)<-EPS||!accept(point,fixture))continue;
    choices.push({
      score:Math.round(Math.min(marginA,marginB)/EPS),
      action:{id:origin.id,mode:'common',target:target.key,targetLine:target.line,point,fixture,
        delta:{x:dx||0,y:dy||0},steps:{x:i||0,y:j||0},limited:false,distance:move,marginA,marginB}
    });
  }
  return choices;
}

// Enumerate the two discrete feasible sets in A, checking copper on both
// boards. The upper bound ignores other probes. A chosen pair must ALSO
// clear every other needle left in the current bed, even unassigned ones.
export function jointLanding(left,right,pitch,budget=pairBudget()){
  const a=landings(left,budget);
  if(!a)return null;
  const b=landings(right,budget);
  if(!b||a.length*b.length>budget.combinations)return null;
  budget.combinations-=a.length*b.length;
  for(const [list,spec] of [[a,left],[b,right]])for(const c of list)
    c.free=spec.others.every(q=>distance(q,c.action.point)>=pitch-EPS);
  let best=null,score=-Infinity,travel=Infinity,maximumMm=null,eligible=0;
  for(const u of a)for(const v of b){
    const sep=distance(u.action.point,v.action.point);
    if(maximumMm===null||sep>maximumMm)maximumMm=sep;
    if(sep<pitch-EPS)continue;
    eligible++;
    if(!u.free||!v.free)continue;
    const weaker=Math.min(u.score,v.score);
    const cost=Math.round((u.action.distance+v.action.distance)/EPS);
    if(weaker>score||weaker===score&&cost<travel){
      score=weaker;travel=cost;
      best=[u.action,v.action];
    }
  }
  return {counts:[a.length,b.length],combinations:a.length*b.length,maximumMm,eligible,best};
}

function soleConflicts(entries,rows,pitch){
  const conflicts=entries.map(()=>[]);
  for(let i=0;i<entries.length;i++)for(let j=0;j<i;j++){
    const a=entries[i],b=entries[j];
    if(rows.get(a.id).side===rows.get(b.id).side&&distance(a.point,b.point)<pitch-EPS){
      conflicts[i].push(j);conflicts[j].push(i);
    }
  }
  const pairs=[];
  for(let i=0;i<entries.length;i++){
    const [j]=conflicts[i];
    if(j>i&&conflicts[i].length===1&&conflicts[j].length===1)pairs.push([entries[i],entries[j]]);
  }
  return pairs;
}

// Only rescue an isolated conflict of two movable, common placements.
// Each probe must have one candidate, unclaimed by any other probe. Never
// displace a fixed needle, change a proposed net or reopen target matching.
export function recoverPairs(rows,offers,initial,selected,stats,ctx){
  const {cfg,fit,oldSpace,newSpace,sourceIndex,targetIndex}=ctx;
  const pitch=cfg.minPitchMm,step=cfg.moveStepMm;
  if(!pitch||!step||!stats.initialBlocked||offers.length>1800)return;
  const index=new Map(rows.map(r=>[r.id,r])),demand=new Map();
  for(const c of offers)demand.set(c.target,(demand.get(c.target)||0)+1);
  const budget=pairBudget();
  function request(r,proposal,ids){
    const oldPad=sourceIndex.get(r.source),target=targetIndex.get(proposal.target);
    const others=[];
    const reach=Math.hypot(target.w,target.h)/2+pitch+2*EPS;
    for(const other of rows){
      if(other.side!==r.side||ids.includes(other.id))continue;
      const p=selected.get(other.id)?.point??other.at;
      if(distance(p,target)<=reach)others.push(p);
    }
    return {oldPad,target,origin:r,fit,needA:r.needA,needB:r.needB,step,travel:cfg.maxMoveMm,others,
      accept:(p,q)=>isolated(oldSpace,oldPad,q,r.needA)&&isolated(newSpace,target,p,r.needB)};
  }
  for(const pair of soleConflicts([...initial.values()],index,pitch)){
    if(pair.some(e=>e.mode!=='common'||index.get(e.id).candidates!==1||demand.get(e.target)!==1)||
       pair.every(e=>selected.has(e.id)))continue;
    const ids=pair.map(e=>e.id),specs=pair.map(e=>request(index.get(e.id),e,ids));
    const result=jointLanding(specs[0],specs[1],pitch,budget);
    if(!result){stats.truncated=true;stats.pairLimit=true;break;}
    const {best,...proof}=result;
    const record={ids,targets:pair.map(e=>e.target),stepMm:step,minimumMm:pitch,
      before:pair.map(e=>e.fixture),beforeMm:distance(pair[0].point,pair[1].point),...proof,
      afterMm:best?distance(best[0].point,best[1].point):null};
    (stats.pairs??=[]).push(record);
    for(const id of ids)index.get(id).pairCheck=stats.pairs.length;
    if(best)for(const e of best)selected.set(e.id,e);
  }
}

export function pairNote(r){
  const fmt=x=>String(Number(x.toFixed(9)));
  const lead='两根针单独选点间距 '+fmt(r.beforeMm)+' mm，要求至少 '+fmt(r.minimumMm)+' mm。';
  if(r.afterMm!==null)return lead+'按步距联合调整后相距 '+fmt(r.afterMm)+' mm。';
  if(r.maximumMm!==null&&r.maximumMm<r.minimumMm-EPS)
    return lead+'在指定的两对焊盘和步距下，即使不管其余针，最远也只有约 '+fmt(r.maximumMm)+' mm。';
  return lead+'结合其余针位，未找到合适的双针组合。';
}
