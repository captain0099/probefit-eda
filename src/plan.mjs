import { guard, distance, register } from './registration.mjs';
import { contact, EPS } from './geometry.mjs';
import { nominalRound, compareDatum, describeHole } from './holes.mjs';

export const defaults = Object.freeze({
  radiusMm:0.20, toleranceMm:0.10, datumLimitMm:0.05, maxMoveMm:6, minPitchMm:1.27, moveStepMm:0,
  inheritedMaskInsetMm:null,requireRoundHoles:false
});
const options=new Set([...Object.keys(defaults),'datums','sources','targets']);
const nonempty=s=>typeof s==='string'&&s.trim().length>0;

// A key may contain punctuation (including '[' and quotes). Keep literal
// selections distinct from the TEST selector through edit, pick and export.
const padKey=s=>nonempty(s)&&!(/[\u0000-\u001f\u007f]/u.test(s));
function validateSelection(list,label){
  guard(list==='TEST'||(Array.isArray(list)&&list.every(padKey)&&list.length===new Set(list).size),
    'PLAN_SELECTION',label+'须为 TEST 或不重复的焊盘键数组。键名不能为空或含控制字符。');
  return list;
}
export function selectionText(list='TEST'){
  validateSelection(list,'选点');
  if(list==='TEST')return list;
  return !list.length||list.some(k=>k==='TEST'||k.startsWith('[')||k.trim()!==k)?
    JSON.stringify(list):list.join('\n');
}
export function parseSelection(text){
  const value=text.trim();
  if(value==='TEST')return value;
  guard(value,'PLAN_SELECTION','选点清单为空。请填 TEST、逐行填写焊盘键，或以 [] 明确清空。');
  let list;
  if(value.startsWith('[')){
    try{list=JSON.parse(value);}catch{
      guard(false,'PLAN_SELECTION','选点数组格式有误。键名以 [ 开头时，请写成 JSON 字符串数组。');
    }
  }else list=value.split(/\r?\n/).map(k=>k.trim()).filter(Boolean);
  return validateSelection(list,'选点');
}

// Validate before rendering an imported JSON plan. HTML inputs stringify
// numeric strings, nulls and malformed tuples, losing the original intent.
export function validatePlan(raw,{draft=false}={}) {
  guard(raw && typeof raw==='object' && !Array.isArray(raw),'PLAN','缺少有效的针位配置。');
  for(const k of Object.keys(raw))guard(options.has(k),'PLAN_FIELD','未知配置项 '+k+'，请核对拼写。');
  const cfg={...defaults,...raw};
  guard(typeof cfg.requireRoundHoles==='boolean','PLAN_VALUE','requireRoundHoles 须为 true 或 false。');
  for(const k of Object.keys(defaults)){
    if(k==='requireRoundHoles')continue;
    if(k==='inheritedMaskInsetMm' && cfg[k]===null)continue;
    guard(Number.isFinite(cfg[k])&&cfg[k]>=0&&cfg[k]<=1000,'PLAN_VALUE',k+' 必须在 0 至 1000 mm 之间。');
  }
  guard(cfg.radiusMm>0,'PLAN_VALUE','针尖半径必须大于零。');
  guard(cfg.moveStepMm===0||cfg.moveStepMm>=.000001&&
    Math.abs(cfg.moveStepMm*1e6-Math.round(cfg.moveStepMm*1e6))<.000001,
    'PLAN_STEP','移针步距为 0 表示连续移动。非零步距至少 0.000001 mm，最多六位小数。');
  if(draft&&cfg.datums===undefined)cfg.datums=[];
  guard(Array.isArray(cfg.datums)&&(draft||cfg.datums.length>=3)&&cfg.datums.length<=128,
    'DATUM_COUNT','请提供 3 至 128 对不共线定位基准。');
  for(const key of cfg.datums)
    guard(padKey(key)||(Array.isArray(key)&&key.length===2&&key.every(padKey)),
      'DATUM_ID','基准须为同名焊盘键或 [旧键,新键]，键名不能为空或含控制字符。');
  if(cfg.sources!==undefined)validateSelection(cfg.sources,'旧板选点');
  if(cfg.targets!==undefined)validateSelection(cfg.targets,'新版选点');
  return cfg;
}

export function datumSuggestions(a,b){
  const mark=p=>p.type==='MARKER'&&!p.hole&&!p.unverifiedInstance;
  const byKey=new Map(b.pads.map(p=>[p.key,p]));
  return a.pads.filter(p=>{
    const q=byKey.get(p.key);
    return q&&(mark(p)&&mark(q)||/^H\d+$/i.test(p.key)&&nominalRound(p)&&nominalRound(q));
  }).map(p=>p.key);
}
export function masked(p,cfg) {
  if(p.maskExplicit||p.unknown)return p;
  if(cfg.inheritedMaskInsetMm===null)return {...p,unknown:'未解析继承的阻焊规则'};
  return {...p,inset:cfg.inheritedMaskInsetMm,assumedMask:true};
}
function choose(board,list,label) {
  if(list===undefined||list==='TEST')return board.pads.filter(p=>p.type==='TEST');
  return list.map(id=>{
    const p=board.index.get(id);
    guard(p,'PAD_UNKNOWN',label+' 没有焊盘 '+id+'，请先查看焊盘清单。');
    return p;
  });
}

export function prepare(a,b,raw,measured){
  const cfg=validatePlan(raw);
  const normalize=board=>{
    guard(!board.missing?.length,'FOOTPRINT_MISSING','工程缺少内嵌封装，停止自动复用判定。',{components:board.missing?.slice(0,12)});
    const pads=board.pads.map(p=>masked(p,cfg));
    return {...board,pads,index:new Map(pads.map(p=>[p.key,p]))};
  };
  const A=normalize(a), B=normalize(b);
  const datumChecks=[];
  const pairs=cfg.datums.map(key=>{
    const [i,j]=typeof key==='string'?[key,key]:key;
    const u=A.index.get(i),v=B.index.get(j);
    guard(u&&v,'DATUM_MISSING','缺少定位基准 '+(!u?'旧板 '+i:'新版 '+j)+'，请核对基准名称。',{from:i,to:j});
    const id=i===j?i:i+' → '+j;
    datumChecks.push(compareDatum(id,u,v));
    return {id,from:{x:u.x,y:u.y},to:{x:v.x,y:v.y}};
  });
  const fit=register(pairs,cfg.datumLimitMm);
  fit.datumChecks=datumChecks;
  fit.requireRoundHoles=cfg.requireRoundHoles;
  const bad=datumChecks.find(d=>d.message);
  if(cfg.requireRoundHoles&&bad)
    guard(false,'DATUM_HOLE',bad.id+' 未通过定位孔核对。'+bad.message+'。旧板 '+
      describeHole(bad.from.hole)+'，新版 '+describeHole(bad.to.hole)+'。',fit);
  fit.datumNotes=datumChecks.filter(d=>d.message&&(d.from.hole||d.to.hole))
    .map(d=>d.id+' 只按焊盘中心配准。'+d.message+'。');
  const sources=choose(A,cfg.sources,'旧板'), targets=choose(B,cfg.targets,'新版');
  const oldPads=new Map(sources.map(p=>[p.key,p]));
  const probes=measured??sources.map(p=>({id:p.key,net:p.net,x:p.x,y:p.y,side:p.side,pad:p.key}));
  guard(Array.isArray(probes)&&probes.length>0,'NO_PROBES','旧版没有选中的测试点。请用 sources 指定经过确认的焊盘，或核对测试点标记。');
  guard(probes.length<=5000,'TOO_MANY','一次最多检查 5000 根针，请按治具分组。');
  const ids=new Set();
  const pins=probes.map(input=>{
    const {id,net,x,y,side,pad}=input;
    guard(nonempty(id)&&nonempty(net)&&!ids.has(id),'PROBE_ID','针号重复，或针号和网络名为空。',{id});
    ids.add(id);
    guard(['top','bottom'].includes(side)&&Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<=1e6&&Math.abs(y)<=1e6,'PROBE_POINT',
      id+' 缺少有效单面探测坐标，请勿将多层孔自动作为针位。');
    const radius=input.radius??cfg.radiusMm;
    guard(Number.isFinite(radius)&&radius>0&&radius<=1000,'PROBE_RADIUS',id+' 的半径无效。');
    const needA=radius+cfg.toleranceMm;
    // Guard band: use the maximum observed datum residual on the new board.
    const needB=needA+fit.max;
    let src=pad?oldPads.get(pad):null;
    if(!pad){
      const matches=sources.filter(p=>p.net===net&&p.side===side&&!p.unknown&&contact(p,{x,y},0)>=-EPS);
      if(matches.length===1)src=matches[0];
    }
    const margin=src?contact(src,{x,y},needA):null;
    let problem='';
    if(!src)problem='旧板未能唯一定位此针，请核对针表 pad 列与 sources。';
    else if(src.side!==side||src.net!==net)problem='旧板的网络或探测面与针表不符。';
    else if(src.unknown)problem='旧板'+src.unknown+'。';
    else if(margin < -EPS)problem='旧板标称接触余量已不足，请核对针尖、公差和坐标。';
    return {id,net,x,y,side,radius,needA,needB,src,margin,problem};
  });
  const taken=new Map();
  for(const pin of pins)if(pin.src){
    const key=pin.src.key;
    if(taken.has(key))pin.problem=taken.get(key).problem='旧针表中有多根针对应同一焊盘，请人工确认。';
    else taken.set(key,pin);
  }
  // An existing fixture with inadequate center pitch must not be certified.
  if(cfg.minPitchMm>0) {
    const sorted=[...pins].sort((a,b)=>a.x-b.x);
    for(let i=0;i<sorted.length;i++){
      const u=sorted[i];
      for(let j=i+1;j<sorted.length&&sorted[j].x-u.x<cfg.minPitchMm;j++){
        const v=sorted[j];
        if(u.side===v.side&&distance(u,v)<cfg.minPitchMm-EPS)
          u.problem=v.problem='原针表违反设定的最小针距，请核对。';
      }
    }
  }
  return {A,B,cfg,fit,pins,targets,sources};
}
