import { distance } from './registration.mjs';
import { clearance, contact, EPS } from './geometry.mjs';

export const statusNames=Object.freeze({
  KEEP:'原位可用', WRONG_NET:'原位错网', BRIDGE:'邻网风险', OFF:'偏位', MARGIN:'余量不足',
  SIDE:'探测面改变', MISSING:'缺少同网点', REVIEW:'人工复核', CONFLICT:'重叠针位'
});
export const marginNames=Object.freeze({source:'旧板原针',original:'新版原位',proposedA:'建议点旧板',proposedB:'建议点新版'});
export const modeNames=Object.freeze({keep:'原位保留',common:'移后共用',new:'仅适用新版',none:'无建议'});
export const referenceNames=Object.freeze({neighbor:'邻网焊盘',opposite:'异面同网',via:'过孔',uncertain:'待核图元'});
const closest=(pads,point)=>pads.reduce((best,p)=>!best||distance(p,point)<distance(best,point)?p:best,null);
export const groupKey=(side,net)=>JSON.stringify([side,net]);
export const indexNets=pads=>{
  const map=new Map();
  for(const p of pads){
    const key=groupKey(p.side,p.net);
    if(!map.has(key))map.set(key,[]);
    map.get(key).push(p);
  }
  return map;
};

export function contactIndex(board){
  const bins=new Map(),large=[],step=3;
  const items=board.pads.map(p=>({p,span:p.reach===null?Infinity:
    Math.max(p.reach??0,p.w&&p.h?Math.hypot(p.w,p.h)/2:Infinity)}));
  for(const v of board.vias){
    items.push({p:{...v,side:'both',unknown:'过孔',key:'VIA',via:true},span:v.d>0?v.d/2:Infinity});
  }
  for(const item of items){
    const {p,span}=item;
    if(span>step*4){large.push(item);continue;}
    for(let x=Math.floor((p.x-span)/step);x<=Math.floor((p.x+span)/step);x++)
      for(let y=Math.floor((p.y-span)/step);y<=Math.floor((p.y+span)/step);y++){
        const key=x+','+y;
        if(!bins.has(key))bins.set(key,[]);
        bins.get(key).push(item);
      }
  }
  return (point,side,need)=>{
    const hits=[];
    const near=need>step*6?items:new Set(large);
    if(near instanceof Set) {
      for(let x=Math.floor((point.x-need-EPS)/step);x<=Math.floor((point.x+need+EPS)/step);x++)
        for(let y=Math.floor((point.y-need-EPS)/step);y<=Math.floor((point.y+need+EPS)/step);y++)
          for(const entry of bins.get(x+','+y)??[])near.add(entry);
    }
    for(const {p,span} of near){
      if(p.side!==side&&p.side!=='both'&&!p.crossLayer)continue;
      if(distance(p,point)>span+need+EPS)continue;
      const d=clearance(p,point);
      if(d===null || d>=-need-EPS)hits.push({p,d});
    }
    return hits;
  };
}

// Check an entire uncertainty disk, not just its center. An unknown pad,
// an adjacent via or a differently named net can veto a proposed landing.
export function obstruction(index,pad,point,need){
  let best=null;
  for(const hit of index(point,pad.side,need)){
    const {p,d}=hit;
    if(p===pad||(!p.unknown&&p.net&&p.net===pad.net))continue;
    const known=d!==null&&!!p.net;
    const bestKnown=!!best&&best.d!==null&&!!best.p.net;
    if(!best||known&&(!bestKnown||d>best.d))best=hit;
  }
  return best;
}
export function isolated(index,pad,point,need){
  if(!pad||pad.unknown||contact(pad,point,need)<-EPS)return false;
  return !obstruction(index,pad,point,need);
}

// Include one decisive object without treating its pad as an eligible
// landing. Vias have their own identity, even when a pad is named VIA.
export function referenceFor(hit,point,need,board='next',reason=null){
  const {p,d}=hit;
  const kind=reason??(p.via?'via':p.unknown||!p.net?'uncertain':'neighbor');
  const known=kind==='neighbor'&&Number.isFinite(d);
  return {kind,board,key:p.key,uid:p.uid??null,line:p.line??null,
    distanceMm:distance(point,p),edgeMm:known?-d:null,overlapMm:known?Math.max(0,need+d):null};
}

export function classify(pin,point,index,allowed,byNet){
  const need=pin.needB, hits=index(point,pin.side,need);
  const same=byNet.get(groupKey(pin.side,pin.net))||[];
  const otherSide=byNet.get(groupKey(pin.side==='top'?'bottom':'top',pin.net))||[];
  const candidates=hits.filter(h=>allowed.has(h.p.key)&&h.p.net===pin.net&&h.d!==null);
  const near=closest(same,point);
  const usable=candidates.filter(({p})=>contact(p,point,need)>=-EPS);
  const foreign=hits.filter(({p,d})=>d!==null&&p.net&&p.net!==pin.net);
  const direct=foreign.find(h=>h.d>=-EPS);
  const unknown=hits.find(h=>h.d===null||!h.p.net);
  const atCenter=hits.filter(h=>h.d!==null&&h.d>=-EPS).map(h=>h.p);
  const nets=[...new Set(atCenter.map(p=>p.net).filter(Boolean))];
  const base={hits:atCenter.map(p=>p.key),nets,nearest:near?.key??null,
    margin:near?contact(near,point,need):null,hit:null};
  function decide(status,detail,extra={}){return {...base,status,detail,...extra};}
  if(direct)return decide('WRONG_NET','针心落在 '+direct.p.key+' 的 '+direct.p.net+' 上，预期为 '+pin.net+'。');
  if(foreign.length){
    const witness=foreign.reduce((best,h)=>h.d>best.d?h:best);
    return decide('BRIDGE','针尖与公差包络触及邻网 '+witness.p.net+' 的焊盘 '+witness.p.key+'，不能直接复用。',
      {reference:referenceFor(witness,point,need)});
  }
  if(unknown)return decide('REVIEW',unknown.p.key+' 附近存在'+(unknown.p.unknown||'未知网络')+'。',
    {reference:referenceFor(unknown,point,need)});
  if(usable.length>1)return decide('REVIEW','同一位置有多个可用焊盘，无法唯一确定落点。');
  if(usable.length===1){
    const p=usable[0].p;
    return decide('KEEP','原针覆盖范围在同网、同面的可用焊盘内。',{hit:p.key,nearest:p.key,margin:contact(p,point,need)});
  }
  const touching=candidates.find(h=>h.d>=-EPS);
  if(touching)return decide('MARGIN','针心还在铜面内，但剩余面积不能容纳针尖及公差。',{
    nearest:touching.p.key,margin:contact(touching.p,point,need)});
  if(near?.unknown)return decide('REVIEW',near.key+' 的几何信息不足。'+near.unknown+'。',
    {reference:referenceFor({p:near},point,need)});
  if(near)return decide('OFF','原针心落在授权的同网测试面之外。最近的同网点是 '+near.key+'。');
  if(otherSide.length){
    const p=closest(otherSide,point);
    return decide('SIDE','所选同网点都在另一面。最近的是 '+p.key+'，不能沿用当前进针方向。',
      {reference:referenceFor({p},point,need,'next','opposite')});
  }
  return decide('MISSING','新版所选点中没有同面同网的候选，请检查改名或删点。');
}
