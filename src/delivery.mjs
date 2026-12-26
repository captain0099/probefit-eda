// Compare a returned coordinate table to a complete, separately derived
// A/B fixture. Never treat the returned rows as the approved work order.
import { audit } from './audit.mjs';
import { packageReview } from './exports.mjs';
import { parseProbes, table } from './csv.mjs';
import { guard, distance, transform } from './registration.mjs';
import { prepare } from './plan.mjs';
import { classify, contactIndex, indexNets } from './contacts.mjs';
import { EPS, contact } from './geometry.mjs';

export const deliveryLabels=Object.freeze({
  MATCH:'一致',CHANGED:'坐标有改动',BLOCKED:'不符合',MISSING:'缺针',EXTRA:'多针'
});
const required=['id','net','x_mm','y_mm','side','radius_mm','pad'];
const identity=['net','side','radius','pad'];
const label={net:'网络',side:'探测面',radius:'半径',pad:'旧板焊盘'};
const decimal=/^[+-]?(?:\d+(?:\.\d{0,6}0*)?|\.\d{1,6}0*)(?:\s*mm)?$/i;

export function parseDelivery(text){
  const rows=table(text);
  guard(rows.length<=5000,'DELIVERY_COUNT','回传表超过 5000 行，请按实际任务分组。');
  const keys=Object.keys(rows[0]);
  guard(keys.length===required.length&&required.every(k=>keys.includes(k)),
    'DELIVERY_COLUMNS','回传双版针表须有且只有七列 '+required.join(',')+'。请勿选原生测试点表或逐针复核清单。');
  for(const [i,r] of rows.entries()){
    guard(required.every(k=>r[k]&&!/[\u0000-\u001f\u007f]/.test(r[k])),
      'DELIVERY_EMPTY','回传第 '+(i+1)+' 条记录有空项或控制字符，请核对七个字段。');
    guard(decimal.test(r.x_mm)&&decimal.test(r.y_mm),'DELIVERY_PRECISION',
      '第 '+(i+1)+' 条记录的 X、Y 请用十进制毫米，最多六位小数，不能自动按原表取整。');
  }
  const pins=parseProbes(text);
  for(const p of pins)guard(Number.isFinite(p.radius)&&p.radius>0&&p.radius<=1000,'DELIVERY_RADIUS','回传半径无效。');
  return pins;
}

// Include unexpected physical needles in pitch checks. A missing requested
// ID, in contrast, does not create a fictional position on the return.
function pitchIssues(pins,min){
  const ordered=[...pins].sort((u,v)=>u.x-v.x);
  const result=new Map();
  if(!min)return result;
  const record=(id,other,mm)=>{
    if(!result.has(id)||result.get(id).mm>mm)result.set(id,{other,mm,minimumMm:min});
  };
  for(let i=0;i<ordered.length;i++){
    const u=ordered[i];
    for(let j=i+1;j<ordered.length&&ordered[j].x-u.x<min;j++){
      const v=ordered[j];
      if(u.side!==v.side)continue;
      const mm=distance(u,v);
      if(mm<min-EPS){record(u.id,v.id,mm);record(v.id,u.id,mm);}
    }
  }
  return result;
}

function inspect(board,candidates){
  const around=contactIndex(board),nets=indexNets(candidates),keys=new Set(candidates.map(p=>p.key));
  return (p,xy,need,key)=>{
    const dest=board.index.get(key);
    const result=classify({...p,needB:need},xy,around,keys,nets);
    const marginMm=contact(dest,xy,need);
    const ok=result.status==='KEEP'&&result.hit===key&&marginMm!==null&&marginMm>=-EPS;
    const detail=result.status==='KEEP'&&!ok?'接触到 '+result.hit+'，指定焊盘为 '+key+'。':result.detail;
    return {ok,pad:key,uid:dest.uid,line:dest.line,x:xy.x,y:xy.y,needMm:need,marginMm,
      status:result.status,hit:result.hit,nets:result.nets,detail};
  };
}

function gridCheck(delta,step){
  if(!step)return null;
  const x=Math.round(delta.x/step),y=Math.round(delta.y/step);
  return {stepMm:step,x,y,ok:Number.isSafeInteger(x)&&Number.isSafeInteger(y)&&
    Math.abs(x*step-delta.x)<=EPS&&Math.abs(y*step-delta.y)<=EPS};
}

export function compareDelivery(a,b,plan,original,receivedText){
  // Build a fresh reference from the two PCB files and the ORIGINAL
  // probes. The caller cannot supply a cached verdict or swap its targets.
  const {report,fixture}=packageReview(a,b,audit(a,b,plan,original));
  guard(report.verification.ok&&fixture,'DELIVERY_BASE','当前任务没有通过两版回读的完整共针表。请先核对原始针表、板图和参数。');
  const expected=parseProbes(fixture);
  const received=parseDelivery(receivedText);
  const incoming=new Map(received.map(r=>[r.id,r]));
  const {A,B,fit,cfg,sources,targets}=prepare(a,b,plan,original);
  const checkOld=inspect(A,sources),checkNext=inspect(B,targets);
  const conflicts=pitchIssues(received,cfg.minPitchMm);
  const baseline=new Map(report.rows.map(row=>[row.id,row]));
  const rows=expected.map(ref=>{
    const original=baseline.get(ref.id);
    const returned=incoming.get(ref.id);
    const row={id:ref.id,expected:ref,received:returned??null,target:original.action.target,
      original:{x:original.x,y:original.y},issues:[]};
    const problem=(code,detail)=>row.issues.push({code,detail});
    if(!returned){
      problem('MISSING','原始任务要求这根针，回传表里找不到对应针号。');
      return {...row,status:'MISSING'};
    }
    incoming.delete(ref.id);
    const p=returned;
    const pitch=conflicts.get(p.id)??null;
    const changes=identity.filter(k=>p[k]!==ref[k]);
    if(changes.length)problem('IDENTITY',changes.map(k=>label[k]+'不符').join('、')+'。');
    const delta={x:p.x-ref.x,y:p.y-ref.y,mm:distance(p,ref)};
    const travel={x:p.x-original.x,y:p.y-original.y,mm:distance(p,original)};
    const grid=gridCheck(travel,cfg.moveStepMm);
    if(pitch)problem('PITCH','与 '+pitch.other+' 的同面间距不足。');
    if(travel.mm>cfg.maxMoveMm+EPS)problem('TRAVEL','相对原针的行程超限。');
    if(grid&&!grid.ok)problem('STEP','回传坐标相对原针不符合移针步距。');
    // Without a matching identity, a plausible geometric match could mask
    // a rewired net, substituted tip, swapped side or a renamed station.
    let old=null,next=null;
    if(!changes.length){
      const need=p.radius+cfg.toleranceMm;
      old=checkOld(p,p,need,ref.pad);
      next=checkNext(p,transform(fit,p),need+fit.max,row.target);
      if(!old.ok)problem('OLD','旧板 · '+old.detail);
      if(!next.ok)problem('NEXT','新版 · '+next.detail);
    }
    const status=row.issues.length?'BLOCKED':delta.mm?'CHANGED':'MATCH';
    if(delta.mm)problem('COORDS','回传坐标和双版共针表不同。');
    return {...row,status,changes,delta,travel,pitch,grid,old,next};
  });
  for(const p of incoming.values())rows.push({id:p.id,status:'EXTRA',expected:null,received:p,
    pitch:conflicts.get(p.id)??null,issues:[{code:'EXTRA',detail:'原始任务中没有这根针。'}]});
  const counts={MATCH:0,CHANGED:0,BLOCKED:0,MISSING:0,EXTRA:0};
  for(const r of rows)counts[r.status]++;
  const ok=counts.MATCH===expected.length&&counts.EXTRA===0;
  const state=ok?'MATCH':counts.BLOCKED+counts.MISSING+counts.EXTRA?'BLOCKED':'CHANGED';
  return {schema:'probefit.delivery.v1',version:report.version,unit:'mm',frame:report.frame,
    old:report.old,next:report.next,config:cfg,fitMaxMm:fit.max,input:report.input,
    expected:expected.length,received:received.length,counts,state,ok,rows};
}
