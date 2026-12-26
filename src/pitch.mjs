import { assign } from './matching.mjs';
import { distance } from './registration.mjs';
import { EPS } from './geometry.mjs';

function collisions(rows, chosen, pitch) {
  const position=r=>chosen.get(r.id)?.point??r.at;
  const order=[...rows].sort((a,b)=>position(a).x-position(b).x);
  const blocked=new Set();
  for(let i=0;i<order.length;i++){
    const a=order[i],u=position(a);
    for(let j=i+1;j<order.length&&position(order[j]).x-u.x<pitch;j++){
      const b=order[j];
      if(a.side!==b.side||distance(u,position(b))>=pitch-EPS)continue;
      if(chosen.has(a.id))blocked.add(a.id);
      if(chosen.has(b.id))blocked.add(b.id);
    }
  }
  return blocked;
}

// Components include all possible placements and the original coordinates
// of unresolved needles, plus edges that contend for the same target.
function components(groups,pitch){
  const parent=new Map(groups.map(g=>[g.id,g.id])),targets=new Map(),points=[];
  function find(id){
    while(parent.get(id)!==id){
      parent.set(id,parent.get(parent.get(id)));id=parent.get(id);
    }
    return id;
  }
  function join(a,b){parent.set(find(a),find(b));}
  for(const g of groups){
    points.push({g,p:g.at});
    for(const e of g.choices){
      if(targets.has(e.target))join(g.id,targets.get(e.target));
      targets.set(e.target,g.id);
      points.push({g,p:e.point});
    }
  }
  points.sort((x,y)=>x.p.x-y.p.x);
  for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length&&points[j].p.x-points[i].p.x<pitch;j++){
    const a=points[i],b=points[j];
    if(a.g.side===b.g.side&&a.g!==b.g&&distance(a.p,b.p)<pitch-EPS)join(a.g.id,b.g.id);
  }
  const result=new Map();
  for(const g of groups){
    const key=find(g.id);
    if(!result.has(key))result.set(key,[]);
    result.get(key).push(g);
  }
  return [...result.values()];
}

const cost=e=>Math.round(e.distance*10000);
function grade(values){
  return [values.length,values.filter(e=>e.mode==='common').length,-values.reduce((s,e)=>s+cost(e),0)];
}
function better(a,b){return (a[0]-b[0]||a[1]-b[1]||a[2]-b[2])>0;}

function repair(groups,fixed,pitch,selected,stats){
  if(groups.length>24){stats.truncated=true;return;}
  const ordered=groups.map(g=>({...g,choices:g.choices.filter(e=>
    !fixed.some(r=>r.side===g.side&&distance(e.point,r.at)<pitch-EPS))
    .sort((e,f)=>Number(f.mode==='common')-Number(e.mode==='common')||cost(e)-cost(f))}))
    .sort((a,b)=>a.choices.length-b.choices.length);
  let best=ordered.map(g=>selected.get(g.id)).filter(Boolean),opt=grade(best);
  const nodes=[],spots=[],taken=new Set();
  function visit(i,common,travel){
    if(stats.nodes>=75000){stats.truncated=true;return;}
    stats.nodes++;
    const remaining=ordered.length-i;
    if(!better([nodes.length+remaining,common+remaining,-travel],opt))return;
    if(!remaining){best=[...nodes];opt=grade(best);return;}
    const g=ordered[i];
    for(const e of [...g.choices,null]){
      if(e&&taken.has(e.target))continue;
      const p=e?.point??g.at;
      if(spots.some((q,j)=>ordered[j].side===g.side&&distance(p,q)<pitch-EPS))continue;
      spots.push(p);
      if(e){nodes.push(e);taken.add(e.target);}
      visit(i+1,common+Number(e?.mode==='common'),travel+(e?cost(e):0));
      if(e){nodes.pop();taken.delete(e.target);}
      spots.pop();
    }
  }
  visit(0,0,0);
  for(const g of groups)selected.delete(g.id);
  for(const e of best)selected.set(e.id,e);
}

export function allocate(rows,offers,pitch){
  const initial=assign(offers),selected=new Map(initial);
  const stats={initialBlocked:0,affectedComponents:0,nodes:0,truncated:false};
  if(!pitch)return {selected,initial,stats};
  const invalid=collisions(rows,selected,pitch);
  stats.initialBlocked=invalid.size;
  if(!invalid.size)return {selected,initial,stats};
  // Always start from a safe fallback. A withdrawn move restores the old
  // needle position, which can itself invalidate a different move.
  const affected=new Set();
  function makeSafe(first){
    for(let bad=first;bad.size;bad=collisions(rows,selected,pitch)){
      for(const id of bad){selected.delete(id);affected.add(id);}
    }
  }
  makeSafe(invalid);
  if(offers.length>1800){stats.truncated=true;return {selected,initial,stats};}
  const byId=new Map();
  for(const e of offers){
    if(!byId.has(e.id))byId.set(e.id,[]);
    byId.get(e.id).push(e);
  }
  const groups=[],fixed=[];
  for(const r of rows){
    if(byId.has(r.id))groups.push({id:r.id,side:r.side,at:r.at,choices:byId.get(r.id)});
    else fixed.push(r);
  }
  for(const part of components(groups,pitch)){
    if(!part.some(g=>affected.has(g.id)))continue;
    stats.affectedComponents++;
    repair(part,fixed,pitch,selected,stats);
  }
  makeSafe(collisions(rows,selected,pitch));
  return {selected,initial,stats};
}
