import { guard } from './registration.mjs';

// Sparse bipartite min-cost maximum flow. A reverse residual edge can undo
// an earlier choice, so the nearest pad of a flexible pin stays available to
// a pin with no alternative. Costs are integral units of 0.0001 mm.
function solveComponent(offers) {
  const pins=[...new Set(offers.map(e=>e.id))].sort();
  const pads=[...new Set(offers.map(e=>e.target))].sort();
  const n=pins.length+pads.length+2, sink=n-1;
  const graph=Array.from({length:n},()=>[]);
  const left=new Map(),right=new Map();
  function connect(i,j,cost,offer) {
    const f={to:j,cost,cap:1,rev:graph[j].length,offer};
    graph[j].push({to:i,cost:-cost,cap:0,rev:graph[i].length});
    graph[i].push(f);
  }
  pins.forEach((id,i)=>{left.set(id,i+1);connect(0,i+1,0);});
  pads.forEach((key,j)=>{
    const node=1+pins.length+j;
    right.set(key,node);connect(node,sink,0);
  });
  const maxDist=offers.reduce((max,e)=>Math.max(max,Math.round(e.distance*10000)),0);
  // One more dual-use point outweighs any total travel difference at fixed flow.
  const penalty=1+maxDist*Math.min(pins.length,pads.length);
  guard(Number.isSafeInteger(penalty*n),'MATCH_RANGE','候选范围过大，请缩短移针距离或分批核对。');
  for(const e of offers) {
    connect(left.get(e.id),right.get(e.target),Math.round(e.distance*10000)+(e.mode==='common'?0:penalty),e);
  }
  // Includes negative reverse costs. Each augmentation starts from an optimal
  // flow of the previous size; its residual graph has no negative-cost cycle.
  for (;;) {
    const d=new Float64Array(n).fill(Infinity), parent=Array(n), queued=new Uint8Array(n);
    d[0]=0; const work=[0];queued[0]=1;
    for(let k=0;k<work.length;k++){
      const u=work[k];queued[u]=0;
      if(u===sink)continue;
      for(const edge of graph[u]){
        if(!edge.cap || d[u]+edge.cost>=d[edge.to])continue;
        d[edge.to]=d[u]+edge.cost;
        parent[edge.to]=[u,edge];
        if(!queued[edge.to]){queued[edge.to]=1;work.push(edge.to);}
      }
    }
    if(!parent[sink])break;
    for(let v=sink;v!==0;){
      const [u,edge]=parent[v];
      edge.cap=0;graph[v][edge.rev].cap=1;v=u;
    }
  }
  return [...left.values()].flatMap(u=>graph[u].filter(e=>e.offer&&!e.cap).map(e=>e.offer));
}

export function assign(offers) {
  const byPin=new Map(),byPad=new Map();
  function add(map,k,v){if(!map.has(k))map.set(k,[]);map.get(k).push(v);}
  for(const e of offers){
    guard(typeof e.id==='string'&&typeof e.target==='string'&&Number.isFinite(e.distance)&&e.distance>=0,
      'MATCH_EDGE','移针候选缺少有效标识或距离。');
    add(byPin,e.id,e);add(byPad,e.target,e);
  }
  const result=new Map();
  for(const id of byPin.keys()){
    const component=[],queue=[id];
    for(let i=0;i<queue.length;i++){
      const pins=byPin.get(queue[i]);
      if(!pins)continue;
      byPin.delete(queue[i]);
      for(const e of pins){
        component.push(e);
        const others=byPad.get(e.target);
        if(!others)continue;
        byPad.delete(e.target);
        for(const edge of others)if(byPin.has(edge.id))queue.push(edge.id);
      }
    }
    for(const match of solveComponent(component))result.set(match.id,match);
  }
  return result;
}

// A Hall witness explains a lack of distinct targets BEFORE movable-pair
// pitch repair. Start from all unmatched pins with nonempty choices. Visit
// every offered target, and only its matched owner on the reverse arc.
// A free target here would be an augmenting path, contradicting maximal flow.
export function shortages(offers,initial,final=initial){
  const choices=new Map(),owner=new Map(),actual=new Map();
  for(const e of offers){
    if(!choices.has(e.id))choices.set(e.id,new Set());
    choices.get(e.id).add(e.target);
  }
  for(const [id,e] of initial)owner.set(e.target,id);
  for(const [id,e] of final)actual.set(e.target,id);
  const roots=[...choices.keys()].filter(id=>!initial.has(id)).sort();
  if(!roots.length)return [];
  const reached=new Set(roots),fromTarget=new Map();
  for(const id of reached){
    for(const key of choices.get(id)){
      if(!owner.has(key))throw Error('Unexpected augmenting path');
      if(!fromTarget.has(key))fromTarget.set(key,[]);
      fromTarget.get(key).push(id);
      reached.add(owner.get(key));
    }
  }

  // Merge overlapping searches, but do not pull in a flexible pin outside
  // the deficient set merely because it could also have used this pad.
  const blocks=[];
  for(const root of roots){
    if(!reached.delete(root))continue;
    const members=new Set([root]),neighbors=new Set();
    for(const id of members)for(const key of choices.get(id)){
      if(neighbors.has(key))continue;
      neighbors.add(key);
      for(const other of fromTarget.get(key))if(reached.delete(other))members.add(other);
    }
    const pins=[...members].sort(),targets=[...neighbors].sort();
    const index=new Map(targets.map((key,i)=>[key,i]));
    const shortfall=pins.length-targets.length;
    if(shortfall<=0)throw Error('Invalid matching witness');
    blocks.push({pins,targets,shortfall,
      choices:pins.map(id=>[...choices.get(id)].map(key=>index.get(key)).sort((a,b)=>a-b)),
      assigned:targets.map(key=>actual.get(key)??null)});
  }
  return blocks;
}
